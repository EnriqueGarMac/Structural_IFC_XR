import * as THREE from 'three';
// No equivalent nodal loads enter this renderer. They remain in the solver.
export function originalEnergyArrows(model){
  const nodes=new Map(model.nodes.map(n=>[n.id,n]));
  const arrows=[];
  for(const q of model.originalLoads?.distributed??[]){
    const a=nodes.get(q.from),b=nodes.get(q.to);
    for(let i=0;i<=12;i++){
      const t=i/12;
      arrows.push({kind:'distributed',x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
        fx:q.qx_kN_m,fz:q.qz_kN_m,length:.72,label:i===6?q.label:null});
    }
  }
  for(const p of model.originalLoads?.point??[]){
    const n=nodes.get(p.nodeId);
    arrows.push({kind:'point',x:n.x,z:n.z,fx:p.fx_kN,fz:p.fz_kN,
      length:1.15,label:p.label});
  }
  return arrows;
}
export function energyLabel(text,point,scale=.48,color='#ffffff'){
  if(typeof document==='undefined'||typeof document.createElement!=='function')return null;
  const canvas=document.createElement('canvas');canvas.height=96;
  const ratio=Math.max(.85,Math.min(4,String(text).length*.62));canvas.width=Math.ceil(96*ratio);
  const c=canvas.getContext?.('2d');if(!c)return null;
  c.fillStyle='rgba(12,34,48,.85)';c.fillRect(0,0,canvas.width,96);
  c.fillStyle=color;c.font='bold 54px system-ui';c.textAlign='center';c.textBaseline='middle';
  c.fillText(text,canvas.width/2,48,canvas.width-10);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,depthWrite:false,transparent:true}));
  sprite.position.copy(point);sprite.scale.set(scale*ratio,scale,1);sprite.renderOrder=12001;
  return sprite;
}
export function drawOriginalEnergyLoads(group,model,{labels=true}={}){
  for(const a of originalEnergyArrows(model)){
    const direction=new THREE.Vector3(a.fx,0,a.fz).normalize();
    const tip=new THREE.Vector3(a.x,0,a.z);
    const origin=tip.clone().addScaledVector(direction,-a.length);
    // Solid, unlit arrows remain visible on small Quest models. Offset the
    // statement loads slightly from the entered equivalent nodal arrows.
    const arrow=new THREE.Group(),head=Math.min(.21,a.length*.35),shaft=a.length-head;
    const material=new THREE.MeshBasicMaterial({color:0xffcb65,depthTest:false,depthWrite:false,transparent:true});
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(.032,.032,shaft,8),material);
    rod.position.y=shaft/2;rod.renderOrder=12000;
    const cone=new THREE.Mesh(new THREE.ConeGeometry(.10,head,10),material.clone());
    cone.position.y=shaft+head/2;cone.renderOrder=12000;
    arrow.add(rod,cone);arrow.position.copy(origin);arrow.position.y=.12;
    arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);
    arrow.userData.energyLoadKind=a.kind;group.add(arrow);
    if(labels&&a.label){
      const offset=a.kind==='distributed'?new THREE.Vector3(-.72,0,.32):new THREE.Vector3(.55,0,.48);
      const sprite=energyLabel(a.label,origin.clone().add(offset),.36,'#ffc48f');
      if(sprite)group.add(sprite);
    }
  }
}
