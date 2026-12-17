import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ENERGETICS_SMALL,ENERGETICS_LARGE} from '../src/energetics-practice.mjs';
import {FOOTBRIDGE} from '../src/footbridge-energetics.mjs';
import {energyModelBounds,energyStickSize,energySize,ENERGY_INITIAL_SIZE,paintEnergyDiagram,footbridgeNodeLabelSize} from '../src/energetics-xr-view.mjs';
import {visibleTeachingBounds,fitPerspectiveToBounds} from '../src/camera-framing.mjs';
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

test('right joystick can grow either Part II model to five metres, preserving Part I scale',()=>{
 assert.equal(energySize(10,ENERGETICS_SMALL),1.5);
 assert.equal(energySize(10,FOOTBRIDGE),5);
 assert.equal(energySize(10,ENERGETICS_LARGE),5);
 assert.ok(energyStickSize(1.5,-1,.1,FOOTBRIDGE)>1.5);
 assert.equal(energyStickSize(4.9,-1,.1,FOOTBRIDGE),5);
 assert.ok(energyStickSize(5,1,.1,FOOTBRIDGE)<5);
 assert.equal(energySize(0,FOOTBRIDGE),.06);
});
test('objective nodes have large light-red markers and contrasting labels in both XR diagrams',()=>{
 for(const [model,ids] of [[ENERGETICS_SMALL,['C']],[FOOTBRIDGE,['L05','U03']]]){
  const highlights=[],markers=[];
  const c=new Proxy({fillText(t){if(this.fillStyle==='#ffb3b3')highlights.push(t);},arc(x,y,r){this.radius=r;},fill(){if(this.fillStyle==='#ff8a8a')markers.push(this.radius);}},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true;}});
  paintEnergyDiagram(c,model);assert.deepEqual(highlights,ids);assert.equal(markers.length,ids.length);assert.ok(markers.every(r=>r>=7));
  highlights.length=0;markers.length=0;
  paintEnergyDiagram(c,model,{academic:true});assert.equal(highlights.length,0);assert.equal(markers.length,0);
 }
});

test('all node IDs are drawn exactly once, with only objective IDs in red',()=>{
 for(const model of [ENERGETICS_SMALL,FOOTBRIDGE,ENERGETICS_LARGE]){
  const ids=new Set(model.nodes.map(n=>n.id)),targets=new Set(model.objectives.map(o=>o.node));
  const labels=[];
  const c=new Proxy({fillText(t,x,y){if(ids.has(t))labels.push({t,x,y,color:this.fillStyle});}},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true;}});
  for(const h of [230,300]){
   labels.length=0;paintEnergyDiagram(c,model,{h});
   assert.equal(labels.length,ids.size);
   assert.deepEqual(labels.map(l=>l.t).sort(),[...ids].sort());
   assert.deepEqual(labels.filter(l=>l.color==='#ffb3b3').map(l=>l.t).sort(),[...targets].sort());
   if(model!==ENERGETICS_SMALL){
    const lower=labels.filter(l=>l.t.startsWith('L')),upper=labels.filter(l=>l.t.startsWith('U'));
    assert.ok(Math.max(...upper.map(l=>l.y))<Math.min(...lower.map(l=>l.y)));
    for(const row of [lower,upper]){
     row.sort((a,b)=>a.x-b.x);
     assert.ok(row.slice(1).every((l,i)=>l.x-row[i].x>=38));
    }
   }
  }
 }
});

test('bridge labels grow in local and physical size as the model grows',()=>{
 for(const objective of [false,true]){
  const small=footbridgeNodeLabelSize(.55,objective),medium=footbridgeNodeLabelSize(2,objective),large=footbridgeNodeLabelSize(5,objective);
  assert.ok(small<medium&&medium<large);
  assert.ok(large*1.86<3);
  assert.equal(footbridgeNodeLabelSize(10,objective),large);
 }
 assert.ok(footbridgeNodeLabelSize(2,true)>footbridgeNodeLabelSize(2,false));
});

test('manual statement load label, arrow and dimension fit within the exact canvas crop',()=>{
 for(const h of [230,300,310,500]){
  const x=38,y=238,w=692,labels=[],segments=[];
  const c=new Proxy({fillText(t,px,py){labels.push({t,px,py,size:parseFloat(this.font)||16});},moveTo(px,py){segments.push([px,py]);},lineTo(px,py){segments.push([px,py]);}},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true;}});
  paintEnergyDiagram(c,ENERGETICS_SMALL,{x,y,w,h});
  const load=labels.find(l=>l.t==='10 kN');assert.ok(load.py-load.size/2>=y,'vertical load label clipped');
  const dim=labels.find(l=>l.t==='5 m');assert.ok(dim.py+dim.size/2<=y+h,'bottom dimension clipped');
  assert.ok(segments.every(([px,py])=>px>=x&&px<=x+w&&py>=y&&py<=y+h),'diagram line clipped');
 }
});
test('teaching camera includes the visible load annotation even when above the truss',()=>{
 const root=new THREE.Group(),bar=new THREE.Mesh(new THREE.BoxGeometry(1,8,.1),new THREE.MeshBasicMaterial());
 bar.position.y=4;root.add(bar);
 const label=new THREE.Sprite();label.position.set(0,9.63,0);label.scale.set(1.2,.36,1);root.add(label);
 const hidden=new THREE.Sprite();hidden.visible=false;hidden.position.y=100;root.add(hidden);
 const bounds=visibleTeachingBounds(root);assert.ok(bounds.max.y>10&&bounds.max.y<11);
 for(const aspect of [.6,1,1.8]){
  const camera=new THREE.PerspectiveCamera(45,aspect,.01,1000);
  fitPerspectiveToBounds(camera,bounds);camera.updateMatrixWorld(true);
  for(const yy of [bounds.min.y,bounds.max.y])for(const xx of [bounds.min.x,bounds.max.x])for(const zz of [bounds.min.z,bounds.max.z]){
   const p=new THREE.Vector3(xx,yy,zz).project(camera);assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1);
  }
 }
});
