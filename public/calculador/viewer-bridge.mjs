// Adapt the planar solver to StrucVerse's native analytical/3D result format.
// Calculator XY maps into viewer XZ; positive planar rotation is global -Y.
import {solveFrame,sectionAt,SUPPORTS} from './solver.mjs';
export const TRANSFER_KEY='strucverse-planar-viewer-v1';
export const CASE='Carga total';
export function readFrameViewerTransfer(storage){
 try{
  const saved=storage.getItem(TRANSFER_KEY);
  if(!saved)return null;
  const data=JSON.parse(saved);
  if(!data?.model||!Array.isArray(data.model.nodes)||!Array.isArray(data.model.members)||!Array.isArray(data.model.loads))return null;
  return {model:data.model,view:data.view};
 }catch{return null;}
}
export function frameViewerResults(model,result=solveFrame(model)){
 const sources=new Map(model.nodes.map(n=>[n.id,n]));
 const nodes=result.nodes.map(n=>{
  const [x,y,r]=SUPPORTS[n.support];
  return {id:n.id,x:n.x,y:0,z:n.y,restrained_dof:[x,false,y,false,r,false],
    support_dof:[x,false,y,false,r,false],planar_support:n.support,planar_hinge:!!sources.get(n.id).hinge};
 });
 const frames=result.members.map(m=>({id:m.id,i:m.i,j:m.j,length_m:m.L,
  releaseI:m.released.includes(2),releaseJ:m.released.includes(5),
  local_axes:{basis_global:[[m.c,0,m.s],[-m.s,0,m.c],[0,-1,0]]}}));
 const loads=[],pointLoads=[],forces={},frameCurves={},jointReactions={};
 const vec=(x,y)=>[x,0,y];
 for(const l of model.loads.filter(l=>l.type==='node')){
  const n=sources.get(l.node);
  pointLoads.push({pattern:CASE,joint:l.node,xyz_m:vec(Number(n.x),Number(n.y)),
   force_kN:vec(Number(l.fx),Number(l.fy)),moment_kNm:[0,-Number(l.m),0]});
 }
 for(const m of result.members){
  const toGlobal=(x,y)=>vec(m.c*x-m.s*y,m.s*x+m.c*y);
  for(const l of m.loads){
   if(l.type==='point'){
    pointLoads.push({pattern:CASE,frame:m.id,xyz_m:vec(m.a.x+m.c*l.x,m.a.y+m.s*l.x),
     force_kN:toGlobal(l.px,l.py),moment_kNm:[0,-l.m,0]});
   }else{
    const direction=toGlobal(l.dx,l.dy);
    // Keep global and local distributed load directions exact, including slopes.
    loads.push({frame:m.id,pattern:CASE,type:'force_per_length',csys:'Global',dir:4,
     direction_global:direction,start:l.a/m.L,end:l.b/m.L,w1:l.q0,w2:l.q1});
   }
  }
  forces[m.id]=m.samples.map(s=>({station_m:s.x,P_kN:s.N,V2_kN:s.V,V3_kN:0,T_kNm:0,M2_kNm:0,M3_kNm:s.M}));
  // The viewer expects uniformly spaced displacement samples, unlike force
  // stations (which include jumps and the exact load boundaries).
  frameCurves[m.id]=Array.from({length:101},(_,i)=>{
   const s=sectionAt(m,m.L*i/100,i===100?'left':'right');return vec(s.dx,s.dy);
  });
 }
 for(const n of result.nodes.filter(n=>n.support!=='free')){
  jointReactions[n.id]={force_kN:vec(n.Rx,n.Ry),moment_kNm:[0,-n.M,0]};
 }
 return {meta:{name:'Calculador de estructuras planas',source:'Cálculo matricial 2D de pórticos planos',planarFrame:true},
  nodes,frames,loads,pointLoads,cases:[{name:CASE,displacements:result.nodes.map(n=>({node:n.id,ux:n.ux,uy:0,uz:n.uy}))}],
  forces:{[CASE]:forces},frameCurves:{[CASE]:frameCurves},jointReactions:{[CASE]:jointReactions}};
}
