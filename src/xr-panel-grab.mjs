import * as THREE from 'three';
export const PANEL_SCALE_MIN=.40,PANEL_SCALE_MAX=1.35;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
// Ray-relative grab with a fixed offset: no jump when grabbing anywhere.
export function beginPanelGrab(panel,controller){
  const origin=new THREE.Vector3(),q=new THREE.Quaternion();
  controller.getWorldPosition(origin);controller.getWorldQuaternion(q);
  const direction=new THREE.Vector3(0,0,-1).applyQuaternion(q);
  const distance=clamp(panel.position.clone().sub(origin).dot(direction),.35,2.4);
  return {distance,offset:panel.position.clone().sub(origin).addScaledVector(direction,-distance)};
}
export function updatePanelGrab(panel,controller,head,grab){
  const origin=new THREE.Vector3(),q=new THREE.Quaternion();
  controller.getWorldPosition(origin);controller.getWorldQuaternion(q);
  const target=origin.addScaledVector(new THREE.Vector3(0,0,-1).applyQuaternion(q),grab.distance).add(grab.offset);
  const relative=target.sub(head);
  const distance=relative.length();
  if(distance<1e-6)return;
  panel.position.copy(head).add(relative.multiplyScalar(clamp(distance,.65,3.2)/distance));
}
export function panelScaleAfterStick(scale,y,dt){
  if(Math.abs(y)<=.18)return scale;
  const amount=Math.sign(y)*(Math.abs(y)-.18)/.82;
  return clamp(scale*Math.exp(-amount*1.35*clamp(dt,0,.05)),PANEL_SCALE_MIN,PANEL_SCALE_MAX);
}
