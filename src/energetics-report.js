import {translate} from './i18n.mjs';
import {buildPracticePDF} from './academic-practice-report.js';
export {buildPracticePDF};
import * as THREE from 'three';
import {validGroup} from './footbridge-energetics.mjs';
import {ENERGETICS_SMALL} from './energetics-practice.mjs';
import {solvedStateImage} from './practice-state-figure.mjs';
import {MAIL_MAX_BYTES,smallPracticeCSV,smallTablesReady,sendPracticeAttachments} from './practice-mail.mjs';
const $=id=>document.getElementById(id);
export function newPracticeRecord(names,email,teacher=false,group=''){return {group,names:names.map(n=>n.trim()).filter(Boolean),email:email.trim(),started:new Date().toISOString(),teacher,part1:{},evidence:[],deformedViews:{}};}
export function recordPart1(record,g){
 if(!record||!g)return;
 record.part1={stage:g.stage,realLoads:structuredClone(g.realLoads),realAxials:{...g.realAxials},virtualAxials:record.part1.virtualAxials??{},castAxials:{...g.castAxials},displacements:{...g.displacements},parameter:g.parameter?{...g.parameter}:null};
 if(!g.isCastigliano)record.part1.virtualAxials={...g.virtualAxials};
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
  // Full-resolution, direct screenshots of the rendered menu surfaces, not an
  // oblique view of the menus from the headset.
  try{Object.assign(entry,captureReportPanels(menu));}catch{}
  const evidence=record.evidence??=[];
  const old=evidence.findIndex(v=>v.label===key);
  if(old>=0)evidence[old]=entry;else if(evidence.length<20)evidence.push(entry);
  if(deformed)(record.deformedViews??={})[part]=entry;
  // Keep only deliberate, legible captures; avoid expensive XR framebuffer
  // readbacks and the unrelated headset viewing direction in the report.
 }catch{record.captureError=true;}
}
const csvBlob=s=>s?new Blob([s],{type:'text/csv;charset=utf-8'}):null;
export const hasPracticeEmail=record=>Boolean(record?.email&&!record.email.endsWith('.invalid'));
export const needsPartIITables=(record,large)=>hasPracticeEmail(record)&&!record.teacher&&!large?.tablesSent;
export async function sendEnergeticsMail(record,large,{code,kind='report',send=sendPracticeAttachments,buildPDF=buildPracticePDF}={}){
 if(!record?.email||record.email.endsWith('.invalid'))throw Error('No hay correo registrado.');
 const files={};
 if(kind==='small'){const ptvOnly=!record.part1?.parameter;if(!smallTablesReady(ENERGETICS_SMALL,record,{ptvOnly}))throw Error('Completa los axiles del método antes de enviar.');files.small=csvBlob(smallPracticeCSV(ENERGETICS_SMALL,record,{ptvOnly}));}
 else if(kind==='tables'){if(!large?.tablesReady)throw Error('Completa los estados real, virtual y paramétrico antes de enviar.');files.axials=csvBlob(large.csv());}
 else {
  if(!large?.done||!large.tablesReady||!smallTablesReady(ENERGETICS_SMALL,record))throw Error('Completa las dos partes de la práctica para enviar el guion final.');
  if(!large.tablesSent)throw Error('Envía primero el correo 1 con los axiles para Excel.');
  files.axials=csvBlob(large.csv());files.nodes=csvBlob(large.nodalCSV());files.small=csvBlob(smallPracticeCSV(ENERGETICS_SMALL,record));
  const other=Object.values(files).reduce((n,b)=>n+(b?.size??0),0);
  for(const [quality,scale] of [[.88,2],[.82,1.5],[.74,1.5],[.74,1.25],[.64,1.25]]){
   files.pdf=await buildPDF(record,large,{quality,scale});
   if(files.pdf.size+other<=MAIL_MAX_BYTES)break;
  }
  if(files.pdf.size+other>MAIL_MAX_BYTES)throw Error('El guion de alta resolución supera el límite de correo. Descárgalo localmente desde el navegador y adjúntalo al correo.');
 }
 const accepted=await send({email:record.email,code,files});
 if(accepted!==true)throw Error('No se confirmó el envío del correo.');
 if(kind==='tables')large.tablesSent=true;
 if(kind==='report')large.reportSent=true;
 return true;
}
export function setupEnergeticsReport(app){
 const form=$('energy-registration'),dialog=$('energy-registration-dialog'),error=$('energy-register-error');
 app.requestPracticeGroup=callback=>{app.onPracticeRegistration=callback;error.textContent='';form.reset();dialog.showModal();};
 form.addEventListener('submit',e=>{e.preventDefault();const names=[...form.querySelectorAll('[data-member]')].map(i=>i.value),email=$('energy-group-email').value,group=$('energy-course-group').value;if(!validGroup(names,email,group)){error.textContent='Selecciona el grupo A, B o C, escribe nombres y apellidos completos y un correo @gmail.com.';return;}dialog.close();app.onPracticeRegistration?.(names,email,group);});
 $('energy-register-cancel').addEventListener('click',()=>dialog.close());
 $('energy-register-skip').addEventListener('click',()=>{dialog.close();app.onPracticeRegistration?.([], '');});
 const report=$('energy-report-dialog'),status=$('energy-report-status');let pdf=null,csv=null,nodes=null,current=null;
 const download=(blob,name)=>{const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);};
 const render=async()=>{
  current=app.xrControls.practiceRecord;const large=app.xrControls.largePractice;
  if(!current)return;
  const test=$('energy-mail-test');test.hidden=!app.teacherMode?.enabled;test.disabled=!current.email||current.email.endsWith('.invalid');
  pdf=null;csv=null;nodes=null;status.textContent='Preparando el documento…';
  for(const id of ['energy-pdf-download','energy-csv-download','energy-nodes-download','energy-share','energy-mail','energy-mail-tables'])$(id).disabled=true;
  try{
   pdf=await buildPracticePDF(current,large,{interim:!large?.done});
   if(large?.tablesReady)csv=new Blob([large.csv()],{type:'text/csv;charset=utf-8'});
   if(large?.done)nodes=new Blob([large.nodalCSV()],{type:'text/csv;charset=utf-8'});
   $('energy-pdf-download').disabled=false;$('energy-csv-download').disabled=!csv;$('energy-nodes-download').disabled=!nodes;$('energy-mail').disabled=!hasPracticeEmail(current)||!large?.done||!large?.tablesSent;$('energy-mail-tables').disabled=!current.email||current.email.endsWith('.invalid')||!large?.tablesReady;
   const files=[new File([pdf],'StrucVerse_guion.pdf',{type:'application/pdf'}),...(csv?[new File([csv],'StrucVerse_axiles.csv',{type:'text/csv'})]:[]),...(nodes?[new File([nodes],'StrucVerse_nudos.csv',{type:'text/csv'})]:[])];
   $('energy-share').disabled=!navigator.canShare?.({files});
   status.textContent=current.email?'Documento preparado. Puedes enviar los archivos directamente o descargarlos.':'Documento preparado. Sin correo registrado: descarga local.';
  }catch(e){status.textContent='No se pudo generar el PDF: '+e.message;}
 };
 app.openEnergeticsReport=()=>{if(!app.xrControls.practiceRecord)return;if(!report.open)report.showModal();render();};
 app.updatePracticeReportButton=()=>{$('energy-report-open').hidden=!app.xrControls.practiceRecord;};
 $('energy-report-open').addEventListener('click',()=>app.openEnergeticsReport());
 $('energy-pdf-download').addEventListener('click',()=>{if(pdf)download(pdf,'StrucVerse_guion.pdf');});
 $('energy-csv-download').addEventListener('click',()=>{if(csv)download(csv,'StrucVerse_axiles.csv');});
 $('energy-nodes-download').addEventListener('click',()=>{if(nodes)download(nodes,'StrucVerse_nudos.csv');});
 const sendFromDialog=async kind=>{
  if(!current?.email)return;
  const code=$('energy-class-code').value.trim()||app.xrControls.mailCode||'';
  if(!code){status.textContent='Introduce el código de clase para enviar.';return;}
  const buttons=[$('energy-mail'),$('energy-mail-tables')];buttons.forEach(b=>b.disabled=true);
  status.textContent='Enviando…';
  try{await sendEnergeticsMail(current,app.xrControls.largePractice,{code,kind});app.xrControls.mailCode=code;app.xrControls.dirty=true;status.textContent=kind==='tables'?'Correo 1/2 enviado. Abre Gmail en el PC, importa el CSV en Excel y calcula ambos desplazamientos.':'Correo 2/2 enviado: guion PDF y resultados finales. Revisa también el correo no deseado.';$('energy-class-code').value='';if(kind==='tables')window.alert(translate(status.textContent));}
  catch(e){status.textContent=e.message;if(e.status===401){app.xrControls.mailCode='';$('energy-class-code').value='';}}
  finally{buttons[0].disabled=!app.xrControls.largePractice?.done||!app.xrControls.largePractice?.tablesSent;buttons[1].disabled=!app.xrControls.largePractice?.tablesReady;}
 };
 $('energy-mail-test').addEventListener('click',async()=>{
  if(!app.teacherMode?.enabled||!current?.email||current.email.endsWith('.invalid'))return;
  const code=$('energy-class-code').value.trim()||app.xrControls.mailCode||'';
  if(!code){status.textContent='Introduce el código de clase.';return;}
  const button=$('energy-mail-test');button.disabled=true;const record=current;
  status.textContent='Probando el envío de CSV a '+record.email+'…';
  try{
   const csv=new Blob(['\ufeffBarra;Nudo_i;Nudo_j;L_m;A_m2;E_kN_m2;N_kN\r\nPRUEBA;A;B;1;0,001;210000000;1\r\n'],{type:'text/csv;charset=utf-8'});
   await sendPracticeAttachments({email:record.email,code,files:{axials:csv}});
   app.xrControls.mailCode=code;$('energy-class-code').value='';
   status.textContent='Prueba aceptada por Gmail (HTTP 200). Comprueba la bandeja de '+record.email+'. Si no encuentras el correo, revisa la carpeta de correo no deseado.';
  }catch(e){if(e.status===401){app.xrControls.mailCode='';$('energy-class-code').value='';}status.textContent='Prueba fallida: '+e.message+(e.status?' (HTTP '+e.status+')':'');}
  finally{button.disabled=false;}
 });
 $('energy-mail').addEventListener('click',()=>sendFromDialog('report'));
 $('energy-mail-tables').addEventListener('click',()=>sendFromDialog('tables'));
 $('energy-share').addEventListener('click',async()=>{if(!pdf)return;try{await navigator.share({title:'StrucVerse · Guion de prácticas',files:[new File([pdf],'StrucVerse_guion.pdf',{type:'application/pdf'}),...(csv?[new File([csv],'StrucVerse_axiles.csv',{type:'text/csv'})]:[]),...(nodes?[new File([nodes],'StrucVerse_nudos.csv',{type:'text/csv'})]:[])]});}catch(e){if(e.name!=='AbortError')status.textContent='No se pudieron compartir los archivos. Descárgalos y adjúntalos al correo.';}});
 $('energy-report-close').addEventListener('click',()=>report.close());
}
