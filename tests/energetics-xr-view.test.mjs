import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ENERGETICS_SMALL,ENERGETICS_LARGE} from '../src/energetics-practice.mjs';
import {energyModelBounds,energyStickSize,energySize,ENERGY_INITIAL_SIZE,paintEnergyDiagram} from '../src/energetics-xr-view.mjs';
import {placeModelOnSurface,modelPlacementBounds} from '../src/ar-placement.mjs';
test('small and large exercise share a physical tabletop scale and can shrink below 12 cm',()=>{
 assert.equal(ENERGY_INITIAL_SIZE,.55);
 assert.equal(energySize(0),.06);
 assert.ok(energyStickSize(.55,1,.05)<.55);
 for(const model of [ENERGETICS_SMALL,ENERGETICS_LARGE]){
   const worldRoot=new THREE.Group(),root=new THREE.Group();worldRoot.add(root);
   worldRoot.rotation.x=-Math.PI/2;
   const size=energyModelBounds(model).getSize(new THREE.Vector3());
   worldRoot.scale.setScalar(.55/Math.max(size.x,size.y,size.z));
   const app={worldRoot,trussExperience:{active:true,energeticsVisual:{},model,root}};
   const point=new THREE.Vector3(1,.8,2);
   placeModelOnSurface(app,point);
   const {bounds}=modelPlacementBounds(app),centre=bounds.getCenter(new THREE.Vector3());
   assert.ok(Math.abs(bounds.min.y-.803)<1e-8);
   assert.ok(Math.abs(centre.x-1)<1e-8&&Math.abs(centre.z-2)<1e-8);
   worldRoot.scale.multiplyScalar(.5);placeModelOnSurface(app,point);
   assert.ok(Math.abs(modelPlacementBounds(app).bounds.min.y-.803)<1e-8);
 }
});
test('acotated scheme draws for both exercises',()=>{
 const labels=[];const c=new Proxy({fillText:t=>labels.push(t)},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true;}});
 paintEnergyDiagram(c,ENERGETICS_SMALL);assert.ok(labels.includes('5 m')&&labels.includes('4 m')&&labels.includes('10√2 kN'));
 paintEnergyDiagram(c,ENERGETICS_LARGE);assert.ok(labels.includes('36 m = 12 × 3 m'));
});
