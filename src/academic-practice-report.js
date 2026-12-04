import {getLanguage,languageLocale,keepCanvasTextLiteral} from './i18n.mjs';
import {FOOTBRIDGE,HOMEWORK,HOMEWORK_EN} from './footbridge-energetics.mjs';
import {ENERGETICS_SMALL} from './energetics-practice.mjs';
import {paintEnergyDiagram,paintFootbridgePlan} from './energetics-xr-view.mjs';
import {paintFootbridgeContext} from './footbridge-context.js';
import {jpegPagesToPDF} from './practice-pdf.mjs';

export const REPORT_FONT='"Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif';
const W=1240,H=1754,M=90,CW=W-2*M,TOP=170,BOTTOM=H-113;
const INK='#282828',GRAY='#55585a',RED='#b42220',RULE='#d9dcde';
const loadImage=url=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});
const decode=url=>Uint8Array.from(atob(url.split(',')[1]),x=>x.charCodeAt(0));
const finite=v=>Number.isFinite(v);

// The result pages are composed as flowing blocks. No blank cover page and
// no fixed per-stage screenshot pages. Headings and their opening text stay
// together; table headers repeat only when the table genuinely needs a break.
export async function buildPracticePDF(record,large,{interim=false,quality=.92,scale=2,logoURL=(import.meta.env?.BASE_URL??'./')+'etsie-logo.jpg'}={}){
 const en=getLanguage()==='en',bi=(es,english)=>en?english:es;
 const fmt=(n,d=3)=>finite(n)?Number(n.toFixed(d)).toLocaleString(languageLocale(),{maximumFractionDigits:d,useGrouping:false}):'—';
 const logo=await loadImage(logoURL).catch(()=>null);
 const pages=[];let canvas,c,y;
 const font=(size=26,bold=false)=>{c.font=(bold?'bold ':'')+size+'px '+REPORT_FONT;};
 const encode=()=>decode(canvas.toDataURL('image/jpeg',quality));
 function page(){
  if(canvas)pages.push(encode());
  canvas=document.createElement('canvas');canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);c=keepCanvasTextLiteral(canvas.getContext('2d'));
  c.scale(canvas.width/W,canvas.height/H);
  c.fillStyle='#fff';c.fillRect(0,0,W,H);c.textBaseline='alphabetic';c.textAlign='left';
  if(logo){const s=Math.min(465/logo.width,94/logo.height);c.drawImage(logo,M,26,logo.width*s,logo.height*s);}
  else{font(27,true);c.fillStyle=GRAY;c.fillText('ETSIE · UNIVERSIDAD DE GRANADA',M,65);}
  c.textAlign='right';c.fillStyle=GRAY;font(23,true);
  c.fillText(bi('Proyecto de Innovación Docente · PID 26-152','Teaching Innovation Project · PID 26-152'),W-M,43,570);
  font(19);
  c.fillText(bi('XR-EDU – Integración curricular de la realidad extendida','XR-EDU – Curricular integration of extended reality'),W-M,70,570);
  c.fillText(bi('en ingeniería civil, edificación, arquitectura','in civil engineering, building engineering, architecture'),W-M,94,570);
  c.fillText(bi('y patrimonio construido','and built heritage'),W-M,118,570);
  c.textAlign='left';
  c.fillStyle=RED;c.fillRect(M,138,CW,3);
  c.fillStyle=RULE;c.fillRect(M,H-88,CW,2);
  font(22);c.fillStyle=GRAY;c.fillText(bi('Estructuras I · Curso 2026–2027','Structures I · Academic year 2026–2027'),M,H-49);
  c.textAlign='right';c.fillText(String(pages.length+1),W-M,H-49);c.textAlign='left';y=TOP;
 }
 function ensure(n){if(y+n>BOTTOM&&y>TOP)page();}
 function wrap(text,width=CW,size=26,bold=false){
  font(size,bold);const out=[];let line='';
  for(const word of String(text).split(/\s+/).filter(Boolean)){
   const next=line?line+' '+word:word;
   if(line&&c.measureText(next).width>width){out.push(line);line=word;}else line=next;
  }
  if(line)out.push(line);return out;
 }
 function paragraph(text,{size=26,bold=false,gap=12,indent=0,color=INK}={}){
  const step=Math.round(size*1.28),lines=wrap(text,CW-indent,size,bold);
  // Keep short paragraphs intact, and avoid widows on longer ones.
  ensure(Math.min(lines.length,3)*step+gap);
  for(const line of lines){ensure(step);font(size,bold);c.fillStyle=color;c.fillText(line,M+indent,y+size);y+=step;}
  y+=gap;
 }
 function heading(text,{major=false,keep=major?210:110}={}){
  const size=major?35:29,lines=wrap(text,CW,size,true),height=lines.length*(size+9)+18;
  ensure(height+keep);y+=8;
  font(size,true);c.fillStyle=major?RED:INK;
  for(const line of lines){c.fillText(line,M,y+size);y+=size+9;}
  y+=8;
 }
 function sub(text){ensure(108);paragraph(text,{size:26,bold:true,gap:5});}
 function formula(text){
  ensure(57);c.fillStyle='#f3f4f4';c.fillRect(M,y,CW,48);
  c.fillStyle=INK;font(28,true);c.textAlign='center';c.fillText(text,M+CW/2,y+33,CW-22);c.textAlign='left';y+=58;
 }
 function task(letter,es,english){paragraph(letter+')  '+bi(es,english),{indent:20,gap:8});}
 function table(headers,rows,widths,{rowHeight=32,keepTogether=rows.length<=7}={}){
  const rh=rowHeight,hh=37;
  const header=()=>{
   c.fillStyle='#56595b';c.fillRect(M,y,CW,hh);
   font(22,true);c.fillStyle='#fff';let x=M;
   headers.forEach((v,i)=>{c.fillText(v,x+9,y+26,widths[i]-16);x+=widths[i];});y+=hh;
  };
  ensure(hh+(keepTogether?rows.length:Math.min(5,rows.length))*rh+15);header();
  for(let i=0;i<rows.length;i++){
   if(y+rh>BOTTOM){page();header();}
   c.fillStyle=i%2?'#f0f2f3':'#fff';c.fillRect(M,y,CW,rh);
   let x=M;font(23);c.fillStyle=INK;rows[i].forEach((v,j)=>{c.fillText(String(v),x+9,y+23,widths[j]-16);x+=widths[j];});y+=rh;
  }
  c.fillStyle=RULE;c.fillRect(M,y,CW,1);y+=15;
 }
 async function picture(url,x,yy,w,h){
  if(!url)return false;
  try{const img=await loadImage(url),s=Math.min(w/img.width,h/img.height);c.drawImage(img,x+(w-img.width*s)/2,yy+(h-img.height*s)/2,img.width*s,img.height*s);return true;}catch{return false;}
 }
 async function figure(url,caption,height){
  if(!url)return;
  const cap=wrap(caption,CW,22).length*29+12;ensure(height+cap);
  if(await picture(url,M,y,CW,height)){y+=height+6;paragraph(caption,{size:22,color:GRAY,gap:8});}
 }
 async function diagram(model,caption,height){
  const frame=document.createElement('canvas');frame.width=1060;frame.height=height;
  paintEnergyDiagram(frame.getContext('2d'),model,{x:0,y:0,w:1060,h:height,academic:true});
  await figure(frame.toDataURL('image/png'),caption,height);
 }
 async function deformation(part,number){
  const entry=record.deformedViews?.[part];
  const legacy=record.evidence?.filter(e=>part==='I'?e.label.startsWith('I · ')&&e.label.endsWith('displacement'):e.label==='II · answerX').at(-1);
  const selected=entry??legacy;
  if(!selected)return;
  const amp=selected.amplification;
  const caption=bi('Figura '+number+'. Configuración deformada del estado real. ','Figure '+number+'. Deformed configuration under actual loads. ')+
   (finite(amp)?bi('Factor gráfico de amplificación: ','Graphical amplification factor: ')+fmt(amp,1)+'.':bi('Desplazamientos amplificados para facilitar su visualización.','Displacements magnified for clarity.'));
  await figure(selected.model??selected.panel??selected.view,caption,part==='I'?550:390);
 }
 const p=record.part1??{};
 page();
 paragraph(bi('ESTRUCTURAS I','STRUCTURES I'),{size:25,bold:true,color:RED,gap:5});
 paragraph(bi('Práctica de métodos energéticos','Energy methods laboratory exercise'),{size:46,bold:true,gap:7});
 paragraph(bi('Grado en Edificación · Curso 2026–2027','Degree in Building Engineering · Academic year 2026–2027'),{size:28,bold:true,gap:17});
 paragraph(bi('Grupo: ','Group: ')+(record.group||bi('Sin indicar','Not specified'))+'    ·    '+bi('Fecha: ','Date: ')+new Date(record.started).toLocaleDateString(languageLocale()),{size:25,gap:7});
 paragraph(bi('Integrantes: ','Group members: ')+(record.names?.join(' · ')||'—'),{size:25,gap:7});
 if(record.email)paragraph(bi('Correo de contacto: ','Contact email: ')+record.email,{size:23,gap:10});
 paragraph(bi('Departamento de Mecánica de Estructuras e Ingeniería Hidráulica. Escuela Técnica Superior de Ingeniería de Edificación. Universidad de Granada.','Department of Structural Mechanics and Hydraulic Engineering. School of Building Engineering. University of Granada.'),{size:23,color:GRAY,gap:14});
 heading(bi('1. Fundamentos teóricos','1. Theoretical foundations'),{major:true});
 paragraph(bi('El objetivo es determinar desplazamientos de estructuras articuladas mediante el principio de los trabajos virtuales (PTV) y el teorema de Castigliano, y contrastar los resultados con el método matricial de rigidez. Se supone comportamiento elástico lineal, pequeñas deformaciones, nudos articulados y cargas aplicadas en los nudos.','The aim is to determine displacements of pin-jointed structures using the principle of virtual work (PVW) and Castigliano’s theorem, and compare the results with the matrix stiffness method. Linear elasticity, small deformations, pin joints and nodal loads are assumed.'));
 sub(bi('1.1. Energía de deformación axial','1.1. Axial strain energy'));
 paragraph(bi('La energía almacenada en una barra de longitud L, sección A, módulo E y esfuerzo axil N constante se obtiene integrando la densidad de energía de deformación. Para el conjunto de barras:','The energy stored in a member of length L, area A, Young’s modulus E and constant axial force N follows from integrating the strain energy density. For the entire truss:'));
 formula('U = Σ Nᵢ² Lᵢ / (2 Eᵢ Aᵢ)');
 sub(bi('1.2. Principio de los trabajos virtuales','1.2. Principle of virtual work'));
 paragraph(bi('Se resuelve el estado real y un estado virtual que conserva los apoyos y contiene una única fuerza unitaria en el punto y dirección del desplazamiento buscado. Si nᵢ es el axil por unidad de fuerza, el desplazamiento conjugado es:','Solve the actual load case and a virtual load case retaining the supports and containing a single unit force at the point and in the direction of the required displacement. With nᵢ denoting axial force per unit load, the conjugate displacement is:'));
 formula('δ = Σ Nᵢ nᵢ Lᵢ / (Eᵢ Aᵢ)');
 sub(bi('1.3. Teorema de Castigliano','1.3. Castigliano’s theorem'));
 paragraph(bi('Se introduce una fuerza generalizada P, manteniendo las restantes componentes de carga. Por superposición, Nᵢ(P) = aᵢ + bᵢP. El desplazamiento conjugado resulta de derivar la energía respecto de P y evaluar en su valor real P₀.','Introduce a generalised force P, retaining the remaining load components. By superposition, Nᵢ(P) = aᵢ + bᵢP. The conjugate displacement follows by differentiating the strain energy with respect to P and evaluating at its actual value P₀.'));
 formula('δ = ∂U/∂P = Σ (aᵢ + bᵢP₀) bᵢ Lᵢ / (Eᵢ Aᵢ)');
 paragraph(bi('Convenio de signos: tracción positiva, compresión negativa; +X hacia la derecha y +Z hacia arriba. Expresar fuerzas en kN, longitudes en m, E en kN/m² y A en m². Multiplicar los desplazamientos por 1000 para obtener mm y las energías en kN·m por 1000 para obtener J. Si la fuerza auxiliar apunta en sentido negativo, cambiar el signo del desplazamiento conjugado al expresarlo en el sistema global.','Sign convention: positive tension, negative compression; +X rightwards and +Z upwards. Use kN, m, kN/m² and m² for forces, lengths, E and A. Multiply displacements by 1000 for mm and energies in kN·m by 1000 for J. If the auxiliary force points in the negative direction, reverse the sign of the conjugate displacement when expressing it in global axes.'),{size:24});
 heading(bi('2. Parte I. Resolución manual de una celosía','2. Part I. Hand analysis of a truss'),{major:true});
 sub(bi('Enunciado','Problem statement'));
 paragraph(bi('Se considera una celosía plana de acero compuesta por seis barras biarticuladas que conectan los cinco nudos A, B, C, D y E. La distancia horizontal entre las alineaciones de nudos es de 5 m y la altura total es de 8 m, dividida en dos tramos de 4 m. Los apoyos A y E son articulaciones exteriores que impiden las traslaciones horizontal y vertical. Todas las barras tienen sección constante A = 10 cm² y módulo de Young E = 210 GPa.','Consider a planar steel truss consisting of six pin-jointed members connecting nodes A, B, C, D and E. The horizontal distance between node alignments is 5 m and the total height is 8 m, divided into two 4 m segments. The external pin supports at A and E restrain both horizontal and vertical translations. All members have constant area A = 10 cm² and Young’s modulus E = 210 GPa.'));
 paragraph(bi('Sobre la alineación AC actúa una carga horizontal uniforme de 3 kN/m dirigida hacia +X, que debe sustituirse por fuerzas nodales equivalentes. En C actúa una fuerza vertical descendente de 10 kN y en D una fuerza de 10√2 kN inclinada 45° hacia abajo y hacia la izquierda. Se desprecia el peso propio.','A uniform horizontal load of 3 kN/m acts on AC in the +X direction and must be replaced by equivalent nodal forces. A downward vertical force of 10 kN acts at C, and a force of 10√2 kN inclined 45° downwards and to the left acts at D. Self-weight is neglected.'));
 await diagram(ENERGETICS_SMALL,bi('Figura 1. Geometría, apoyos y acciones del problema.','Figure 1. Problem geometry, supports and loads.'),435);
 sub(bi('Se pide','Required'));
 task('a','Obtener las cargas nodales equivalentes, determinar las reacciones y calcular los esfuerzos axiles de las seis barras en el estado real mediante equilibrio.','Obtain the equivalent nodal loads, determine reactions and calculate the actual axial forces of the six members using equilibrium.');
 task('b','Plantear el estado virtual adecuado, calcular sus axiles y determinar mediante PTV el desplazamiento horizontal uₓ(C).','Define the appropriate virtual load case, calculate its axial forces and determine the horizontal displacement uₓ(C) using PVW.');
 task('c','Introducir la carga generalizada P asociada al desplazamiento vertical de C. Expresar Nᵢ(P) = aᵢ + bᵢP, formular U(P) y determinar u_z(C) mediante Castigliano.','Introduce the generalised load P associated with the vertical displacement at C. Express Nᵢ(P) = aᵢ + bᵢP, formulate U(P) and determine u_z(C) using Castigliano’s theorem.');
 task('d','Contrastar los desplazamientos con la solución matricial e interpretar sus signos a partir de la deformada.','Compare the displacements with the matrix solution and interpret their signs using the deformed shape.');
 if(Object.keys(p.realAxials??{}).length){
  heading(bi('2.1. Resultados de la Parte I','2.1. Part I results'),{keep:120});
  sub(bi('Cargas nodales equivalentes','Equivalent nodal loads'));
  table([bi('Nudo','Node'),...ENERGETICS_SMALL.nodes.map(n=>n.id)],['fx','fz'].map(axis=>[axis==='fx'?'Fx (kN)':'Fz (kN)',...ENERGETICS_SMALL.nodes.map(n=>fmt(p.realLoads?.[n.id]?.[axis]??0))]),[210,170,170,170,170,170]);
  ensure(320);sub(bi('Axiles y coeficientes paramétricos','Axial forces and parametric coefficients'));
  table([bi('Barra','Member'),'L (m)','N (kN)','n','a (kN)','b'],ENERGETICS_SMALL.bars.map(b=>{
   const i=ENERGETICS_SMALL.nodes.find(n=>n.id===b.i),j=ENERGETICS_SMALL.nodes.find(n=>n.id===b.j);
   return [b.id+' ('+b.i+'–'+b.j+')',fmt(Math.hypot(j.x-i.x,j.z-i.z)),fmt(p.realAxials?.[b.id]),fmt(p.virtualAxials?.[b.id],5),fmt(p.castAxials?.['a:'+b.id]),fmt(p.castAxials?.['b:'+b.id],5)];
  }),[230,130,180,165,185,170]);
  if(p.parameter)paragraph(bi('Castigliano: carga P en ','Castigliano: load P at ')+p.parameter.nodeId+' · '+(p.parameter.sign>0?'+':'−')+p.parameter.axis.toUpperCase()+' · P₀ = '+fmt(p.parameter.P0)+' kN.',{size:24,gap:8});
  if(finite(p.displacements?.x)||finite(p.displacements?.z))formula('uₓ(C) = '+fmt(p.displacements?.x,5)+' mm     ·     u_z(C) = '+fmt(p.displacements?.z,5)+' mm');
  if(!interim)await deformation('I','2');
 }
 heading(bi('3. Parte II. Análisis de una pasarela peatonal','3. Part II. Analysis of a pedestrian footbridge'),{major:true});
 sub(bi('Enunciado','Problem statement'));
 paragraph(bi('Una pasarela de acero de 30 m de luz, 3 m de ancho y 3 m de canto está formada por dos celosías laterales idénticas tipo Pratt, unidas transversalmente por el tablero. Cada celosía consta de diez paneles de 3 m, 22 nudos y 41 barras. Se analiza una de las celosías en el plano XZ, con articulación en L00 (Ux = Uz = 0) y apoyo móvil en L10 (Uz = 0). Los nudos de los cordones inferior y superior se identifican mediante L y U, respectivamente.','A steel footbridge with a 30 m span, 3 m width and 3 m depth consists of two identical Pratt side trusses linked transversely by the deck. Each truss has ten 3 m panels, 22 nodes and 41 members. One truss is analysed in the XZ plane, with a pin at L00 (Ux = Uz = 0) and a roller at L10 (Uz = 0). Bottom and top chord nodes are identified by L and U, respectively.'));
 paragraph(bi('Se adopta E = 210 GPa y las siguientes áreas de sección: cordón inferior, 40 cm²; cordón superior, 30 cm²; montantes, 20 cm²; diagonales, 25 cm². Según IAP-11, §4.1.8, se considera una sobrecarga vertical de uso de 5 kN/m² y una fuerza horizontal longitudinal igual al 10 % de la carga vertical total. Se supone reparto simétrico entre las dos celosías y transferencia de las acciones a los nudos del cordón inferior. Se omiten peso propio, otras acciones y las comprobaciones de resistencia y estabilidad, propias del proyecto de una pasarela real.','Adopt E = 210 GPa and the following section areas: bottom chord, 40 cm²; top chord, 30 cm²; verticals, 20 cm²; diagonals, 25 cm². Under IAP-11, §4.1.8, consider a vertical imposed load of 5 kN/m² and a longitudinal horizontal force equal to 10% of the total vertical load. Assume symmetric distribution to the two trusses and transfer to the lower chord nodes. Self-weight, other actions, strength and stability checks required in real footbridge design are omitted.'));
 const frames=[
  ['Sobrecarga superficial','Area imposed load','5 kN/m² × 30 m × 3 m = 450 kN','5 kN/m² × 30 m × 3 m = 450 kN'],
  ['Reparto transversal','Transverse distribution','225 kN por celosía; ancho tributario: 1,5 m','225 kN per truss; tributary width: 1.5 m'],
  ['Carga lineal','Line load','5 × 1,5 = 7,5 kN/m por celosía','5 × 1.5 = 7.5 kN/m per truss'],
  ['Cargas nodales','Nodal loads','Extremos: 11,25 kN; interiores: 22,5 kN','Ends: 11.25 kN; interior nodes: 22.5 kN']
 ];
 // A compact storyboard using all four frames of the same in-app animation.
 const gridH=610;ensure(gridH+65);
 const start=y,cellW=(CW-20)/2,cellH=300;
 for(let k=0;k<4;k++){
  const frame=document.createElement('canvas');frame.width=768;frame.height=460;const fc=frame.getContext('2d');fc.fillStyle='#fff';fc.fillRect(0,0,768,460);paintFootbridgeContext(fc,k,1,{academic:true});
  const xx=M+(k%2)*(cellW+20),yy=start+Math.floor(k/2)*cellH;
  c.fillStyle=RULE;c.fillRect(xx,yy,cellW,1);
  font(23,true);c.fillStyle=INK;c.fillText((k+1)+'. '+bi(frames[k][0],frames[k][1]),xx+5,yy+26,cellW-10);
  // Crop only empty padding from the isometric canvas, not the structural geometry.
  c.drawImage(frame,35,90,640,330,xx+5,yy+31,cellW-10,(cellW-10)*330/640);
  font(21);c.fillStyle=GRAY;c.fillText(bi(frames[k][2],frames[k][3]),xx+5,yy+288,cellW-10);
 }
 y=start+gridH;
 paragraph(bi('Figura 3. Secuencia de transformación de la sobrecarga superficial en fuerzas nodales. La componente longitudinal se distribuye con el mismo criterio tributario.','Figure 3. Sequence transforming the area imposed load into nodal forces. The longitudinal component is distributed using the same tributary-width criterion.'),{size:22,color:GRAY,gap:12});
 const plan=document.createElement('canvas');plan.width=1600;plan.height=460;
 paintFootbridgePlan(plan.getContext('2d'),FOOTBRIDGE);
 await figure(plan.toDataURL('image/png'),bi('Figura 4. Alzado de la celosía lateral. Geometría, apoyos y numeración de los 22 nudos y las 41 barras.','Figure 4. Side truss elevation. Geometry, supports and identification of all 22 nodes and 41 members.'),305);
 sub(bi('Se pide','Required'));
 task('a','Determinar la carga lineal sobre cada celosía y obtener las componentes nodales equivalentes en los nudos extremos e interiores. Establecer los apoyos y calcular los axiles reales mediante el modelo matricial.','Determine the line load on each truss and equivalent nodal force components at end and interior nodes. Establish the supports and calculate actual axial forces using the matrix model.');
 task('b','Definir una fuerza virtual unitaria que permita determinar el desplazamiento vertical u_z(L05). Obtener los axiles virtuales correspondientes.','Define a unit virtual force for determining vertical displacement u_z(L05). Obtain the corresponding virtual axial forces.');
 task('c','Definir la fuerza generalizada P asociada al desplazamiento horizontal de U03 y obtener los coeficientes aᵢ y bᵢ de Nᵢ(P).','Define the generalised force P associated with horizontal displacement at U03 and obtain coefficients aᵢ and bᵢ of Nᵢ(P).');
 task('d','Importar las tablas de axiles en Excel. Calcular u_z(L05) por PTV y uₓ(U03) por Castigliano, mostrando las contribuciones de cada barra, y validar ambos resultados en la aplicación.','Import the axial force tables into Excel. Calculate u_z(L05) using PVW and uₓ(U03) using Castigliano’s theorem, showing each member’s contribution, and validate both results in the app.');
 paragraph(bi('Referencia normativa: Orden FOM/2842/2011, IAP-11, apartado 4.1.8 (BOE de 21/10/2011).','Regulatory reference: Order FOM/2842/2011, IAP-11, section 4.1.8 (Spanish Official Gazette, 21 October 2011).'),{size:21,color:GRAY,gap:8});
 if(large?.real){
  heading(bi('3.1. Resultados de la Parte II','3.1. Part II results'));
  if(large.virtual?.correct){
   paragraph(bi('PTV. Estado virtual: ','PVW. Virtual load case: ')+large.virtual.node+' · '+(large.virtual.sign===1?'+':'−')+large.virtual.axis.toUpperCase()+' · 1 kN. '+bi('La columna n recoge los axiles del estado auxiliar por unidad de fuerza.','Column n gives auxiliary axial forces per unit load.'),{size:24,gap:6});
   formula('u_z(L05) = sᵥ Σ Nᵢ nᵢ Lᵢ / (Eᵢ Aᵢ)');
  }
  if(large.param?.correct){
   paragraph(bi('Castigliano. Estado paramétrico: ','Castigliano. Parametric load case: ')+large.param.nodeId+' · '+(large.param.sign===1?'+':'−')+large.param.axis.toUpperCase()+' · P₀ = '+fmt(large.param.P0)+' kN. '+bi('Para cada barra, aᵢ es el axil con P = 0 y bᵢ es su variación por unidad de P.','For each member, aᵢ is the axial force at P = 0 and bᵢ is its change per unit P.'),{size:24,gap:6});
   formula('Nᵢ(P) = aᵢ + bᵢ · P');
   formula('uₓ(U03) = sₚ Σ (aᵢ + bᵢ P₀) bᵢ Lᵢ / (Eᵢ Aᵢ)');
   paragraph(bi('Los factores sᵥ y sₚ (±1) convierten el sentido auxiliar al eje global positivo. En P = P₀, Nᵢ(P₀) coincide con el axil real Nᵢ. Los desplazamientos de las expresiones se obtienen en m; multiplicar por 1000 para expresarlos en mm.','Factors sᵥ and sₚ (±1) convert the auxiliary direction to the positive global axis. At P = P₀, Nᵢ(P₀) equals the actual axial force Nᵢ. The expressions give displacements in m; multiply by 1000 to obtain mm.'),{size:23,gap:8});
  }
  if(!interim){
   const stages=[['virtual',bi('PTV · Estado virtual','PVW · Virtual load case')],['parameter',bi('Castigliano · Estado paramétrico','Castigliano · Parametric load case')]];
   const captures=stages.map(([stage,title])=>{
    const entry=(record.evidence??[]).findLast(e=>(e.part??e.label?.split(' · ')[0])==='II'&&(e.stage??e.label?.split(' · ').at(-1))===stage);
    return {entry,title,stage};
   }).filter(({entry})=>entry&&(entry.view||entry.model||entry.panel));
   for(const {entry,title} of captures){
    const url=entry.model??entry.panel??entry.view;
    const source=entry.model?bi('Alzado del estado calculado','Elevation of the calculated load case'):
      entry.panel?bi('Captura directa del panel','Direct application panel capture'):bi('Vista virtual del estudiante','Student virtual viewpoint');
    const height=entry.model?382:entry.panel?690:400;
    ensure(height+85);
    font(26,true);c.fillStyle=INK;c.textAlign='center';c.fillText(title,M+CW/2,y+28,CW);c.textAlign='left';y+=36;
    if(await picture(url,M,y,CW,height)){
      y+=height+6;font(21);c.fillStyle=GRAY;c.textAlign='center';c.fillText(source,M+CW/2,y+25,CW);c.textAlign='left';y+=36;
    }
   }
  }
  const rows=large.rows();
  // Keep the 41-member calculation table intact, with its own heading.
  ensure(1370);
  heading(bi('Tabla de axiles reales, virtuales y paramétricos','Actual, virtual and parametric axial force table'),{keep:100});
  table([bi('Barra','Member'),bi('Nudos','Nodes'),'L (m)','A (cm²)','N (kN)','n (—)','a (kN)','b (—)','N(P₀) (kN)'],rows.map(r=>[r.id,r.i+'–'+r.j,fmt(r.L),fmt(r.A*1e4),fmt(r.N),fmt(r.n,5),fmt(r.a),fmt(r.b,5),fmt(r.NP0)]),[88,154,90,100,124,111,125,106,162],{rowHeight:30,keepTogether:true});
  if(large.done){
   formula('u_z(L05) = '+fmt(large.answers.z,5)+' mm     ·     uₓ(U03) = '+fmt(large.answers.x,5)+' mm');
   if(!interim)await deformation('II','5');
  }
 }
 if(!interim){
  const captions={
   loads:['Cargas nodales equivalentes','Equivalent nodal loads'],
   realAxials:['Axiles del estado real','Actual axial forces'],
   virtualLoad:['Definición de la carga virtual','Definition of the virtual load'],
   virtualAxials:['Axiles del estado virtual','Virtual axial forces'],
   castLoad:['Definición de la carga P','Definition of load P'],
   castAxials:['Coeficientes de Castigliano','Castigliano coefficients'],
   displacement:['Desplazamiento validado','Validated displacement'],
   real:['Estado real','Actual load case'],
   virtual:['Estado virtual','Virtual load case'],
   parameter:['Estado paramétrico','Parametric load case'],
   answerZ:['Desplazamiento vertical por PTV','Vertical displacement using PVW'],
   answerX:['Desplazamiento horizontal por Castigliano','Horizontal displacement using Castigliano']
  };
  const evidence=(record.evidence??[]).filter(entry=>{const stage=entry.stage??entry.label?.split(' · ').at(-1),part=entry.part??entry.label?.split(' · ')[0];return captions[stage]&&!(large?.real&&part==='II'&&['virtual','parameter'].includes(stage))&&(entry.view||entry.model||entry.panel);});
  if(evidence.length){
   heading(bi('4. Registro gráfico de la práctica','4. Graphical record of the exercise'),{major:true,keep:160});
   paragraph(bi('Capturas directas de los paneles de StrucVerse tras cada validación, sin perspectiva ni fondo de realidad virtual. Las vistas del modelo se generan a partir de los estados calculados.','Direct captures of the StrucVerse panels after each validation, without perspective distortion or a virtual reality background. Model views are drawn from the calculated states.'),{size:24});
   for(const entry of evidence){
    const stage=entry.stage??entry.label.split(' · ').at(-1),part=entry.part??entry.label.split(' · ')[0],method=entry.method;
    const title=bi('Parte ','Part ')+part+' · '+bi(...captions[stage])+(stage==='displacement'&&method?' ('+(method==='PTV'?bi('PTV','PVW'):method)+')':'');
    const main=entry.panel??entry.model??entry.view;
    const pair=Boolean(entry.panel&&entry.controls);
    const height=pair?710:entry.panel?850:entry.model?410:400;
    const cap=wrap(title,CW,24,true).length*32+12;
    ensure(height+cap+44);
    paragraph(title,{size:24,bold:true,gap:6});
    const yy=y;
    if(pair){
     const cell=(CW-20)/2;
     await picture(main,M,yy,cell,height);
     await picture(entry.controls,M+cell+20,yy,cell,height);
    }else await picture(main,M,yy,CW,height);
    y=yy+height+6;font(21);c.fillStyle=GRAY;c.textAlign='center';
    c.fillText(entry.panel?bi('Paneles de la aplicación tras la validación','Application panels after validation'):entry.model?bi('Alzado del estado calculado','Elevation of the calculated load case'):bi('Vista virtual del estudiante','Student virtual viewpoint'),M+CW/2,y+23,CW);
    c.textAlign='left';y+=34;
   }
  }
  heading(bi('5. Ejercicios complementarios y entrega','5. Additional exercises and submission'),{major:true});
  paragraph(bi('Resolver las siguientes cuestiones a partir de las tablas de resultados incluidas en el guion y los archivos CSV adjuntos. No es necesario volver a utilizar la aplicación. Para cargas estáticas aplicadas gradualmente, el principio de conservación de la energía exige que el trabajo de las fuerzas exteriores sea igual a la energía de deformación almacenada.','Answer the following questions using the result tables in the handout and the attached CSV files. There is no need to reopen the app. For gradually applied static loads, the principle of conservation of energy requires the work of external forces to equal the stored strain energy.'));
  formula('U = Σ Nᵢ² Lᵢ / (2 Eᵢ Aᵢ) = ½ Σ (Fₓ uₓ + F_z u_z)');
  formula('ΔLᵢ = Nᵢ Lᵢ / (Eᵢ Aᵢ)');
  const questions=en?HOMEWORK_EN:HOMEWORK;
  for(let k=0;k<questions.length;k++)paragraph((k+1)+'. '+questions[k],{indent:20,gap:9});
  paragraph(bi('Entrega: enviar por correo electrónico el guion de la práctica con las respuestas desarrolladas a enriquegm@ugr.es. Incluir la identificación del grupo y sus integrantes, las expresiones utilizadas, los cálculos, las unidades y una breve interpretación de los resultados.','Submission: email the practice handout with your worked answers to enriquegm@ugr.es. Include the class group and its members, the expressions used, calculations, units and a brief interpretation of the results.'),{bold:true,size:24});
 }
 pages.push(encode());return jpegPagesToPDF(pages,Math.round(W*scale),Math.round(H*scale));
}
