import test from 'node:test';
import assert from 'node:assert/strict';
import {EnergeticsGuided,energyCalculate,castiglianoParameter,parameterLoads,energyDisplayNumber} from '../src/energetics-guided.mjs';
import {ENERGETICS_SMALL,solveEnergetics} from '../src/energetics-practice.mjs';
test('calculator evaluates degrees, arithmetic and roots without arbitrary code',()=>{
 assert.equal(energyCalculate('10*sqrt(2)*cos(45)'),10);
 assert.equal(energyCalculate('-10*sqrt(2)*sin(45)'),-10);
 assert.equal(energyCalculate('3*(4/2)'),6);
 assert.throws(()=>energyCalculate('1/0'));assert.throws(()=>energyCalculate('alert(1)'));
});
test('all loads and axials must be checked before results and virtual state',()=>{
 const g=new EnergeticsGuided();assert.deepEqual(g.visualLoads(),[]);assert.equal(g.verify(),false);
 for(const l of ENERGETICS_SMALL.loads){g.selectNode(l.nodeId);g.expression=String(l.fx_kN);assert.ok(g.save());g.edit('fz');g.expression=String(l.fz_kN);assert.ok(g.save());}
 assert.ok(g.verify());assert.equal(g.stage,'realAxials');assert.equal(g.visualState().guidedDiagram,false);
 assert.equal(g.verify(),false);
 const a=solveEnergetics(ENERGETICS_SMALL);
 for(const b of a.bars){g.edit(b.id);g.expression=String(b.N_kN);assert.ok(g.save());}
 assert.ok(g.verify());assert.equal(g.stage,'realReview');assert.ok(g.visualState().guidedDiagram);
 assert.equal(g.canDeform,false);assert.ok(g.next());assert.deepEqual(g.visualLoads(),[]);
 for(let i=0;i<2;i++){
  const o=ENERGETICS_SMALL.objectives[i],sol=solveEnergetics(ENERGETICS_SMALL,o);
  if(i===0){
   g.selectNode('D');g.expression='1';g.save();assert.equal(g.verify(),false);
   g.selectNode('D');g.expression='0';g.save();
   g.selectNode('C');g.edit('fx');g.expression='1';g.save();
   assert.ok(g.verify());assert.equal(g.stage,'virtualAxials');
   assert.equal(g.verify(),false);
   for(const b of sol.bars){g.edit(b.id);g.expression=String(b.n);g.save();}
  }else{
   assert.equal(g.stage,'castLoad');assert.deepEqual(g.visualLoads(),ENERGETICS_SMALL.loads);
   g.selectNode('D');g.chooseParameter('z',-1);assert.equal(g.verify(),false);
   g.selectNode('C');g.chooseParameter('z',-1);assert.ok(g.verify());
   assert.equal(g.stage,'castAxials');assert.equal(g.parameter.P0,10);assert.equal(g.verify(),false);
   for(const b of sol.bars){g.edit('a:'+b.id);g.expression=String(b.N_kN+10*b.n);g.save();g.edit('b:'+b.id);g.expression=String(-b.n);g.save();}
  }
  assert.ok(g.verify());assert.equal(g.stage,'displacement');assert.equal(g.canDeform,false);
  g.edit('delta');g.expression=String(sol.ptv_mm);g.save();assert.ok(g.verify());
  assert.equal(g.canDeform,true);assert.ok(g.visualState().guidedDeformed);
  assert.equal(g.visualState().guidedDiagram,false);
  g.next();
 }
 assert.equal(g.stage,'complete');
});

test('calculator moves from horizontal to vertical component without another controller selection',()=>{
 const g=new EnergeticsGuided();g.selectNode('C');g.expression='3*(4/2)';g.save();
 assert.equal(g.field,'fz');assert.equal(g.calculator,true);assert.equal(g.node,'C');
 g.expression='-10';g.save();assert.equal(g.calculator,false);
 assert.deepEqual(g.realLoads.C,{fx:6,fz:-10});
});

test('global axes remain visible in every guided stage; selection clears on validation',()=>{
 const g=new EnergeticsGuided();
 assert.equal(g.visualState().guidedAxes,true);
 assert.equal(g.visualState().guidedSelectedNode,null);
 g.selectNode('D');assert.equal(g.visualState().guidedSelectedNode,'D');
 g.stage='realAxials';assert.equal(g.visualState().guidedAxes,true);
 assert.equal(g.visualState().guidedSelectedNode,null);
});

test('P replaces one component only, or adds a new one without altering other loads',()=>{
 const loads=ENERGETICS_SMALL.loads;
 const p=castiglianoParameter(loads,'C','z',-1);
 assert.equal(p.P0,10);
 assert.deepEqual(parameterLoads(loads,p,p.P0),loads);
 const zero=parameterLoads(loads,p,0);
 assert.equal(zero.find(l=>l.nodeId==='C').fz_kN,0);
 assert.equal(zero.find(l=>l.nodeId==='C').fx_kN,6);
 const newP=castiglianoParameter(loads,'B','z',1);
 assert.equal(newP.P0,0);
 assert.deepEqual(parameterLoads(loads,newP,2).find(l=>l.nodeId==='B'),{nodeId:'B',fx_kN:12,fz_kN:2});
 assert.equal(loads.find(l=>l.nodeId==='C').fz_kN,-10);
});

test('teacher shortcut fills and validates exactly one stage at a time through both objectives',()=>{
 const g=new EnergeticsGuided();
 for(const [stage,next] of [['loads','realAxials'],['realAxials','realReview']]){
  assert.equal(g.stage,stage);assert.ok(g.completeCurrentStage());assert.equal(g.stage,next);
 }
 assert.equal(g.canDeform,false);assert.equal(g.completeCurrentStage(),false);g.next();
 for(const [stage,next] of [['virtualLoad','virtualAxials'],['virtualAxials','displacement'],['displacement','objectiveReview']]){
  assert.equal(g.stage,stage);assert.ok(g.completeCurrentStage());assert.equal(g.stage,next);
 }
 assert.ok(g.visualState().guidedDeformed);assert.ok(g.canInspectNodes);
 g.next();
 for(const [stage,next] of [['castLoad','castAxials'],['castAxials','displacement'],['displacement','objectiveReview']]){
  assert.equal(g.stage,stage);assert.ok(g.completeCurrentStage());assert.equal(g.stage,next);
 }
 assert.equal(g.parameter.P0,10);assert.ok(g.visualState().guidedDeformed);
 assert.ok(g.next());assert.equal(g.stage,'complete');
});

test('manual PTV and Castigliano accept either direction and preserve global displacement',()=>{
 for(const sv of [-1,1])for(const sp of [-1,1]){
  const g=new EnergeticsGuided();
  assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());assert.ok(g.next());
  g.virtualLoads={C:{fx:sv,fz:0}};
  assert.ok(g.verify());assert.equal(g.virtualSign,sv);
  assert.equal(g.visualLoads().find(l=>l.nodeId==='C').fx_kN,sv);
  assert.ok(g.completeCurrentStage());
  const sol=g.solution;
  for(const b of sol.bars)assert.ok(Math.abs(g.virtualAxials[b.id]-sv*b.n)<1e-10);
  assert.ok(g.completeCurrentStage());assert.ok(g.next());
  g.selectNode('C');g.chooseParameter('z',sp);
  assert.ok(g.verify());assert.equal(g.parameter.P0,-10/sp);
  assert.ok(g.completeCurrentStage());
  for(const b of g.solution.bars){
   const a=g.castAxials['a:'+b.id],slope=g.castAxials['b:'+b.id];
   assert.ok(Math.abs(slope-sp*b.n)<1e-10);
   assert.ok(Math.abs(a+slope*g.parameter.P0-b.N_kN)<1e-10);
  }
  assert.ok(g.completeCurrentStage());assert.ok(g.next());
  assert.equal(g.stage,'complete');
 }
});

test('calculator can be opened before selecting a node without changing exercise answers',()=>{
 const g=new EnergeticsGuided();
 g.calculator=true;
 for(const key of ['2','*','(','3','+','4',')','equals'])g.key(key);
 assert.equal(g.expression,'14');
 assert.equal(g.save(),false);assert.deepEqual(g.realLoads,{});
 assert.equal(g.node,null);assert.equal(g.field,null);
 g.calculator=false;g.key('5');assert.equal(g.expression,'14');
 g.calculator=true;assert.equal(g.expression,'14');
 assert.ok(g.selectNode('C'));assert.equal(g.field,'fx');assert.equal(g.expression,'');
 g.key('6');assert.ok(g.save());assert.equal(g.realLoads.C.fx,6);
 g.calculator=false;g.calculator=true;assert.equal(g.field,'fz');
 g.key('-');g.key('1');g.key('0');assert.ok(g.save());
 assert.deepEqual(g.realLoads.C,{fx:6,fz:-10});
 assert.equal(g.visualState().nodes,true);
});
test('nodes remain visible through every guided practice stage',()=>{
 const g=new EnergeticsGuided();
 for(const stage of ['loads','realAxials','realReview','virtualLoad','virtualAxials','castLoad','castAxials','displacement','objectiveReview','complete']){
  g.stage=stage;assert.equal(g.visualState().nodes,true);
 }
});

test('all correct forces entered using calculator keys pass; mistakes identify the component',()=>{
 const g=new EnergeticsGuided();
 for(const l of ENERGETICS_SMALL.loads){
  assert.ok(g.selectNode(l.nodeId));
  for(const key of String(l.fx_kN))g.key(key);
  assert.ok(g.save());
  for(const key of String(l.fz_kN))g.key(key);
  assert.ok(g.save());
 }
 g.realLoads.C.fz=10;
 assert.equal(g.verify(),false);assert.match(g.feedback,/C Fz/);
 assert.equal(g.stage,'loads');
 g.realLoads.C.fz=-10;assert.ok(g.verify());
 assert.equal(g.stage,'realAxials');
});

test('revisiting Part I preserves the editable inputs and invalidates later answers',()=>{
 const g=new EnergeticsGuided();
 assert.equal(g.previous(),false);
 g.completeCurrentStage();g.completeCurrentStage();
 assert.equal(g.stage,'realReview');assert.ok(g.previous());assert.equal(g.stage,'realAxials');
 assert.equal(Object.keys(g.realAxials).length,6);
 assert.ok(g.previous());assert.equal(g.stage,'loads');
 assert.equal(g.realLoads.C.fz,-10);assert.deepEqual(g.realAxials,{});
 g.realLoads.C.fz=10;assert.equal(g.verify(),false);
 g.realLoads.C.fz=-10;assert.ok(g.verify());assert.ok(g.completeCurrentStage());assert.ok(g.next());
 assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());assert.ok(g.next());
 assert.equal(g.stage,'castLoad');assert.ok(g.previous());assert.equal(g.stage,'displacement');
 assert.equal(g.objectiveIndex,0);assert.equal(Object.keys(g.virtualAxials).length,6);
 assert.ok(g.verify());assert.ok(g.next());assert.equal(g.stage,'castLoad');
 assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());assert.ok(g.next());
 assert.equal(g.stage,'complete');assert.ok(g.previous());assert.equal(g.stage,'displacement');assert.equal(g.objectiveIndex,1);assert.ok(g.verify());
});

test('teacher solution tables retain the just-completed stage values after validation advances',()=>{
 const g=new EnergeticsGuided();
 assert.ok(g.completeCurrentStage());
 const loads=g.teacherSolution('loads');assert.equal(loads.rows.length,5);assert.deepEqual(loads.rows.find(r=>r[0]==='C'),['C',6,-10]);
 assert.ok(g.completeCurrentStage());const axials=g.teacherSolution('realAxials');assert.equal(axials.rows.length,6);assert.ok(axials.rows.every(r=>Number.isFinite(r[1])));
 assert.ok(g.next());assert.ok(g.completeCurrentStage());
 const virtual=g.teacherSolution('virtualLoad');assert.deepEqual(virtual.rows.find(r=>r[0]==='C'),['C',1,0]);
 assert.ok(g.completeCurrentStage());assert.equal(g.teacherSolution('virtualAxials').rows.length,6);
 assert.ok(g.completeCurrentStage());assert.equal(g.teacherSolution('displacement').rows[0][2],g.displacements.x);
 assert.ok(g.next());assert.ok(g.completeCurrentStage());assert.deepEqual(g.teacherSolution('castLoad').rows[0],['C','−Z',10]);
 assert.ok(g.completeCurrentStage());const cast=g.teacherSolution('castAxials');assert.equal(cast.rows.length,6);assert.ok(cast.rows.every(r=>Number.isFinite(r[1])&&Number.isFinite(r[2])));
 assert.ok(g.completeCurrentStage());assert.equal(g.teacherSolution('displacement').rows[0][2],g.displacements.z);
 assert.ok(g.next());assert.equal(g.stage,'complete');
});

test('each saved field immediately reports correctness without skipping stage validation',()=>{
 const g=new EnergeticsGuided();
 g.selectNode('C');g.expression='5';assert.ok(g.save());assert.equal(g.lastAnswer.ok,false);assert.match(g.lastAnswer.detail,/C FX/);
 assert.equal(g.stage,'loads');assert.equal(g.realLoads.C.fx,5);
 g.edit('fx');g.expression='6';assert.ok(g.save());assert.equal(g.lastAnswer.ok,true);
 g.expression='1/0';assert.equal(g.save(),false);assert.equal(g.lastAnswer.ok,false);
 g.expression='-10';assert.ok(g.save());assert.equal(g.lastAnswer.ok,true);
 assert.equal(g.verify(),false);
 g.completeCurrentStage();g.completeCurrentStage();g.next();
 g.selectNode('C');g.expression='-1';assert.ok(g.save());assert.equal(g.lastAnswer.ok,true);
 g.expression='0';assert.ok(g.save());assert.equal(g.lastAnswer.ok,true);
 assert.ok(g.verify());assert.equal(g.virtualSign,-1);
 const b=g.solution.bars.find(b=>Math.abs(b.n)>1e-6);
 g.edit(b.id);g.expression=String(b.n);g.save();assert.equal(g.lastAnswer.ok,false);
 g.edit(b.id);g.expression=String(-b.n);g.save();assert.equal(g.lastAnswer.ok,true);
});

test('energy display rounds to at most three decimals, removing numerical zero noise',()=>{
 assert.equal(energyDisplayNumber(0.00000000001),'0');
 assert.equal(energyDisplayNumber(-0.00000000001),'0');
 assert.equal(energyDisplayNumber(1.23456789),'1.235');
 assert.equal(energyDisplayNumber(-1.23456789),'-1.235');
 assert.equal(energyDisplayNumber(2.5),'2.5');
 assert.equal(energyDisplayNumber(undefined),'—');
 const g=new EnergeticsGuided();g.calculator=true;
 g.expression='1/3';g.key('equals');
 assert.equal(g.expressionPreview,'0.333');
 assert.equal(g.expression,'0.3333333333');
 g.key('*');assert.equal(g.expressionPreview,null);g.key('3');g.key('equals');
 assert.equal(g.expressionPreview,'1');
});

test('only horizontal displacement at C is unlocked after PTV; all nodes after Castigliano',()=>{
 const g=new EnergeticsGuided();
 assert.equal(g.displacementReadout,'none');
 assert.ok(g.completeCurrentStage());
 assert.ok(g.completeCurrentStage());
 assert.ok(g.next());
 assert.match(g.auxiliaryObjectiveText,/horizontal de C/);
 assert.ok(g.completeCurrentStage());
 assert.ok(g.completeCurrentStage());
 assert.equal(g.displacementReadout,'none');
 assert.ok(g.completeCurrentStage());
 assert.equal(g.displacementReadout,'horizontalC');
 g.inspectNodes=false;assert.equal(g.displacementReadout,'none');g.inspectNodes=true;
 assert.ok(g.next());
 assert.match(g.auxiliaryObjectiveText,/vertical de C/);
 assert.equal(g.displacementReadout,'none');
 assert.ok(g.completeCurrentStage());assert.ok(g.completeCurrentStage());
 assert.equal(g.displacementReadout,'none');
 assert.ok(g.completeCurrentStage());assert.equal(g.displacementReadout,'all');
 assert.ok(g.next());assert.equal(g.displacementReadout,'all');
 assert.ok(g.previous());assert.equal(g.displacementReadout,'none');
});
