import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from '../public/calculador/examples.mjs';
import {CASE,frameViewerResults,readFrameViewerTransfer,TRANSFER_KEY} from '../public/calculador/viewer-bridge.mjs';
import {solveFrame,sectionAt} from '../public/calculador/solver.mjs';
import {normalizeResults} from '../src/results.mjs';
import {loadChoice} from '../src/load-selection.mjs';
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
for(const [name,model] of Object.entries(examples))test('3D bridge · '+name,()=>{
 const solved=solveFrame(model),r=normalizeResults(frameViewerResults(model,solved));
 assert.equal(r.nodes.length,model.nodes.length);
 assert.equal(r.frames.length,model.members.length);
 assert.equal(r.meta.planarFrame,true);
 assert.equal(loadChoice(r,CASE).caseName,CASE);
 assert.equal(loadChoice(r,CASE).pattern,CASE);
 for(const n of solved.nodes){
  const n3=r.nodes.find(x=>x.id===n.id);
  assert.deepEqual([n3.x,n3.y,n3.z],[n.x,0,n.y]);
  const d=r.cases[0].displacements.find(x=>x.node===n.id);
  assert.deepEqual([d.ux,d.uy,d.uz],[n.ux,0,n.uy]);
  if(n.support!=='free'){
   const reaction=r.jointReactions[CASE][n.id];
   assert.deepEqual(reaction.force_kN,[n.Rx,0,n.Ry]);
   assert.deepEqual(reaction.moment_kNm,[0,-n.M,0]);
  }
 }
 for(const m of solved.members){
  const frame=r.frames.find(f=>f.id===m.id),[a,b,c]=frame.local_axes.basis_global;
  near(a[0]*b[0]+a[2]*b[2],0);near(a[2]*b[0]-a[0]*b[2],c[1]);
  assert.equal(frame.releaseI,m.released.includes(2));assert.equal(frame.releaseJ,m.released.includes(5));
  const rows=r.forces[CASE][m.id];
  assert.equal(rows.length,m.samples.length);
  m.samples.forEach((s,i)=>assert.deepEqual([rows[i].station_m,rows[i].P_kN,rows[i].V2_kN,rows[i].M3_kNm],[s.x,s.N,s.V,s.M]));
  const mid=sectionAt(m,m.L/2);
  assert.deepEqual(r.frameCurves[CASE][m.id][50],[mid.dx,0,mid.dy]);
 }
 assert.ok(solved.maxResidual<1e-7);
});
test('3D bridge retains load direction on an inclined bar, moment sign and stations with jumps',()=>{
 const model=structuredClone(examples.pitched);
 model.loads.push({id:'local',member:'B2',type:'dist',dir:'ly',a:1,b:3,q0:3,q1:7},
  {id:'couple',member:'B2',type:'moment',x:1.234,p:10},
  {id:'point',member:'B2',type:'point',dir:'lx',x:2.345,p:6});
 const solved=solveFrame(model),r=normalizeResults(frameViewerResults(model,solved));
 const m=solved.members.find(b=>b.id==='B2');
 const q=r.loads.find(l=>l.frame==='B2'&&l.w1===3);
 near(q.direction_global[0],-m.s);near(q.direction_global[2],m.c);
 near(q.start,1/m.L);near(q.end,3/m.L);
 const p=r.pointLoads.find(l=>l.moment_kNm?.[1]===-10);
 near(p.xyz_m[0],m.a.x+m.c*1.234);
 near(p.xyz_m[2],m.a.y+m.s*1.234);
 const point=r.pointLoads.find(l=>l.frame==='B2'&&Math.abs(l.force_kN[0])>0);
 near(point.force_kN[0],6*m.c);near(point.force_kN[2],6*m.s);
 const jump=r.forces[CASE].B2.filter(row=>row.station_m===1.234);
 assert.equal(jump.length,2);near(jump[1].M3_kNm-jump[0].M3_kNm,-10);
});

test('viewer opening without a tab-local model falls back safely',()=>{
 for(const value of [null,'','invalid JSON','null','{}','{"model":{"nodes":[]}}'])
  assert.equal(readFrameViewerTransfer({getItem:()=>value}),null);
 assert.equal(readFrameViewerTransfer({getItem(){throw Error('Storage disabled');}}),null);
});
test('viewer opening with a transferred model retains model and view',()=>{
 const model=examples.pitched;
 const storage={getItem(key){assert.equal(key,TRANSFER_KEY);return JSON.stringify({model,view:'V'});}};
 assert.deepEqual(readFrameViewerTransfer(storage),{model,view:'V'});
});
