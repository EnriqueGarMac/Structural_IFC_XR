import * as THREE from 'three';
import {energyLabel} from './energetics-load-visuals.js';
import {forceSignColour} from './visual-palettes.mjs';
export function drawGuidedAxes(group,model){
 const origin=new THREE.Vector3(-.72,0,-.12);
 for(const [dir,name,color] of [[new THREE.Vector3(1,0,0),'X',0xffb270],[new THREE.Vector3(0,0,1),'Z',0x8ddbb9]]){
  group.add(new THREE.ArrowHelper(dir,origin,1.05,color,.17,.10));
  const label=energyLabel('+'+name,origin.clone().addScaledVector(dir,1.24),.23);
  if(label)group.add(label);
 }
}
export function drawGuidedLoads(group,loads,nodeMap,selected){
 const max=Math.max(1,...loads.flatMap(l=>[Math.abs(l.fx_kN),Math.abs(l.fz_kN)]));
 for(const load of loads){
  const n=nodeMap.get(load.nodeId);if(!n)continue;
  for(const [value,axis] of [[load.fx_kN,'X'],[load.fz_kN,'Z']]){
   if(Math.abs(value)<1e-8)continue;
   const dir=axis==='X'?new THREE.Vector3(Math.sign(value),0,0):new THREE.Vector3(0,0,Math.sign(value));
   const tip=new THREE.Vector3(n.x,0,n.z);
   const length=.45+.8*Math.abs(value)/max,origin=tip.clone().addScaledVector(dir,-length);
   group.add(new THREE.ArrowHelper(dir,origin,length,0xef986a,.17,.10));
   const label=energyLabel(axis+' '+Number(value.toFixed(3))+' kN',origin.clone().add(new THREE.Vector3(axis==='Z'?.48:0,0,axis==='X'?.27:0)),.22,'#ffca97');
   if(label)group.add(label);
  }
 }
}
export function drawGuidedAxials(group,result,nodeMap,palette,{labels=true}={}){
 const max=Math.max(1e-10,...result.bars.map(b=>Math.abs(b.axial_kN)));
 for(const b of result.bars){
  const ni=nodeMap.get(b.i),nj=nodeMap.get(b.j),a=new THREE.Vector3(ni.x,0,ni.z),z=new THREE.Vector3(nj.x,0,nj.z);
  const dir=z.clone().sub(a).normalize(),normal=new THREE.Vector3(-dir.z,0,dir.x);
  const d=normal.multiplyScalar(.62*b.axial_kN/max),u=a.clone().add(d),v=z.clone().add(d);
  const color=forceSignColour(b.axial_kN,palette);
  if(Math.abs(b.axial_kN)>1e-8){
   const geo=new THREE.BufferGeometry().setFromPoints([a,z,v,a,v,u]);
   const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,opacity:.65,depthWrite:false}));
   mesh.name='Axil validado '+b.id;group.add(mesh);
   group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,u,v,z]),new THREE.LineBasicMaterial({color})));
  }
  if(labels){
   const label=energyLabel(Number(b.axial_kN.toFixed(2))+' kN',u.clone().add(v).multiplyScalar(.5).add(new THREE.Vector3(.08,-.06,.12)),.22);
   if(label)group.add(label);
  }
 }
}
