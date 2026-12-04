import test from 'node:test';
import assert from 'node:assert/strict';
import {reportGeometry,paintSolvedState} from '../src/practice-state-figure.mjs';
import {ENERGETICS_SMALL} from '../src/energetics-practice.mjs';
import {FOOTBRIDGE} from '../src/footbridge-energetics.mjs';
import {solveTruss2D} from '../src/truss-solver.mjs';

test('report deformation uses actual solver coordinates and recorded amplification',()=>{
 for(const model of [ENERGETICS_SMALL,FOOTBRIDGE]){
  const result=solveTruss2D(model,model.loads),amp=6;
  const nodes=reportGeometry(model,result,amp);
  for(const node of nodes){
   const d=result.displacements.find(x=>x.nodeId===node.id);
   assert.ok(Math.abs(node.dx-node.x-amp*d.ux_m)<1e-10);
   assert.ok(Math.abs(node.dz-node.z-amp*d.uz_m)<1e-10);
  }
  assert.ok(reportGeometry(model,result,0).every(n=>n.dx===n.x&&n.dz===n.z));
 }
});
test('scientific elevation uses opaque white background and valid finite drawing positions',()=>{
 for(const model of [ENERGETICS_SMALL,FOOTBRIDGE]){
  const calls=[],ctx={measureText(v){return {width:String(v).length*15}}};
  for(const key of ['save','restore','fillRect','setLineDash','beginPath','moveTo','lineTo','stroke','fill','arc','closePath','fillText'])ctx[key]=(...args)=>{calls.push({key,args,fill:ctx.fillStyle});assert.ok(args.flat().filter(x=>typeof x==='number').every(Number.isFinite));};
  const result=solveTruss2D(model,model.loads);
  paintSolvedState(ctx,model,result,model.loads,{amplification:6,width:2000,height:1500});
  assert.equal(calls.find(x=>x.key==='fillRect').fill,'#fff');
  assert.ok(calls.some(x=>x.key==='fillText'&&x.args[0]==='Deformada'));
  assert.ok(calls.filter(x=>x.key==='lineTo').length>=model.bars.length);
 }
});
