// XR checkpoint quiz corresponding to the two-part energetics practice.
// The desktop worksheet contains the full 6-bar state and the 49-bar table;
// in XR we check selected milestones rather than asking students to type
// every member force on a virtual keypad.
import {
  ENERGETICS_SMALL,ENERGETICS_LARGE,solveEnergetics
} from './energetics-practice.mjs';
const a=solveEnergetics(ENERGETICS_SMALL);
const vertical=solveEnergetics(ENERGETICS_SMALL,
  ENERGETICS_SMALL.objectives[1]);
const big=solveEnergetics(ENERGETICS_LARGE);
const n=id=>a.bars.find(bar=>bar.id===id);
const questions=[
  {stage:'PARTE I · CARGAS',title:'Carga horizontal equivalente en B (kN)',
    help:['AC tiene 8 m, con q = 3 kN/m.','En el nudo intermedio B confluyen dos tramos de 4 m.'],
    key:'equivalentB',expected:12},
  {stage:'PARTE I · ESTADO REAL',title:'Axil N1, barra A–B (kN)',
    help:['Tracción positiva.','Carga real combinada del documento.'],
    key:'N1',expected:n('1').N_kN},
  {stage:'PARTE I · ESTADO REAL',title:'Axil N2, barra A–D (kN)',
    help:['La barra mide √41 m.','Separa la carga diagonal en D.'],
    key:'N2',expected:n('2').N_kN},
  {stage:'PARTE I · VIRTUAL',title:'n6 con 1 kN horizontal en C',
    help:['Retira todas las cargas reales.','El esfuerzo n puede ser negativo.'],
    key:'nx6',expected:n('6').n},
  {stage:'PARTE I · PTV',title:'u horizontal del nudo C (mm)',
    help:['u_Cx = Σ N n L / EA.','El desplazamiento horizontal positivo es hacia la derecha.'],
    key:'deltaX',expected:a.ptv_mm},
  {stage:'PARTE I · CASTIGLIANO',title:'dN1/dP, P descendente en C',
    help:['N1(P) = 4,8 − P (kN).','Deriva respecto de la carga auxiliar descendente.'],
    key:'derivativeN1',expected:-1},
  {stage:'PARTE I · CASTIGLIANO',title:'Desplazamiento vertical C (mm)',
    help:['Coordenada z positiva hacia arriba.','Un desplazamiento descendente lleva signo negativo.'],
    key:'deltaZ',expected:vertical.castigliano_mm},
  {stage:'PARTE II · GEOMETRÍA',title:'¿Cuántas barras tiene la celosía?',
    help:['12 paneles de 3 m.','Cuenta cordones, montantes y diagonales.'],
    key:'largeBars',expected:ENERGETICS_LARGE.bars.length},
  {stage:'PARTE II · EQUILIBRIO',title:'Reacción vertical en L00 (kN)',
    help:['Hay dos apoyos y varias cargas verticales.','Incluye el viento horizontal en el balance de momentos.'],
    key:'largeReaction',expected:big.real.reactions.find(r=>r.nodeId==='L00').rz_kN},
  {stage:'PARTE II · PTV',title:'u_z del nudo L06 (mm)',
    help:['Carga virtual +1 kN hacia arriba en L06.','Usa las secciones correspondientes a cada familia.'],
    key:'largePTV',expected:big.ptv_mm},
  {stage:'PARTE II · ENERGÍA',title:'Energía U de la estructura (J)',
    help:['U = Σ N²L/(2EA).','E = 210 GPa y áreas de 20 a 40 cm².'],
    key:'largeEnergy',expected:big.energy_J},
  {stage:'PARTE II · CASTIGLIANO',title:'dU/dQ para Q vertical + en L06 (mm)',
    help:['N_i(Q) = N_i + Q n_i.','Debe coincidir con la flecha obtenida mediante PTV.'],
    key:'largeCastigliano',expected:big.castigliano_mm}
];
export class PTVXRQuiz{
  constructor(){this.reset();}
  get current(){return questions[this.index];}
  get part(){return this.index>=7?2:1;}
  input(key){
    if(this.done)return;
    if(key==='clear'){this.value='';return;}
    if(key==='sign'){this.value=this.value.startsWith('-')?this.value.slice(1):'-'+this.value;return;}
    if(key==='backspace'){this.value=this.value.slice(0,-1);return;}
    if(key==='.'&&this.value.includes('.'))return;
    if(this.value.length<13)this.value+=key;
  }
  submit(){
    if(this.done)return true;
    const q=this.current;
    const actual=Number(this.value);
    const ok=q.kind==='choice'?this.value===q.answer:
      this.value.trim()!==''&&Number.isFinite(actual)&&
      Math.abs(actual-q.expected)<=Math.max(.015,Math.abs(q.expected)*.06);
    this.attempts[this.index]=(this.attempts[this.index]||0)+1;
    if(!ok){
      this.feedback='Revisad signos y unidades. Intento '+this.attempts[this.index]+'.';
      return false;
    }
    this.answers[q.key||'prediction']=this.value;
    this.index++;
    this.value='';this.feedback='Respuesta validada.';
    if(this.index===questions.length){
      this.done=true;
      this.feedback='Ambas partes completadas en XR. Entregad la hoja grupal desde la web.';
    }
    return true;
  }
  startPart2(){this.index=7;this.value='';this.feedback='';this.done=false;}
  reset(){
    this.index=0;this.value='';this.answers={};this.done=false;
    this.feedback='';this.attempts={};this.startedAt=new Date().toISOString();
  }
  getSummary(){
    return {completed:this.done,answered:this.index,total:questions.length,
      attempts:{...this.attempts},
      totalAttempts:Object.values(this.attempts).reduce((a,b)=>a+b,0),
      startedAt:this.startedAt};
  }
}
export const PTV_XR_TOTAL=questions.length;
