import {translate} from './i18n.mjs';
import {buildPracticePDF} from './academic-practice-report.js';
export {buildPracticePDF};
import * as THREE from 'three';
import {validGroup} from './footbridge-energetics.mjs';
import {ENERGETICS_SMALL} from './energetics-practice.mjs';
import {MAIL_MAX_BYTES,smallPracticeCSV,smallTablesReady,sendPracticeAttachments} from './practice-mail.mjs';
const $=id=>document.getElementById(id);
export function newPracticeRecord(names,email,teacher=false,group=''){return {group,names:names.map(n=>n.trim()).filter(Boolean),email:email.trim(),started:new Date().toISOString(),teacher,part1:{},evidence:[],deformedViews:{}};}
export function recordPart1(record,g){
 if(!record||!g)return;
 record.part1={stage:g.stage,realLoads:structuredClone(g.realLoads),realAxials:{...g.realAxials},virtualAxials:record.part1.virtualAxials??{},castAxials:{...g.castAxials},displacements:{...g.displacements},parameter:g.parameter?{...g.parameter}:null};
 if(!g.isCastigliano)record.part1.virtualAxials={...g.virtualAxials};
}
// Capture the actual rendered XR panel canvases, not fabricated UI images.
// Also render the current structural model with a fixed orthographic camera;
// this is a model snapshot (not the user's real-world passthrough camera).
function modelCapture(app){
 const lesson=app.trussExperience;if(!lesson?.active)return null;
 const renderer=app.renderer;if(!renderer?.isWebGLRenderer)return null;
 const target=new THREE.WebGLRenderTarget(1000,460);
 const oldTarget=renderer.getRenderTarget(),oldXR=renderer.xr.enabled;
 const oldViewport=renderer.getViewport(new THREE.Vector4()),oldScissor=renderer.getScissor(new THREE.Vector4()),oldTest=renderer.getScissorTest();
 const oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear;
 try{
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x102b39);
  const group=lesson.root.clone(true);group.position.set(0,0,0);group.quaternion.identity();group.scale.setScalar(1);group.visible=true;
  scene.add(group);scene.add(new THREE.HemisphereLight(0xffffff,0x829aa4,2));
  const box=new THREE.Box3().setFromObject(group),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
  const aspect=1000/460,h=Math.max(size.z*1.35,size.x/aspect*1.2,1);
  const camera=new THREE.OrthographicCamera(-h*aspect/2,h*aspect/2,h/2,-h/2,.01,1000);
  camera.up.set(0,0,1);camera.position.copy(center).add(new THREE.Vector3(0,-Math.max(size.x,size.z,1)*2,0));camera.lookAt(center);camera.updateMatrixWorld(true);
  renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.setViewport(0,0,1000,460);renderer.setScissorTest(false);renderer.autoClear=true;
  renderer.render(scene,camera);
  const raw=new Uint8Array(1000*460*4);renderer.readRenderTargetPixels(target,0,0,1000,460,raw);
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=460;const ctx=canvas.getContext('2d'),im=ctx.createImageData(1000,460);
  for(let y=0;y<460;y++)im.data.set(raw.subarray((459-y)*4000,(460-y)*4000),y*4000);
  ctx.putImageData(im,0,0);return canvas.toDataURL('image/jpeg',.84);
 }catch{return null;}finally{renderer.setRenderTarget(oldTarget);renderer.setViewport(oldViewport);renderer.setScissor(oldScissor);renderer.setScissorTest(oldTest);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;renderer.xr.enabled=oldXR;target.dispose();}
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
  // This immediate panel image is a fallback if the XR compositor cannot
  // be re-rendered. It is never described as a camera/passthrough image.
  try{entry.panel=menu.canvas?.toDataURL('image/jpeg',.84)??null;}catch{}
  const evidence=record.evidence??=[];
  const old=evidence.findIndex(v=>v.label===key);
  if(old>=0)evidence[old]=entry;else if(evidence.length<20)evidence.push(entry);
  if(deformed)(record.deformedViews??={})[part]=entry;
  // Always queue a first-person view after the normal renderer updates
  // its XR cameras. The static model snapshot remains a synchronous fallback.
  if(evidence.includes(entry)||deformed)menu.queueStudentView?.({record,entry});
 }catch{record.captureError=true;}
}
const csvBlob=s=>s?new Blob([s],{type:'text/csv;charset=utf-8'}):null;
export async function sendEnergeticsMail(record,large,{code,kind='report'}={}){
 if(!record?.email||record.email.endsWith('.invalid'))throw Error('No hay correo registrado.');
 const files={};
 if(kind==='small'){const ptvOnly=!record.part1?.parameter;if(!smallTablesReady(ENERGETICS_SMALL,record,{ptvOnly}))throw Error('Completa los axiles del método antes de enviar.');files.small=csvBlob(smallPracticeCSV(ENERGETICS_SMALL,record,{ptvOnly}));}
 else if(kind==='tables'){if(!large?.tablesReady)throw Error('Completa los estados real, virtual y paramétrico antes de enviar.');files.axials=csvBlob(large.csv());}
 else {
  if(!large?.done||!large.tablesReady||!smallTablesReady(ENERGETICS_SMALL,record))throw Error('Completa las dos partes de la práctica para enviar el guion final.');
  files.axials=csvBlob(large.csv());files.nodes=csvBlob(large.nodalCSV());files.small=csvBlob(smallPracticeCSV(ENERGETICS_SMALL,record));
  const other=Object.values(files).reduce((n,b)=>n+(b?.size??0),0);
  for(const [quality,scale] of [[.78,.85],[.67,.68],[.55,.53],[.42,.42]]){
   files.pdf=await buildPracticePDF(record,large,{quality,scale});
   if(files.pdf.size+other<=MAIL_MAX_BYTES)break;
  }
 }
 return sendPracticeAttachments({email:record.email,code,files});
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
   $('energy-pdf-download').disabled=false;$('energy-csv-download').disabled=!csv;$('energy-nodes-download').disabled=!nodes;$('energy-mail').disabled=!current.email||current.email.endsWith('.invalid')||!large?.done;$('energy-mail-tables').disabled=!current.email||current.email.endsWith('.invalid')||!large?.tablesReady;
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
  try{await sendEnergeticsMail(current,app.xrControls.largePractice,{code,kind});app.xrControls.mailCode=code;status.textContent=kind==='tables'?'Tablas enviadas. Abre Gmail en el PC (revisa también el correo no deseado), importa el CSV en Excel y calcula los desplazamientos antes de volver a StrucVerse.':'Correo enviado correctamente. Si no lo encuentras en tu bandeja de entrada, revisa la carpeta de correo no deseado.';$('energy-class-code').value='';if(kind==='tables')window.alert(translate(status.textContent));}
  catch(e){status.textContent=e.message;if(e.status===401){app.xrControls.mailCode='';$('energy-class-code').value='';}}
  finally{buttons[0].disabled=!app.xrControls.largePractice?.done;buttons[1].disabled=!app.xrControls.largePractice?.tablesReady;}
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
