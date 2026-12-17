import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {classifySupport,buildSupportSymbols} from '../src/support-symbols.js';

test('different restraint patterns map to appropriate 3D symbols',()=>{
  assert.equal(classifySupport([true,true,true,true,true,true]),'fixed');
  assert.equal(classifySupport([true,true,true,false,false,false]),'pinned');
  assert.equal(classifySupport([false,true,true,false,false,false]),'roller');
  assert.equal(classifySupport([true,false,false,false,false,false]),'partial');
  assert.equal(classifySupport([]),null);
});
test('supports retain coordinates and semantics but are batched by kind',()=>{
  const group=buildSupportSymbols([
    {id:'B1',x:3,y:-2,z:0,restrained_dof:[true,true,true,true,true,true]},
    {id:'B2',x:8,y:-2,z:0,restrained_dof:[false,true,true,false,false,false]},
    {id:'FREE',x:3,y:-2,z:4,restrained_dof:[]},
    {id:'PLANE',x:3,y:-2,z:4,restrained_dof:[false,true,false,true,false,true],support_dof:[]}
  ],[.5,0,0],.3);
  assert.deepEqual(group.userData.supports,[
    {node:'B1',kind:'fixed',position:[3.5,-2,0]},
    {node:'B2',kind:'roller',position:[8.5,-2,0]}
  ]);
  assert.equal(group.children.filter(o=>o.isInstancedMesh).length,5);
  assert.equal(group.children.filter(o=>o.isLineSegments).length,1);
  const matrix=new THREE.Matrix4();
  group.children.find(o=>o.isInstancedMesh).getMatrixAt(0,matrix);
  assert.equal(new THREE.Vector3().setFromMatrixPosition(matrix).x,3.5);
  for(const o of group.children){assert.equal(o.castShadow,false);assert.equal(o.material.transparent,false);}
});
test('industrial plane constraints do not create roof supports',async()=>{
  const {industrialTeaching}=await import('../src/industrial-teaching-model.mjs');
  const {normalizeResults}=await import('../src/results.mjs');
  const results=normalizeResults(industrialTeaching.results);
  const group=buildSupportSymbols(results.nodes);
  assert.equal(group.userData.supports.length,10);
  assert.ok(group.userData.supports.every(s=>s.position[2]===0&&s.kind==='fixed'));
  assert.equal(group.children.length,2);
  assert.equal(group.children.find(o=>o.isInstancedMesh).count,10);
});


test('old exported industrial JSON also hides numerical roof restraints without hiding other SAP supports',async()=>{
  const {industrialTeaching}=await import('../src/industrial-teaching-model.mjs');
  const {normalizeResults}=await import('../src/results.mjs');
  const old=structuredClone(industrialTeaching.results);
  for(const node of old.nodes){delete node.support_dof;if(/_[BT]_/.test(node.id))node.restrained_dof=[false,true,false,true,false,true];}
  assert.equal(buildSupportSymbols(normalizeResults(old).nodes).userData.supports.length,10);
  old.meta={name:'Imported SAP'};
  assert.equal(buildSupportSymbols(normalizeResults(old).nodes).userData.supports.length,140);
});
test('a support group gets one symbol, sized to its joints, and its joints no single symbols',()=>{
  // Base section of a shell column: 4 restrained joints described by one BC_ group;
  // a lateral restraint line (2 joints held in Y) and one restrained joint outside groups.
  const nodes=[
    {id:'1',x:-.1,y:-.1,z:0,restrained_dof:[true,true,false]},{id:'2',x:.1,y:-.1,z:0,restrained_dof:[true,true,false]},
    {id:'3',x:-.1,y:.1,z:0,restrained_dof:[true,true,false]},{id:'4',x:.1,y:.1,z:5,restrained_dof:[]},
    {id:'5',x:0,y:0,z:2,restrained_dof:[false,true,false]},{id:'6',x:0,y:0,z:3,restrained_dof:[false,true,false]},
    {id:'7',x:4,y:0,z:0,restrained_dof:[true,true,true,true,true,true]}];
  const group=buildSupportSymbols(nodes,[0,0,0],.05,[
    {id:'BC_FORK_C_BOTTOM',kind:'FORK',place:'C_BOTTOM',joints:['1','2','3']},
    {id:'BC_LATERAL_C_RAILS',kind:'LATERAL',place:'C_RAILS',joints:['5','6']}]);
  // the two groups come first; the ungrouped joint keeps the instanced per-joint symbols
  const [fork,lateral]=group.children;
  assert.deepEqual(group.userData.supports.map(s=>[s.node,s.kind]),[['7','fixed']]);
  assert.equal(fork.userData.kind,'FORK');
  assert.match(fork.name,/^Horquilla · C_BOTTOM — /);
  assert.ok(Math.abs(fork.position.x+.1/3)<1e-12&&Math.abs(fork.position.y+.1/3)<1e-12);
  // the glyph covers the section (0.2 m) instead of the tiny default size
  const box=new THREE.Box3().setFromObject(fork).getSize(new THREE.Vector3());
  assert.ok(box.x>.2);
  // lateral marks along global Y, the restrained direction of those joints
  const pos=lateral.children[0].geometry.getAttribute('position');
  assert.equal(pos.count,4);
  assert.ok(Math.abs(pos.getY(1)-pos.getY(0))>0&&pos.getX(1)===pos.getX(0));
  for(const o of group.children)o.traverse(x=>{x.geometry?.dispose();x.material?.dispose();});
});

test('a fork at the end of a horizontal beam sits under the section, sized by it',async()=>{
  const {beamEnd}=await import('../src/support-symbols.js');
  const nodes=[];let id=0;
  // two I-beams along x (h = 1.0, b = 0.5), 1.5 m apart in y, joints every 0.25 m
  for(const y0 of [0,1.5])for(let x=0;x<=3;x+=.25)
    for(const [dy,z] of [[-.25,0],[0,0],[.25,0],[0,.5],[-.25,1],[0,1],[.25,1]])nodes.push({id:String(++id),x,y:y0+dy,z});
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const web=nodes.filter(n=>n.x===0&&n.y===0);
  const end=beamEnd(web,byId,{x:0,y:0,z:1});
  assert.equal(end.axis,'x');
  assert.ok(Math.abs(end.width-.5)<1e-9&&Math.abs(end.height-1)<1e-9&&end.zMin===0);
  // a column end (horizontal section) is not a beam end
  assert.equal(beamEnd(nodes.filter(n=>n.x===0&&n.z===0&&n.y<1),byId,{x:0,y:.5,z:0}),null);
});
