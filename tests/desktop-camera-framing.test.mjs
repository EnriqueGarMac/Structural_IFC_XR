import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {visibleModelBounds,fitPerspectiveToBounds,fitPerspectiveToParts} from '../src/camera-framing.mjs';

function part(x,y,z,width,height,depth,terrain=false,structural=true){
  const orig=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth));
  orig.position.set(x,y,z);orig.updateMatrixWorld(true);
  return {orig,terrain,structural};
}
function projected(boxes,camera){
  camera.updateMatrixWorld(true);
  const points=[];
  for(const box of boxes)for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])
    for(const z of [box.min.z,box.max.z])points.push(new THREE.Vector3(x,y,z).project(camera));
  return {minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),
    minY:Math.min(...points.map(p=>p.y)),maxY:Math.max(...points.map(p=>p.y)),
    points};
}
test('desktop part fit uses more of the window, with safe margins on wide and narrow viewports',()=>{
  const parts=[part(0,-.05,0,26,.1,22,true,false),part(0,5,0,12,10,8)];
  const boxes=[],bounds=visibleModelBounds(parts,{partBounds:boxes});
  for(const aspect of [.85,1.2,1.9,2.5]){
    const oldCamera=new THREE.PerspectiveCamera(45,aspect,.01,1000);
    const newCamera=new THREE.PerspectiveCamera(45,aspect,.01,1000);
    fitPerspectiveToBounds(oldCamera,bounds);
    fitPerspectiveToParts(newCamera,bounds,boxes);
    const before=projected(boxes,oldCamera),after=projected(boxes,newCamera);
    const extent=s=>Math.max(s.maxX-s.minX,s.maxY-s.minY);
    assert.ok(extent(after)>extent(before)*1.1,'desktop structure should occupy more of the viewport');
    assert.ok(after.points.every(p=>Math.abs(p.x)<=1/1.22+1e-8&&Math.abs(p.y)<=1/1.22+1e-8&&p.z>=-1&&p.z<=1),'all visible corners must fit');
    for(const k of ['X','Y'])assert.ok(Math.abs(after['min'+k]+after['max'+k])<.25,'silhouette is approximately centred');
  }
});
test('part bounds honour hidden terrain and structural-only filters',()=>{
  const parts=[part(0,0,0,100,.1,100,true,false),part(0,5,0,12,10,8),part(30,2,0,5,4,5,false,false)];
  const boxes=[],bounds=visibleModelBounds(parts,{hideGround:true,showStructureOnly:true,partBounds:boxes});
  assert.equal(boxes.length,1);assert.equal(bounds.getSize(new THREE.Vector3()).x,12);
});
