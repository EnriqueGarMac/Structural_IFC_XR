import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {SAPVisuals} from '../src/sap-visuals.js';

test('combined force diagrams render in three objects while keeping per-member XR picking',()=>{
  const scene=new THREE.Scene(),worldRoot=new THREE.Group(),contentRoot=new THREE.Group();
  scene.add(worldRoot);worldRoot.add(contentRoot);
  const nodes=[],frames=[],byFrame={};
  for(let i=0;i<60;i++){
    const a='a'+i,b='b'+i,id=String(i);
    nodes.push({id:a,x:i*3,y:0,z:0},{id:b,x:i*3+1,y:0,z:0});
    frames.push({id,i:a,j:b});
    byFrame[id]=[{station_m:0,P_kN:5},{station_m:1,P_kN:5}];
  }
  const results={nodes,frames,forces:{CASE:byFrame}};
  const app={scene,worldRoot,contentRoot,results,caseName:'CASE',offset:[0,0,0],
    maxSize:1,clearGroup(group){
      for(const child of [...group.children]){
        group.remove(child);
        child.geometry?.dispose();
        child.material?.dispose();
      }
    }};
  const sap=new SAPVisuals(app);
  sap.view='forces';sap.component='P';sap.drawForces(results);
  assert.equal(sap.forceMeshes.length,60);
  assert.ok(sap.forceMeshes.every(mesh=>!mesh.visible));
  const rendered=sap.group.children.filter(child=>child.visible);
  assert.equal(rendered.filter(child=>child.isMesh).length,1);
  assert.equal(rendered.filter(child=>child.isLineSegments).length,2);
  assert.equal(rendered.length,3);
  assert.equal(rendered.find(child=>child.isMesh).geometry.getAttribute('position').count,60*6);
  const raycaster=new THREE.Raycaster(new THREE.Vector3(.5,.08,1),new THREE.Vector3(0,0,-1));
  const hit=sap.pickForce(raycaster);
  assert.equal(hit?.frameId,'0');
  assert.ok(Math.abs(hit.value-5)<1e-8);
});
