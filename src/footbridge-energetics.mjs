import {solveTruss2D} from './truss-solver.mjs';
import {numericClose,parseEnergyNumber} from './energetics-practice.mjs';
export const FOOTBRIDGE_DATA={span:30,width:3,height:3,panels:10,panel:3,q:5,horizontalRatio:.1,E:210e6};
export function makeFootbridge(){
 const d=FOOTBRIDGE_DATA,nodes=[],bars=[],loads=[],areas={inferior:.004,superior:.003,vertical:.002,diagonal:.0025};
 const id=(p,i)=>p+String(i).padStart(2,'0');
 for(const p of ['L','U'])for(let i=0;i<=d.panels;i++)nodes.push({id:id(p,i),x:i*d.panel,z:p==='L'?0:d.height,fixX:p==='L'&&i===0,fixZ:p==='L'&&(i===0||i===d.panels)});
 const add=(i,j,kind)=>bars.push({id:'B'+String(bars.length+1).padStart(2,'0'),i,j,kind,A_m2:areas[kind],E_kN_m2:d.E});
 for(let i=0;i<d.panels;i++){add(id('L',i),id('L',i+1),'inferior');add(id('U',i),id('U',i+1),'superior');}
 for(let i=0;i<=d.panels;i++)add(id('L',i),id('U',i),'vertical');
 for(let i=0;i<d.panels;i++)if(i<d.panels/2)add(id('U',i),id('L',i+1),'diagonal');else add(id('L',i),id('U',i+1),'diagonal');
 for(let i=0;i<=d.panels;i++){const f=d.q*d.width/2*d.panel*((i===0||i===d.panels)?.5:1);loads.push({nodeId:id('L',i),fx_kN:f*d.horizontalRatio,fz_kN:-f});}
 return {id:'footbridge',name:'Parte II · Pasarela peatonal Pratt de 30 m',span_m:d.span,height_m:d.height,width_m:d.width,E_kN_m2:d.E,areas,nodes,bars,loads,objectives:[{node:'L05',axis:'z',method:'PTV'},{node:'U03',axis:'x',method:'Castigliano'}]};
}
export const FOOTBRIDGE=makeFootbridge();
const clone=ls=>ls.map(l=>({...l}));
const csvTable=(headers,rows)=>'\ufeff'+[headers,...rows].map(row=>row.map(v=>typeof v==='number'?String(Number(v.toPrecision(11))):String(v??'')).join(';')).join('\r\n');
export const HOMEWORK=[
 'Parte I. Calcula la energía de deformación axial de las barras 2 y 5 y la energía total de las seis barras. Expresa los resultados en J.',
 'Parte II. Calcula la variación de longitud de las barras B09 y B10 en el estado real. Expresa el resultado en mm e indica si cada barra se alarga o se acorta.',
 'Parte II. Calcula la energía de deformación de cada barra y la energía total. Identifica la barra que almacena más energía y su porcentaje respecto del total.',
 'Parte II. Verifica el principio de conservación de la energía comparando la energía de deformación total con el trabajo de las fuerzas exteriores aplicadas gradualmente. Utiliza las tablas de axiles y de cargas y desplazamientos nodales adjuntas. Expresa ambas magnitudes en J y calcula su diferencia relativa.'
];
export const HOMEWORK_EN=[
 'Part I. Calculate the axial strain energy of members 2 and 5 and the total strain energy of the six members. Express the results in J.',
 'Part II. Calculate the change in length of members B09 and B10 under actual loads. Express the results in mm and state whether each member elongates or shortens.',
 'Part II. Calculate the strain energy of each member and the total strain energy. Identify the member storing the most energy and its percentage of the total.',
 'Part II. Verify the principle of conservation of energy by comparing total strain energy with the work of the gradually applied external forces. Use the attached axial force and nodal load and displacement tables. Express both quantities in J and calculate their relative difference.'
];
export const PRACTICE_GROUPS=['A','B','C'];
export const MAX_PRACTICE_STUDENTS=7;
export function groupValidationError(names,email,group){
 const ns=names.map(n=>n.trim()).filter(Boolean);
 if(!PRACTICE_GROUPS.includes(group))return 'Selecciona el grupo A, B o C.';
 if(!ns.length)return 'Introduce al menos un estudiante.';
 if(ns.length>MAX_PRACTICE_STUDENTS)return 'El grupo admite un máximo de 7 estudiantes.';
 if(ns.some(n=>n.split(/\s+/).length<2))return 'Introduce nombre y apellido de cada estudiante.';
 if(email.trim()&&!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email.trim()))return 'Introduce una dirección @gmail.com válida.';
 return '';
}
export function validGroup(names,email,group){return !groupValidationError(names,email,group);}
export class FootbridgePractice{
 constructor(){this.stage='real';this.node=null;this.direction=null;this.real=null;this.virtual=null;this.param=null;this.coefficients=null;this.answers={};this.feedback='';this.value='';this.page=0;this.view='deformation';this.amp=1;this.inspect=true;this.history=[];}
 get choosing(){return ['virtual','parameter'].includes(this.stage);}
 get done(){return this.stage==='complete';}
 get tablesReady(){return Boolean(this.real&&this.virtual?.correct&&this.param?.correct&&this.coefficients?.length===FOOTBRIDGE.bars.length&&this.rows().every(r=>[r.L,r.A,r.E,r.N,r.n,r.a,r.b,r.NP0].every(Number.isFinite)));}
 get target(){return FOOTBRIDGE.objectives[this.stage==='parameter'?1:0];}
 selectNode(id){if(!this.choosing||!FOOTBRIDGE.nodes.some(n=>n.id===id))return false;this.node=id;this.direction=null;return true;}
 choose(axis,sign){if(!this.choosing||!this.node||!['x','z'].includes(axis)||![-1,1].includes(sign))return false;this.direction={axis,sign};return true;}
 unit(){return {nodeId:this.node,fx_kN:this.direction?.axis==='x'?this.direction.sign:0,fz_kN:this.direction?.axis==='z'?this.direction.sign:0};}
 calculate(){
  if(this.stage==='real'){this.real=solveTruss2D(FOOTBRIDGE,FOOTBRIDGE.loads);this.stage='realReview';this.feedback='Axiles reales calculados.';return true;}
  if(!this.choosing||!this.node||!this.direction)return false;
  const {axis,sign}=this.direction,t=this.target;
  const correct=this.node===t.node&&axis===t.axis;
  const unit=this.unit(),aux=solveTruss2D(FOOTBRIDGE,[unit]);
  if(this.stage==='virtual'){
   this.virtual={node:this.node,axis,sign,result:aux,correct};
   this.stage='virtualReview';this.feedback=correct?'Estado virtual correcto.':'Estado calculado, pero no corresponde al desplazamiento pedido.';
  }else{
   const key=axis==='x'?'fx_kN':'fz_kN',original=FOOTBRIDGE.loads.find(l=>l.nodeId===this.node)?.[key]??0;
   const P0=original/sign;
   this.param={nodeId:this.node,axis,sign,original,P0,correct};
   this.coefficients=this.real.bars.map((b,i)=>({id:b.id,a:b.axial_kN-aux.bars[i].axial_kN*P0,b:aux.bars[i].axial_kN}));
   this.stage='parameterReview';this.feedback=correct?'Estado paramétrico correcto.':'Estado calculado, pero no corresponde al desplazamiento pedido.';
  }
  this.page=0;return true;
 }
 next(){
  if(this.stage==='realReview')this.stage='virtual';
  else if(this.stage==='virtualReview')this.stage=this.virtual.correct?'parameter':'virtual';
  else if(this.stage==='parameterReview')this.stage=this.param.correct?'answerZ':'parameter';
  else return false;
  this.node=null;this.direction=null;this.value='';this.page=0;this.feedback='';return true;
 }
 get previousStage(){return {realReview:'real',virtual:'real',virtualReview:'virtual',parameter:'virtual',parameterReview:'parameter',answerZ:'parameter',answerX:'answerZ',complete:'answerX'}[this.stage]??null;}
 previous(){
  const target=this.previousStage;if(!target)return false;
  const oldVirtual=this.virtual,oldParam=this.param;
  this.stage=target;this.node=null;this.direction=null;this.value='';this.page=0;
  if(target==='real'){this.real=null;this.virtual=null;}
  if(target==='virtual'){
   this.node=oldVirtual?.node??null;this.direction=oldVirtual?{axis:oldVirtual.axis,sign:oldVirtual.sign}:null;this.virtual=null;
  }
  if(['real','virtual','parameter'].includes(target)){
   if(target==='parameter'){this.node=oldParam?.nodeId??null;this.direction=oldParam?{axis:oldParam.axis,sign:oldParam.sign}:null;}
   this.param=null;this.coefficients=null;this.answers={};
  }else if(target==='answerZ'){
   this.value=String(this.answers.z??'');this.answers={};
  }else if(target==='answerX'){
   this.value=String(this.answers.x??'');delete this.answers.x;
  }
  this.feedback='Etapa reabierta. Revisa y vuelve a validar.';
  return true;
 }
 expected(axis){const t=FOOTBRIDGE.objectives.find(o=>o.axis===axis);return this.real.displacements.find(d=>d.nodeId===t.node)[axis==='x'?'ux_m':'uz_m']*1000;}
 submit(){
  const axis=this.stage==='answerZ'?'z':this.stage==='answerX'?'x':null;if(!axis)return false;
  const value=parseEnergyNumber(this.value),expected=this.expected(axis),tolerance={rel:.025,abs:.03};
  if(!numericClose(value,expected,tolerance)){
   this.feedback=!Number.isFinite(value)?'Introduce un número en mm (decimal o notación científica).':
    numericClose(value*1000,expected,tolerance)?'Comprueba las unidades: si tu resultado está en m, multiplícalo por 1000 para expresarlo en mm.':
    'Revisa signo, unidades y sumatorio.';
   return false;
  }
  this.answers[axis]=value;this.value='';this.stage=axis==='z'?'answerX':'complete';this.feedback='Desplazamiento validado.';return true;
 }
 teacherPass(){
  if(this.stage==='real')return this.calculate();
  if(this.choosing){const t=this.target;this.selectNode(t.node);this.choose(t.axis,1);return this.calculate();}
  if(this.stage==='answerZ'||this.stage==='answerX'){this.value=String(this.expected(this.stage==='answerZ'?'z':'x'));return this.submit();}
  return this.next();
 }
 visualLoads(){
  if(this.stage==='virtual'||this.stage==='virtualReview')return this.node&&this.direction?[this.unit()]:this.virtual&&this.stage==='virtualReview'?[{nodeId:this.virtual.node,fx_kN:this.virtual.axis==='x'?this.virtual.sign:0,fz_kN:this.virtual.axis==='z'?this.virtual.sign:0}]:[];
  return clone(FOOTBRIDGE.loads);
 }
 visualParameter(){if(this.stage==='parameter'&&this.node&&this.direction){const {axis,sign}=this.direction;return {nodeId:this.node,axis,sign,original:FOOTBRIDGE.loads.find(l=>l.nodeId===this.node)?.[axis==='x'?'fx_kN':'fz_kN']??0};}return this.stage==='parameterReview'?this.param:null;}
 rows(){if(!this.real)return [];return this.real.bars.map((b,i)=>{const src=FOOTBRIDGE.bars[i];return {id:b.id,i:src.i,j:src.j,L:b.length_m,A:src.A_m2,E:src.E_kN_m2,N:b.axial_kN,n:this.virtual?.correct?this.virtual.result.bars[i].axial_kN:null,a:this.param?.correct?this.coefficients[i].a:null,b:this.param?.correct?this.coefficients[i].b:null,NP0:this.param?.correct?this.coefficients[i].a+this.coefficients[i].b*this.param.P0:null};});}
 nodalCSV(){
  if(!this.done)return '';
  return csvTable(['Nudo','Fx [kN]','Fz [kN]','Ux [mm]','Uz [mm]'],this.real.displacements.map(d=>{
   const l=FOOTBRIDGE.loads.find(l=>l.nodeId===d.nodeId);
   return [d.nodeId,l?.fx_kN??0,l?.fz_kN??0,d.ux_m*1000,d.uz_m*1000];
  }));
 }
 csv(){
  if(!this.tablesReady)return '';
  // Preserve the actual chosen auxiliary directions in the seven columns.
  // Students convert the conjugate displacement to the global axis using the displayed sign.
  return csvTable(['Barra','L [m]','A [m2]','E [kN/m2]','N real [kN]','N virtual [kN]','dN/dP [-]'],
   this.rows().map(r=>[r.id,r.L,r.A,r.E,r.N,r.n,r.b]));
 }
 axialCSV(){
  if(!this.done)return '';
  return csvTable(['Barra','L [m]','A [m2]','E [kN/m2]','N real [kN]'],this.rows().map(r=>[r.id,r.L,r.A,r.E,r.N]));
 }
}
