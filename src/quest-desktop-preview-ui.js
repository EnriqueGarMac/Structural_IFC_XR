import {PERFORMANCE_DIAGNOSTICS} from './feature-flags.mjs';
import {questPreviewItems,desktopPreviewCommand} from './quest-desktop-preview.mjs';

// A desktop-only, accessible facade over StructuralXRControls.command().
// It never requests an XR session or replaces the engineering/rendering scene.
export function setupQuestDesktopPreview(app){
  const $=id=>document.getElementById(id);
  const stage=$('stage'),openButton=$('quest-desktop-open');
  const dock=$('quest-desktop-panel'),closeButton=$('quest-desktop-close');
  const heading=$('quest-desktop-page'),buttons=$('quest-desktop-commands');
  const message=$('quest-desktop-feedback'),summary=$('quest-desktop-metrics');
  const layers=$('quest-desktop-layers');
  summary.hidden=layers.hidden=!PERFORMANCE_DIAGNOSTICS;
  const shortcuts=$('quest-desktop-shortcuts');
  const menu=app.xrControls;
  let active=false,saved=null,lastRender=0,lastSignature='';
  let currentItems=[];
  const pageNames={
    main:'Menú principal',results:'Resultados estructurales',
    layers:'Capas y visualización',teaching:'Recursos docentes',
    truss:'Celosía',bridge:'Concurso de puentes',ptv:'PTV y Castigliano',
    placement:'Colocación',buckling:'Pandeo','buckling-pick':'Modelos de pandeo','energy-group':'Identificación del grupo','teacher-login':'Modo profesor','energy-mail-code':'Envío directo por correo','energy-mail-sent':'Tablas enviadas correctamente'
  };
  const pageShortcutTargets={main:null,results:'results',
    layers:'layers',teaching:'teaching-menu'};
  const refresh=(force=false)=>{
    if(!active)return;
    menu.repaint();
    const items=questPreviewItems(menu.allMenuHits());
    currentItems=items;
    heading.textContent=pageNames[menu.page]??'Menú de Quest';
    for(const button of shortcuts.querySelectorAll('button[data-quest-page]')){
      const selected=button.dataset.questPage===menu.page;
      button.setAttribute('aria-pressed',String(selected));
    }
    const signature=JSON.stringify(items.map(item=>
      [item.id,item.label,item.accent,item.control]));
    if(signature!==lastSignature||force){
      const scroll=buttons.scrollTop,focused=document.activeElement?.dataset?.questCommand;
      const fragment=document.createDocumentFragment();
      for(const item of items){
        if(item.control==='slider'){
          const row=document.createElement('label');
          row.className='quest-desktop-slider';
          const name=document.createElement('span');
          name.textContent=item.label;
          const range=document.createElement('input');
          range.type='range';range.dataset.questCommand=item.id;
          range.min='0';range.max=String(app.ampMax??150);
          range.step=String(app.ampStep??1);range.value=String(app.amp??0);
          row.append(name,range);fragment.appendChild(row);
        }else{
          const button=document.createElement('button');
          button.type='button';
          button.dataset.questCommand=item.id;
          button.textContent=item.label;
          button.className=item.accent?'quest-desktop-action primary':'quest-desktop-action';
          button.disabled=Boolean(app.benchmark?.active&&item.id!=='benchmark');
          fragment.appendChild(button);
        }
      }
      buttons.replaceChildren(fragment);
      buttons.scrollTop=scroll;
      if(focused)for(const button of buttons.querySelectorAll('[data-quest-command]')){
        if(button.dataset.questCommand===focused){
          button.focus({preventScroll:true});break;
        }
      }
      lastSignature=signature;
    }
    message.textContent=menu.notice||'Usa los botones para controlar el mismo visor 3D.';
    const p=app.xrPerf;
    summary.textContent='Chrome · '+(p?.fps??'—')+' FPS · '+
      (p?.calls??'—')+' draw calls · '+(p?.triangles??'—')+
      ' triángulos · '+(p?.geometries??'—')+' geometrías';
    const draw=app.xrDrawSampler?.last;
    const count=app.xrStaticBatch?.count??0,meshes=app.xrStaticBatch?.meshes?.length??0;
    const loadStats=app.loadBatchStats;
    layers.textContent='BIM GPU: '+count+' elementos / '+meshes+' lotes'+
      ' · Cargas: '+'agrupadas'+
      (loadStats?' ('+loadStats.arrows+' flechas / '+loadStats.drawObjects+' objetos)':'')+
      (draw?.byLayer?' · Draws: '+Object.entries(draw.byLayer)
        .map(([key,value])=>key+' '+value).join(' · '):'');
  };
  const close=()=>{
    if(!active)return;
    if(app.benchmark?.active)app.benchmark.cancel();
    app.xrStaticBatch?.clear();
    app.desktopQuestPreview=false;
    app.benchmarkAllowDesktopBatch=saved.benchmarkAllowDesktopBatch;
    app.xrStaticBatchEnabled=saved.xrStaticBatchEnabled;
    app.xrTestMode=saved.xrTestMode;
    menu.page=saved.page;
    menu.hoverId=null;menu.dirty=true;
    app.vrEnvironment.visible=saved.environmentVisible;
    if(app.sapVisuals?.view==='forces')app.sapVisuals.refresh();
    if(app.teachingForceRenderer?.view==='forces')app.teachingForceRenderer.refresh();
    dock.hidden=true;stage.classList.remove('quest-desktop-active');
    openButton.setAttribute('aria-pressed','false');
    active=false;lastSignature='';
    app._xrPerfStart=0;app._xrPerfFrames=0;
    app.resize();
  };
  const open=()=>{
    if(active)return;
    if(app.isXR||app.xrSession)return;
    saved={benchmarkAllowDesktopBatch:app.benchmarkAllowDesktopBatch,
      xrStaticBatchEnabled:app.xrStaticBatchEnabled,
      xrTestMode:app.xrTestMode,page:menu.page,
      environmentVisible:app.vrEnvironment.visible};
    active=true;app.desktopQuestPreview=true;
    app.benchmarkAllowDesktopBatch=true;
    app.xrTestMode='normal';
    menu.page='main';menu.notice='';
    // A desktop WebGL batch follows the same spatial/instancing path as Quest.
    if(app.xrStaticBatchEnabled)app.xrStaticBatch.refresh();
    if(app.sapVisuals?.view==='forces')app.sapVisuals.refresh();
    if(app.teachingForceRenderer?.view==='forces')app.teachingForceRenderer.refresh();
    app.xrPerf={fps:0,calls:0,triangles:0,geometries:0,textures:0};
    app.xrDrawSampler.last=null;
    app._xrPerfStart=0;app._xrPerfFrames=0;
    dock.hidden=false;stage.classList.add('quest-desktop-active');
    openButton.setAttribute('aria-pressed','true');
    app.resize();
    refresh(true);
  };
  const execute=id=>{
    const action=desktopPreviewCommand(id,currentItems);
    if(!action)return;
    if(action==='close'){close();return;}
    if(action==='reset-camera'){
      $('reset-view')?.click();
    }else if(action==='set-amplification')return;
    else{
      try{menu.command(action);}
      catch(error){menu.notice='Error del control: '+String(error?.message??error);}
    }
    refresh(true);
  };
  openButton.addEventListener('click',()=>active?close():open());
  closeButton.addEventListener('click',close);
  buttons.addEventListener('click',event=>{
    const button=event.target.closest('button[data-quest-command]');
    if(button&&!button.disabled)execute(button.dataset.questCommand);
  });
  buttons.addEventListener('input',event=>{
    const input=event.target;
    if(input?.dataset?.questCommand==='amp-slider'&&
      desktopPreviewCommand('amp-slider',currentItems)){
      menu.setAmplification(Number(input.value));
      menu.notice='Amplificación ×'+input.value;
      refresh();
    }
  });
  shortcuts.addEventListener('click',event=>{
    const page=event.target.closest('button[data-quest-page]')?.dataset.questPage;
    if(!page||!active||app.benchmark?.active)return;
    const command=pageShortcutTargets[page];
    if(command)menu.command(command);
    else menu.page='main';
    refresh(true);
  });
  const api={
    get active(){return active;},
    open,close,
    onFrame(time){
      if(!active)return;
      if(lastRender&&time-lastRender<900)return;
      lastRender=time;
      refresh();
    }
  };
  app.questDesktopPreviewUI=api;
  return api;
}
