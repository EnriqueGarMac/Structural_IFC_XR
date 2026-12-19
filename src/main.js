import {setupLanguage} from './i18n.mjs';
import './style.css';
import './studio-theme.css';
import {setupWorkspaceTabs} from './workspace-tabs.js';
import {setupTrussLesson} from './truss-lesson-ui.js';
import {setupPTVCastigliano} from './ptv-castigliano-ui.js';
import {setupBridgeCompetition} from './bridge-competition-ui.js';
import {setupMobileBridgeEditor} from './mobile-bridge-editor.js';
import {setupTeachingAnalysis} from './teaching-analysis-ui.js';
import { StructuralScene } from './scene.js';
import {setupPerformanceBenchmark} from './performance-benchmark-ui.js';
import {setupQuestDesktopPreview} from './quest-desktop-preview-ui.js';
import {setupPracticeBrowser,guidedDesktopNodeQuery} from './practice-browser-ui.js';
import {setupTeacherMode} from './teacher-mode-ui.js';
import {setupVRSpectator} from './vr-spectator.js';
import {setupEnergeticsReport} from './energetics-report.js';
import { readIFC } from './ifc-loader.js';
import {preferLightSapExample,fetchSapExample} from './sap-example-loading.mjs';
import { demoGeometry, demoResults, buildingTeaching } from './demo.js';
import {roofDemoGeometry,roofDemoResults,ROOF_DEMO,industrialTeaching} from './roof-demo.js';
import {exportEducationalIFC} from './ifc4-export.mjs';
import { normalizeResults, bucklingSummary } from './results.mjs';
import { isControlActive } from './view-controls.mjs';
import {loadChoices,loadSelectionLabel} from './load-selection.mjs';
import {shouldRenderLoadArrows} from './view-filters.mjs';
import { SAPVisuals, makeSAPGeometry } from './sap-visuals.js';
import { ReactionVisuals } from './reaction-visuals.js';
import { NodeDisplacementProbe,displacementLabel } from './node-displacement-probe.js';
import { BucklingTeaching } from './buckling-teaching-ui.js';
import { BUCKLING_ID, fetchBucklingCatalog, renderBucklingCatalog, markOpenBucklingModel } from './buckling-catalog.mjs';
import { reactionText } from './reactions.mjs';
import * as THREE from 'three';
import {findBestAlignment,makeIFCTransformElements,findRotation} from './ifc-alignment.mjs';
import {deformationScale,clampAmplification,formatAmplification} from './deformation-scale.mjs';
const $=(id)=>document.getElementById(id);
const workspace=setupWorkspaceTabs();
let frameViewerActive=false;
const app=new StructuralScene($('canvas-wrap'));
setupTeacherMode(app);
setupEnergeticsReport(app);
setupPTVCastigliano(app,{modelLabel:setModelLabel});
const openEnergeticsPart=app.openEnergeticsPart;
app.openEnergeticsPart=(...args)=>{const opened=openEnergeticsPart(...args);if(opened&&frameViewerActive)leaveFrameCalculatorRoute();return opened;};
setupPerformanceBenchmark(app);
setupQuestDesktopPreview(app);
setupPracticeBrowser(app,{selectTeaching:()=>workspace.selectTab('teaching')});
setupTeachingAnalysis(app,{selectWorkspace:name=>workspace.selectTab(name)});
setupLanguage(app);
app.sapVisuals=new SAPVisuals(app);
app.reactionVisuals=new ReactionVisuals(app);
app.nodeProbe=new NodeDisplacementProbe(app);
app.bucklingTeaching=new BucklingTeaching(app);
let sapGeometryActive=false;
let originalIFC=null;
let importedIFCName='';
let ifcElementCount=0;
app.ampMax=150;app.ampStep=1;
function showAmplitude(){
  for(const id of ['amp','mobile-ar-amp']){
    const input=$(id);
    input.max=String(app.ampMax);
    input.step=String(app.ampStep);
    input.value=String(app.amp);
  }
  $('amp-value').textContent=formatAmplification(app.amp);
  $('mobile-ar-amp-value').textContent=formatAmplification(app.amp);
  app.xrControls && (app.xrControls.dirty=true);
}
function setSafeDeformationScale(){
  const range=deformationScale(app.results,app.caseName);
  app.ampMax=range.maxAmp;
  app.ampStep=range.step;
  app.amp=clampAmplification(range.defaultAmp,range.maxAmp);
  showAmplitude();
  app.updateVisualization();
}
function alignIFC(results,notify=true){
  if(!originalIFC?.length||!results?.frames?.length)return null;
  const mode=$('ifc-rotation').value;
  // Files downloaded together from this application use identical global XYZ,
  // not an unknown IFC local placement. Do not auto-centre them independently
  // against architectural walls/terrain, which distorts the analytical datum.
  const educationalPair=
    ((/^EDIFICIO_3_PLANTAS_IMIS\.ifc$/i.test(importedIFCName)&&
      /Edificio de viviendas/i.test(results.meta?.name||''))||
     (/^NAVE_INDUSTRIAL_IMIS\.ifc$/i.test(importedIFCName)&&
      /Nave industrial/i.test(results.meta?.name||'')));
  // A SAP2000 example with its own IFC in the same axes (SAP_EXAMPLES): no search,
  // only web-ifc's Y-up output is turned back to Z-up.
  const knownExample=Object.values(SAP_EXAMPLES).some(e=>e.ifc&&e.ifc===importedIFCName);
  const fit=knownExample?
    {rotation:findRotation('x90'),translation:[0,0,0],rms_m:0,confidence:null,automatic:false}:
    educationalPair?
    {rotation:{key:'012+++'},translation:[0,0,0],rms_m:0,confidence:null,automatic:false}:
    findBestAlignment(originalIFC,results,mode);
  const matrix=educationalPair?new THREE.Matrix4():
    new THREE.Matrix4().set(...makeIFCTransformElements(fit));
  const transformed=originalIFC.map(piece=>({
    ...piece,
    geometry:piece.geometry.clone().applyMatrix4(matrix),
    // Keep GPU instances aligned to the same engineering coordinate system.
    instanceMatrix:piece.instanceMatrix?matrix.clone().multiply(piece.instanceMatrix):null
  }));
  const selection=app.results===results?app.loadSelection:'',displaced=app.showDeformed;
  app.setResults(null);
  app.setModel(transformed);
  app.setResults(results);
  if(selection){app.setLoadSelection(selection);app.showDeformed=displaced;app.updateVisualization();}
  sapGeometryActive=false;
  const label=knownExample?'Coordenadas coincidentes (ejes de SAP2000)':educationalPair?'Coordenadas coincidentes':mode==='auto'?('Automática ('+fit.rotation.key+')'):(mode+' ('+fit.rotation.key+')');
  const confidence=fit.confidence!==null&&fit.confidence<.02?' · orientación ambigua':'';
  const message='Alineación: '+label+' · Desajuste '+fit.rms_m.toFixed(3)+' m'+confidence;
  $('alignment-status').textContent=message;
  setModelLabel('IFC + resultados');
  updateStats(ifcElementCount);
  if(notify)info(message);
  return fit;
}

let webcamStream=null;
let demoActive=false;
let syntheticResults=true;
function info(message,error=false){const el=$('toast');el.hidden=false;el.textContent=message;el.classList.toggle('error',error);if(info.timer)clearTimeout(info.timer);info.timer=setTimeout(()=>el.hidden=true,error?9000:5000);}
function status(message){$('status-summary').textContent=message;}
function setModelLabel(text){$('model-state').textContent=`Modelo: ${text}`;$('scene-label').textContent=text.toUpperCase();}
function updateStats(count){$('num-elements').textContent=count.toLocaleString('es-ES');}
function setResults(results,label){
  app.sapVisuals.view='deformation';
  app.showLoads=true;$('show-loads').checked=true;
  app.setResults(results);
  $('show-displaced').checked=false;
  $('sap-state').textContent=`Resultados: ${label}`;
  $('num-nodes').textContent=results.nodes.length.toLocaleString('es-ES');
  $('num-frames').textContent=results.frames.length.toLocaleString('es-ES');
  populateModes('modes');
  $('analysis-view').value='deformation';
  applyViewControls('deformation');
  app.sapVisuals.view='deformation';app.sapVisuals.refresh();app.reactionVisuals.refresh();
  $('force-values-controls').hidden=true;
  $('reaction-values-controls').hidden=true;
  $('legend').classList.remove('force-legend','reaction-legend');
  $('force-readout').hidden=true;
  setSafeDeformationScale();
  populateLoadChoices('deformation');
  applyViewControls('deformation');
  const rawFrameCount=results.loads.length;
  status(`${results.cases.length} caso(s) de cálculo disponibles`);
  app.bucklingTeaching.onResults();
}
function populateLoadChoices(view){
  const cases=$('case-select'),options=loadChoices(app.results,view);
  cases.replaceChildren(...options.map(o=>new Option(o.label,o.value)));
  cases.value=options.some(o=>o.value===app.loadSelection)?app.loadSelection:'';
  $('load-selection-label').textContent=loadSelectionLabel(app.results);
  $('load-selection-help').textContent=loadSelectionLabel(app.results)==='Patrón de cargas'?
    'Selecciona la acción para ver su respuesta.':
    'Los resultados y los patrones importados sin correspondencia verificada aparecen en esta misma lista. No se dibujan cargas asociadas sin conocer esa relación.';
}
function syncDisplayMode(){
  $('display-mode').value=app.showSAPOnly?'analytical':app.showStructureOnly?'resistant':'bim';
  $('show-sap-only').checked=app.showSAPOnly;
  $('show-resistance-only').checked=app.showStructureOnly;
}
// The same selector lists vibration modes or buckling modes for the active view.
function populateModes(kind){
  const select=$('mode-select');select.innerHTML='';
  const buckling=kind==='buckling';
  const list=(buckling?app.results?.bucklingModes:app.results?.modes)??[];
  list.forEach((m,i)=>select.add(new Option(buckling?
    'Pandeo '+m.number+' · '+(app.bucklingTeaching?.pieceOf(m)?.label?app.bucklingTeaching.pieceOf(m).label+' · ':'')+
      bucklingSummary(m).label:
    'Modo '+m.number+' · '+Number(m.frequency_hz).toFixed(3)+' Hz',String(i))));
  if(!list.length)select.add(new Option(buckling?'Sin modos de pandeo':'Sin modos',''));
  $('mode-select-label').textContent=buckling?'Modo de pandeo':'Modo propio';
  $('modal-amplitude-label').textContent=buckling?'Amplitud de la forma de pandeo':'Amplitud de vibración';
}
// Panel inputs governed by the active results view (see view-controls.mjs).
const VIEW_INPUTS={case:['case-select'],component:['force-component','force-scale'],mode:['mode-select','modal-amplitude'],
  amplification:['amp','undeformed-transparency'],loads:['show-loads'],displaced:['show-displaced']};
function applyViewControls(view){
  syncDisplayMode();
  const planar=!!app.results?.meta?.planarFrame;
  const components=$('force-component');
  for(const option of components.options)option.disabled=planar&&!['P','V2','M3'].includes(option.value);
  if(planar&&components.selectedOptions[0]?.disabled){components.value='M3';app.sapVisuals.setComponent('M3');}
  const forceView=view==='forces'&&Boolean(app.results?.frames?.length);
  $('display-mode').disabled=forceView;
  if(forceView)$('display-mode').value='forces';
  const opacity=$('ifc-transparency').closest('.ifc-opacity-controls');
  if(opacity)opacity.hidden=forceView||app.showSAPOnly;
  $('display-mode-help').textContent=forceView?'En esfuerzos se muestran únicamente los ejes y diagramas.':'Elige el nivel de detalle.';
  const inspection=$('toggle-result-inspection').closest('.teaching-shared-control');
  if(inspection)inspection.hidden=!['forces','deformation'].includes(view);
  const options=$('analysis-view').options;
  if(!app.teachingAnalysis?.active)for(const option of options){
    option.disabled=option.value==='modes'?!app.results?.modes?.length:
      option.value==='buckling'?!app.results?.bucklingModes?.length:
      option.value==='forces'?!Object.keys(app.results?.forces??{}).length:
      option.value==='reactions'?!Object.keys(app.results?.jointReactions??{}).length:false;
  }
  const thickness=$('bar-thickness');
  if(thickness){
    const enabled=app.showSAPOnly&&app.showFrames&&Boolean(app.results?.frames?.length)&&!['forces','modes','buckling'].includes(view);
    thickness.disabled=!enabled;
    const row=thickness.closest('.range-control');if(row)row.hidden=!enabled;
    row?.classList.toggle('is-frozen',!enabled);
  }
  const forceLines=view==='forces'&&Boolean(app.results?.frames?.length);
  for(const id of ['show-original','show-frames','show-supports','show-sap-only','show-resistance-only','show-axes','hide-ground']){
    const input=$(id);if(!input)continue;
    input.disabled=forceLines||(app.showSAPOnly&&['show-original','hide-ground'].includes(id));
    const row=input.closest('.checkrow');
    if(row)row.hidden=input.disabled;
    row?.classList.toggle('is-frozen',forceLines);
    if(row)row.title=forceLines?'La vista de esfuerzos muestra solo los ejes de las barras y los diagramas.':'';
  }
  for(const [control,ids] of Object.entries(VIEW_INPUTS)){
    const active=isControlActive(view,control)&&
      !(view==='deformation'&&['amplification','displaced'].includes(control)&&!app.caseName);
    for(const id of ids){
      const input=$(id);if(!input)continue;
      input.disabled=!active;
      const row=input.closest('.control,.range-control,.checkrow');
      if(!row)continue;
      row.hidden=!active;
      row.classList.toggle('is-frozen',!active);
      row.title=active?'':'No aplica a esta vista de resultados';
      // The undeformed ghost is drawn only with the calculation model.
      if(id==='undeformed-transparency'&&!app.showSAPOnly)row.hidden=true;
    }
  }
  // An IFC with its architectural context must not display analytical
  // arrows, even if the user's load preference remains enabled.
  const allowed=shouldRenderLoadArrows({showLoads:true,
    showSAPOnly:app.showSAPOnly,showStructureOnly:app.showStructureOnly});
  const loadInput=$('show-loads');
  const relevant=isControlActive(view,'loads');
  loadInput.disabled=!allowed||!relevant||(view==='deformation'&&app.pattern===null);
  const loadRow=loadInput.closest('.control,.range-control,.checkrow');
  if(loadRow){
    loadRow.hidden=!relevant||!allowed||(view==='deformation'&&app.pattern===null);
    loadRow.classList.toggle('is-frozen',!allowed||!relevant);
    loadRow.title=!allowed?
      'Las cargas se muestran únicamente al activar Solo estructura resistente o Solo modelo de cálculo.':
      relevant?'':'No aplica a esta vista de resultados';
  }
}
const demos={
  frame:{
    title:buildingTeaching.results.meta.name,
    geometry:demoGeometry,results:demoResults,button:'demo-btn',
    definition:buildingTeaching,levels:[0,3.2,6.4,9.6],
    filename:'EDIFICIO_3_PLANTAS_IMIS'
  },
  roof:{
    title:ROOF_DEMO.name,
    geometry:roofDemoGeometry,results:roofDemoResults,button:'roof-demo-btn',
    definition:industrialTeaching,levels:[0],filename:'NAVE_INDUSTRIAL_IMIS'
  }
};
function selectTeachingExperience(kind=null){
  for(const [key,cardId,buttonId] of [
    ['truss','teaching-choice-truss','truss-start'],
    ['bridge','teaching-choice-bridge','bridge-start'],
    ['buckling','teaching-choice-buckling',null]
  ]){
    const selected=kind===key;
    $(cardId).classList.toggle('is-selected',selected);
    if(buttonId)$(buttonId).setAttribute('aria-pressed',String(selected));
  }
  if(kind!=='buckling'){app.bucklingModelId=null;markOpenBucklingModel($('buckling-models'),null);}
}
function leaveTrussLesson(){
  if(frameViewerActive)leaveFrameCalculatorRoute();
  app.clearTeachingAnalysis?.();
  app.trussExperience?.deactivate();
  app.bridgeCompetition?.deactivate();
  $('stage').classList.remove('truss-mode','bridge-mode');
  $('truss-stage-status').hidden=true;
  $('bridge-stage-status').hidden=true;
  $('truss-controls').hidden=true;
  $('bridge-controls').hidden=true;
  selectTeachingExperience(null);
}
let activeDemo='frame';
function showDemo(kind='frame'){
  const selected=demos[kind];
  if(!selected)throw Error('Ejemplo de demostración desconocido.');
  leaveTrussLesson();
  demoActive=true;syntheticResults=true;sapGeometryActive=false;originalIFC=null;importedIFCName='';activeDemo=kind;
  $('alignment-status').textContent='Importa un IFC y un JSON para alinear.';
  // Start with legible combined views, without inheriting an empty SAP-only mode.
  app.showSAPOnly=false;app.showOriginal=true;app.showDeformed=false;
  app.showFrames=true;app.showSupports=true;app.showLoads=true;app.hideGround=false;app.showStructureOnly=false;
  for(const [id,checked] of [
    ['show-sap-only',false],['show-original',true],['show-displaced',false],
    ['show-frames',true],['show-supports',true],['show-resistance-only',false],['show-loads',true],['hide-ground',false]
  ])$(id).checked=checked;
  app.setResults(null); // Never interpolate the previous demo's result field.
  app.offset=[0,0,0];for(const c of ['x','y','z'])$('offset-'+c).value='0';
  app.amp=1;showAmplitude();
  app.setModel(selected.geometry());
  setModelLabel(selected.title);
  updateStats(app.parts.length);
  setResults(selected.results,'MATRIZ DE RIGIDEZ · DOCENTE (2D)');
  setSafeDeformationScale();
  for(const [name,config] of Object.entries(demos)){
    const button=$(config.button);
    button.classList.toggle('is-current',name===kind);
    button.setAttribute('aria-pressed',String(name===kind));
  }
  for(const button of document.querySelectorAll('.demo-btn[data-example]')){
    button.classList.remove('is-current');button.setAttribute('aria-pressed','false');
  }
  sapExample=null;
  app.xrControls.selected='—';
  app.xrControls.dirty=true;
  app.updateVisualization();
  status('MODELO DOCENTE');
}
function downloadLocalFile(content,name,mime){
  const objectURL=URL.createObjectURL(new Blob([content],{type:mime}));
  const anchor=document.createElement('a');anchor.href=objectURL;anchor.download=name;
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(objectURL),30000);
}
$('download-demo-ifc').addEventListener('click',()=>{
  if(sapExample){
    if(sapExample.ifcBlob)downloadLocalFile(sapExample.ifcBlob,sapExample.ifcName,'application/octet-stream');
    else if(sapExample.ifcUrl){
      // Stream the original asset through the browser's download manager;
      // do not import the large IFC merely to download it.
      const a=document.createElement('a');a.href=sapExample.ifcUrl;a.download=sapExample.ifcName;
      document.body.appendChild(a);a.click();a.remove();
      info('Descarga del IFC iniciada: '+sapExample.ifcName+'.');return;
    }else{info('Este ejemplo es un modelo de SAP2000: no tiene IFC.',true);return;}
    info('IFC descargado: '+sapExample.ifcName+'.');return;
  }
  if(!demoActive){info('Selecciona un modelo docente para descargar su IFC.',true);return;}
  const current=demos[activeDemo];
  try{
    const output=exportEducationalIFC({
      name:current.title,parts:current.definition.parts,levels:current.levels
    });
    downloadLocalFile(output.content,current.filename+'.ifc','application/octet-stream');
    info('IFC4 creado: '+output.stats.products+' elementos y '+
      output.stats.spaces+' espacios BIM.');
  }catch(err){console.error(err);info('Error al generar IFC: '+err.message,true);}
});
$('download-demo-json').addEventListener('click',()=>{
  if(sapExample){
    downloadLocalFile(sapExample.text,sapExample.id+'_XR.json','application/json');
    info('Resultados descargados: '+sapExample.title+'.');return;
  }
  if(!demoActive){info('Selecciona un modelo docente para descargar resultados.',true);return;}
  const current=demos[activeDemo];
  downloadLocalFile(JSON.stringify(current.results),
    current.filename+'_FEM.json','application/json');
  info('Resultados descargados: peso propio y viento.');
});
// Teaching examples computed in SAP2000 (public/ejemplos/<id>.json, exported with
// sap2000-miscelanea/tools/export_xr.py). Same loading path as "Cargar resultados";
// ?ejemplo=<id> opens one directly (QR codes).
// ifc: context model in the SAP2000 axes (rotation x90 only undoes web-ifc's Y-up
// output); its elements named like the SAP2000 frames are the analysed structure.
const SAP_EXAMPLES={bernabeu:{title:'Cubierta del Santiago Bernabéu (idealización docente)',button:'bernabeu-demo-btn',
  ifc:'Bernabeu_estadio.ifc'}};
let sapExample=null,sapExampleLoading=false;
async function openSapExample(id){
  const example=SAP_EXAMPLES[id];
  if(!example){info('No existe el ejemplo '+id+'.',true);return false;}
  if(sapExampleLoading)return false;
  sapExampleLoading=true;
  const button=$(example.button);button.disabled=true;
  const light=Boolean(example.ifc&&preferLightSapExample({
    userAgent:navigator.userAgent,platform:navigator.platform,maxTouchPoints:navigator.maxTouchPoints
  }));
  status(light?'CARGANDO MODELO DE CÁLCULO…':'CARGANDO EJEMPLO…');
  try{
    const {text,raw,context,contextError,ifcUrl}=await fetchSapExample(id,{
      fetcher:url=>fetch(url),light,
      readContext:example.ifc?blob=>readIFC(new File([blob],example.ifc),message=>status(message)):null
    });
    let ifcBlob=null;
    if(context){
      // Same path as "Cargar IFC" followed by "Cargar resultados", with explicit roles:
      // only the analysed bars are structure (and deform); the rest is context.
      ifcBlob=context.blob;
      const res=context.result;
      const frameIds=new Set((raw.frames??[]).map(f=>String(f.id)));
      const items=res.items.map(item=>{const bar=frameIds.has(String(item.name));
        return {...item,structural:bar,analysisIncluded:bar};});
      leaveTrussLesson();
      app.setResults(null);
      originalIFC=items.map(item=>({...item,geometry:item.geometry.clone()}));
      importedIFCName=example.ifc;ifcElementCount=res.elementCount;
      app.setModel(items);
      demoActive=false;sapGeometryActive=false;syntheticResults=false;
      app.showSAPOnly=false;app.showOriginal=true;app.showDeformed=false;app.showFrames=true;
      $('show-sap-only').checked=false;$('show-original').checked=true;
      $('show-displaced').checked=false;$('show-frames').checked=true;
    }else{
      demoActive=true; // No usable IFC: replace the old model with the SAP structure.
      if(contextError)console.warn('IFC del ejemplo no disponible:',contextError);
    }
    const analytical=Boolean(example.ifc&&!context);
    loadResultsJSON(raw,example.title,{analytical});
    for(const button of document.querySelectorAll('.demo-btn')){
      button.classList.remove('is-current');button.setAttribute('aria-pressed','false');
    }
    if(ifcBlob){setModelLabel('IFC del estadio + modelo de cálculo · '+example.title);updateStats(ifcElementCount);}
    else if(analytical){
      setModelLabel('Modelo de cálculo SAP2000 · '+example.title+' · vista ligera');
      info(light?'Vista ligera para móvil: resultados completos de SAP2000. El IFC se puede descargar.':
        'No se pudo importar el IFC. Se han cargado la estructura y los resultados de SAP2000.');
    }
    sapExample={id,title:example.title,text,ifcBlob,ifcUrl,ifcName:example.ifc};
    button.classList.add('is-current');button.setAttribute('aria-pressed','true');
    app.xrControls.selected='—';app.xrControls.dirty=true;
    status(analytical?'MODELO DOCENTE · VISTA LIGERA':'MODELO DOCENTE');
    return true;
  }catch(err){
    console.error(err);status('Error del ejemplo');info('No se pudo abrir el ejemplo: '+err.message,true);return false;
  }finally{sapExampleLoading=false;button.disabled=false;}
}
app.openSapExample=openSapExample;
for(const [id,example] of Object.entries(SAP_EXAMPLES))$(example.button).addEventListener('click',()=>openSapExample(id));
$('demo-btn').addEventListener('click',()=>showDemo('frame'));
$('roof-demo-btn').addEventListener('click',()=>showDemo('roof'));
$('ifc-input').addEventListener('change',async(e)=>{
  const file=e.target.files?.[0];if(!file)return;
  status('Leyendo IFC…');
  try{
    const res=await readIFC(file,(message)=>status(message));
    originalIFC=res.items.map(item=>({...item,geometry:item.geometry.clone()}));
    importedIFCName=file.name;
    ifcElementCount=res.elementCount;
    leaveTrussLesson();
    app.setModel(res.items);
    // Never accidentally apply synthetic example results to a real IFC.
    if(syntheticResults){app.setResults(null);$('sap-state').textContent='Resultados: carga un archivo JSON';$('num-nodes').textContent='—';$('num-frames').textContent='—';populateLoadChoices('deformation');app.sapVisuals.setView('deformation');$('analysis-view').value='deformation';applyViewControls('deformation');}
    demoActive=false;sapGeometryActive=false;
    if(!syntheticResults&&app.results?.frames?.length)alignIFC(app.results,false);
    for(const config of Object.values(demos)){
      $(config.button).classList.remove('is-current');
      $(config.button).setAttribute('aria-pressed','false');
    }
    setModelLabel(file.name);
    updateStats(res.elementCount);
    status('MODELO CARGADO');info(`${res.elementCount} elementos cargados. Puedes añadir un archivo de resultados para analizar la estructura.`);
  }catch(err){console.error(err);status('Error IFC');info(`Error importando IFC: ${err.message}`,true);}
  e.target.value='';
});
// Loads a results JSON (file input or a published teaching model) as the current model.
function loadResultsJSON(raw,name,{analytical=false}={}){
    const data=normalizeResults(raw);
    if(demoActive||sapGeometryActive||!app.parts.length){
      originalIFC=null;importedIFCName='';
      const geometry=makeSAPGeometry(data);
      if(!geometry.length)throw Error('El JSON no contiene barras ni placas válidas para visualizar.');
      leaveTrussLesson();
      app.setResults(null);
      app.setModel(geometry);
      demoActive=false;sapGeometryActive=true;
      app.showSAPOnly=analytical;app.showStructureOnly=false;app.showOriginal=true;app.showDeformed=false;app.showFrames=true;
      $('show-sap-only').checked=analytical;
      $('show-original').checked=true;$('show-displaced').checked=false;$('show-frames').checked=true;
      for(const button of document.querySelectorAll('.demo-btn')){
        button.classList.remove('is-current');
        button.setAttribute('aria-pressed','false');
      }
      sapExample=null;
      setModelLabel((data.areas.length?data.frames.length?'Modelo de barras y placas · ':'Modelo de placas · ':
        'Modelo de barras · ')+name);
      updateStats(0);
    }
    syntheticResults=false;
    if(originalIFC?.length)alignIFC(data,false);
    setResults(data,name);
    info('Resultados cargados: '+data.nodes.length+' nodos'+(data.areas.length?
      ', '+data.frames.length+' barras y '+data.areas.length+' placas.':' y '+data.frames.length+' barras.'));
    return data;
}
$('sap-input').addEventListener('change',async(e)=>{
  const f=e.target.files?.[0];if(!f)return;
  try{loadResultsJSON(JSON.parse(await f.text()),f.name);}
  catch(err){console.error(err);info(`No se pudo leer el archivo de resultados: ${err.message}`,true);}
  e.target.value='';
});
$('analysis-view').addEventListener('change',e=>{
  if(app.teachingAnalysis?.active){
    app.teachingAnalysis.selectView(e.target.value);
    return;
  }
  const kind=e.target.value;
  // The buckling view keeps the loads visible: it shows the reference loads.
  app.showDeformed=(kind==='deformation'&&Boolean(app.caseName))||kind==='modes'||kind==='buckling';
  app.showLoads=kind==='deformation'||kind==='buckling';
  if(kind==='modes'||kind==='buckling')populateModes(kind);
  else{
    populateLoadChoices(kind);
    if($('case-select').value!==app.loadSelection)app.setLoadSelection('',kind);
  }
  applyViewControls(kind);
  $('show-displaced').checked=app.showDeformed;
  $('show-loads').checked=app.showLoads;
  app.sapVisuals.setView(kind);
  $('legend').classList.toggle('force-legend',kind==='forces');
  $('force-values-controls').hidden=kind!=='forces';
  $('reaction-values-controls').hidden=kind!=='reactions';
  $('legend').classList.toggle('reaction-legend',kind==='reactions');
  paletteToggle.disabled=kind==='reactions';
  closePalettePicker();
  $('force-readout').hidden=true;
  app.nodeProbe?.hideXRHover();
  app.sapVisuals?.hideXRHover();
  app.bucklingTeaching?.onView();
});
$('force-scale').addEventListener('input',e=>{
  // Logarithmic slider: each step of 1 doubles the diagram height (x0.25 to x32).
  const factor=2**Number(e.target.value||0);
  $('force-scale-value').textContent='×'+(factor<1?factor.toFixed(2):factor>=10?Math.round(factor):
    Number(factor.toFixed(1))).toString().replace('.',',');
  app.sapVisuals.setForceScale(factor);
});
$('force-component').addEventListener('change',e=>{
  if(app.teachingAnalysis?.active){app.teachingAnalysis.selectComponent(e.target.value);return;}
  app.sapVisuals.setComponent(e.target.value);
});
$('toggle-force-values').addEventListener('click',()=>{
  if(app.teachingAnalysis?.active){
    app.teachingAnalysis.toggleAxialValues();
    return;
  }
  const enabled=!app.sapVisuals.showCharacteristics;
  app.sapVisuals.setCharacteristics(enabled);
  $('toggle-force-values').setAttribute('aria-pressed',String(enabled));
  $('toggle-force-values').textContent=enabled?
    'Ocultar valores característicos':'Mostrar valores característicos';
});
$('toggle-reaction-values').addEventListener('click',()=>{
  if(app.teachingAnalysis?.active){app.teachingAnalysis.toggleReactionValues();return;}
  const enabled=!app.reactionVisuals.showValues;
  app.reactionVisuals.setValues(enabled);
  $('toggle-reaction-values').setAttribute('aria-pressed',String(enabled));
  $('toggle-reaction-values').textContent=enabled?
    'Ocultar valores de reacciones':'Mostrar valores de reacciones';
});
$('mode-select').addEventListener('change',e=>{app.sapVisuals.setMode(e.target.value);app.bucklingTeaching?.render();});
$('modal-amplitude').addEventListener('input',e=>{
  app.sapVisuals.setAmplitude(e.target.value);
  $('modal-amplitude-value').textContent=Number(e.target.value).toFixed(2)+' m · visualización';
});
$('case-select').addEventListener('change',e=>{
  app.setLoadSelection(e.target.value);
  $('show-displaced').checked=app.showDeformed;
  setSafeDeformationScale();
  applyViewControls($('analysis-view').value);
});
$('ifc-transparency').addEventListener('input',e=>{
  const transparency=Number(e.target.value);
  app.setIFCOpacity(1-transparency/100);
  $('ifc-transparency-value').textContent=transparency+' %';
  if(app.xrControls)app.xrControls.dirty=true;
});
// The palette is controlled exclusively from the active result legend.
const paletteToggle=$('legend-palette-toggle');
const palettePicker=$('legend-palette-picker');
function closePalettePicker(){
  palettePicker.hidden=true;
  paletteToggle.setAttribute('aria-expanded','false');
}
paletteToggle.addEventListener('click',()=>{
  if(paletteToggle.disabled)return;
  const shouldOpen=palettePicker.hidden;
  palettePicker.hidden=!shouldOpen;
  paletteToggle.setAttribute('aria-expanded',String(shouldOpen));
});
$('result-palette').addEventListener('change',e=>{
  app.sapVisuals.setPalette(e.target.value);
  if(app.trussExperience?.active)app.trussExperience.setPalette(e.target.value);
  if(app.bridgeCompetition?.active)app.bridgeCompetition.setPalette(e.target.value);
  closePalettePicker();
});
document.addEventListener('pointerdown',e=>{
  if(!$('legend').contains(e.target))closePalettePicker();
});
$('ifc-opacity-scope').addEventListener('change',e=>{
  app.setIFCOpacityScope(e.target.value);
  if(app.xrControls)app.xrControls.dirty=true;
});
$('display-mode').addEventListener('change',e=>{
  const mode=e.target.value;
  if(mode==='analytical'&&!app.setSAPOnly(true)){syncDisplayMode();info('Carga resultados para mostrar el modelo de cálculo.',true);return;}
  if(mode!=='analytical')app.setSAPOnly(false);
  app.showStructureOnly=mode==='resistant';
  $('show-frames').checked=app.showFrames;
  app.updateVisualization();
  applyViewControls($('analysis-view').value);
});
$('show-resistance-only').addEventListener('change',e=>{
  app.showStructureOnly=e.target.checked;
  if(app.showStructureOnly)app.setSAPOnly(false);
  app.updateVisualization();
  applyViewControls($('analysis-view').value);
  if(!demoActive)info('El filtro solo tiene clasificación resistente completa en los ejemplos docentes.');
});
const showControls={ 'show-loads':'showLoads','show-displaced':'showDeformed','show-original':'showOriginal','show-frames':'showFrames','show-supports':'showSupports','show-axes':'showAxes' };
for(const [id,key]of Object.entries(showControls)){
  $(id).addEventListener('change',e=>{
    if(id==='show-displaced'&&e.target.checked&&app.sapVisuals.view==='deformation'&&!app.caseName){
      e.target.checked=false;info('Selecciona un caso de carga para ver la deformada.');return;
    }
    app[key]=e.target.checked;app.axes.visible=app.showAxes;
    if(id==='show-axes'){
      app.axes.visible=app.showAxes&&!app.showSAPOnly&&!app.forceLinesOnly;
      app.grid.visible=app.showAxes&&!app.isXR&&!app.showSAPOnly&&!app.forceLinesOnly;
      app.groundMarkers.visible=app.grid.visible;
      return;
    }
    app.updateVisualization();
    if(id==='show-frames')applyViewControls($('analysis-view').value);
  });
}
$('show-sap-only').addEventListener('change',e=>{
  if(!app.setSAPOnly(e.target.checked)){
    e.target.checked=app.showSAPOnly;
    info('Carga un modelo con barras y sus resultados para activar esta vista.',true);
    return;
  }
  if(app.showSAPOnly)app.showStructureOnly=false;
  $('show-frames').checked=app.showFrames;
  app.updateVisualization();
  applyViewControls($('analysis-view').value);
  info(app.showSAPOnly?'Solo estructura visible.':'Modelo BIM y resultados visibles.');
});
$('hide-ground').addEventListener('change',e=>app.setHideGround(e.target.checked));
$('undeformed-transparency').addEventListener('input',e=>{
  const pct=Math.max(0,Math.min(100,Number(e.target.value)||0));
  $('undeformed-transparency-value').textContent=pct+' %';
  app.setUndeformedTransparency(pct/100);
});
$('amp').addEventListener('input',e=>{
  if(app.teachingAnalysis?.active){
    app.teachingAnalysis.setAmplification(Number(e.target.value));
    return;
  }
  app.amp=clampAmplification(e.target.value,app.ampMax);
  showAmplitude();
  app.updateVisualization(app.showSAPOnly);
});
$('bar-thickness').addEventListener('input',e=>{
  app.setBarThickness(e.target.value);
  e.target.value=String(app.barThickness);
  $('bar-thickness-value').textContent='×'+app.barThickness.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2});
});
$('ifc-rotation').addEventListener('change',()=>{
  if(originalIFC?.length&&app.results?.frames?.length){
    const displaced=app.showDeformed,selection=app.loadSelection;
    alignIFC(app.results);if(selection)app.setLoadSelection(selection);
    app.showDeformed=displaced;$('show-displaced').checked=displaced;
    app.updateVisualization();
  }
});
$('fit-ifc').addEventListener('click',()=>{
  if(!originalIFC?.length||!app.results?.frames?.length){info('Carga primero un modelo IFC y su archivo de resultados.',true);return;}
  alignIFC(app.results);
});
$('apply-offset').addEventListener('click',()=>{
  const off=['x','y','z'].map(c=>Number($(`offset-${c}`).value));
  if(off.some(v=>!Number.isFinite(v))){info('Los offsets deben ser numéricos.',true);return;}
  app.setOffset(off);info('Alineación actualizada. Comprueba que las barras coincidan con la estructura.');
});

const forceReadout=$('force-readout');
const inspectionButton=$('toggle-result-inspection');
inspectionButton.addEventListener('click',()=>{
  app.showResultInspection=!app.showResultInspection;
  inspectionButton.setAttribute('aria-pressed',String(app.showResultInspection));
  inspectionButton.textContent=app.showResultInspection?
    'Desactivar consulta con el cursor':'Activar consulta con el cursor';
  if(app.showResultInspection)app.nodeProbe?.refresh();
  else{
    forceReadout.hidden=true;
    app.nodeProbe?.clear();
    app.sapVisuals?.hideXRHover();
    app.sapVisuals?.clearPinnedSection();
    app.teachingForceRenderer?.clearPinnedSection?.();
    app.teachingAnalysis?.hideXRHover();
  }
  if(app.xrControls)app.xrControls.dirty=true;
});
app.renderer.domElement.addEventListener('pointermove',event=>{
  if(app.vrSpectator?.watching)return;
  if(!app.isXR&&app.teachingAnalysis?.active&&
      ['forces','reactions'].includes($('analysis-view').value)){
    const rect=app.renderer.domElement.getBoundingClientRect();
    if(rect.width>0&&rect.height>0){
      app.mouse.set((event.clientX-rect.left)/rect.width*2-1,
        -(event.clientY-rect.top)/rect.height*2+1);
      app.pickRaycaster.setFromCamera(app.mouse,app.camera);
      const section=app.showResultInspection?app.teachingAnalysis.pickForce(app.pickRaycaster):null;
      const reaction=app.teachingAnalysis.pickReaction(app.pickRaycaster);
      app.teachingAnalysis.hoverForce(section);
      if(section||reaction){
        forceReadout.textContent=section?
          'Barra '+section.frameId+' · '+section.component+
            '\n'+section.value.toFixed(3)+' '+section.unit:
          'Nudo '+reaction.node+' · '+reaction.caseName+
            '\n'+reactionText(reaction.reaction);
        const stage=$('stage').getBoundingClientRect();
        forceReadout.style.left=Math.max(8,Math.min(stage.width-275,
          event.clientX-stage.left+14))+'px';
        forceReadout.style.top=Math.max(8,Math.min(stage.height-95,
          event.clientY-stage.top+16))+'px';
        forceReadout.hidden=false;
        return;
      }
      if($('analysis-view').value==='reactions'){
        forceReadout.hidden=true;return;
      }
    }
  }
  if(app.bridgeCompetition?.active){
    if(app.isXR){forceReadout.hidden=true;return;}
    const rect=app.renderer.domElement.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return;
    app.mouse.set((event.clientX-rect.left)/rect.width*2-1,
      -(event.clientY-rect.top)/rect.height*2+1);
    app.pickRaycaster.setFromCamera(app.mouse,app.camera);
    app.bridgeCompetition.updatePreviewRay(app.pickRaycaster);
    if(!app.showResultInspection){forceReadout.hidden=true;return;}
    const bridge=app.bridgeCompetition;
    const hit=bridge.addMode?
      bridge.pickDesignNode(app.pickRaycaster):
      bridge.pick(app.pickRaycaster);
    if(!hit){forceReadout.hidden=true;return;}
    const result=bridge.result;
    const data=result?.members?.find(m=>m.id===hit.id);
    forceReadout.textContent=hit.kind==='node'?
      'Nodo '+hit.id+' · Selecciona dos nodos para añadir un elemento':
      'Elemento '+hit.id+
       (data?'\nN '+data.axial_kN.toFixed(2)+' kN · uso '+(data.utilization*100).toFixed(1)+' %':'');
    const stage=$('stage').getBoundingClientRect();
    forceReadout.style.left=Math.max(8,Math.min(stage.width-260,event.clientX-stage.left+14))+'px';
    forceReadout.style.top=Math.max(8,Math.min(stage.height-80,event.clientY-stage.top+16))+'px';
    forceReadout.hidden=false;return;
  }
  if(app.trussExperience?.active){
    // During guided energetics, do not reveal the vertical or other nodal
    // displacements from the desktop tooltip before Castigliano is validated.
    if(guidedDesktopNodeQuery(app,$('analysis-view').value)){
      const rect=app.renderer.domElement.getBoundingClientRect();
      if(!app.xrControls.guidedNodeInspectionActive()||!rect.width||!rect.height){forceReadout.hidden=true;return;}
      app.mouse.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
      app.pickRaycaster.setFromCamera(app.mouse,app.camera);
      const probe=app.xrControls.getEnergyNodeProbe(),data=probe.pick(app.pickRaycaster);
      if(!data){probe.hideXRHover();forceReadout.hidden=true;return;}
      probe.showHover(data);
      if(probe.pinnedId===data.id&&app.practiceBrowserUI?.active){forceReadout.hidden=true;return;}
      forceReadout.textContent=probe.formatLabel(data);
      const stage=$('stage').getBoundingClientRect();
      forceReadout.style.left=Math.max(8,Math.min(stage.width-260,event.clientX-stage.left+15))+'px';
      forceReadout.style.top=Math.max(8,Math.min(stage.height-105,event.clientY-stage.top+15))+'px';
      forceReadout.hidden=false;return;
    }
    if(app.isXR||!app.showResultInspection||(app.trussExperience.previewOnly&&!app.xrControls.guidedNodeInspectionActive())){forceReadout.hidden=true;return;}
    const rect=app.renderer.domElement.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return;
    app.mouse.set((event.clientX-rect.left)/rect.width*2-1,
      -(event.clientY-rect.top)/rect.height*2+1);
    app.pickRaycaster.setFromCamera(app.mouse,app.camera);
    const hit=app.trussExperience.pick(app.pickRaycaster);
    if(!hit){forceReadout.hidden=true;return;}
    const result=app.trussExperience.result;
    const entry=hit.kind==='node'?
      result.displacements.find(d=>d.nodeId===hit.id):
      result.bars.find(b=>b.id===hit.id);
    forceReadout.textContent=hit.kind==='node'?
      'Nodo '+hit.id+' · Ux '+(entry.ux_m*1000).toFixed(3)+' mm'+
      '\nUz '+(entry.uz_m*1000).toFixed(3)+' mm'+(app.trussExperience.energeticsVisual?'':' · |u| '+(entry.magnitude_m*1000).toFixed(3)+' mm'):
      'Barra '+hit.id+' · N '+entry.axial_kN.toFixed(3)+' kN'+
      '\nσ '+entry.stress_MPa.toFixed(3)+' MPa · ε '+entry.strain.toExponential(3);
    const stage=$('stage').getBoundingClientRect();
    forceReadout.style.left=Math.max(8,Math.min(stage.width-260,event.clientX-stage.left+15))+'px';
    forceReadout.style.top=Math.max(8,Math.min(stage.height-105,event.clientY-stage.top+15))+'px';
    forceReadout.hidden=false;
    return;
  }
  const view=app.sapVisuals.view;
  if(!app.showResultInspection&&['forces','deformation'].includes(view)){
    forceReadout.hidden=true;return;
  }
  if(app.isXR||(view!=='forces'&&view!=='reactions'&&view!=='deformation')){
    forceReadout.hidden=true;app.nodeProbe?.hideXRHover();
    app.sapVisuals?.setHoverSection(null);return;
  }
  const rect=app.renderer.domElement.getBoundingClientRect();
  if(rect.width<1||rect.height<1)return;
  app.mouse.set((event.clientX-rect.left)/rect.width*2-1,
    -(event.clientY-rect.top)/rect.height*2+1);
  app.pickRaycaster.setFromCamera(app.mouse,app.camera);
  if(view==='deformation'){
    const picked=app.nodeProbe?.pick(app.pickRaycaster);
    if(!picked){
      app.nodeProbe?.showHover(null);
      forceReadout.hidden=true;return;
    }
    app.nodeProbe.showHover(picked);
    forceReadout.textContent=displacementLabel(picked,picked.caseName);
  }else if(view==='reactions'){
    const reaction=app.reactionVisuals.pick(app.pickRaycaster);
    if(!reaction){forceReadout.hidden=true;return;}
    forceReadout.textContent='Nudo '+reaction.node+' · '+reaction.caseName+
      '\n'+reactionText(reaction.reaction);
  }else{
    const measured=app.sapVisuals.pickForce(app.pickRaycaster);
    if(!measured){
      app.sapVisuals.setHoverSection(null);forceReadout.hidden=true;return;
    }
    app.sapVisuals.setHoverSection(measured);
    const sign=measured.value>0?'+':'';
    forceReadout.textContent='Barra '+measured.frameId+' · '+measured.component+
      '\n'+sign+measured.value.toFixed(3)+' '+measured.unit+
      '\nSección: '+measured.station.toFixed(3)+' m · '+measured.caseName;
  }
  const stage=$('stage').getBoundingClientRect();
  forceReadout.style.left=Math.max(10,Math.min(stage.width-280,event.clientX-stage.left+20))+'px';
  forceReadout.style.top=Math.max(10,Math.min(stage.height-100,event.clientY-stage.top+16))+'px';
  forceReadout.hidden=false;
});
app.renderer.domElement.addEventListener('pointerleave',()=>{
  app.teachingAnalysis?.hoverForce(null);
  app.teachingAnalysis?.hideXRHover();
  forceReadout.hidden=true;
  app.sapVisuals?.setHoverSection(null);
  app.nodeProbe?.hideXRHover();
  app.xrControls?.energyNodeProbe?.hideXRHover();
});
app.renderer.domElement.addEventListener('pointerup',event=>{
  if(app.vrSpectator?.watching)return;
  if(app.isXR||!app.pickStart||
    Math.hypot(app.pickStart.x-event.clientX,app.pickStart.y-event.clientY)>4)return;
  const rect=app.renderer.domElement.getBoundingClientRect();
  app.mouse.set((event.clientX-rect.left)/rect.width*2-1,
    -(event.clientY-rect.top)/rect.height*2+1);
  app.pickRaycaster.setFromCamera(app.mouse,app.camera);
  if(app.showResultInspection&&app.teachingAnalysis?.active&&$('analysis-view').value==='forces'){
    const section=app.teachingAnalysis.pickForce(app.pickRaycaster);
    if(section){app.teachingAnalysis.pinForce(section);return;}
  }
  if(app.trussExperience?.active){
    if(app.xrControls.guidedNodeInspectionActive()){
      const probe=app.xrControls.getEnergyNodeProbe(),data=probe.pick(app.pickRaycaster);
      if(data){app.xrControls.pinPracticeDisplacement(data.id);forceReadout.hidden=true;app.practiceBrowserUI?.refresh(true);}
      return;
    }
    const hit=app.trussExperience.pick(app.pickRaycaster);
    if(hit){
      if(hit.kind==='node'&&app.xrControls.selectPracticeNode(hit.id)){app.practiceBrowserUI?.refresh(true);return;}
      if(app.trussExperience.energeticsVisual?.guided&&app.trussExperience.previewOnly)return;
      if(hit.kind==='bar')app.trussExperience.selectBar(hit.id);
      else app.trussExperience.selectNode(hit.id);
    }
    return;
  }
  if(app.bridgeCompetition?.active){
    const bridge=app.bridgeCompetition;
    // In bar-placement mode, only endpoints on the design grid count.
    // In inspection mode keep the old selectable rods and node probes.
    const hit=bridge.addMode?
      bridge.pickDesignNode(app.pickRaycaster):
      bridge.pick(app.pickRaycaster);
    if(hit){
      try{
        if(hit.kind==='node')bridge.chooseNode(hit.id);
        else bridge.chooseMember(hit.id);
      }catch(error){info(error.message,true);}
    }
    return;
  }
  if(!app.showResultInspection)return;
  if(app.sapVisuals.view==='forces'){
    const section=app.sapVisuals.pickForce(app.pickRaycaster);
    if(section)app.sapVisuals.pinSection(section);
  }else if(app.sapVisuals.view==='deformation'){
    const node=app.nodeProbe.pick(app.pickRaycaster);
    if(node)app.nodeProbe.pin(node);
  }
});
$('reset-view').addEventListener('click',()=>app.recenterCamera());
app.onSelection=(name)=>info(`Elemento seleccionado: ${name}`);
async function setWebcam(enable){
  const el=$('webcam');
  if(!enable){if(webcamStream){webcamStream.getTracks().forEach(track=>track.stop());webcamStream=null;}
    el.srcObject=null;$('stage').classList.remove('cam-active');$('btn-cam').classList.remove('active');$('btn-3d').classList.add('active');app.webcamActive=false;app.webSun?.update();return;}
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('La cámara necesita localhost o HTTPS.');
    webcamStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user'}});
    el.srcObject=webcamStream;await el.play();
    $('stage').classList.add('cam-active');$('btn-cam').classList.add('active');$('btn-3d').classList.remove('active');app.webcamActive=true;app.webSun?.update();
    info('Cámara activada. La vista 3D se superpone a la imagen sin seguimiento espacial.');
  }catch(err){await setWebcam(false);info(`No se pudo activar la cámara: ${err.message}`,true);}
}
$('btn-cam').addEventListener('click',()=>setWebcam(!webcamStream));
$('btn-3d').addEventListener('click',()=>setWebcam(false));
// WebXR requires a real click to enter an immersive session. Switching mode
// while a different session is active asks the user to leave that session first.
async function startQuestXR(mode){
  const name=mode==='vr'?'VR':'RM';
  try{
    if(webcamStream)await setWebcam(false);
    if(app.xrSession&&app.xrMode!==mode){
      info('Sal del modo inmersivo actual antes de entrar en '+name+'.');
      return;
    }
    await app.enterXR({mode});
    if(app.xrMode===mode){
      $('btn-xr').textContent=mode==='ar'?'◎ Salir de RM':'◉ Quest 3 RM';
      $('btn-vr').textContent=mode==='vr'?'◎ Salir de VR':'◉ Quest 3 VR';
    }
  }catch(err){info('WebXR '+name+': '+err.message,true);}
}
$('btn-xr').addEventListener('click',()=>startQuestXR('ar'));
$('btn-vr').addEventListener('click',()=>startQuestXR('vr'));

app.onXREnd=()=>{
  $('btn-xr').textContent='◉ Quest 3 RM';
  $('btn-vr').textContent='◉ Quest 3 VR';
  $('btn-mobile-ar').textContent='AR móvil';
};
$('mobile-ar-overlay').addEventListener('beforexrselect',e=>e.preventDefault());
$('mobile-ar-place').addEventListener('click',()=>{
  if(app.mobileARState)app.mobileARState.placeRequested=true;
});
$('mobile-ar-redetect').addEventListener('click',()=>app.resetMobilePlacement());
$('mobile-ar-bridge-scan').addEventListener('click',()=>{
  const state=app.mobileARState;
  if(state?.bridgeGuide)app.captureMobileBridgePoint();
  else if(state?.bridgeScan)app.startMobileBridgeScan({guided:true});
  else app.startMobileBridgeScan();
});
function adjustMobileSize(delta){
  app.targetMeters=Math.max(.12,Math.min(5,Math.round((app.targetMeters+delta)*100)/100));
  app.updateScale();if(!app.isXR)app.recenterCamera();
}
$('mobile-ar-smaller').addEventListener('click',()=>adjustMobileSize(-.2));
$('mobile-ar-larger').addEventListener('click',()=>adjustMobileSize(.2));
$('mobile-ar-amp').addEventListener('input',e=>{
  $('amp').value=e.target.value;
  $('amp').dispatchEvent(new Event('input'));
  $('mobile-ar-amp-value').textContent=formatAmplification(app.amp);
});
$('mobile-ar-sap-only').addEventListener('click',()=>{
  $('show-sap-only').checked=!app.showSAPOnly;
  $('show-sap-only').dispatchEvent(new Event('change'));
  $('mobile-ar-sap-only').textContent='Solo estructura: '+(app.showSAPOnly?'SÍ':'NO');
});
$('mobile-ar-exit').addEventListener('click',()=>app.xrSession?.end());
$('mobile-ios-close').addEventListener('click',()=>{$('mobile-ios-actions').hidden=true;});
function isIOSDevice(){
  return /iPhone|iPad|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}
let iosBlobURL=null,iosWorking=false;
async function prepareQuickLook(){
  if(iosWorking)return;
  iosWorking=true;
  const panel=$('mobile-ios-actions'),status=$('mobile-ios-status'),anchor=$('mobile-ios-open');
  panel.hidden=false;anchor.hidden=true;
  status.textContent='Preparando el modelo 3D para AR Quick Look…';
  try{
    const {exportStructuralUSDZ}=await import('./mobile-usdz.js');
    const blob=await exportStructuralUSDZ(app);
    if(iosBlobURL)URL.revokeObjectURL(iosBlobURL);
    iosBlobURL=URL.createObjectURL(blob);
    anchor.href=iosBlobURL;anchor.hidden=false;
    status.textContent='Modelo preparado. Pulsa «Abrir en AR Quick Look».';
  }catch(e){status.textContent='No se pudo preparar AR: '+e.message;}
  finally{iosWorking=false;}
}
$('btn-mobile-ar').addEventListener('click',async()=>{
  if(isIOSDevice())return prepareQuickLook();
  try{
    if(!navigator.xr||!await navigator.xr.isSessionSupported('immersive-ar'))
      throw Error('Este móvil no admite WebXR AR. En Android utiliza Chrome y Servicios de Google Play para RA.');
    $('mobile-ar-amp').value=String(app.amp);
    $('mobile-ar-amp-value').textContent=formatAmplification(app.amp);
    $('mobile-ar-sap-only').textContent='Solo estructura: '+(app.showSAPOnly?'SÍ':'NO');
    if(app.xrSession)await app.xrSession.end();
    await app.enterXR({mobile:true});
    mobileBridgeEditor?.refresh();
    $('btn-mobile-ar').textContent='Salir de AR';
  }catch(e){info('AR móvil: '+e.message,true);}
});

setupTrussLesson(app,{
  selectWorkspace:name=>workspace.selectTab(name),
  clearPrevious:()=>{
    leaveTrussLesson();
    demoActive=false;syntheticResults=true;sapGeometryActive=false;
    originalIFC=null;importedIFCName='';
    for(const conf of Object.values(demos)){
      $(conf.button).classList.remove('is-current');
      $(conf.button).setAttribute('aria-pressed','false');
    }
  },
  modelLabel:setModelLabel,status
});

let mobileBridgeEditor=null;
setupBridgeCompetition(app,{
  selectWorkspace:name=>workspace.selectTab(name),
  clearPrevious:()=>{
    leaveTrussLesson();
    demoActive=false;syntheticResults=true;sapGeometryActive=false;
    originalIFC=null;importedIFCName='';
    for(const conf of Object.values(demos)){
      $(conf.button).classList.remove('is-current');
      $(conf.button).setAttribute('aria-pressed','false');
    }
  },
  modelLabel:setModelLabel,status
});
mobileBridgeEditor=setupMobileBridgeEditor(app);

// Clicking either card selects one teaching experience; switching deactivates
// the other via its existing clearPrevious callback.
for(const [name,buttonId,cardId] of [
  ['truss','truss-start','teaching-choice-truss'],
  ['bridge','bridge-start','teaching-choice-bridge']
]){
  $(buttonId).addEventListener('click',()=>selectTeachingExperience(name));
  $(cardId).addEventListener('click',event=>{
    if(event.target.closest('button'))return;
    $(buttonId).click();
  });
}

(async()=>{
  const [mrOK,vrOK]=await Promise.all([
    app.webXRSupported('ar'),app.webXRSupported('vr')
  ]);
  $('xr-status').textContent=mrOK&&vrOK?
    'Quest · Realidad mixta y virtual disponibles':
    vrOK?'Realidad virtual disponible':
    mrOK?'Realidad mixta disponible':
    isIOSDevice()?'iPhone: usa «AR móvil» (Quick Look)':
    'Para usar realidad virtual o mixta, abre la aplicación en Quest Browser';
})();
showDemo('frame');
{const linked=new URLSearchParams(location.search).get('ejemplo');if(linked)openSapExample(linked);}
setupVRSpectator(app);
setupBucklingExperience();
function leaveFrameCalculatorRoute(){
  frameViewerActive=false;
  $('frame-calculator-back').hidden=true;
  const url=new URL(location.href);
  if(url.searchParams.has('calculador3d')){
    url.searchParams.delete('calculador3d');
    history.replaceState(history.state,'',url);
  }
}
{
  const params=new URLSearchParams(location.search);
  // A stale calculator query must not override explicit resource links.
  if(params.has('calculador3d')){
    if(params.has('practica')||params.has('ejemplo')||params.has('pandeo'))leaveFrameCalculatorRoute();
    else openFrameCalculatorViewer();
  }
}
async function openFrameCalculatorViewer(){
  const back=$('frame-calculator-back');
  back.onclick=()=>{location.href='./calculador/?volver=1';};
  try{
    const url=new URL('./calculador/viewer-bridge.mjs',location.href).href;
    const {frameViewerResults,readFrameViewerTransfer,CASE}=await import(/* @vite-ignore */ url);
    // Session storage is tab-scoped; a bookmarked or shared 3D link may
    // have no model. Keep the standard viewer instead of showing an error.
    let saved=null;
    try{saved=readFrameViewerTransfer(sessionStorage);}catch{}
    if(!saved){leaveFrameCalculatorRoute();return;}
    const {model,view}=saved;
    const raw=frameViewerResults(model);
    status('ABRIENDO ESTRUCTURA PLANA');
    loadResultsJSON(raw,'Calculador · estructura plana');
    $('display-mode').value='analytical';$('display-mode').dispatchEvent(new Event('change'));
    $('case-select').value=CASE;$('case-select').dispatchEvent(new Event('change'));
    // Start with the actual curved displacement field and applied loads.
    // The usual Analysis panel selects reactions and N/V/M independently.
    $('force-component').value={N:'P',V:'V2',M:'M3'}[view]??'M3';
    $('force-component').dispatchEvent(new Event('change'));
    workspace.selectTab('analysis');
    frameViewerActive=true;back.hidden=false;
    status('ESTRUCTURA PLANA CARGADA');
    info('Modelo 2D en el plano XZ del visor 3D. X del editor = X, Y del editor = Z. Selecciona esfuerzos, reacciones o deformada. Usa Volver al calculador para editar.');
  }catch(err){console.warn('No se pudo restaurar el modelo del calculador:',err);leaveFrameCalculatorRoute();showDemo('frame');info('No se pudo recuperar el modelo anterior. Puedes abrir el calculador o continuar desde la pantalla principal.');}
}
if(new URLSearchParams(location.search).get('practica')==='energeticos'){
  workspace.selectTab('teaching');app.practiceBrowserUI.open();
}

// Buckling teaching models published in public/pandeo/ (buckling-catalog.mjs):
// ?pandeo=A1 (one link, and one QR, per model), the "Recursos docentes" card and
// the Quest menu all open them with app.openBucklingModel(id).
async function openBucklingModel(id,{fromCard=false}={}){
  if(!BUCKLING_ID.test(String(id))){info('Modelo de pandeo no válido.',true);return false;}
  status('CARGANDO MODELO '+id);
  try{
    const response=await fetch('pandeo/'+encodeURIComponent(id)+'.json');
    // The dev server answers a missing file with index.html, GitHub Pages with 404.
    if(response.status===404||!/json/.test(response.headers.get('content-type')||''))
      throw Error('no existe el modelo '+id);
    if(!response.ok)throw Error('HTTP '+response.status);
    const raw=await response.json();
    $('ptv-castigliano-root').hidden=true;$('teaching-picker').hidden=false;
    const data=loadResultsJSON(raw,raw.teaching?.title||id);
    if(data.bucklingModes.length){
      $('analysis-view').value='buckling';
      $('analysis-view').dispatchEvent(new Event('change'));
    }
    selectTeachingExperience('buckling');
    app.bucklingModelId=id;
    markOpenBucklingModel($('buckling-models'),id);
    // The teaching panel (tensiones, preguntas) lives in the Análisis tab.
    if(fromCard)workspace.selectTab('analysis');
    status('MODELO '+id+' CARGADO');
    return true;
  }catch(err){console.error(err);status('Error');info(`No se pudo abrir el modelo de pandeo ${id}: ${err.message}`,true);return false;}
}
async function setupBucklingExperience(){
  app.openBucklingModel=openBucklingModel;
  const linked=new URLSearchParams(location.search).get('pandeo');
  if(linked)openBucklingModel(linked);
  try{
    app.bucklingCatalog=await fetchBucklingCatalog();
    renderBucklingCatalog($('buckling-models'),app.bucklingCatalog,id=>openBucklingModel(id,{fromCard:true}));
    if(linked)markOpenBucklingModel($('buckling-models'),linked);
  }catch(err){
    console.error(err);
    $('buckling-models').textContent='No se pudo cargar la lista de modelos de pandeo.';
  }
  app.xrControls.dirty=true;
}

