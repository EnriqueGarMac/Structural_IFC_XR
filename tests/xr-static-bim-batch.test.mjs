import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {XRStaticBIMBatch} from '../src/xr-static-bim-batch.js';

const makePart=(i,{transparent=false,opacity=1,structural=false}={})=>{
  const geometry=new THREE.BoxGeometry(1,1,1);
  geometry.translate(i*2,0,0);
  const orig=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    color:0x88aabb,side:THREE.DoubleSide,transparent,opacity
  }));
  return {orig,structural};
};
const makeScene=(count,options={})=>{
  const originalGroup=new THREE.Group(),parts=[];
  for(let i=0;i<count;i++){
    const p=makePart(i,options);
    originalGroup.add(p.orig);parts.push(p);
  }
  return {isXR:true,mobileAR:false,originalGroup,parts};
};

test('Quest BIM is merged into spatially culled batches, not one giant mesh',()=>{
  const app=makeScene(40);
  const batch=new XRStaticBIMBatch(app);
  app.parts[39].structural=true;
  batch.refresh();
  assert.equal(batch.count,40);
  assert.ok(batch.meshes.length>=2,'The entire model must not become one giant mesh');
  assert.ok(batch.meshes.length<40,'Batching must reduce visible meshes');
  assert.ok(batch.meshes.every(mesh=>mesh.frustumCulled));
  assert.equal(app.originalGroup.children.filter(mesh=>mesh.visible).length,batch.meshes.length);
  const vertices=batch.meshes.reduce((sum,mesh)=>
    sum+mesh.geometry.getAttribute('position').count,0);
  assert.equal(vertices,40*36);
  assert.equal(batch.isBatched(app.parts[39]),true);
  batch.clear();
  assert.equal(app.originalGroup.children.length,40);
  assert.equal(app.originalGroup.children.filter(mesh=>mesh.visible).length,40);
});

test('transparent IFC keeps opacity and single-pass material in spatial batches',()=>{
  const app=makeScene(40,{transparent:true,opacity:.5});
  const batch=new XRStaticBIMBatch(app);
  batch.refresh();
  assert.equal(batch.count,40);
  assert.ok(batch.meshes.every(mesh=>mesh.material.transparent));
  assert.ok(batch.meshes.every(mesh=>mesh.material.forceSinglePass));
  assert.ok(batch.meshes.every(mesh=>mesh.material.opacity===.5));
  batch.clear();
});

test('repeated IFC geometry uses instanced meshes with original placements',()=>{
  const source=new THREE.BoxGeometry(1,1,1);
  const app=makeScene(24);
  for(let i=0;i<24;i++){
    app.parts[i].instanceGeometry=source;
    app.parts[i].instanceMatrix=new THREE.Matrix4().makeTranslation(i*2,0,0);
  }
  const batch=new XRStaticBIMBatch(app);
  batch.refresh();
  assert.equal(batch.count,24);
  assert.ok(batch.meshes.every(mesh=>mesh.isInstancedMesh));
  assert.equal(batch.meshes.reduce((s,mesh)=>s+mesh.count,0),24);
  const first=batch.meshes[0];
  const placement=new THREE.Matrix4();
  first.getMatrixAt(0,placement);
  assert.ok(Number.isFinite(placement.elements[12]));
  batch.clear();
  // Shared IFC base geometry is not owned/disposed by the render batch.
  assert.ok(source.getAttribute('position'));
  source.dispose();
});

test('no XR grouping occurs outside an active headset session',()=>{
  const app=makeScene(40);
  app.isXR=false;
  const batch=new XRStaticBIMBatch(app);
  batch.refresh();
  assert.equal(batch.count,0);
  assert.equal(app.originalGroup.children.length,40);
});
