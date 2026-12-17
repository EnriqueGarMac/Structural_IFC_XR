// Two linked pedagogical exercises in axial strain energy.
// All 2D coordinates are X/Z (Z upward), lengths in m, loads in kN,
// E in kN/m², sections in m². Results: displacements in m, U in kN·m.
// PART I reproduces Ejercicio_1.pdf (student-supplied reference) exactly:
// 3 kN/m horizontal on AC -> 6 kN at A/C and 12 kN at B, the consistent
// equivalent NODAL loads used by the hand solution of the provided document.
import {solveTruss2D} from './truss-solver.mjs';

export const ENERGETICS_SMALL=Object.freeze({
  id:'manual',name:'Parte I · Celosía de seis barras del enunciado',
  span_m:5,height_m:8,
  E_kN_m2:210e6,A_m2:.001,
  nodes:[
    {id:'A',x:0,z:0,fixX:true,fixZ:true},
    {id:'B',x:0,z:4},
    {id:'C',x:0,z:8},
    {id:'D',x:5,z:4},
    {id:'E',x:5,z:0,fixX:true,fixZ:true}
  ],
  bars:[['A','B'],['A','D'],['D','E'],['B','D'],['B','C'],['C','D']]
    .map(([i,j],k)=>({id:String(k+1),i,j,A_m2:.001,E_kN_m2:210e6})),
  loads:[
    {nodeId:'A',fx_kN:6,fz_kN:0},
    {nodeId:'B',fx_kN:12,fz_kN:0},
    {nodeId:'C',fx_kN:6,fz_kN:-10},
    {nodeId:'D',fx_kN:-10,fz_kN:-10}
  ],
  originalLoads:{
    distributed:[{from:'A',to:'C',qx_kN_m:3,qz_kN_m:0,label:'3 kN/m'}],
    point:[{nodeId:'C',fx_kN:0,fz_kN:-10,label:'10 kN'},
      {nodeId:'D',fx_kN:-10,fz_kN:-10,label:'10√2 kN'}]
  },
  givenLoads:[
    'Carga horizontal distribuida de 3 kN/m a lo largo de AC (8 m), sustituida en el cálculo de la celosía por 6 kN en A, 12 kN en B y 6 kN en C.',
    'Carga vertical de 10 kN hacia abajo en C.',
    'Carga inclinada de 10√2 kN en D, a 45°, dirigida hacia abajo y hacia la izquierda (Fx = −10 kN, Fz = −10 kN).'
  ],
  objectives:[
    {node:'C',axis:'x',positive:'derecha',method:'PTV'},
    {node:'C',axis:'z',positive:'arriba',method:'Castigliano'}
  ]
});

export function makeEnergeticsLarge(){
  // Pratt truss, 12 panels of 3 m, with one stable diagonal per panel:
  // 26 nodes, 49 bars, 3 external constraints. Manual joint-by-joint
  // resolution is deliberately time-consuming but the model stays determinate.
  const E_kN_m2=210e6,span_m=36,height_m=4;
  const nodes=[];
  for(let i=0;i<=12;i++)nodes.push({
    id:'L'+String(i).padStart(2,'0'),x:i*3,z:0,
    fixX:i===0,fixZ:i===0||i===12
  });
  for(let i=0;i<=12;i++)nodes.push({
    id:'U'+String(i).padStart(2,'0'),x:i*3,z:4
  });
  const areas={inferior:.004,superior:.003,vertical:.002,
    diagonal:.0025};
  const bars=[];
  const add=(i,j,kind)=>{
    bars.push({id:'B'+String(bars.length+1).padStart(2,'0'),i,j,
      kind,A_m2:areas[kind],E_kN_m2});
  };
  for(let i=0;i<12;i++){
    const a=String(i).padStart(2,'0'),b=String(i+1).padStart(2,'0');
    add('L'+a,'L'+b,'inferior');
    add('U'+a,'U'+b,'superior');
  }
  for(let i=0;i<=12;i++){
    const a=String(i).padStart(2,'0');
    add('L'+a,'U'+a,'vertical');
  }
  for(let i=0;i<12;i++){
    const a=String(i).padStart(2,'0'),b=String(i+1).padStart(2,'0');
    if(i<6)add('U'+a,'L'+b,'diagonal');
    else add('L'+a,'U'+b,'diagonal');
  }
  return {
    id:'digital',name:'Parte II · Celosía Pratt de 36 m',
    span_m,height_m,E_kN_m2,areas,
    nodes,bars,
    loads:[
      {nodeId:'L02',fx_kN:0,fz_kN:-18},
      {nodeId:'L04',fx_kN:0,fz_kN:-25},
      {nodeId:'L06',fx_kN:0,fz_kN:-30},
      {nodeId:'L08',fx_kN:0,fz_kN:-25},
      {nodeId:'L10',fx_kN:0,fz_kN:-18},
      {nodeId:'U06',fx_kN:9,fz_kN:0},
      {nodeId:'U09',fx_kN:6,fz_kN:0}
    ],
    givenLoads:[
      'Fz(L02,L04,L06,L08,L10) = −18, −25, −30, −25, −18 kN.',
      'Fx(U06) = +9 kN y Fx(U09) = +6 kN.',
      'Apoyo izquierdo L00 articulado (Ux = Uz = 0), derecho L12 móvil vertical (Uz = 0).'
    ],
    objectives:[
      {node:'L06',axis:'z',positive:'arriba',method:'PTV y Castigliano'},
      {node:'U08',axis:'x',positive:'derecha',method:'PTV (ampliación)'}
    ]
  };
}
export const ENERGETICS_LARGE=makeEnergeticsLarge();

export function solveEnergetics(model,objective=model.objectives[0]){
  const real=solveTruss2D(model,model.loads);
  const unitLoad={nodeId:objective.node,fx_kN:objective.axis==='x'?1:0,
    fz_kN:objective.axis==='z'?1:0};
  const virtual=solveTruss2D(model,[unitLoad]);
  const bars=real.bars.map((bar,i)=>{
    const source=model.bars[i],n=virtual.bars[i].axial_kN;
    const A=source.A_m2??model.A_m2;
    const E=source.E_kN_m2??model.E_kN_m2;
    const contribution_m=bar.axial_kN*n*bar.length_m/(E*A);
    const energy_kNm=bar.axial_kN**2*bar.length_m/(2*E*A);
    return {id:bar.id,i:bar.i,j:bar.j,length_m:bar.length_m,
      A_m2:A,E_kN_m2:E,N_kN:bar.axial_kN,n,
      contribution_m,energy_kNm};
  });
  const displacement=real.displacements.find(d=>d.nodeId===objective.node);
  const stiffnessDisplacement_m=displacement[
    objective.axis==='x'?'ux_m':'uz_m'];
  const ptvDisplacement_m=bars.reduce((sum,b)=>sum+b.contribution_m,0);
  const energy_kNm=bars.reduce((sum,b)=>sum+b.energy_kNm,0);
  // U(Q) = sum (N_i+Q*n_i)^2 Li/(2 Ei Ai); dU/dQ at Q=0
  // is precisely sum N_i n_i Li/(Ei Ai). Units: m when Q is kN.
  const castiglianoDisplacement_m=bars.reduce((sum,b)=>
    sum+b.N_kN*b.n*b.length_m/(b.E_kN_m2*b.A_m2),0);
  const residual_m=ptvDisplacement_m-stiffnessDisplacement_m;
  const equilibrium=real.equilibrium;
  return {model,objective,real,virtual,bars,energy_kNm,
    ptvDisplacement_m,castiglianoDisplacement_m,stiffnessDisplacement_m,
    residual_m,equilibrium,
    // More convenient for the class report; convert to mm only here.
    ptv_mm:ptvDisplacement_m*1000,
    castigliano_mm:castiglianoDisplacement_m*1000,
    matrix_mm:stiffnessDisplacement_m*1000,energy_J:energy_kNm*1000};
}
// Accept decimal and Excel scientific notation, without changing units.
export function parseEnergyNumber(input){
  const literal=String(input??'').trim().replaceAll('−','-').replace(',','.');
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(literal))return NaN;
  const value=Number(literal);
  return Number.isFinite(value)?value:NaN;
}
export function numericClose(input,reference,{rel=.025,abs=.015}={}){
  const value=parseEnergyNumber(input);
  return Number.isFinite(value)&&Math.abs(value-reference)<=
    Math.max(abs,Math.abs(reference)*rel);
}
export function evaluateEnergeticsPart1(answers){
  const resultX=solveEnergetics(ENERGETICS_SMALL,ENERGETICS_SMALL.objectives[0]);
  const resultZ=solveEnergetics(ENERGETICS_SMALL,ENERGETICS_SMALL.objectives[1]);
  const manual=resultX.real.bars;
  const reactions=resultX.real.reactions;
  const getReaction=(node,axis)=>{
    const row=reactions.find(r=>r.nodeId===node);
    return row?.[axis==='x'?'rx_kN':'rz_kN']??NaN;
  };
  const checks={
    equivalence:answers.loadEquivalent==='6-12-6',
    reactions:['A','E'].every(node=>['x','z'].every(axis=>
      numericClose(answers['R'+node+axis],getReaction(node,axis),
        {rel:.02,abs:.05}))),
    axial:manual.every(b=>numericClose(answers['N'+b.id],b.axial_kN,
      {rel:.02,abs:.045})),
    virtualX:resultX.bars.every(b=>numericClose(answers['nx'+b.id],b.n,
      {rel:.025,abs:.025})),
    contributions:resultX.bars.every(b=>numericClose(answers['cx'+b.id],
      b.contribution_m*1000,{rel:.035,abs:.015})),
    derivative:resultZ.bars.every(b=>numericClose(answers['nd'+b.id],-b.n,
      {rel:.025,abs:.025})),
    deltaX:numericClose(answers.deltaX,resultX.ptv_mm),
    deltaZ:numericClose(answers.deltaZ,resultZ.castigliano_mm),
    derivativeDown:numericClose(answers.castDown,-resultZ.castigliano_mm),
    castigliano:answers.derivation?.trim().length>=100,
    energy:numericClose(answers.energy,resultZ.energy_J,{rel:.025,abs:.03})
  };
  return {checks,correct:Object.values(checks).every(Boolean),
    correctCount:Object.values(checks).filter(Boolean).length,
    totalChecks:Object.keys(checks).length,
    resultX,resultZ};
}
export function evaluateEnergeticsPart2(answers){
  const solved=solveEnergetics(ENERGETICS_LARGE);
  const checks={
    structure:answers.systemType==='isostatic',
    virtual:answers.unitDirection==='z-positive',
    ptv:numericClose(answers.ptv,solved.ptv_mm,{rel:.02,abs:.05}),
    castigliano:numericClose(answers.castigliano,solved.castigliano_mm,
      {rel:.02,abs:.05}),
    matrix:numericClose(answers.matrix,solved.matrix_mm,{rel:.02,abs:.05}),
    energy:numericClose(answers.energy,solved.energy_J,{rel:.03,abs:.15}),
    comparison:answers.comparison?.trim().length>=120
  };
  return {checks,correct:Object.values(checks).every(Boolean),
    correctCount:Object.values(checks).filter(Boolean).length,
    totalChecks:Object.keys(checks).length,solved};
}
export function energeticsCSV(model,solved,includeSolution=false){
  const out=['tipo;id;nudo_i;nudo_j;L_m;A_cm2;E_kN_cm2;N_kN;n_unitario;NnL_EA_mm;U_J'];
  for(const bar of solved.bars){
    out.push(['barra',bar.id,bar.i,bar.j,bar.length_m,
      bar.A_m2*1e4,bar.E_kN_m2/1e4,
      includeSolution?bar.N_kN:'',
      includeSolution?bar.n:'',
      includeSolution?bar.contribution_m*1000:'',
      includeSolution?bar.energy_kNm*1000:''].join(';'));
  }
  return '\ufeff'+out.join('\r\n')+'\r\n';
}

