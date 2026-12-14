import * as THREE from 'three';
import {NodeDisplacementProbe} from './node-displacement-probe.js';
export function energeticsDisplacementLabel(node,readout='all'){
  if(!node||readout==='none'||(readout==='horizontalC'&&node.id!=='C'))return '';
  const mm=v=>(v*1000).toLocaleString('es-ES',{minimumFractionDigits:3,maximumFractionDigits:3});
  return 'Nodo '+node.id+'\nUx '+mm(node.ux)+' mm'+(readout==='horizontalC'?'':'\nUz '+mm(node.uz)+' mm');
}
// Reuse the main application's tooltip and highlight with the teaching
// solver's own visible nodes. The overlay lives in scene coordinates, so
// the label stays readable when the tabletop model is scaled or moved.
export class EnergeticsNodeProbe extends NodeDisplacementProbe{
  constructor(app,enabled,readout=()=>'all'){
    super({scene:app.scene,contentRoot:app.scene});
    this.lessonApp=app;this.enabled=enabled;this.readout=readout;this.tooltipOffset=.09;
    this.highlight.scale.setScalar(.14);
    this.group.name='Consulta nodal · métodos energéticos';
  }
  active(){return Boolean(this.enabled()&&this.lessonApp.trussExperience?.active);}
  dataFor(id){
    if(!this.active()||this.readout()==='none'||(this.readout()==='horizontalC'&&id!=='C'))return null;
    const lesson=this.lessonApp.trussExperience;
    const obj=lesson.pickNodes.find(o=>o.visible&&o.userData.trussNodeId===id);
    const d=lesson.result?.displacements.find(d=>d.nodeId===id);
    if(!obj||!d)return null;
    const point=obj.getWorldPosition(new THREE.Vector3());
    return {id,ux:d.ux_m,uy:0,uz:d.uz_m,magnitude:Math.hypot(d.ux_m,d.uz_m),
      caseName:'Estado real',point,localPoint:this.group.worldToLocal(point.clone())};
  }
  pick(raycaster){
    if(!this.active())return null;
    const lesson=this.lessonApp.trussExperience;
    lesson.root.updateWorldMatrix(true,true);
    const hit=raycaster.intersectObjects(lesson.pickNodes.filter(o=>o.visible),false)[0];
    return hit?this.dataFor(hit.object.userData.trussNodeId):null;
  }
  _highlightId(id){
    const data=this.dataFor(id);
    this.highlight.visible=Boolean(data);
    if(data)this.highlight.position.copy(data.localPoint);
  }
  formatLabel(data){return energeticsDisplacementLabel(data,this.readout());}
  makeLabel(text){
    const sprite=super.makeLabel(text);sprite.scale.set(.36,.102,1);return sprite;
  }
  dispose(){
    this.clear();this.group.removeFromParent();
    this.highlight.geometry.dispose();this.highlight.material.dispose();
    if(this.xrTooltip){this.xrTooltip.removeFromParent();this.xrTooltip.material.map?.dispose();this.xrTooltip.material.dispose();this.xrTooltip=null;}
  }
}
