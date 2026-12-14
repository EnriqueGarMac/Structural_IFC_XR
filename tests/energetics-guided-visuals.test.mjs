import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ENERGETICS_SMALL as model} from '../src/energetics-practice.mjs';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {drawGuidedAxes,drawGuidedLoads} from '../src/energetics-guided-visuals.js';
import {TrussExperience} from '../src/truss-experience.js';
import {FOOTBRIDGE} from '../src/footbridge-energetics.mjs';
test('solid global axes use structural X and Z and stay above the tabletop',()=>{
 const group=new THREE.Group(),axes=drawGuidedAxes(group,model);
 assert.deepEqual(axes.getObjectByName('Eje +X').userData.direction,[1,0,0]);
 assert.deepEqual(axes.getObjectByName('Eje +Z').userData.direction,[0,0,1]);
 assert.ok(axes.getObjectByName('Eje +X').children.every(o=>o.isMesh));
 assert.ok(new THREE.Box3().setFromObject(axes).min.z>0);
});
test('saved signed components create solid arrows and no arrows for zero values',()=>{
 const g=new EnergeticsGuided(),group=new THREE.Group(),nodeMap=new Map(model.nodes.map(n=>[n.id,n]));
 g.selectNode('D');g.expression='-10';g.save();
 let arrows=drawGuidedLoads(group,g.visualLoads(),nodeMap,'D');
 const fx=arrows.getObjectByName('Carga Fx · D');
 assert.ok(fx);assert.deepEqual(fx.userData.direction,[-1,0,0]);
 assert.equal(arrows.getObjectByName('Carga Fz · D'),undefined);
 g.expression='-10';g.save();arrows=drawGuidedLoads(group,g.visualLoads(),nodeMap,'D');
 assert.deepEqual(arrows.getObjectByName('Carga Fz · D').userData.direction,[0,0,-1]);
});
test('selected node has an emissive material and halo, not an arbitrary initial selection',()=>{
 const app={contentRoot:new THREE.Group(),xrControls:{}},lesson=new TrussExperience(app);
 const g=new EnergeticsGuided();lesson.previewOnly=true;lesson.setModel(model,{loads:[],energeticsVisual:g.visualState()});lesson.activate();
 assert.equal(lesson.root.getObjectByName('Halo del nudo A'),undefined);
 g.selectNode('D');Object.assign(lesson.energeticsVisual,g.visualState());lesson.draw();
 assert.ok(lesson.root.getObjectByName('Halo del nudo D'));
 const node=lesson.pickNodes.find(o=>o.userData.trussNodeId==='D'&&o.material.isMeshStandardMaterial);
 assert.ok(node.material.emissiveIntensity>0);
 assert.ok(lesson.root.getObjectByName('Eje +Z'));
});

test('Castigliano substitutes only one arrow with symbolic P and keeps every other component',()=>{
 const g=new EnergeticsGuided(),group=new THREE.Group(),nodeMap=new Map(model.nodes.map(n=>[n.id,n]));
 g.objectiveIndex=1;g.stage='castLoad';g.selectNode('C');g.chooseParameter('z',-1);
 const arrows=drawGuidedLoads(group,g.visualLoads(),nodeMap,'C',g.parameter);
 const p=arrows.getObjectByName('Carga Fz · C');
 assert.equal(p.userData.parameter,'P');assert.equal(p.userData.value_kN,null);
 assert.deepEqual(p.userData.direction,[0,0,-1]);
 assert.equal(arrows.getObjectByName('Carga Fx · C').userData.value_kN,6);
 assert.equal(arrows.getObjectByName('Carga Fz · D').userData.value_kN,-10);
 g.selectNode('B');assert.equal(g.parameter,null);
 g.chooseParameter('z',1);
 const next=drawGuidedLoads(group,g.visualLoads(),nodeMap,'B',g.parameter);
 assert.equal(next.getObjectByName('Carga Fz · B').userData.parameter,'P');
 assert.equal(next.getObjectByName('Carga Fz · C').userData.value_kN,-10);
});

test('footbridge load arrows and labels follow the amplified nodes without changing the force vector',()=>{
 const app={contentRoot:new THREE.Group(),xrControls:{}},lesson=new TrussExperience(app);
 lesson.previewOnly=false;
 lesson.setModel(FOOTBRIDGE,{loads:FOOTBRIDGE.loads,energeticsVisual:{guided:true,loads:true,nodes:true}});
 lesson.activate();
 for(const amp of [0,1,3]){
  lesson.ampFactor=amp;lesson.draw();
  const marker=lesson.pickNodes.find(o=>o.userData.trussNodeId==='L05'&&o.material.isMeshStandardMaterial);
  for(const [axis,dir,value] of [['z',[0,0,-1],-22.5],['x',[1,0,0],2.25]]){
   const arrow=lesson.root.getObjectByName('Carga F'+axis+' · L05');
   assert.deepEqual(arrow.userData.direction,dir);
   assert.equal(arrow.userData.value_kN,value);
   const tip=arrow.position.clone().addScaledVector(new THREE.Vector3(...dir),arrow.userData.length);
   const expected=marker.position.clone().add(new THREE.Vector3(0,-.06,0)).addScaledVector(new THREE.Vector3(...dir),-.21);
   assert.ok(tip.distanceTo(expected)<1e-10);
  }
 }
 lesson.deactivate();
});
