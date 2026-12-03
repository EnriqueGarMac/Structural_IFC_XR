import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {LoadGlyphBatch} from '../src/load-glyph-batch.js';

const close=(a,b,tolerance=1e-6)=>Math.abs(a-b)<tolerance;
const samePoint=(p,q)=>p.distanceTo(q)<1e-6;
const objects=root=>root.children;
const shadowsDisabled=root=>root.children.every(item=>
  !item.castShadow&&!item.receiveShadow);

test('one arrow keeps its precise direction, point of application and tip',()=>{
  const batch=new LoadGlyphBatch(),group=new THREE.Group();
  const axis=new THREE.Vector3(1,0,0);
  const origin=new THREE.Vector3(2,-3,4),color=new THREE.Color(0x55cc88);
  assert.equal(batch.addArrow(axis,origin,5,color,1.4,.6),true);
  const metrics=batch.build(group);
  assert.deepEqual(metrics,{arrows:1,lines:0,drawObjects:2,batches:1});
  assert.equal(group.children.length,2);
  assert.ok(shadowsDisabled(group),'load graphics must neither cast nor receive shadows');
  const line=group.children.find(obj=>obj.isLineSegments);
  const cone=group.children.find(obj=>obj.isInstancedMesh);
  assert.ok(line&&cone);
  const positions=line.geometry.getAttribute('position');
  assert.ok(samePoint(new THREE.Vector3().fromBufferAttribute(positions,0),origin));
  assert.ok(samePoint(new THREE.Vector3().fromBufferAttribute(positions,1),
    new THREE.Vector3(5.6,-3,4)));
  const matrix=new THREE.Matrix4();
  cone.getMatrixAt(0,matrix);
  // Unit cone points along +Y and has its tip at y=+.5.
  assert.ok(samePoint(new THREE.Vector3(0,.5,0).applyMatrix4(matrix),
    new THREE.Vector3(7,-3,4)));
  const tint=new THREE.Color();
  cone.getColorAt(0,tint);
  assert.ok(close(tint.r,color.r)&&close(tint.g,color.g)&&close(tint.b,color.b));
  assert.ok(cone.frustumCulled&&line.frustumCulled);
  assert.equal(cone.material.toneMapped,false);
});

test('load arrows preserve signed vertical direction and individual colours',()=>{
  const batch=new LoadGlyphBatch(),group=new THREE.Group();
  batch.addArrow(new THREE.Vector3(0,0,-1),
    new THREE.Vector3(1,2,3),2,0xff4433,.56,.24);
  batch.addArrow(new THREE.Vector3(0,0,1),
    new THREE.Vector3(2,2,3),1,0x33ff44,.28,.12);
  batch.build(group);
  const heads=group.children.filter(child=>child.isInstancedMesh);
  assert.equal(heads.reduce((n,mesh)=>n+mesh.count,0),2);
  const tips=[];
  for(const mesh of heads)for(let i=0;i<mesh.count;i++){
    const transform=new THREE.Matrix4();
    mesh.getMatrixAt(i,transform);
    tips.push(new THREE.Vector3(0,.5,0).applyMatrix4(transform));
  }
  assert.ok(tips.some(p=>samePoint(p,new THREE.Vector3(1,2,1))));
  assert.ok(tips.some(p=>samePoint(p,new THREE.Vector3(2,2,4))));
  assert.ok(shadowsDisabled(group));
});

test('500 structural force arrows need far fewer draw objects than ArrowHelper',()=>{
  const batch=new LoadGlyphBatch(),group=new THREE.Group();
  for(let i=0;i<500;i++){
    const origin=new THREE.Vector3(i%25,(i%7)*.4,Math.floor(i/25)*.35);
    batch.addArrow(new THREE.Vector3(0,0,1),origin,.5,0xffcc88,.14,.06);
  }
  const metrics=batch.build(group);
  assert.equal(metrics.arrows,500);
  assert.ok(metrics.drawObjects<70,
    'spatial batching should reduce ~1000 original shaft/head objects');
  assert.ok(group.children.every(mesh=>mesh.frustumCulled));
  assert.ok(group.children.every(mesh=>!mesh.castShadow&&!mesh.receiveShadow));
  assert.equal(group.children.filter(obj=>obj.isInstancedMesh)
    .reduce((n,obj)=>n+obj.count,0),500);
});

test('distributed force lines retain their endpoints and per-vertex colours',()=>{
  const batch=new LoadGlyphBatch(),group=new THREE.Group();
  const positions=[0,0,0,1,0,0,1,0,0,2,0,0];
  const colours=[1,0,0,0,1,0,0,1,0,0,0,1];
  assert.equal(batch.addLineSegments(positions,colours),true);
  const metrics=batch.build(group);
  assert.equal(metrics.arrows,0);
  assert.equal(metrics.lines,2);
  assert.ok(metrics.drawObjects<=2,'small spatial groups may be independently culled');
  const pieces=objects(group).filter(obj=>obj.isLineSegments);
  const assembledPositions=pieces.flatMap(line=>
    Array.from(line.geometry.getAttribute('position').array));
  const assembledColours=pieces.flatMap(line=>
    Array.from(line.geometry.getAttribute('color').array));
  assert.deepEqual(assembledPositions,positions);
  assert.deepEqual(assembledColours,colours);
  assert.ok(shadowsDisabled(group));
});

test('bad load entries are discarded, and no dynamic shadows are created',()=>{
  const batch=new LoadGlyphBatch(),group=new THREE.Group();
  assert.equal(batch.addArrow(new THREE.Vector3(),new THREE.Vector3(),1,0xffffff),false);
  assert.equal(batch.addArrow(new THREE.Vector3(1,0,0),
    new THREE.Vector3(),0,0xffffff),false);
  assert.equal(batch.addLineSegments([0,1,2],[0,1]),false);
  assert.deepEqual(batch.build(group),{arrows:0,lines:0,drawObjects:0,batches:0});
  assert.equal(group.children.length,0);
});

test('the scene preserves an A/B switch between batched glyphs and ArrowHelper',()=>{
  const src=readFileSync(new URL('../src/scene.js',import.meta.url),'utf8');
  const controls=readFileSync(new URL('../src/xr-controls.js',import.meta.url),'utf8');
  assert.match(src,/this\.optimizedLoadsEnabled=true/);
  assert.match(src,/this\.optimizedLoadsEnabled\?new LoadGlyphBatch\(\):null/);
  assert.match(src,/else this\.loadsGroup\.add\(new THREE\.ArrowHelper/);
  assert.match(controls,/btn\('load-batch'/);
  assert.match(controls,/app\.optimizedLoadsEnabled=!app\.optimizedLoadsEnabled/);
});
