import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {StructuralXRControls} from '../src/xr-controls.js';
import {readFileSync} from 'node:fs';
test('ray and tip render above the menu',()=>{
  const s=readFileSync(new URL('../src/xr-controls.js',import.meta.url),'utf8');
  assert.match(s,/panel\.renderOrder=20000/);
  assert.match(s,/rayLine\.renderOrder=21000/);
  assert.match(s,/rayTip\.renderOrder=21001/);
});
test('manual bridge point falls back to the same controller surface hit',()=>{
  const menu=Object.create(StructuralXRControls.prototype),input={};
  menu.scanOverlay=new THREE.Group();menu.scanPlaneMeshes=new Map();
  menu._ray=()=>({intersectObjects:()=>[]});
  menu.hitByInput=new Map([[input,{point:new THREE.Vector3(1,.8,2),normal:[0,1,0]}]]);
  const sample=menu.manualBridgeRayPoint({userData:{xrInput:input}});
  assert.equal(sample.source,'hit-test');
  assert.deepEqual(sample.point.toArray(),[1,.8,2]);
  assert.equal(menu.manualBridgeRayPoint({userData:{xrInput:{}}}),null);
});
test('opening XR energetics invokes the actual first-part model loader',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  const loaded=[];
  menu.app={openEnergeticsPart:n=>{loaded.push(n);return true;}};
  menu.ptvQuiz={reset(){}};
  menu.command('ptv-open');
  assert.deepEqual(loaded,[]);assert.equal(menu.page,'energy-group');
  menu.groupFields=['Ana Pérez','','','','ana@gmail.com'];menu.command('group-course:B');menu.command('group-start');
  assert.deepEqual(loaded,[1]);
  assert.equal(menu.page,'ptv');
});

test('energetics opens at the statement before enabling the questions',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  menu.app={openEnergeticsPart:()=>true};menu.ptvQuiz={reset(){}};
  menu.command('ptv-open');assert.equal(menu.page,'energy-group');
  menu.groupFields=['Ana Pérez','','','','ana@gmail.com'];menu.command('group-course:B');menu.command('group-start');assert.equal(menu.ptvIntro,true);
  menu.command('ptv-begin');assert.equal(menu.ptvIntro,false);
  menu.command('ptv-statement');assert.equal(menu.ptvIntro,true);
});
test('side panel hit targets remain independent of question hit targets',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  menu.panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial());
  menu.practicePanel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial());
  menu.panel.add(menu.practicePanel);menu.practicePanel.position.x=1.1;
  menu.hits=[{id:'question',x:0,y:0,w:768,h:1100}];
  menu.practiceHits=[{id:'ptv-vis:loads',x:0,y:0,w:768,h:1100}];
  const ray=new THREE.Raycaster(new THREE.Vector3(1.1,0,2),new THREE.Vector3(0,0,-1));
  assert.equal(menu.intersectMenu(ray)?.item.id,'ptv-vis:loads');
  assert.equal(menu.allMenuHits().length,2);
});
