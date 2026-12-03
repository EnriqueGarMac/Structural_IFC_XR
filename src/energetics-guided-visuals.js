import * as THREE from 'three';
import {energyLabel} from './energetics-load-visuals.js';
import {forceSignColour} from './visual-palettes.mjs';
// Use solid shafts rather than single-pixel WebGL lines. These teaching
// glyphs must stay legible in a 55 cm tabletop model and in both XR eyes.
function solidArrow(group,origin,direction,length,color,{radius=.047,headLength=.25,headRadius=.13,name=''}={}){
 const arrow=new THREE.Group();arrow.name=name;
 const dir=direction.clone().normalize(),head=Math.min(headLength,length*.42);
 const shaftLength=length-head;
 const material=new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true});
 const shaft=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,shaftLength,10),material);
 shaft.position.y=shaftLength/2;
 const cone=new THREE.Mesh(new THREE.ConeGeometry(headRadius,head,12),material.clone());
 cone.position.y=shaftLength+head/2;
 shaft.renderOrder=12000;cone.renderOrder=12000;
 arrow.add(shaft,cone);arrow.position.copy(origin);
 arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir);
 arrow.userData={direction:dir.toArray(),length};
 group.add(arrow);return arrow;
}
export function drawGuidedAxes(group,model){
 const axes=new THREE.Group();axes.name='Ejes globales de la práctica';
 const x0=Math.min(...model.nodes.map(n=>n.x)),z0=Math.min(...model.nodes.map(n=>n.z));
 const factor=Math.max(model.span_m??0,model.height_m??0,1)/8;
 // Keep the entire coordinate indicator above the support contact plane
 // and to the left of the truss, away from its bars and load arrows.
 const origin=new THREE.Vector3(x0-2.15*factor,-.12*factor,z0+.35*factor);
 const length=1.5*factor;
 for(const [dir,name,color,labelColor] of [[new THREE.Vector3(1,0,0),'X',0xff8b72,'#ffb39e'],[new THREE.Vector3(0,0,1),'Z',0x66e0bd,'#94f5d6']]){
  solidArrow(axes,origin,dir,length,color,{radius:.048*factor,headLength:.28*factor,headRadius:.14*factor,name:'Eje +'+name});
  const label=energyLabel('+'+name,origin.clone().addScaledVector(dir,length+.32*factor),.42*factor,labelColor);
  if(label)axes.add(label);
 }
 group.add(axes);return axes;
}
export function drawGuidedSelection(group,node){
 const halo=new THREE.Mesh(new THREE.TorusGeometry(.36,.038,8,36),
  new THREE.MeshBasicMaterial({color:0xffe083,depthTest:false,depthWrite:false,transparent:true}));
 halo.rotation.x=Math.PI/2;halo.position.set(node.x,-.24,node.z);
 halo.renderOrder=12002;halo.name='Halo del nudo '+node.id;
 group.add(halo);return halo;
}
export function drawGuidedLoads(group,loads,nodeMap,selected,parameter=null){
 if(parameter){
  loads=loads.map(l=>({...l}));
  let row=loads.find(l=>l.nodeId===parameter.nodeId);
  if(!row){row={nodeId:parameter.nodeId,fx_kN:0,fz_kN:0};loads.push(row);}
  // Symbolic arrow uses the selected sense; numeric solver loads stay untouched.
  row[parameter.axis==='x'?'fx_kN':'fz_kN']=parameter.sign*Math.max(1,Math.abs(parameter.original));
 }
 const max=Math.max(1,...loads.flatMap(l=>[Math.abs(l.fx_kN),Math.abs(l.fz_kN)]));
 const arrows=new THREE.Group();arrows.name='Cargas nodales introducidas';
 for(const load of loads){
  const n=nodeMap.get(load.nodeId);if(!n)continue;
  for(const [value,axis] of [[load.fx_kN,'X'],[load.fz_kN,'Z']]){
   if(!Number.isFinite(value)||Math.abs(value)<1e-8)continue;
   const dir=axis==='X'?new THREE.Vector3(Math.sign(value),0,0):new THREE.Vector3(0,0,Math.sign(value));
   // Stop at the node surface so the cone remains visible beside the marker.
   const tip=new THREE.Vector3(n.x,-.06,n.z).addScaledVector(dir,-.21);
   const length=.72+1.05*Math.abs(value)/max,origin=tip.clone().addScaledVector(dir,-length);
   const symbolic=parameter?.nodeId===load.nodeId&&parameter.axis===axis.toLowerCase();
   const arrow=solidArrow(arrows,origin,dir,length,symbolic?0xc2a2ff:0xff945c,{radius:.058,headLength:.31,headRadius:.16,name:'Carga F'+axis.toLowerCase()+' · '+load.nodeId});
   Object.assign(arrow.userData,{nodeId:load.nodeId,axis,value_kN:symbolic?null:value,parameter:symbolic?'P':null});
   const label=energyLabel(symbolic?'P':'F'+axis.toLowerCase()+' '+Number(value.toFixed(3))+' kN',origin.clone().add(new THREE.Vector3(axis==='Z'?.64:0,0,axis==='X'?.36:0)),.34,symbolic?'#dbc6ff':'#ffca97');
   if(label)arrows.add(label);
  }
 }
 group.add(arrows);return arrows;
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
