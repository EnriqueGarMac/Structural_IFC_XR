import * as THREE from 'three';
import {TRUSS_LESSON,defaultTrussLoads,normaliseTrussLoads,solveTruss2D} from './truss-solver.mjs';
import {resultColourHex,forceSignColour} from './visual-palettes.mjs';
import {makeAxialLabel} from './teaching-axial-label.js';
import {drawOriginalEnergyLoads,energyLabel} from './energetics-load-visuals.js';
import {footbridgeNodeLabelSize} from './energetics-xr-view.mjs';
import {drawGuidedAxes,drawGuidedLoads,drawGuidedAxials,drawGuidedSelection} from './energetics-guided-visuals.js';

const V=(n)=>new THREE.Vector3(n.x,0,n.z);

const COLORS={tension:0xd89b56,compression:0x5eabc1,neutral:0x90a1a8,
  selected:0xf2d28b,base:0x75838a,load:0xef8659,reaction:0x7dc2a5};
function cylinderBetween(a,b,radius,color){
  const start=V(a),end=V(b),direction=end.clone().sub(start);
  const mesh=new THREE.Mesh(
    new THREE.CylinderGeometry(radius,radius,direction.length(),10,1),
    new THREE.MeshStandardMaterial({color,roughness:.68,metalness:.10}));
  mesh.position.copy(start).add(end).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
  return mesh;
}
function shapeMember(a,b,radius=.065){
  const m=cylinderBetween(a,b,radius,0x90a1a8);
  const geometry=m.geometry;
  geometry.applyQuaternion(m.quaternion);
  geometry.translate(...m.position.toArray());
  m.material.dispose();
  return geometry;
}
export function trussGeometry(model=TRUSS_LESSON){
  const byId=new Map(model.nodes.map(n=>[n.id,n]));
  return model.bars.map(bar=>({
    name:'Celosía · barra '+bar.id,ifcType:'IfcMember',
    geometry:shapeMember(byId.get(bar.i),byId.get(bar.j),.045),
    color:COLORS.base,structural:true,analysisIncluded:false,
    preserveStructuralOrigin:true
  }));
}
function clearGroup(group){
  for(const obj of [...group.children]){
    group.remove(obj);
    obj.traverse(item=>{
      item.geometry?.dispose();
      const mats=Array.isArray(item.material)?item.material:[item.material];
      mats.forEach(mat=>{mat?.map?.dispose();mat?.dispose();});
    });
  }
}
function arrow(group,start,vector,color,scale){
  const direction=new THREE.Vector3(vector.x,0,vector.z);
  const norm=direction.length();
  if(norm<1e-10)return;
  const length=Math.min(1.15,.46+.48*norm/Math.max(scale,1e-3));
  const a=new THREE.ArrowHelper(direction.normalize(),start,length,color,.23,.115);
  group.add(a);
}
export class TrussExperience {
  constructor(app){
    this.app=app;
    this.root=new THREE.Group();
    this.root.name='Experiencia docente: celosía articulada';
    this.app.contentRoot.add(this.root);
    this.root.visible=false;
    this.active=false;
    this.model=TRUSS_LESSON;
    this.importedModel=false;
    this.nodeMap=new Map(this.model.nodes.map(n=>[n.id,n]));
    this.loads=defaultTrussLoads();
    this.selectedNode='G';
    this.selectedBarId=null;
    this.mode='axial';
    this.ampFactor=1;
    this.palette='classic';
    this.showAxialLabels=false;
    // In the manual energy exercise students see the real geometry and
    // loads, but not the computed signs, magnitudes or deformation.
    this.previewOnly=false;
    this.energeticsVisual=null;
    this.result=solveTruss2D(this.model,this.loads);
    this.pickNodes=[];
    this.pickBars=[];
    this.energyNodeLabels=[];
    this.onChange=null;
  }
  activate(){
    this.active=true;this.root.visible=true;
    this.app.showOriginal=true;
    this.draw();
  }
  deactivate(){
    this.active=false;this.root.visible=false;
    clearGroup(this.root);this.pickNodes=[];this.pickBars=[];this.energyNodeLabels=[];
    this.selectedBarId=null;this.energeticsVisual=null;this.previewOnly=false;
  }
  setModel(model,{loads=[],energeticsVisual=null}={}){
    const result=solveTruss2D(model,loads);
    this.model=model;
    this.energeticsVisual=energeticsVisual;
    this.importedModel=true;
    this.nodeMap=new Map(model.nodes.map(n=>[n.id,n]));
    this.loads=normaliseTrussLoads(model,loads);
    this.result=result;
    this.selectedNode=model.nodes[0].id;
    this.selectedBarId=null;
    this.draw();
  }
  assignSupports(fixedNode,rollerNode,{E_kN_m2=this.model.E_kN_m2,A_m2=this.model.A_m2}={}){
    if(fixedNode===rollerNode)throw Error('Los apoyos deben estar en nodos diferentes.');
    if(!this.nodeMap.has(fixedNode)||!this.nodeMap.has(rollerNode))
      throw Error('Selecciona dos nodos existentes.');
    if(!Number.isFinite(E_kN_m2)||E_kN_m2<=0||
       !Number.isFinite(A_m2)||A_m2<=0)
      throw Error('El módulo E y el área A deben ser positivos.');
    const model={...this.model,E_kN_m2,A_m2,
      // Respect individually edited areas when global material/supports change.
      bars:this.model.bars.map(b=>({...b,E_kN_m2,
        A_m2:Math.abs((b.A_m2??this.model.A_m2)-(this.model.A_m2??A_m2))<1e-12?
          A_m2:b.A_m2})),
      nodes:this.model.nodes.map(n=>({
        ...n,fixX:n.id===fixedNode,fixZ:n.id===fixedNode||n.id===rollerNode
      }))};
    const result=solveTruss2D(model,this.loads);
    this.model=model;this.nodeMap=new Map(model.nodes.map(n=>[n.id,n]));
    this.result=result;this.draw();
  }
  updateEnergyNodeLabelScale(){
    for(const {sprite,marker,target,direction,ratio} of this.energyNodeLabels){
      const size=footbridgeNodeLabelSize(this.app.targetMeters,target);
      sprite.scale.set(size*ratio,size,1);
      sprite.position.copy(marker.position);
      sprite.position.z+=direction*(.32+size*.5);
    }
  }
  getLoad(nodeId=this.selectedNode){
    return this.loads.find(l=>l.nodeId===nodeId)??{nodeId,fx_kN:0,fz_kN:0};
  }
  setLoad(nodeId,fx_kN,fz_kN){
    if(!this.nodeMap.has(nodeId))throw Error('Nodo desconocido '+nodeId);
    if(!Number.isFinite(fx_kN)||!Number.isFinite(fz_kN))
      throw Error('Las cargas deben ser números finitos.');
    const remaining=this.loads.filter(l=>l.nodeId!==nodeId);
    this.loads=normaliseTrussLoads(this.model,
      [...remaining,{nodeId,fx_kN,fz_kN}]);
    this.selectedNode=nodeId;
    this.calculate();
  }
  changeNode(step){
    const nodes=this.model.nodes;
    const i=nodes.findIndex(n=>n.id===this.selectedNode);
    this.selectNode(nodes[(i+step+nodes.length)%nodes.length].id);
  }
  selectNode(nodeId){
    if(!this.nodeMap.has(nodeId))return false;
    this.selectedNode=nodeId;
    this.selectedBarId=null;
    this.draw();
    return true;
  }
  selectBar(id){
    if(!this.result.bars.some(b=>b.id===id))return false;
    this.selectedBarId=id;
    this.draw();return true;
  }
  setMemberArea(id,area_mm2){
    const A_m2=Number(area_mm2)/1e6;
    if(!Number.isFinite(A_m2)||A_m2<1e-6||A_m2>0.1)
      throw Error('Área de la barra entre 1 y 100 000 mm².');
    if(!this.model.bars.some(b=>b.id===id))throw Error('Selecciona una barra válida.');
    const model={...this.model,bars:this.model.bars.map(b=>
      b.id===id?{...b,A_m2}:b)};
    const result=solveTruss2D(model,this.loads);
    this.model=model;this.result=result;this.selectedBarId=id;
    this.draw();
  }
  adjustMemberArea(id,delta_mm2){
    const bar=this.model.bars.find(b=>b.id===id);
    if(!bar)throw Error('Selecciona una barra.');
    const current=bar.A_m2??this.model.A_m2;
    this.setMemberArea(id,Math.max(1,Math.round(current*1e6+delta_mm2)));
  }
  setAmplification(factor){
    const n=Number(factor);
    if(!Number.isFinite(n)||n<0||n>10)throw Error('Amplificación de 0 a 10.');
    this.ampFactor=n;this.draw();
  }
  setPalette(palette){this.palette=palette;this.draw();}
  setAxialLabels(enabled){this.showAxialLabels=Boolean(enabled);this.draw();}
  setPreviewOnly(enabled){
    this.previewOnly=Boolean(enabled);
    if(this.previewOnly)this.showAxialLabels=false;
    this.draw();
  }
  getSelectedBar(){
    return this.result.bars.find(b=>b.id===this.selectedBarId)??null;
  }
  adjustSelected(component,delta){
    const old=this.getLoad();
    this.setLoad(this.selectedNode,old.fx_kN+(component==='x'?delta:0),
      old.fz_kN+(component==='z'?delta:0));
  }
  reset(){this.loads=!this.importedModel?defaultTrussLoads():[];
    this.selectedNode=!this.importedModel?'G':this.model.nodes[0].id;
    this.selectedBarId=null;this.calculate();}
  clearLoads(){this.loads=[];this.calculate();}
  setMode(mode){
    if(!['axial','stress','strain','displacement'].includes(mode))return;
    this.mode=mode;this.draw();
  }
  calculate(){
    // Solve first, so an invalid load cannot leave half-updated graphics.
    this.result=solveTruss2D(this.model,this.loads);
    this.draw();
  }
  draw(){
    if(!this.active)return;
    clearGroup(this.root);this.pickNodes=[];this.pickBars=[];this.energyNodeLabels=[];
    const result=this.result,disp=new Map(result.displacements.map(d=>[d.nodeId,d]));
    const ev=this.energeticsVisual;
    // Energetics nodes are permanent interaction targets, not a hideable layer.
    if(ev)ev.nodes=true;
    const maxU=result.maxDisplacement_m;
    // Visual deformation only. Physical displacements remain unscaled.
    const guidedDeformed=Boolean(ev?.guidedDeformed);
    // In a small VR model the physical displacement is sub-pixel. Use a
    // clearly visible relative deformation only after successful validation.
    const amp=this.previewOnly&&!guidedDeformed?0:guidedDeformed&&maxU>1e-12?
      Math.min(1e6,.32/maxU)*this.ampFactor:
      (maxU>1e-12?Math.min(1200,.23/maxU):1)*this.ampFactor;
    this.deformationAmplification=amp;
    const moved=node=>{
      const d=disp.get(node.id);
      return {x:node.x+d.ux_m*amp,z:node.z+d.uz_m*amp};
    };
    const maxBar=Math.max(1e-10,...result.bars.map(b=>Math.abs(
      this.mode==='stress'?b.stress_MPa:this.mode==='strain'?b.strain:b.axial_kN)));
    const maxNode=Math.max(maxU,1e-12);
    for(const bar of result.bars){
      const na=this.nodeMap.get(bar.i),nb=this.nodeMap.get(bar.j);
      const da=disp.get(bar.i),db=disp.get(bar.j);
      let color=forceSignColour(bar.axial_kN,this.palette);
      if(this.mode==='displacement'){
        const t=(da.magnitude_m+db.magnitude_m)/(2*maxNode);
        color=resultColourHex(t,this.palette);
      }else if(this.mode==='stress'||this.mode==='strain'){
        // Signed sign remains unambiguous. Magnitude adjusts saturation.
        const t=Math.abs(this.mode==='stress'?bar.stress_MPa:bar.strain)/maxBar;
        color=new THREE.Color(color).lerp(new THREE.Color(0xa8b6ba),.45*(1-t)).getHex();
      }
      if(this.previewOnly)color=guidedDeformed?0x55e4d7:COLORS.base;
      const section=this.model.bars.find(b=>b.id===bar.id);
      const area=section?.A_m2??this.model.A_m2??.006;
      const radius=Math.min(.18,Math.max(.025,Math.sqrt(area/Math.PI)*.9))*(ev?.thickness??1);
      const mesh=cylinderBetween(moved(na),moved(nb),bar.id===this.selectedBarId?radius*1.32:radius,
        bar.id===this.selectedBarId?COLORS.selected:color);
      mesh.userData={trussBarId:bar.id};
      if(guidedDeformed){mesh.material.emissive.setHex(0x16786c);mesh.material.emissiveIntensity=.65;mesh.name='Deformada amplificada · '+bar.id;}
      // Reference configuration: a faint ghost behind the calculated deformation.
      // Keep it non-pickable so interaction always targets the deformed member.
      if((!this.previewOnly||ev?.guidedDeformed)&&ev?.bars!==false&&ev?.reference!==false&&this.ampFactor>0 && maxU>1e-12){
        const reference=cylinderBetween(na,nb,radius*.82,COLORS.base);
        reference.material.transparent=true;
        reference.material.opacity=guidedDeformed?.78:.14;
        if(guidedDeformed){reference.material.color.setHex(0xb9c4cb);reference.material.emissive.setHex(0x53656e);reference.material.emissiveIntensity=.65;reference.name='Geometría original · referencia';}
        reference.material.depthWrite=false;
        reference.renderOrder=-1;
        this.root.add(reference);
      }
      mesh.visible=ev?.bars!==false;
      this.root.add(mesh);if(mesh.visible)this.pickBars.push(mesh);
      if(ev?.labels&&ev.bars!==false&&this.model.bars.length<=10){
        const sprite=energyLabel(bar.id,mesh.position.clone().add(new THREE.Vector3(.27,0,.23)),.26,'#ffda91');
        if(sprite)this.root.add(sprite);
      }
      // The common force-diagram engine owns characteristic labels when
      // this exercise is attached to the main Analysis tab.
      if(!this.previewOnly&&this.showAxialLabels&&!this.app.teachingAnalysis){
        const mid=mesh.position.clone().add(new THREE.Vector3(0,-.08,.12));
        const sprite=makeAxialLabel(bar.axial_kN,mid,{scale:Math.max(.14,Math.min(.3,
          this.model.bars.length>40?.14:.23))});
        if(sprite)this.root.add(sprite);
      }
    }
    const objectiveNodes=new Set(ev?(this.model.objectives??[]).map(o=>o.node):[]);
    for(const node of this.model.nodes){
      const p=moved(node);
      const isSelected=ev?.guided?node.id===ev.guidedSelectedNode:node.id===this.selectedNode;
      const marker=new THREE.Mesh(
        new THREE.SphereGeometry(isSelected?.24:.155,16,10),
        new THREE.MeshStandardMaterial({color:isSelected?COLORS.selected:0xd5e4e6,
          emissive:ev?.guided&&isSelected?0xffbd3d:0x000000,
          emissiveIntensity:ev?.guided&&isSelected?1.1:0,
          metalness:.16,roughness:.54}));
      marker.position.set(p.x,0,p.z);
      marker.userData={trussNodeId:node.id};
      marker.visible=true;
      this.root.add(marker);if(marker.visible)this.pickNodes.push(marker);
      if(ev?.guided&&isSelected)drawGuidedSelection(this.root,{...p,id:node.id});
      if(ev?.labels){
        const target=objectiveNodes.has(node.id),small=this.model.nodes.length<=5;
        const size=small?(target?.38:.30):footbridgeNodeLabelSize(this.app.targetMeters,target);
        const direction=node.z===0?-1:1;
        const offset=small?new THREE.Vector3(.22,0,.32):new THREE.Vector3(0,0,direction*(.32+size*.5));
        const sprite=energyLabel(node.id,marker.position.clone().add(offset),size,target?'#ff8a8a':'#ffffff');
        if(sprite){
          this.root.add(sprite);
          if(!small)this.energyNodeLabels.push({sprite,marker,target,direction,ratio:sprite.scale.x/sprite.scale.y});
        }
      }
      // Transparent, slightly larger hit target improves Quest controller and mobile touch.
      const hitMesh=new THREE.Mesh(new THREE.SphereGeometry(this.model.id==='footbridge'?.55:.31,12,8),
        new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,
          opacity:.006,depthTest:false,depthWrite:false}));
      hitMesh.position.copy(marker.position);
      hitMesh.userData={trussNodeId:node.id};
      hitMesh.visible=true;
      this.root.add(hitMesh);if(hitMesh.visible)this.pickNodes.push(hitMesh);
      if(ev?.supports!==false&&(node.fixX||node.fixZ)){
        const support=new THREE.Mesh(new THREE.ConeGeometry(.24,.30,3),
          new THREE.MeshStandardMaterial({color:0x699d9c,roughness:.85}));
        support.rotation.x=Math.PI/2;
        support.position.set(p.x,0,p.z-.38);
        this.root.add(support);
        if(!node.fixX){
          for(const offset of [-.12,.12]){
            const roller=new THREE.Mesh(new THREE.SphereGeometry(.078,9,6),
              new THREE.MeshStandardMaterial({color:0xa4b7b8}));
            roller.position.set(p.x+offset,0,p.z-.60);this.root.add(roller);
          }
        }
      }
    }
    const maxLoad=Math.max(1,...this.loads.flatMap(l=>[Math.abs(l.fx_kN),Math.abs(l.fz_kN)]));
    if(ev?.guidedAxes)drawGuidedAxes(this.root,this.model);
    if(ev?.guidedDiagram)drawGuidedAxials(this.root,result,this.nodeMap,this.palette,{labels:ev.labels!==false});
    if(ev?.loads!==false&&ev?.guided){
      if(ev.originalLoads&&this.model.originalLoads)drawOriginalEnergyLoads(this.root,this.model,{labels:ev.labels});
      // Loads remain global-direction forces, but their points of application
      // must follow the exact displayed (possibly amplified) node positions.
      const displayedNodes=amp===0?this.nodeMap:new Map(this.model.nodes.map(node=>[node.id,{...node,...moved(node)}]));
      drawGuidedLoads(this.root,this.loads,displayedNodes,this.selectedNode,ev.guidedParameter);
    }else if(ev?.loads!==false&&ev?.originalLoads&&this.model.originalLoads){
      drawOriginalEnergyLoads(this.root,this.model,{labels:ev.labels});
    }else if(ev?.loads!==false)for(const l of this.loads){
      const n=moved(this.nodeMap.get(l.nodeId));
      if(Math.abs(l.fx_kN)>1e-9)arrow(this.root,
        new THREE.Vector3(n.x,0,n.z+.23),{x:l.fx_kN,z:0},COLORS.load,maxLoad);
      if(Math.abs(l.fz_kN)>1e-9)arrow(this.root,
        new THREE.Vector3(n.x+.17,0,n.z),{x:0,z:l.fz_kN},COLORS.load,maxLoad);
    }
    // Do not duplicate the main application's reaction arrows. Its
    // ReactionVisuals component now draws them in Analysis → Reactions.
    const maxR=Math.max(1,...result.reactions.flatMap(r=>[Math.abs(r.rx_kN),Math.abs(r.rz_kN)]));
    for(const r of this.previewOnly||this.app.teachingAnalysis?[]:result.reactions){
      const n=moved(this.nodeMap.get(r.nodeId));
      if(Math.abs(r.rx_kN)>1e-8)arrow(this.root,
        new THREE.Vector3(n.x,0,n.z-.20),{x:r.rx_kN,z:0},COLORS.reaction,maxR);
      if(Math.abs(r.rz_kN)>1e-8)arrow(this.root,
        new THREE.Vector3(n.x-.17,0,n.z-.20),{x:0,z:r.rz_kN},COLORS.reaction,maxR);
    }
    this.root.updateWorldMatrix(true,true);
    this.app.xrControls && (this.app.xrControls.dirty=true);
    this.onChange?.(this.result);
  }
  pick(raycaster){
    if(!this.active)return null;
    this.app.worldRoot.updateWorldMatrix(true,true);
    const nodes=raycaster.intersectObjects(this.pickNodes,false);
    if(nodes.length)return {kind:'node',id:nodes[0].object.userData.trussNodeId};
    const bars=raycaster.intersectObjects(this.pickBars,false);
    if(bars.length)return {kind:'bar',id:bars[0].object.userData.trussBarId};
    return null;
  }
}
