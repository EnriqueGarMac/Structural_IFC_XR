import test from 'node:test';
import assert from 'node:assert/strict';
import {solveTruss2D} from '../src/truss-solver.mjs';
import {
  ENERGETICS_SMALL,ENERGETICS_LARGE,solveEnergetics,
  evaluateEnergeticsPart1,evaluateEnergeticsPart2,energeticsCSV
} from '../src/energetics-practice.mjs';
import {readFileSync} from 'node:fs';
const close=(actual,expected,tol=1e-8)=>Math.abs(actual-expected)<tol;
test('part I reproduces exactly the submitted six-bar A–E truss and nodal equivalents',()=>{
  const m=ENERGETICS_SMALL;
  assert.equal(m.nodes.length,5);
  assert.equal(m.bars.length,6);
  assert.deepEqual(m.bars.map(b=>b.i+'-'+b.j),[
    'A-B','A-D','D-E','B-D','B-C','C-D']);
  assert.deepEqual(m.loads,[
    {nodeId:'A',fx_kN:6,fz_kN:0},
    {nodeId:'B',fx_kN:12,fz_kN:0},
    {nodeId:'C',fx_kN:6,fz_kN:-10},
    {nodeId:'D',fx_kN:-10,fz_kN:-10}
  ]);
  assert.equal(m.E_kN_m2,210e6);
  assert.equal(m.A_m2,.001);
  assert.ok(close(m.bars[1].A_m2*1e4,10));
  assert.equal(m.nodes.filter(n=>n.fixX).length,2);
});
test('the hand reference agrees with the PDF and global stiffness calculation',()=>{
  const x=solveEnergetics(ENERGETICS_SMALL);
  const z=solveEnergetics(ENERGETICS_SMALL,ENERGETICS_SMALL.objectives[1]);
  assert.ok(close(x.ptv_mm,1.18769396,1e-5),String(x.ptv_mm));
  assert.ok(close(z.ptv_mm,-.1980952381,1e-5),String(z.ptv_mm));
  assert.ok(close(x.matrix_mm,x.ptv_mm,1e-8));
  assert.ok(close(z.castigliano_mm,z.ptv_mm,1e-8));
  assert.ok(close(x.bars[0].N_kN,-5.2,1e-8));
  assert.ok(close(x.bars[1].N_kN,10.2449987799,1e-7));
  assert.ok(close(x.bars[2].N_kN,-21.2,1e-8));
  assert.ok(close(z.bars[0].n,1,1e-8));
  assert.ok(close(z.bars[4].n,1,1e-8));
  assert.ok(close(z.energy_J,9.009981845,1e-5));
  assert.ok(close(x.equilibrium.fx_kN,0,1e-8));
  assert.ok(close(x.equilibrium.fz_kN,0,1e-8));
  assert.ok(close(x.equilibrium.moment_kNm,0,1e-8));
});
test('part I correction checks each of the six energy contributions and derivatives',()=>{
  const s=solveEnergetics(ENERGETICS_SMALL);
  const z=solveEnergetics(ENERGETICS_SMALL,ENERGETICS_SMALL.objectives[1]);
  const answers={
    loadEquivalent:'6-12-6',
    deltaX:String(s.ptv_mm),deltaZ:String(z.castigliano_mm),
    castDown:String(-z.castigliano_mm),energy:String(s.energy_J),
    derivation:'Castigliano: U(P) es la suma de las energías de las seis barras. '+
      'Cada término incluye N_i(P) al cuadrado y al derivar aparece '+
      'N_i(P) por la derivada dN_i/dP. El desplazamiento es positivo abajo.'
  };
  for(const node of ['A','E']){
    const r=s.real.reactions.find(item=>item.nodeId===node);
    answers['R'+node+'x']=String(r.rx_kN);
    answers['R'+node+'z']=String(r.rz_kN);
  }
  for(const b of s.bars){
    answers['N'+b.id]=String(b.N_kN);
    answers['nx'+b.id]=String(b.n);
    answers['cx'+b.id]=String(b.contribution_m*1000);
  }
  for(const b of z.bars)answers['nd'+b.id]=String(-b.n);
  const grade=evaluateEnergeticsPart1(answers);
  assert.equal(grade.correct,true,JSON.stringify(grade.checks));
  assert.equal(grade.correctCount,grade.totalChecks);
  assert.equal(evaluateEnergeticsPart1({...answers,deltaX:''}).correct,false);
  assert.equal(evaluateEnergeticsPart1({...answers,nd1:'1'}).checks.derivative,false);
  assert.equal(evaluateEnergeticsPart1({...answers,RAx:'0'}).checks.reactions,false);
  assert.equal(evaluateEnergeticsPart1({...answers,cx4:''}).checks.contributions,false);
});
test('part II Pratt has 26 nodes, 49 bars, varying EA, and 3 restraints',()=>{
  const m=ENERGETICS_LARGE;
  assert.equal(m.nodes.length,26);
  assert.equal(m.bars.length,49);
  assert.equal(m.span_m,36);
  assert.equal(m.height_m,4);
  const constraints=m.nodes.reduce((sum,n)=>sum+Number(!!n.fixX)+Number(!!n.fixZ),0);
  assert.equal(constraints,3);
  assert.equal(m.bars.length+constraints,2*m.nodes.length);
  assert.equal(new Set(m.bars.map(b=>b.A_m2)).size,4);
  assert.equal(m.loads.length,7);
});
test('part II PTV, Castigliano, matrix and centered derivative coincide',()=>{
  const m=ENERGETICS_LARGE,s=solveEnergetics(m);
  assert.ok(close(s.ptv_mm,s.matrix_mm,1e-7),String(s.residual_m));
  assert.ok(close(s.ptv_mm,s.castigliano_mm,1e-7));
  assert.ok(close(s.ptv_mm,-21.4616815476,1e-4));
  assert.ok(close(s.energy_J,990.335019841,1e-4));
  assert.ok(close(s.equilibrium.fx_kN,0,1e-7));
  assert.ok(close(s.equilibrium.fz_kN,0,1e-7));
  assert.ok(close(s.equilibrium.moment_kNm,0,1e-6));
  const dq=.01;
  const energy=delta=>{
    const loads=[...m.loads,{nodeId:'L06',fx_kN:0,fz_kN:delta}];
    const r=solveTruss2D(m,loads);
    return r.bars.reduce((sum,b,i)=>{
      const p=m.bars[i];
      return sum+b.axial_kN*b.axial_kN*b.length_m/
        (2*p.E_kN_m2*p.A_m2);
    },0);
  };
  const cast=(energy(dq)-energy(-dq))/(2*dq);
  assert.ok(close(cast,s.ptvDisplacement_m,1e-9));
  const check=evaluateEnergeticsPart2({
    systemType:'isostatic',unitDirection:'z-positive',
    ptv:String(s.ptv_mm),castigliano:String(s.castigliano_mm),
    matrix:String(s.matrix_mm),energy:String(s.energy_J),
    comparison:'La carga virtual unitaria es positiva hacia arriba en L06. '+
      'PTV y Castigliano coinciden porque ambos derivan la energía de las '+
      'deformaciones axiles, y la matriz de rigidez verifica la solución. '+
      'Cada barra usa su propia sección y EA.'
  });
  assert.equal(check.correct,true,JSON.stringify(check.checks));
  assert.equal(evaluateEnergeticsPart2({...{
    systemType:'isostatic',unitDirection:'z-positive',
    ptv:s.ptv_mm,castigliano:s.castigliano_mm,matrix:s.matrix_mm,energy:s.energy_J,
    comparison:'La carga virtual unitaria es positiva hacia arriba en L06. '+
      'PTV y Castigliano coinciden porque ambos derivan la energía de las '+
      'deformaciones axiles, y la matriz de rigidez verifica la solución. '+
      'Cada barra usa su propia sección y EA.'
  },unitDirection:'z-negative'}).checks.virtual,false);
});
test('blank 49-bar worksheet never leaks solution values before intentional comparison',()=>{
  const s=solveEnergetics(ENERGETICS_LARGE);
  const blank=energeticsCSV(ENERGETICS_LARGE,s);
  const solved=energeticsCSV(ENERGETICS_LARGE,s,true);
  assert.equal(blank.trim().split('\r\n').length,50);
  assert.equal(solved.trim().split('\r\n').length,50);
  assert.ok(blank.includes('B49'));
  assert.ok(solved.includes(String(s.bars[0].N_kN)));
  assert.ok(!blank.includes(String(s.bars[0].N_kN)));
});
test('teaching UI and XR quiz both use the same two-part source',()=>{
  const ui=readFileSync(new URL('../src/ptv-castigliano-ui.js',import.meta.url),'utf8');
  const xr=readFileSync(new URL('../src/ptv-xr-quiz.mjs',import.meta.url),'utf8');
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(ui,/evaluateEnergeticsPart1/);
  assert.match(ui,/evaluateEnergeticsPart2/);
  assert.match(ui,/Recentrar la celosía en el visor 3D/);
  assert.match(ui,/data-energy-part/);
  assert.match(xr,/ENERGETICS_SMALL,ENERGETICS_LARGE,solveEnergetics/);
  assert.match(main,/setupPTVCastigliano\(app,\{modelLabel:setModelLabel\}\)/);
});
