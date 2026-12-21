import * as THREE from 'three';

// Fit the actual VISIBLE BIM solids, in world coordinates, to the viewport.
// The model's site terrain is included only when the terrain is shown.
// The fixed orientation is retained while OrbitControls target follows the
// true centre of the visible model. Geometry and model transforms are never
// changed by this operation.
export function visibleModelBounds(parts,{hideGround=false,showStructureOnly=false,partBounds=null}={}){
  const bounds=new THREE.Box3();
  for(const part of parts??[]){
    if(hideGround&&part.terrain)continue;
    if(showStructureOnly&&part.structural===false)continue;
    const mesh=part.orig;
    if(!mesh?.geometry||!mesh.matrixWorld)continue;
    mesh.geometry.computeBoundingBox();
    if(!mesh.geometry.boundingBox?.isEmpty()){
      const transformed=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      bounds.union(transformed);
      if(partBounds)partBounds.push(transformed);
    }
  }
  return bounds;
}
export function fitPerspectiveToBounds(camera,bounds,{
  direction=new THREE.Vector3(1.5,1.05,1.65),margin=1.4
}={}){
  if(!camera?.isPerspectiveCamera||bounds?.isEmpty?.()!==false)return null;
  const radius=Math.max(.001,bounds.getBoundingSphere(new THREE.Sphere()).radius);
  const center=bounds.getCenter(new THREE.Vector3());
  const tanV=Math.tan(Math.max(.01,THREE.MathUtils.degToRad(camera.fov)/2));
  const tanH=tanV*Math.max(.08,camera.aspect);
  // Fit the eight box corners as seen from the viewing direction, not the
  // bounding sphere: a sphere wastes most of the screen on long, slender
  // models (an 18 m plate girder, a truss). Same camera basis as lookAt.
  const unitDirection=direction.clone().normalize();
  const right=new THREE.Vector3().crossVectors(camera.up,unitDirection);
  if(right.lengthSq()<1e-12)right.set(1,0,0);
  right.normalize();
  const up=new THREE.Vector3().crossVectors(unitDirection,right);
  // A 40 % margin on the projected extent keeps the model clear of the
  // legend, the toolbar and the selection highlight.
  const m=Math.max(1,margin);
  let dist=.001;
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])
    for(const z of [bounds.min.z,bounds.max.z]){
      const p=new THREE.Vector3(x,y,z).sub(center);
      const depth=p.dot(unitDirection);
      dist=Math.max(dist,depth+m*Math.abs(p.dot(right))/tanH,depth+m*Math.abs(p.dot(up))/tanV);
    }
  camera.position.copy(center).addScaledVector(unitDirection,dist);
  camera.near=Math.max(.001,(dist-radius*1.8)/300);
  camera.far=Math.max(500,dist+radius*6);
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  return {center:center.clone(),distance:dist,radius};
}


// Fit actual part boxes instead of the large combined AABB. Empty corners of
// the combined box (e.g. the air over a building's terrain) must not determine
// the camera distance. Centre the projected silhouette, with a safe margin.
export function fitPerspectiveToParts(camera,bounds,partBounds,{
  direction=new THREE.Vector3(1.5,1.05,1.65),margin=1.22
}={}){
  if(!camera?.isPerspectiveCamera||bounds?.isEmpty?.()!==false||!partBounds?.length)return null;
  const centre=bounds.getCenter(new THREE.Vector3());
  const radius=Math.max(.001,bounds.getBoundingSphere(new THREE.Sphere()).radius);
  const unitDirection=direction.clone().normalize();
  const right=new THREE.Vector3().crossVectors(camera.up,unitDirection);
  if(right.lengthSq()<1e-12)right.set(1,0,0);
  right.normalize();
  const up=new THREE.Vector3().crossVectors(unitDirection,right);
  const ky=Math.tan(Math.max(.01,THREE.MathUtils.degToRad(camera.fov)/2))/Math.max(1,margin);
  const kx=ky*Math.max(.08,camera.aspect);
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,maxDepth=-Infinity;
  const p=new THREE.Vector3();
  for(const box of partBounds){
    if(box.isEmpty())continue;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])
      for(const z of [box.min.z,box.max.z]){
        p.set(x,y,z).sub(centre);
        const d=p.dot(unitDirection),a=p.dot(right),b=p.dot(up);
        minX=Math.min(minX,a-kx*d);maxX=Math.max(maxX,a+kx*d);
        minY=Math.min(minY,b-ky*d);maxY=Math.max(maxY,b+ky*d);
        maxDepth=Math.max(maxDepth,d);
      }
  }
  if(!Number.isFinite(maxDepth))return null;
  const distance=Math.max(.001,maxDepth+.001,(maxX-minX)/(2*kx),(maxY-minY)/(2*ky));
  // These offsets centre the extreme perspective rays in each axis, while
  // retaining the original viewing direction and an orbit target on the model.
  centre.addScaledVector(right,(maxX+minX)/2).addScaledVector(up,(maxY+minY)/2);
  camera.position.copy(centre).addScaledVector(unitDirection,distance);
  camera.near=Math.max(.0001,Math.min((distance-maxDepth)/2,Math.max(.001,(distance-radius*1.8)/300)));
  camera.far=Math.max(500,distance+radius*6);
  camera.lookAt(centre);camera.updateProjectionMatrix();
  return {center:centre.clone(),distance,radius};
}

/** Visible teaching geometry including camera-facing annotation sprites.
 *  Their world-space bounding spheres encompass the full billboard at any view angle.
 */
export function visibleTeachingBounds(root){
 const bounds=new THREE.Box3();
 if(!root?.visible)return bounds;
 root.updateWorldMatrix(true,true);
 root.traverseVisible(object=>{
  if(object.isSprite){
   const centre=object.getWorldPosition(new THREE.Vector3()),scale=object.getWorldScale(new THREE.Vector3());
   const radius=Math.hypot(scale.x,scale.y)/2;
   bounds.expandByPoint(centre.clone().addScalar(-radius));
   bounds.expandByPoint(centre.clone().addScalar(radius));
  }else if(object.isMesh&&object.geometry){
   object.geometry.computeBoundingBox();
   if(object.geometry.boundingBox&&!object.geometry.boundingBox.isEmpty())bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
  }
 });
 return bounds;
}
