import {buildPracticePDF} from './academic-practice-report.js';
export {buildPracticePDF};
import * as THREE from 'three';
import {groupValidationError} from './footbridge-energetics.mjs';
import {ENERGETICS_SMALL} from './energetics-practice.mjs';
import {solvedStateImage} from './practice-state-figure.mjs';
import {smallPracticeCSV,smallTablesReady,sendPracticeAttachments,sendPracticeTestMail} from './practice-mail.mjs';
import {fitMailPDF,markMailSent,mailAlreadySent,registeredMail,practiceDownloadAccess,practiceReportControls} from './practice-mail-flow.mjs';
const $=id=>document.getElementById(id);
export function newPracticeRecord(names,email,teacher=false,group=''){return {group,names:names.map(n=>n.trim()).filter(Boolean),email:email.trim(),started:new Date().toISOString(),teacher,part1:{},evidence:[],deformedViews:{}};}
export function recordPart1(record,g){
 if(!record||!g)return;
 record.part1={stage:g.stage,realLoads:structuredClone(g.realLoads),realAxials:{...g.realAxials},virtualAxials:{...g.virtualAxials},virtualSign:g.virtualSign??1,castAxials:{...g.castAxials},displacements:{...g.displacements},parameter:g.parameter?{...g.parameter}:null};
}
// Use the current solved analytical state for a print-friendly elevation.
// Native XR panel canvases are retained separately as actual UI evidence.
function modelCapture(app){
 const lesson=app.trussExperience;if(!lesson?.active||!lesson.result)return null;
 try{return solvedStateImage(lesson.model,lesson.result,lesson.loads,{
   amplification:lesson.deformationAmplification??0,
   parameter:lesson.energeticsVisual?.guidedParameter??null,
   showAxials:!!lesson.energeticsVisual?.guidedDiagram
 });}catch{return null;}
}
// Render a single eye's virtual view into a separate target. The compositor's
// real-world passthrough layer is not available in standard WebXR.
export function captureStudentView(app){
 const renderer=app.renderer;
 if(!renderer?.isWebGLRenderer||!app.scene||!app.camera)return null;
 const source=renderer.xr.isPresenting?renderer.xr.getCamera().cameras?.[0]:app.camera;
 if(!source)return null;
 const camera=new THREE.PerspectiveCamera();
 camera.matrixAutoUpdate=false;camera.matrix.copy(source.matrixWorld);camera.matrixWorld.copy(source.matrixWorld);
 camera.matrixWorldInverse.copy(source.matrixWorldInverse);camera.projectionMatrix.copy(source.projectionMatrix);
 camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);camera.layers.mask=source.layers.mask;
 const W=1000,H=1000;
 const target=new THREE.WebGLRenderTarget(W,H,{depthBuffer:true});
 target.texture.colorSpace=renderer.outputColorSpace;
 const oldTarget=renderer.getRenderTarget(),oldFace=renderer.getActiveCubeFace(),oldMip=renderer.getActiveMipmapLevel(),oldXR=renderer.xr.enabled;
 const oldViewport=renderer.getViewport(new THREE.Vector4()),oldScissor=renderer.getScissor(new THREE.Vector4()),oldTest=renderer.getScissorTest();
 const oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear;
 try{
  renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.setViewport(0,0,W,H);renderer.setScissorTest(false);
  renderer.setClearColor(0x102b39,1);renderer.autoClear=true;
  renderer.render(app.scene,camera);
  const raw=new Uint8Array(W*H*4);renderer.readRenderTargetPixels(target,0,0,W,H,raw);
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(W,H);
  for(let y=0;y<H;y++)im.data.set(raw.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4);
  ctx.putImageData(im,0,0);return canvas.toDataURL('image/jpeg',.83);
 }catch{return null;}finally{
  renderer.setRenderTarget(oldTarget,oldFace,oldMip);renderer.setViewport(oldViewport);renderer.setScissor(oldScissor);renderer.setScissorTest(oldTest);
  renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;renderer.xr.enabled=oldXR;target.dispose();
 }
}
// Render the same menu drawing routine at twice its native resolution on
// temporary canvases. No change to live XR texture size or controller hit areas.
export function captureReportPanels(menu){
 const native=()=>({panel:menu.canvas?.toDataURL('image/png')??null,
   controls:menu.practicePanel?.visible?menu.practiceCanvas?.toDataURL('image/png')??null:null});
 if(!menu.ctx||!menu.canvas?.width||typeof document==='undefined')return native();
 const live={ctx:menu.ctx,practiceCtx:menu.practiceCtx,hits:menu.hits,practiceHits:menu.practiceHits,dirty:menu.dirty};
 try{
  const make=source=>{
   const canvas=document.createElement('canvas');canvas.width=2*source.width;canvas.height=2*source.height;
   const ctx=canvas.getContext('2d');ctx.scale(2,2);return {canvas,ctx};
  };
  const main=make(menu.canvas),other=menu.practiceCanvas?make(menu.practiceCanvas):null;
  menu.ctx=main.ctx;if(other)menu.practiceCtx=other.ctx;
  menu.repaint();
  return {panel:main.canvas.toDataURL('image/png'),
    controls:other&&menu.practicePanel?.visible?other.canvas.toDataURL('image/png'):null};
 }catch{return native();}
 finally{Object.assign(menu,live);}
}
// Retain the actual validated stages and a separate deformation snapshot.
export function capturePracticeEvidence(menu,label){
 const record=menu.practiceRecord;if(!record)return;
 const part=label.startsWith('I · ')?'I':label.startsWith('II · ')?'II':null;
 const stage=label.split(' · ').at(-1);
 const allowed=part==='I'?['loads','realAxials','virtualLoad','virtualAxials','castLoad','castAxials','displacement']:['real','virtual','parameter','answerZ','answerX'];
 if(!part||!allowed.includes(stage))return;
 // Use the same keys for normal validation and teacher validation.
 const method=part==='I'?menu.energyGuide?.objective?.method:null;
 const key=part+' · '+(method?method+' · ':'')+stage;
 const deformed=part==='I'?stage==='displacement'&&menu.energyGuide?.canDeform:stage==='answerX'&&menu.largePractice?.done;
 try{
  menu.repaint();
  const entry={label:key,part,stage,method,model:modelCapture(menu.app),amplification:menu.app.trussExperience?.deformationAmplification};
  // The academic PDF is generated from structural data, not menu images.
  // Avoid allocating high-resolution copies of the live Quest panels.
  const evidence=record.evidence??=[];
  const old=evidence.findIndex(v=>v.label===key);
  if(old>=0)evidence[old]=entry;else if(evidence.length<20)evidence.push(entry);
  if(deformed)(record.deformedViews??={})[part]=entry;
  // Keep only deliberate, legible captures; avoid expensive XR framebuffer
  // readbacks and the unrelated headset viewing direction in the report.
 }catch{record.captureError=true;}
}
const csvBlob=s=>s?new Blob([s],{type:'text/csv;charset=utf-8'}):null;
export async function sendEnergeticsMail(record,large,{code,kind='report'}={}){
 if(!record?.email||record.email.endsWith('.invalid'))throw Error('No hay correo registrado.');
 const files={};
 if(kind==='small'){const ptvOnly=!record.part1?.parameter;if(!smallTablesReady(ENERGETICS_SMALL,record,{ptvOnly}))throw Error('Completa los axiles del método antes de enviar.');files.small=csvBlob(smallPracticeCSV(ENERGETICS_SMALL,record,{ptvOnly}));}
 else if(kind==='tables'){if(!practiceDownloadAccess(record,large).tables)throw Error('Completa los estados real, virtual y paramétrico antes de enviar.');files.axials=csvBlob(large.csv());}
 else {
  if(!practiceDownloadAccess(record,large).final||!smallTablesReady(ENERGETICS_SMALL,record))throw Error('Completa las dos partes de la práctica para enviar el guion final.');
  files.axials=csvBlob(large.axialCSV());files.nodes=csvBlob(large.nodalCSV());
  const other=Object.values(files).reduce((n,b)=>n+(b?.size??0),0);
  files.pdf=await fitMailPDF(options=>buildPracticePDF(record,large,options),other);
 }
 return sendPracticeAttachments({email:record.email,code,files});
}
export function setupEnergeticsReport(app){
 const form=$('energy-registration'),dialog=$('energy-registration-dialog'),error=$('energy-register-error');
 const testButton=$('energy-register-mail-test'),testStatus=$('energy-register-test-status'),registrationCode=$('energy-register-code'),registrationEmail=$('energy-group-email');
 let testBusy=false,verifiedEmail='',verifiedCode='';
 app.requestPracticeGroup=callback=>{app.onPracticeRegistration=callback;error.textContent='';form.reset();verifiedEmail='';verifiedCode='';testStatus.textContent='';updateRegistrationMail();dialog.showModal();};
 const updateRegistrationMail=()=>{const hasEmail=Boolean(registrationEmail.value.trim());testButton.disabled=!hasEmail;registrationCode.disabled=!hasEmail;};
 registrationEmail.addEventListener('input',()=>{verifiedEmail='';verifiedCode='';testStatus.textContent='';updateRegistrationMail();});
 testButton.addEventListener('click',async()=>{
  if(testBusy)return;
  const email=registrationEmail.value.trim(),code=registrationCode.value.trim();
  if(!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email)){testStatus.textContent='Introduce una dirección @gmail.com válida.';return;}
  if(!code){testStatus.textContent='Introduce el código de clase.';return;}
  testBusy=true;verifiedEmail='';verifiedCode='';
  const controls=[...form.querySelectorAll('input,select,button')];controls.forEach(b=>b.disabled=true);
  testStatus.textContent='Enviando correo de prueba…';
  try{await sendPracticeTestMail({email,code});verifiedEmail=email;verifiedCode=code;registrationCode.value='';testStatus.textContent='Envío aceptado. Comprueba Gmail y el correo no deseado antes de comenzar.';}
  catch(e){testStatus.textContent='Error en el envío: '+e.message;if(e.status===401)registrationCode.value='';}
  finally{testBusy=false;controls.forEach(b=>b.disabled=false);updateRegistrationMail();}
 });
 dialog.addEventListener('cancel',e=>{if(testBusy)e.preventDefault();});
 form.addEventListener('submit',e=>{e.preventDefault();if(testBusy)return;const names=[...form.querySelectorAll('[data-member]')].map(i=>i.value),email=registrationEmail.value,group=$('energy-course-group').value;const validation=groupValidationError(names,email,group);if(validation){error.textContent=validation;return;}const code=verifiedEmail===email.trim()?verifiedCode:'';const started=app.onPracticeRegistration?.(names,email,group,code);if(started===false){error.textContent=app.xrControls.groupError||'No se pudo iniciar la práctica. Vuelve a intentarlo.';return;}verifiedEmail='';verifiedCode='';registrationCode.value='';dialog.close();});
 $('energy-register-cancel').addEventListener('click',()=>{if(!testBusy){verifiedEmail='';verifiedCode='';registrationCode.value='';dialog.close();}});
 $('energy-register-skip').addEventListener('click',()=>{if(!testBusy){const started=app.onPracticeRegistration?.([], '');if(started===false){error.textContent=app.xrControls.groupError||'No se pudo iniciar la práctica. Vuelve a intentarlo.';return;}verifiedEmail='';verifiedCode='';registrationCode.value='';dialog.close();}});
 const report=$('energy-report-dialog'),status=$('energy-report-status');let pdf=null,csv=null,nodes=null,current=null,renderedLarge=null,renderedStage='',generation=0;
 const access=()=>practiceDownloadAccess(app.xrControls.practiceRecord,app.xrControls.largePractice);
 const fresh=()=>current===app.xrControls.practiceRecord&&renderedLarge===app.xrControls.largePractice&&renderedStage===renderedLarge?.stage;
 const csvName=()=>renderedStage==='complete'?'Axiles_Celosía.csv':'Celosia_Calculo_PTV_Castigliano.csv';
 const availableFiles=()=>fresh()?[...(access().final&&pdf?[new File([pdf],'StrucVerse_guion.pdf',{type:'application/pdf'})]:[]),...(access().tables&&csv?[new File([csv],csvName(),{type:'text/csv'})]:[]),...(access().final&&nodes?[new File([nodes],'Desplazamientos_Celosía.csv',{type:'text/csv'})]:[])]:[];
 const download=(blob,name)=>{const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);};
 const render=async()=>{
  const token=++generation;
  current=app.xrControls.practiceRecord;const large=app.xrControls.largePractice;
  renderedLarge=large;renderedStage=large?.stage??'';
  const allowed=access(),controls=practiceReportControls(current,large,{teacher:Boolean(app.teacherMode?.enabled)});
  pdf=null;csv=null;nodes=null;
  const visibility={'energy-pdf-download':controls.pdf,'energy-csv-download':controls.csv,'energy-nodes-download':controls.nodes,
   'energy-share':false,'energy-mail':controls.mailReport,'energy-mail-tables':controls.mailTables,'energy-mail-test':controls.mailTest};
  for(const [id,visible] of Object.entries(visibility)){const button=$(id);button.hidden=!visible;button.disabled=true;}
  $('energy-report-code-label').hidden=true;
  $('energy-report-title').textContent=allowed.final?'Guion de prácticas · PDF y tablas':'Tablas de axiles para Excel';
  $('energy-csv-download').textContent=allowed.final?'Descargar axiles (CSV)':'Descargar tabla CSV para Excel';
  $('energy-csv-download').classList.toggle('teaching-primary',!allowed.final);
  $('energy-mail-tables').textContent='Enviar CSV por correo';
  if(!allowed.tables){status.textContent='Las tablas aún no están disponibles.';return;}
  csv=csvBlob(allowed.final?large.axialCSV():large.csv());
  nodes=allowed.final?csvBlob(large.nodalCSV()):null;
  $('energy-csv-download').disabled=!csv;$('energy-nodes-download').disabled=!nodes;
  $('energy-mail-tables').disabled=!controls.mailTables;
  $('energy-mail-test').disabled=!controls.mailTest;
  if(allowed.final){
   status.textContent='Preparando el guion final…';
   try{const built=await buildPracticePDF(current,large,{interim:false});if(token!==generation||!fresh()||!access().final)return;pdf=built;}
   catch(e){if(token!==generation||!fresh())return;status.textContent='No se pudo generar el PDF: '+e.message;return;}
   $('energy-pdf-download').disabled=!pdf;$('energy-mail').disabled=!controls.mailReport;
   const canShare=Boolean(navigator.canShare?.({files:availableFiles()}));
   $('energy-share').hidden=!canShare;$('energy-share').disabled=!canShare;
  }
  status.textContent=allowed.final?'Guion final y tablas disponibles.':'Utiliza los axiles y coeficientes del CSV para realizar los cálculos de PTV y Castigliano en Excel.';
 };
 app.openEnergeticsReport=()=>{
  const record=app.xrControls.practiceRecord,large=app.xrControls.largePractice;
  const controls=practiceReportControls(record,large);
  if(!controls.csv)return;
  if(controls.directCSV){
   const blob=csvBlob(large.csv());if(blob){download(blob,'Celosia_Calculo_PTV_Castigliano.csv');app.xrControls.completeTablesMail?.();}
   return;
  }
  if(!report.open)report.showModal();render();
 };
 app.updatePracticeReportButton=()=>{const allowed=access(),button=$('energy-report-open');button.hidden=!allowed.tables;button.textContent=allowed.final?'Guion PDF':'Tablas CSV';if(report.open&&!fresh())render();};
 $('energy-report-open').addEventListener('click',()=>app.openEnergeticsReport());
 $('energy-pdf-download').addEventListener('click',()=>{if(fresh()&&access().final&&pdf)download(pdf,'StrucVerse_guion.pdf');});
 $('energy-csv-download').addEventListener('click',()=>{if(fresh()&&access().tables&&csv){const final=access().final;download(csv,csvName());if(!final){report.close();app.xrControls.completeTablesMail?.();}}});
 $('energy-nodes-download').addEventListener('click',()=>{if(fresh()&&access().final&&nodes)download(nodes,'Desplazamientos_Celosía.csv');});
 const sendFromDialog=async kind=>{
  if(!fresh()||!registeredMail(current)||(kind==='report'?!access().final:!access().tables))return;
  if(mailAlreadySent(current,kind)){status.textContent='Este correo ya se ha enviado correctamente.';return;}
  const code=$('energy-class-code').value.trim()||app.xrControls.mailCode||'';
  if(!code){$('energy-report-code-label').hidden=false;$('energy-class-code').focus();status.textContent='Introduce el código de clase y pulsa Enviar.';return;}
  const buttons=[$('energy-mail'),$('energy-mail-tables')];buttons.forEach(b=>b.disabled=true);
  status.textContent='Enviando…';
  const record=current,large=app.xrControls.largePractice;
  try{await sendEnergeticsMail(record,large,{code,kind});if(app.xrControls.practiceRecord!==record||app.xrControls.largePractice!==large)return;app.xrControls.mailCode=code;markMailSent(record,kind);if(kind==='tables')app.xrControls.completeTablesMail?.();status.textContent=kind==='tables'?'Tablas enviadas. Abre Gmail en el PC (revisa también el correo no deseado), importa el CSV en Excel y calcula los desplazamientos antes de volver a StrucVerse.':'Correo enviado correctamente. Si no lo encuentras en tu bandeja de entrada, revisa la carpeta de correo no deseado.';$('energy-class-code').value='';if(kind==='tables'){$('energy-mail-tables').hidden=true;$('energy-report-code-label').hidden=true;}}
  catch(e){status.textContent=e.message;if(e.status===401){app.xrControls.mailCode='';$('energy-class-code').value='';$('energy-report-code-label').hidden=false;}}
  finally{buttons[0].disabled=!fresh()||!registeredMail(current)||!access().final||mailAlreadySent(current,'report');buttons[1].disabled=!fresh()||!registeredMail(current)||!access().tables||mailAlreadySent(current,'tables');}
 };
 $('energy-mail-test').addEventListener('click',async()=>{
  if(!app.teacherMode?.enabled||!current?.email||current.email.endsWith('.invalid'))return;
  const code=$('energy-class-code').value.trim()||app.xrControls.mailCode||'';
  if(!code){$('energy-report-code-label').hidden=false;$('energy-class-code').focus();status.textContent='Introduce el código de clase.';return;}
  const button=$('energy-mail-test');button.disabled=true;const record=current;
  status.textContent='Probando el envío de CSV a '+record.email+'…';
  try{
   await sendPracticeTestMail({email:record.email,code});
   app.xrControls.mailCode=code;$('energy-class-code').value='';
   status.textContent='Prueba aceptada por Gmail (HTTP 200). Comprueba la bandeja de '+record.email+'. Si no encuentras el correo, revisa la carpeta de correo no deseado.';
  }catch(e){if(e.status===401){app.xrControls.mailCode='';$('energy-class-code').value='';$('energy-report-code-label').hidden=false;}status.textContent='Prueba fallida: '+e.message+(e.status?' (HTTP '+e.status+')':'');}
  finally{button.disabled=false;}
 });
 $('energy-mail').addEventListener('click',()=>sendFromDialog('report'));
 $('energy-mail-tables').addEventListener('click',()=>sendFromDialog('tables'));
 $('energy-share').addEventListener('click',async()=>{const files=availableFiles();if(!files.length)return;try{await navigator.share({title:'StrucVerse · Archivos de prácticas',files});}catch(e){if(e.name!=='AbortError')status.textContent='No se pudieron compartir los archivos. Descárgalos localmente.';}});
 $('energy-report-close').addEventListener('click',()=>report.close());
}
