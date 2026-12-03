import {translate,languageLocale} from './i18n.mjs';
import * as THREE from 'three';
import {FOOTBRIDGE,HOMEWORK,validGroup} from './footbridge-energetics.mjs';
import {ENERGETICS_SMALL} from './energetics-practice.mjs';
import {jpegPagesToPDF} from './practice-pdf.mjs';
import {paintEnergyDiagram} from './energetics-xr-view.mjs';
import {paintFootbridgeContext,CONTEXT_TEXT} from './footbridge-context.js';
import {MAIL_MAX_BYTES,smallPracticeCSV,smallTablesReady,sendPracticeAttachments} from './practice-mail.mjs';
const $=id=>document.getElementById(id);
const fmt=(n,d=3)=>Number.isFinite(n)?Number(n.toFixed(d)).toLocaleString(languageLocale(),{maximumFractionDigits:d,useGrouping:false}):'—';
const imageFrom=url=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});
const bytes=url=>Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0));
export function newPracticeRecord(names,email,teacher=false,group=''){return {group,names:names.map(n=>n.trim()).filter(Boolean),email:email.trim(),started:new Date().toISOString(),teacher,part1:{},evidence:[],manualCaptures:[]};}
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
export function capturePracticeEvidence(menu,label,{model=true}={}){
 const record=menu.practiceRecord;if(!record)return;
 try{
  menu.repaint();
  const entry={label,left:menu.canvas.toDataURL('image/jpeg',.85),right:menu.practicePanel?.visible?menu.practiceCanvas.toDataURL('image/jpeg',.85):null,model:model?modelCapture(menu.app):null};
  const old=record.evidence.findIndex(v=>v.label===label);
  if(old>=0)record.evidence[old]=entry;else if(record.evidence.length<20)record.evidence.push(entry);
  if(record.evidence.includes(entry))menu.queueStudentView?.({record,entry});
 }catch{record.captureError=true;}
}
export async function buildPracticePDF(record,large,{interim=false,quality=.91,scale=1}={}){
 const W=1240,H=1754,M=92,pages=[];let canvas,c,y;
 const logo=await imageFrom(import.meta.env.BASE_URL+'etsie-logo.jpg').catch(()=>null);
 const encodePage=()=>{if(scale===1)return bytes(canvas.toDataURL('image/jpeg',quality));const smaller=document.createElement('canvas');smaller.width=Math.round(W*scale);smaller.height=Math.round(H*scale);smaller.getContext('2d').drawImage(canvas,0,0,smaller.width,smaller.height);return bytes(smaller.toDataURL('image/jpeg',quality));};
 function page(title){
  if(canvas)pages.push(encodePage());
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,W,H);
  if(logo){const s=Math.min(520/logo.width,92/logo.height);c.drawImage(logo,M,30,logo.width*s,logo.height*s);}else{c.fillStyle='#565959';c.font='bold 25px Arial';c.fillText('ETSIE · UNIVERSIDAD DE GRANADA',M,68);}
  c.fillStyle='#565959';c.textAlign='right';c.font='22px Arial';c.fillText('IMIS-Lab  |  XR-EDU',W-M,61);c.textAlign='left';
  c.fillStyle='#D81E05';c.fillRect(M,135,W-2*M,3);
  c.fillStyle='#272727';c.font='bold 38px Georgia';c.fillText(title,M,192,W-2*M);y=249;
  c.fillStyle='#DFDFDF';c.fillRect(M,H-92,W-2*M,2);c.fillStyle='#565959';c.font='20px Arial';c.fillText('Universidad de Granada · Métodos energéticos',M,H-56);c.textAlign='right';c.fillText(String(pages.length+1),W-M,H-56);c.textAlign='left';
 }
 function ensure(n,title='Continuación'){if(y+n>H-110)page(title);}
 function para(text,{bold=false,size=28,gap=20}={}){
  const words=String(translate(String(text))).split(/\s+/);let line='';c.font=(bold?'bold ':'')+size+'px Georgia';
  const lines=[];for(const w of words){const next=line?line+' '+w:w;if(line&&c.measureText(next).width>W-2*M){lines.push(line);line=w;}else line=next;}if(line)lines.push(line);
  ensure(lines.length*(size+10)+gap);
  c.font=(bold?'bold ':'')+size+'px Georgia';c.fillStyle='#292929';for(const l of lines){c.fillText(l,M,y);y+=size+10;}y+=gap;
 }
 function table(headers,rows,widths,title){
  const rh=44,header=()=>{c.fillStyle='#565959';c.fillRect(M,y,W-2*M,rh);let x=M;c.font='bold 20px Arial';c.fillStyle='#fff';headers.forEach((v,i)=>{c.fillText(v,x+9,y+29,widths[i]-16);x+=widths[i];});y+=rh;};
  ensure(rh*3,title);header();
  rows.forEach((row,i)=>{if(y+rh>H-110){page(title+' · continuación');header();}c.fillStyle=i%2?'#F1F1F1':'#FFFFFF';c.fillRect(M,y,W-2*M,rh);let x=M;c.font='21px Arial';c.fillStyle='#243b43';row.forEach((v,j)=>{c.fillText(String(v),x+9,y+29,widths[j]-16);x+=widths[j];});y+=rh;});y+=28;
 }
 async function picture(url,x,yy,w,h){if(!url)return;try{const img=await imageFrom(url);const scale=Math.min(w/img.width,h/img.height);c.drawImage(img,x+(w-img.width*scale)/2,yy,img.width*scale,img.height*scale);}catch{}}
 page('Práctica · Métodos energéticos');
 para('Estructuras I · Graduado en Edificación · Curso 2026-2027',{bold:true});
 para('Grupo: '+(record.group||'Sin indicar'),{bold:true});
 para('Integrantes: '+(record.names.join(' · ')||'Sin identificación'),{bold:true});para('Correo de contacto: '+(record.email||'No facilitado'));para('Fecha: '+new Date(record.started).toLocaleString(languageLocale()));
 para('Departamento de Mecánica de Estructuras e Ingeniería Hidráulica. Escuela Técnica Superior de Ingeniería de Edificación. Universidad de Granada.',{size:25});
 para('Objetivos: obtener desplazamientos por PTV y Castigliano, contrastar resultados matriciales y comprobar el balance energético.');
 page('1. Fundamentos teóricos');
 para('1.1. Energía de deformación axial',{bold:true});
 para('Para una celosía de barras rectas, articuladas y elásticas lineales, la energía almacenada por esfuerzo axil es U = Σ Nᵢ² Lᵢ / (2 Eᵢ Aᵢ). Se adopta tracción positiva y compresión negativa. Con fuerzas en kN, longitudes en m y E en kN/m², U se expresa en kN·m (1 kN·m = 1000 J).');
 para('1.2. Principio de los trabajos virtuales (PTV)',{bold:true});
 para('Se resuelve el estado real Nᵢ y un estado auxiliar nᵢ con una fuerza de 1 kN aplicada en el punto y sentido del desplazamiento buscado, manteniendo los apoyos. El desplazamiento en el sentido de la fuerza auxiliar es δ = Σ Nᵢ nᵢ Lᵢ/(Eᵢ Aᵢ), tomando nᵢ como axil por unidad de fuerza. Multiplica por 1000 para obtener mm y cambia el signo si el sentido auxiliar es negativo respecto al eje global.');
 para('1.3. Teorema de Castigliano',{bold:true});
 para('Introduce la fuerza generalizada P en el punto y dirección buscados, conservando las restantes componentes. Por superposición Nᵢ(P) = aᵢ + bᵢP. El desplazamiento conjugado es ∂U/∂P = Σ (aᵢ + bᵢP)bᵢLᵢ/(EᵢAᵢ). Evalúa en la carga real P₀, convierte a mm y aplica el signo del eje global.');
 para('1.4. Comprobación energética',{bold:true});
 para('Para cargas aplicadas gradualmente, U = ½ Σ (Fₓuₓ + Fzu_z). Compara esta expresión con la suma de energías axiales. Las reacciones en apoyos sin desplazamiento no realizan trabajo.');
 page('2. Parte I · Celosía articulada de seis barras');para('E = 210 GPa; A = 10 cm². Carga horizontal de 3 kN/m en AC, 10 kN hacia abajo en C y 10√2 kN a 45° hacia abajo e izquierda en D.');
 const diag=document.createElement('canvas');diag.width=1060;diag.height=460;paintEnergyDiagram(diag.getContext('2d'),ENERGETICS_SMALL,{x:0,y:0,w:1060,h:460});await picture(diag.toDataURL(),M,y,W-2*M,440);y+=460;
 para('Determina cargas nodales, axiles reales y virtuales, u_x(C) mediante PTV y u_z(C) mediante Castigliano.');
 const p=record.part1;
 page('2.1. Parte I · Resultados del análisis');
 table(['Nudo','Fx (kN)','Fz (kN)'],ENERGETICS_SMALL.nodes.map(n=>[n.id,fmt(p.realLoads?.[n.id]?.fx),fmt(p.realLoads?.[n.id]?.fz)]),[352,352,352],'Cargas nodales');
 table(['Barra','L (m)','N (kN)','n','a (kN)','b'],ENERGETICS_SMALL.bars.map(b=>{const i=ENERGETICS_SMALL.nodes.find(n=>n.id===b.i),j=ENERGETICS_SMALL.nodes.find(n=>n.id===b.j);return [b.id,fmt(Math.hypot(j.x-i.x,j.z-i.z)),fmt(p.realAxials?.[b.id]),fmt(p.virtualAxials?.[b.id],5),fmt(p.castAxials?.['a:'+b.id]),fmt(p.castAxials?.['b:'+b.id],5)];}),[130,180,185,180,190,191],'Axiles Parte I');
 para('Desplazamientos registrados (mm): u_x(C) = '+fmt(p.displacements?.x,6)+'; u_z(C) = '+fmt(p.displacements?.z,6)+'.');
 if(p.parameter)para('Castigliano: P en '+p.parameter.nodeId+', sentido '+(p.parameter.sign>0?'+':'−')+p.parameter.axis.toUpperCase()+', P₀ = '+fmt(p.parameter.P0)+' kN.');
 page('3. Parte II · Pasarela peatonal');
 para('Pasarela Pratt de acero, 30 m de luz, 3 m de ancho, 3 m de canto y diez paneles de 3 m. Dos cerchas laterales iguales. Se estudia una de ellas (22 nudos, 41 barras).');
 para('IAP-11, apartado 4.1.8: carga vertical de uso de 5 kN/m² y fuerza longitudinal del 10 % del total vertical. Reparto simétrico: 450 kN totales, 225 kN por cercha; q = 7,5 kN/m. Fz = −11,25 kN en extremos y −22,5 kN interiores. Fx = +1,125 y +2,25 kN, respectivamente, como reparto nodal idealizado.');
 para('Modelo elástico lineal articulado. Solo sobrecarga peatonal; se omiten peso propio, otras acciones, pandeo, fatiga, vibraciones y comprobaciones de proyecto. E = 210 GPa. Áreas: cordón inferior 40 cm², superior 30 cm², montantes 20 cm² y diagonales 25 cm².');
 para('Objetivos: u_z(L05) por PTV y u_x(U03) por Castigliano. Ejes globales +X derecha, +Z arriba. Tracción positiva.');
 para('PTV: u = Σ Nᵢ nᵢ Lᵢ / (Eᵢ Aᵢ), corrigiendo el sentido de la fuerza auxiliar. Castigliano: Nᵢ(P) = aᵢ + bᵢP; deriva U y evalúa en P₀, con el signo global adecuado.');
 para('Referencia: Orden FOM/2842/2011 (IAP-11), BOE de 21/10/2011. https://www.boe.es/buscar/doc.php?id=BOE-A-2011-16559',{size:22});
 page('3.1. De la carga superficial al modelo nodal');
 for(let k=0;k<4;k++){
  const frame=document.createElement('canvas');frame.width=768;frame.height=480;const fc=frame.getContext('2d');fc.fillStyle='#102b39';fc.fillRect(0,0,768,480);paintFootbridgeContext(fc,k,1);
  const xx=M+(k%2)*540,yy=270+Math.floor(k/2)*570;await picture(frame.toDataURL('image/jpeg',.9),xx,yy,516,325);
  c.fillStyle='#292929';c.font='bold 23px Georgia';c.fillText((k+1)+'. '+CONTEXT_TEXT[k][0],xx,yy+365,516);c.font='21px Arial';c.fillText(CONTEXT_TEXT[k][1],xx,yy+400,516);c.fillText(CONTEXT_TEXT[k][2],xx,yy+432,516);
 }
 y=1455;para('Figura 1. Secuencia completa de la animación de transformación de cargas. Puede reproducirse en StrucVerse, en el enunciado de la Parte II.',{size:22});
 if(large?.real){
  page('3.2. Parte II · Tablas de cálculo');
  if(large.virtual)para('PTV: '+large.virtual.node+' · '+(large.virtual.sign===1?'+':'−')+large.virtual.axis.toUpperCase()+' · 1 kN.');
  if(large.param)para('Castigliano: '+large.param.nodeId+' · '+(large.param.sign===1?'+':'−')+large.param.axis.toUpperCase()+' · P₀ = '+fmt(large.param.P0)+' kN.');
  table(['Barra','Nudos','L (m)','A (cm²)','N (kN)','n (kN)','a (kN)','b'],large.rows().map(r=>[r.id,r.i+'–'+r.j,fmt(r.L),fmt(r.A*1e4),fmt(r.N),fmt(r.n,5),fmt(r.a),fmt(r.b,5)]),[100,160,100,120,155,135,150,136],'Tabla de axiles');
  if(large.done){
   page('3.3. Parte II · Desplazamientos');
   para('PTV: u_z(L05) = '+fmt(large.answers.z,6)+' mm. Castigliano: u_x(U03) = '+fmt(large.answers.x,6)+' mm.');
   table(['Nudo','Fx (kN)','Fz (kN)','ux (mm)','uz (mm)'],large.real.displacements.map(d=>{const l=FOOTBRIDGE.loads.find(l=>l.nodeId===d.nodeId);return [d.nodeId,fmt(l?.fx_kN??0),fmt(l?.fz_kN??0),fmt(d.ux_m*1000,6),fmt(d.uz_m*1000,6)];}),[160,224,224,224,224],'Desplazamientos reales');
  }
 }
 if(!interim){
  const captions={loads:'Cargas nodales equivalentes',realAxials:'Esfuerzos axiles del estado real',virtualLoad:'Fuerza virtual unitaria',virtualAxials:'Esfuerzos axiles del estado virtual',castLoad:'Definición de la fuerza generalizada P',castAxials:'Esfuerzos paramétricos N(P)',displacement:'Desplazamiento validado',real:'Estado real de la pasarela',virtual:'Estado virtual de la pasarela',parameter:'Estado paramétrico de la pasarela',answerZ:'Desplazamiento vertical por PTV',answerX:'Desplazamiento horizontal por Castigliano'};
  const evidence=record.evidence.filter(e=>!e.label.includes('Contexto de cargas')&&(e.model||(!record.teacher&&e.view)));
  for(let i=0;i<evidence.length;i+=2){
   page('4. Representación de los estados estructurales');
   for(const entry of evidence.slice(i,i+2)){
    const parts=entry.label.split(' · '),title='Parte '+parts[0]+' · '+(captions[parts.at(-1)]??parts.at(-1));
    para(title,{bold:true,size:25,gap:12});
    await picture(!record.teacher&&entry.view?entry.view:entry.model,M,y,W-2*M,520);y+=550;
   }
  }
  for(const [i,url] of (record.manualCaptures??[]).entries()){page('4. Registro gráfico de la práctica');para('Figura complementaria '+(i+1),{size:22});await picture(url,M,y,W-2*M,1250);}
  page('5. Ejercicios y entrega');
  HOMEWORK.forEach((q,i)=>{para((i+1)+'. '+q,{bold:false});});
  para('Documentación que debe entregarse: desarrollo de las expresiones, tablas de Excel, unidades, convenios de signos, esquemas de estados auxiliares y comentario razonado de los resultados.',{bold:true,size:25});
 }
 pages.push(encodePage());return jpegPagesToPDF(pages,Math.round(W*scale),Math.round(H*scale));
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
 $('energy-capture-upload').addEventListener('change',async e=>{
  if(!current)return;
  const record=current;const files=[...e.target.files].slice(0,Math.max(0,6-(record.manualCaptures?.length??0)));
  for(const file of files){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)continue;const url=URL.createObjectURL(file);
   try{const img=await imageFrom(url),s=Math.min(1,1400/Math.max(img.width,img.height)),can=document.createElement('canvas');can.width=Math.round(img.width*s);can.height=Math.round(img.height*s);can.getContext('2d').drawImage(img,0,0,can.width,can.height);(record.manualCaptures??=[]).push(can.toDataURL('image/jpeg',.78));}catch{}finally{URL.revokeObjectURL(url);}
  }
  e.target.value='';if(current===record){await render();status.textContent='Capturas incorporadas: '+record.manualCaptures.length+' (máximo 6).';}
 });
 $('energy-share').addEventListener('click',async()=>{if(!pdf)return;try{await navigator.share({title:'StrucVerse · Guion de prácticas',files:[new File([pdf],'StrucVerse_guion.pdf',{type:'application/pdf'}),...(csv?[new File([csv],'StrucVerse_axiles.csv',{type:'text/csv'})]:[]),...(nodes?[new File([nodes],'StrucVerse_nudos.csv',{type:'text/csv'})]:[])]});}catch(e){if(e.name!=='AbortError')status.textContent='No se pudieron compartir los archivos. Descárgalos y adjúntalos al correo.';}});
 $('energy-report-close').addEventListener('click',()=>report.close());
}
