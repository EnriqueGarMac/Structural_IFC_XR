import test from 'node:test';
import assert from 'node:assert/strict';
import {EnergeticsGuided,energyCalculate} from '../src/energetics-guided.mjs';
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
  g.selectNode('D');g.expression='1';g.save();assert.equal(g.verify(),false);
  g.selectNode('D');g.expression='0';g.save();
  g.selectNode('C');g.edit(o.axis==='x'?'fx':'fz');g.expression='1';g.save();
  assert.ok(g.verify());assert.equal(g.stage,'virtualAxials');
  assert.equal(g.verify(),false);
  for(const b of sol.bars){g.edit(b.id);g.expression=String(b.n);g.save();}
  assert.ok(g.verify());assert.equal(g.stage,'displacement');assert.equal(g.canDeform,false);
  g.edit('delta');g.expression=String(sol.ptv_mm);g.save();assert.ok(g.verify());
  assert.equal(g.canDeform,true);assert.ok(g.visualState().guidedDiagram);
  g.deformed=true;assert.ok(g.visualState().guidedDeformed);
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
