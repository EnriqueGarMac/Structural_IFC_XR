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
