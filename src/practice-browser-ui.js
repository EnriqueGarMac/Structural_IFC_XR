// Native browser presentation of the existing guided XR practice.
// No independent questions, solutions, progression, registration or mail state.
export function practiceBrowserRows(items){
  const sorted=items.map(item=>({...item,cy:item.kind==='button'?item.y+item.h/2:item.y}))
    .sort((a,b)=>a.cy-b.cy||a.x-b.x);
  const rows=[];
  for(const item of sorted){
    const row=rows.at(-1);
    // Items in the same canvas row become a responsive HTML row. Preserve
    // table order without fixing text or controls to headset pixel sizes.
    if(row&&Math.abs(item.cy-row[0].cy)<=16&&Math.abs(item.x-row[0].x)>35)row.push(item);
    else rows.push([item]);
  }
  return rows.map(row=>row.sort((a,b)=>a.x-b.x));
}
// Use bounded fractional columns, never raw XR pixel widths as flex weights.
export function practiceBrowserColumns(row){
  return row.map(item=>item.kind==='text'&&item.size>=24&&item.text.length>=25
    ? 'minmax(0, 2fr)' : 'minmax(0, 1fr)').join(' ');
}
// A completed Part II is no longer previewOnly, but the practice's own
// inspection toggle and disclosure rules still control deformation readouts.
export function guidedDesktopNodeQuery(app,view){
  const lesson=app.trussExperience,menu=app.xrControls;
  return Boolean(!app.isXR&&menu?.page==='ptv'&&lesson?.active&&lesson.energeticsVisual?.guided&&
    (lesson.previewOnly||view==='deformation'||menu.guidedNodeInspectionActive()));
}
import {practiceDownloadAccess} from './practice-mail-flow.mjs';
import {energyFeedbackPresentation} from './energetics-guided.mjs';
const $=id=>document.getElementById(id);
const element=(tag,className='',text='')=>{
  const el=document.createElement(tag);if(className)el.className=className;
  if(text)el.textContent=text;return el;
};
const button=(text,handler,className='energy-web-button')=>{
  const el=element('button',className,text);el.type='button';el.addEventListener('click',handler);return el;
};
const browserText=text=>String(text)
  .replace(/Apunta a un nudo con el mando derecho\./g,'Toca un nudo del modelo o elígelo en la lista.')
  .replace(/Selecciona cualquier nudo con el mando derecho\./g,'Toca un nudo del modelo o elígelo en la lista.')
  .replace(/Señala un nudo con el mando derecho\./g,'Toca un nudo del modelo o elígelo en la lista.')
  .replace(/Señala un nudo con el mando\./g,'Toca un nudo del modelo o elígelo en la lista.')
  .replace(/Apunta a C/g,'Selecciona C')
  .replace(/Apunta a un nudo/g,'Selecciona un nudo')
  .replace(/desde el panel derecho/g,'en la pestaña Modelo y calculadora')
  .replace(/a la derecha la transformación/g,'en Modelo y calculadora la transformación')
  .replace(/Abre Gmail en el ordenador del grupo\./g,'Abre Gmail en el móvil o PC.')
  .replace(/calculad en el PC/g,'calculad en una hoja de cálculo')
  .replace(/Calcula en Excel/g,'Calcula en tu hoja de cálculo');
export function setupPracticeBrowser(app,{selectTeaching=()=>{}}={}){
  const menu=app.xrControls,appRoot=$('app'),sidebar=appRoot.querySelector('.panel');
  const root=element('section','energy-web');root.id='energy-web';root.hidden=true;
  root.setAttribute('aria-label','Práctica guiada de métodos energéticos');
  const header=element('header','energy-web-header');
  const heading=element('h2','','Métodos energéticos');
  const exit=button('Salir',()=>close({resources:true}),'energy-web-exit');
  header.append(heading,exit);
  const toolbar=element('div','energy-web-tabs');
  const questionTab=button('Preguntas',()=>switchTab('questions'));
  const controlsTab=button('Modelo y calculadora',()=>switchTab('controls'));
  toolbar.append(questionTab,controlsTab);
  const content=element('div','energy-web-content');content.id='energy-web-content';
  const actions=element('div','energy-web-footer');
  const report=button('Guion PDF / tablas',()=>app.openEnergeticsReport?.());
  const restart=button('Nuevo grupo',()=>{if(!menu.mailBusy)run('ptv-reset');});
  actions.append(report,restart);
  root.append(header,toolbar,content,actions);sidebar.append(root);
  // Persistent selection readout in the viewport, independent of hover and
  // of the current practice tab (including touch devices).
  const nodalReadout=element('div','force-readout energy-nodal-readout');
  nodalReadout.id='energy-nodal-readout';nodalReadout.hidden=true;
  nodalReadout.style.left='16px';nodalReadout.style.top='80px';
  nodalReadout.setAttribute('role','status');
  $('stage').append(nodalReadout);
  function refreshNodalReadout(){
    const probe=menu.energyNodeProbe;
    const enabled=active&&menu.guidedNodeInspectionActive();
    if(!enabled&&(probe?.pinnedId||probe?.hoverId))probe.clear();
    const data=enabled?probe?.dataFor(probe.pinnedId):null;
    const label=data?probe.formatLabel(data):'';
    if(nodalReadout.textContent!==label)nodalReadout.textContent=label;
    nodalReadout.hidden=!label;
    if(data&&!probe.hoverId)probe.pin(data); // Follow the displayed node after a redraw/scale change.
    return data;
  }


  let active=false,tab='questions',signature='',phase='',last=0,calculatorKey='';
  let error='';
  const run=id=>{
    try{
      error='';
      if(id==='back'||id==='group-cancel'){close({resources:true});return;}
      if(id==='teacher-toggle')$('teacher-mode-toggle')?.click();
      else if(id==='reset-model')app.recenterCamera();
      else menu.command(id);
      if(id==='energy-tab:visual')calculatorKey='';
    }catch(e){error=String(e?.message??e);}
    if(!menu.guidedNodeInspectionActive()&&$('force-readout'))$('force-readout').hidden=true;
    refresh(true);
  };
  function switchTab(next){
    tab=next;signature='';content.scrollTop=0;refresh(true);
  }
  function close({resources=false}={}){
    if(!active)return;
    active=false;root.hidden=true;nodalReadout.hidden=true;menu.energyNodeProbe?.clear();appRoot.classList.remove('energy-browser-active');
    if(resources){
      menu.page='teaching';menu.dirty=true;
      $('teaching-picker').hidden=false;$('ptv-castigliano-root').hidden=true;
      selectTeaching();
    }
    app.resize();
  }
  function open(){
    if(app.isXR||app.xrSession||app.vrSpectator?.watching)return false;
    if(active){run('ptv-open');return true;}
    app.questDesktopPreviewUI?.close();
    active=true;tab='questions';signature='';phase='';calculatorKey='';error='';
    root.hidden=false;appRoot.classList.add('energy-browser-active');
    app.resize();
    run('ptv-open');
    return true;
  }
  $('energy-registration-dialog')?.addEventListener('close',()=>{
    if(active&&menu.page!=='ptv'&&menu.page!=='energy-mail-sent')close({resources:true});
    else if(active)refresh(true);
  });
  const diagram=(canvas,x,y,w,h,label)=>{
    const view=element('canvas','energy-web-diagram');view.width=w;view.height=h;
    view.setAttribute('role','img');view.setAttribute('aria-label',label);
    view.getContext('2d').drawImage(canvas,x,y,w,h,0,0,w,h);return view;
  };
  function selectedNode(){
    const part=menu.ptvQuiz.part;
    if(menu.ptvIntro||menu.page!=='ptv')return null;
    if(part===1&&menu.energyGuide?.loading)return menu.energyGuide.node??'';
    if(part===2&&menu.largePractice?.choosing)return menu.largePractice.node??'';
    return null;
  }
  function nodePicker(value){
    const label=element('label','energy-web-field','Seleccionar nudo');
    const select=element('select');select.id='energy-web-node';
    const empty=element('option','','Elige un nudo…');empty.value='';empty.disabled=true;select.append(empty);
    for(const n of app.trussExperience?.model?.nodes??[]){
      const option=element('option','',n.id);option.value=n.id;select.append(option);
    }
    select.value=value;
    select.addEventListener('change',()=>{menu.selectPracticeNode(select.value);refresh(true);});
    label.append(select);return label;
  }
  function nativeAnswer({title,value='',password=false,onInput,onSubmit,submitLabel,maxLength=120}){
    const form=element('form','energy-web-native');
    const label=element('label','energy-web-field',title),input=element('input');
    input.type=password?'password':'text';input.id='energy-web-answer';
    input.inputMode=password?'numeric':'text';input.autocomplete='off';input.spellcheck=false;
    input.maxLength=maxLength;input.value=value;
    label.append(input);form.append(label);
    const submit=element('button','energy-web-button primary',submitLabel);submit.type='submit';form.append(submit);
    submit.disabled=!input.value.trim();
    input.addEventListener('input',()=>{onInput(input.value);submit.disabled=!input.value.trim();});
    form.addEventListener('submit',e=>{e.preventDefault();if(!submit.disabled)onSubmit();});
    return form;
  }
  function renderItems(items,{isControls=false,answer=null,node=null}={}){
    const fragment=document.createDocumentFragment();
    let inserted=false;
    for(const row of practiceBrowserRows(items)){
      const y=row[0].cy;
      if(!inserted&&!isControls&&node!==null&&y>=675){
        fragment.append(nodePicker(node));inserted=true;
      }
      if(answer&&!answer.inserted&&y>=answer.y){
        fragment.append(answer.el);answer.inserted=true;
      }
      const line=element('div','energy-web-row'+(row.length>1?' multi':''));
      line.style.gridTemplateColumns=practiceBrowserColumns(row);
      for(const item of row){
        let el;
        if(item.kind==='button'){
          const title=item.id==='context-replay'?'Volver al inicio':browserText(item.label);
          el=button(title,()=>run(item.id),'energy-web-button'+(item.accent?' primary':''));
          el.disabled=!item.enabled;el.dataset.command=item.id;
          if(item.id==='guide-field:fx'||item.id==='guide-field:fz')el.setAttribute('aria-pressed',String(item.accent));
        }else{
          el=element('span','energy-web-text',browserText(item.text));
          if(row.length>1&&item.align==='center')el.classList.add('center');
          if(item.size>=25)el.classList.add('large');
          if(['#8ce9da','#9cf8df','#71f3dc'].includes(item.color))el.classList.add('accent');
          if(['#f5d899','#ffdc9c','#ffb3b3','#ffc0b5','#ff8a8a','#ffb79b'].includes(item.color))el.classList.add('emphasis');
        }
        line.append(el);
      }
      fragment.append(line);
    }
    if(!inserted&&node!==null&&!isControls)fragment.prepend(nodePicker(node));
    if(answer&&!answer.inserted)fragment.append(answer.el);
    return fragment;
  }
  function refresh(force=false){
    if(!active)return;
    if(app.isXR||app.vrSpectator?.watching){close();return;}
    const pinned=refreshNodalReadout();
    // Do not replace a native keyboard input while the student is typing.
    if(!force&&content.contains(document.activeElement)&&document.activeElement?.tagName==='INPUT')return;
    const capture={questions:[],controls:[]};
    menu.browserCapture=capture;
    try{menu.repaint();}finally{menu.browserCapture=null;}
    const ptv=menu.page==='ptv',part=menu.ptvQuiz.part,g=menu.energyGuide,p=menu.largePractice;
    const calc=ptv?menu.activePracticeCalculator():null;
    const nextCalc=calc?.calculator?(String(calc.field??'free')+':'+String(calc.node??'')):'';
    if(nextCalc!==calculatorKey){
      if(nextCalc)tab='controls';
      else if(calculatorKey)tab='questions';
      calculatorKey=nextCalc;force=true;
    }
    if(!ptv)tab='questions';
    const stageKey=[menu.page,part,menu.ptvIntro,part===1?g?.stage:p?.stage,Boolean(menu.teacherSolutionTable)].join('|');
    content.classList.toggle('energy-web-intro',Boolean(ptv&&menu.ptvIntro&&tab==='questions'));
    const changedPhase=stageKey!==phase;
    if(changedPhase){phase=stageKey;if(ptv&&menu.ptvIntro)tab='questions';}
    questionTab.setAttribute('aria-pressed',String(tab==='questions'));
    controlsTab.setAttribute('aria-pressed',String(tab==='controls'));controlsTab.disabled=!ptv;
    const access=practiceDownloadAccess(menu.practiceRecord,menu.largePractice);
    report.disabled=!access.tables;report.textContent=access.final?'Guion PDF / tablas':access.tables?'Descargar tablas CSV':'Descargas bloqueadas';
    report.title=access.tables?'':'Las tablas se habilitan al validar los tres estados de la Parte II; el guion al finalizar.';
    restart.disabled=Boolean(menu.mailBusy);
    const node=selectedNode();
    const nextSignature=JSON.stringify([stageKey,tab,capture,menu.contextStep,menu.energyResponse,node,error,menu.mailBusy,pinned?.id]);
    if(!force&&!changedPhase&&nextSignature===signature)return;
    signature=nextSignature;
    const scroll=content.scrollTop;
    const focused=document.activeElement?.dataset?.command;
    content.replaceChildren();
    if(error)content.append(element('p','energy-web-feedback bad',error));
    if(menu.page==='teaching'||menu.page==='main'||menu.page==='energy-group'){
      content.append(element('p','energy-web-text',menu.groupError||'Identifica al grupo para comenzar la práctica.'));
      content.append(button('Identificar grupo',()=>{menu.page='teaching';run('ptv-reset');},'energy-web-button primary'));
    }else if(tab==='questions'){
      let items=capture.questions.filter(i=>i.y>=117&&i.id!=='back'&&i.id!=='group-cancel');
      const intro=ptv&&menu.ptvIntro;
      if(intro)items=items.filter(i=>i.id!=='energy-previous'||i.enabled);
      if(ptv&&menu.energyResponse){
        const r=menu.energyResponse;
        const presentation=energyFeedbackPresentation(r);
        const feedback=element('p','energy-web-feedback '+presentation.tone,presentation.prefix+r.detail);
        feedback.setAttribute('role','status');content.append(feedback);
        items=items.filter(i=>i.y<477||i.y>540);
      }
      let answer=null;
      if(menu.page==='energy-mail-code'){
        items=items.filter(i=>!String(i.id??'').startsWith('mail-key:')&&!['mail-clear','mail-backspace','mail-confirm'].includes(i.id)&&!(i.kind==='text'&&i.y===405));
        answer={y:430,el:nativeAnswer({title:'Código de clase',password:true,value:menu.mailCodeInput??'',maxLength:32,submitLabel:'Enviar correo',
          onInput:value=>{menu.mailCodeInput=value.trim();},onSubmit:()=>run('mail-confirm')})};
      }else if(ptv&&part===2&&['answerX','answerZ'].includes(p?.stage)&&!menu.ptvIntro){
        items=items.filter(i=>!String(i.id??'').startsWith('large-key:')&&!['large-clear','large-backspace','large-submit'].includes(i.id)&&!(i.kind==='text'&&i.y===690));
        answer={y:680,el:nativeAnswer({title:'Desplazamiento (mm) · decimal o notación científica',value:p.value,maxLength:14,submitLabel:'Validar desplazamiento',
          onInput:value=>{p.value=value.trim().replaceAll(',','.');},onSubmit:()=>run('large-submit')})};
      }
      if(intro){
        const actions=items.filter(i=>i.id==='ptv-begin'||i.id==='large-begin');
        content.append(renderItems(items.filter(i=>!actions.includes(i)),{node,answer}));
        content.append(diagram(menu.canvas,38,238,692,300,'Esquema de la estructura y las cargas'));
        if(part===2&&p)content.append(button('Ver reparto de cargas',()=>switchTab('controls')));
        content.append(renderItems(actions));
        if(part===1)content.append(element('p','energy-web-help','Gira el modelo arrastrando. Usa la rueda del ratón o dos dedos para acercarlo.'));
      }else content.append(renderItems(items,{node,answer}));
    }else if(ptv){
      let items=capture.controls;
      let answer=null;
      if(calc?.calculator){
        items=items.filter(i=>!(i.kind==='text'&&i.y===373)&&i.id!=='guide-save');
        answer={y:370,el:nativeAnswer({title:calc.field==='delta'?'Desplazamiento (mm)':'Expresión o valor',value:calc.expression??'',submitLabel:calc.field==='delta'?'Validar desplazamiento':calc.field?'Guardar valor':'Calcular',
          onInput:value=>{calc.expression=value;calc.expressionPreview=null;calc.calcError='';},
          onSubmit:()=>run(calc.field?'guide-save':'energy-key:equals')})};
      }else if(part===2&&p&&menu.ptvIntro){
        content.append(diagram(menu.practiceCanvas,38,105,692,360,'Reparto de las cargas sobre las cerchas'));
      }
      content.append(renderItems(items,{isControls:true,answer}));
      if(menu.guidedNodeInspectionActive()&&!calc?.calculator){
        const label=element('label','energy-web-field','Consultar desplazamiento de un nudo');
        const select=element('select');select.id='energy-web-inspect-node';
        const empty=element('option','','Elige un nudo…');empty.value='';empty.disabled=true;select.append(empty);
        const probe=menu.getEnergyNodeProbe();
        for(const n of app.trussExperience?.model?.nodes??[]){
          if(!probe.dataFor(n.id))continue;
          const option=element('option','',n.id);option.value=n.id;select.append(option);
        }
        select.value=pinned?.id??'';
        select.addEventListener('change',()=>{menu.pinPracticeDisplacement(select.value);refresh(true);});
        label.append(select);content.append(label);
        content.append(element('p','energy-web-help','También puedes pulsar directamente un nudo de la deformada.'));
      }
    }
    content.scrollTop=changedPhase?0:scroll;
    if(focused)for(const el of content.querySelectorAll('button[data-command]'))if(el.dataset.command===focused){el.focus({preventScroll:true});break;}
  }
  const api={get active(){return active;},open,close,refresh,
    onFrame(time){if(active&&time-last>=280){last=time;refresh();}}};
  app.practiceBrowserUI=api;return api;
}
