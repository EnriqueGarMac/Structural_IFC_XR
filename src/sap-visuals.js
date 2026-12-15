import * as THREE from 'three';
import {makeBeamFieldSampler} from './beam-field.mjs';
import {makeDisplacementSampler,modeNodes,areaEdges,bucklingSummary,typicalFrameLength} from './results.mjs';
import {FORCE_COMPONENTS,readForceStations,forceSegments,characteristicStations,
  makeForcePatchCoordinates,forceReadoutFromPoint} from './force-diagrams.mjs';
import {forcePalette,forceSignColour,FORCE_PALETTES,cssForceGradient,resultColourHex,cssResultGradient} from './visual-palettes.mjs';
import {forceSectionMarker} from './force-section-marker.mjs';
import {shouldDrawForceLabel} from './xr-force-label-budget.mjs';

// Fallback geometry: analytical frame rods, not exact section extrusions.
export function makeSAPGeometry(results){
  const nodes=new Map(results.nodes.map(n=>[n.id,new THREE.Vector3(n.x,n.y,n.z)]));
  const pts=[...nodes.values()],extent=new THREE.Box3().setFromPoints(pts).getSize(new THREE.Vector3()).length()||1;
  const pieces=[];
  // Minimum drawn radius: 0.3 % of the model size. In bar models it is also kept
  // below 4 % of the typical bar length, so dense lattices of large models (a 290 m
  // stadium roof with 3-6 m bars) stay open instead of merging into a solid; in
  // plate models the bars are short secondary members and keep the old rule.
  const minRadius=results.areas?.length?extent*.003:Math.min(extent*.003,typicalFrameLength(results)*.04);
  for(const f of results.frames){
    const a=nodes.get(f.i),b=nodes.get(f.j);
    if(!a||!b)continue;
    const direction=b.clone().sub(a),length=direction.length();
    if(length<1e-9)continue;
    const section=results.sections?.[f.section];
    const width=Number(section?.t2_m)||extent*.015;
    const depth=Number(section?.t3_m)||extent*.015;
    const rad=Math.min(length*.18,Math.max(minRadius,Math.min(extent*.025,Math.min(width,depth)*.23)));
    const geometry=new THREE.CylinderGeometry(rad,rad,length,10);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize()));
    const midpoint=a.clone().add(b).multiplyScalar(.5);
    geometry.translate(midpoint.x,midpoint.y,midpoint.z);
    pieces.push({geometry,name:'Barra '+f.id,color:0x9ac8d1,ifcType:'SapFrame'});
  }
  // Shell elements: one merged mesh per area section keeps the draw calls
  // low on Quest. Every plate keeps its own vertices, placed exactly on the
  // SAP joints, so nodal displacements are reproduced without interpolation.
  const sections=new Map();
  for(const area of results.areas??[]){
    const corners=area.joints.map(id=>nodes.get(id));
    if(corners.some(p=>!p))continue;
    const key=area.section??'';
    if(!sections.has(key))sections.set(key,{positions:[],faceNames:[],faceAreaIds:[],count:0});
    const group=sections.get(key);group.count++;
    for(let k=1;k<corners.length-1;k++){
      group.positions.push(...corners[0].toArray(),...corners[k].toArray(),...corners[k+1].toArray());
      group.faceNames.push('Placa '+area.id+(key?' · '+key:''));
      group.faceAreaIds.push(area.id);
    }
  }
  for(const [section,group] of sections){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(group.positions,3));
    geometry.computeVertexNormals();
    pieces.push({geometry,name:'Placas '+(section||'SAP')+' ('+group.count+')',color:0xb4c6cf,
      ifcType:'SapArea',faceNames:group.faceNames,faceAreaIds:group.faceAreaIds});
  }
  return pieces;
}

const forceKeys={P:'P_kN',V2:'V2_kN',V3:'V3_kN',T:'T_kNm',M2:'M2_kNm',M3:'M3_kNm'};
export class SAPVisuals{
  constructor(app){
    this.app=app;this.view='deformation';this.component='M3';this.modeIndex=0;
    this.modalAmplitude=.3;this.frequency=0;this.visualHz=.65;this.dynamic=[];this.modalParts=[];this.frameNumber=0;
    this.showCharacteristics=false;this.characteristicSprites=[];this.forceMeshes=[];this.forceMin=0;this.forceMax=0;
    this.xrTooltip=null;this.xrTooltipText='';this.xrReadout=null;this.xrPinned=false;this.xrReadoutPoint=new THREE.Vector3();this.xrReadoutLocalPoint=new THREE.Vector3();
    this.palette='classic';
    this.hoverMarker=null;this.pinnedMarker=null;this.pinnedSection=null;
    this.group=new THREE.Group();app.contentRoot.add(this.group);
  }
  clear(){
    // Three.js Sprite uses a shared geometry; remove texture labels before the
    // application's generic geometry-disposal traversal runs.
    for(const sprite of this.characteristicSprites){
      this.group.remove(sprite);
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.characteristicSprites=[];
    this.app.clearGroup(this.group);
    this.dynamic=[];this.modalParts=[];this.forceMeshes=[];
    this.hoverMarker=null;this.pinnedMarker=null;this.pinnedSection=null;
    this.hideXRHover();
  }
  setPalette(id){
    this.palette=Object.hasOwn(FORCE_PALETTES,id)?id:'classic';
    // Refresh all active result colours, including scalar deformation
    // vertices, force patches, load arrows and modal shapes. IFC stays intact.
    this.app.updateVisualization();
    if(this.app.xrControls)this.app.xrControls.dirty=true;
  }
  setCharacteristics(enabled){
    this.showCharacteristics=Boolean(enabled);
    if(this.view==='forces')this.refresh();
    this.app.xrControls && (this.app.xrControls.dirty=true);
  }
  setView(view){
    if(view!==this.view)this.modeIndex=0;
    this.view=view;this.app.updateVisualization();if(view!=='forces')this.hideXRHover();
  }
  // Vibration modes and buckling modes share the shape display.
  activeModes(r=this.app.results){
    return (this.view==='buckling'?r?.bucklingModes:this.view==='modes'?r?.modes:null)??[];
  }
  setComponent(key){if(forceKeys[key]){this.component=key;this.refresh();this.updateLegend();}}
  // Visual multiplier of the diagram height (values and legend unchanged).
  setForceScale(factor){
    const f=Number(factor);
    this.forceScale=Number.isFinite(f)&&f>0?f:1;
    if(this.view==='forces')this.refresh();
  }
  setMode(index){this.modeIndex=Number(index)||0;this.app.updateVisualization();}
  setAmplitude(v){this.modalAmplitude=Math.max(0,Number(v)||0);this.updateModalAnimation(performance.now(),true);}
  refresh(){
    this.clear();
    const r=this.app.results;if(!r)return;
    if(this.view==='forces')this.drawForces(r);
    if(this.view==='modes'||this.view==='buckling'){this.drawMode(r);this.prepareModalMeshes(r);}
  }
  updateLegend(){
    const r=this.app.results;if(!r||this.view==='deformation')return;
    const title=document.getElementById('legend-title');
    const lo=document.getElementById('legend-min');
    const hi=document.getElementById('legend-max');
    if(this.view==='forces'){
      if(title)title.textContent=this.component+' | '+(['P','V2','V3'].includes(this.component)?'kN':'kN·m');
      if(lo)lo.textContent=(this.forceMin??0).toFixed(2);
      if(hi)hi.textContent=(this.forceMax??0).toFixed(2);
      const bar=document.querySelector('#legend .legend-bar');
      if(bar)bar.style.background=cssForceGradient(this.palette);
    }else if(this.view==='modes'){
      const bar=document.querySelector('#legend .legend-bar');
      if(bar)bar.style.background=cssResultGradient(this.palette);
      const m=r.modes?.[this.modeIndex];
      if(title)title.textContent=m?'MODO '+m.number:'SIN MODOS';
      if(lo)lo.textContent='Forma relativa';
      if(hi)hi.textContent=m?Number(m.frequency_hz).toFixed(3)+' Hz':'—';
    }else if(this.view==='buckling'){
      const bar=document.querySelector('#legend .legend-bar');
      if(bar)bar.style.background=cssResultGradient(this.palette);
      const m=this.activeModes(r)[this.modeIndex];
      const summary=bucklingSummary(m);
      if(title)title.textContent=m?'PANDEO '+m.number+' · '+summary.label:'SIN MODOS DE PANDEO';
      if(lo)lo.textContent=summary?.critical??'Forma relativa';
      if(hi)hi.textContent=summary?summary.direction:'—';
      const teaching=m&&this.app.bucklingTeaching?.legend(m);
      if(teaching){
        if(title)title.textContent=teaching.title;
        if(lo)lo.textContent=teaching.lo;
        if(hi)hi.textContent=teaching.hi;
        if(bar&&teaching.gradient)bar.style.background=teaching.gradient;
      }
    }
  }
  nodePositions(r){
    return new Map(r.nodes.map(n=>[n.id,new THREE.Vector3(
      n.x+this.app.offset[0],n.y+this.app.offset[1],n.z+this.app.offset[2]
    )]));
  }
  // An analytical filled diagram is an extrusion between the zero-line and the
  // SAP station values. Each sign zone is a separately raycastable mesh.
  drawForces(r){
    const key=FORCE_COMPONENTS[this.component]?.field;
    const byFrame=r.forces?.[this.app.caseName]??{};
    const values=Object.values(byFrame).flatMap(rows=>
      (Array.isArray(rows)?rows:[]).map(row=>Number(row[key])).filter(Number.isFinite));
    this.forceMin=values.length?Math.min(0,...values):0;
    this.forceMax=values.length?Math.max(0,...values):0;
    this.maxForce=Math.max(Math.abs(this.forceMin),Math.abs(this.forceMax));
    const denom=Math.max(1e-12,this.maxForce);
    const amplitude=(this.app.maxSize||1)*.16*(this.forceScale??1)/denom;
    const nodes=this.nodePositions(r);
    const unit=FORCE_COMPONENTS[this.component]?.unit??'';
    const colours=forcePalette(this.palette);
    // One visible mesh for every force-sign zone, plus one draw call per line
    // layer. Keep individual hidden patch meshes for exact element picking.
    const filledPositions=[],filledColours=[],allOutlines=[],allStems=[];
    for(const [frameIndex,f] of r.frames.entries()){
      const a=nodes.get(f.i),b=nodes.get(f.j);
      if(!a||!b)continue;
      const beam=b.clone().sub(a),L=beam.length();if(L<1e-10)continue;
      const axis=beam.clone().normalize();
      const idx=(this.component==='M2'||this.component==='V3')?2:1;
      const local=f.local_axes?.basis_global?.[idx];
      const normal=local?.length===3?
        new THREE.Vector3(...local):new THREE.Vector3(0,0,1).cross(axis);
      normal.addScaledVector(axis,-normal.dot(axis)).normalize();
      if(normal.lengthSq()<1e-10){
        normal.set(0,1,0).cross(axis).normalize();
        if(normal.lengthSq()<1e-10)normal.set(1,0,0).cross(axis).normalize();
      }
      const stations=readForceStations(byFrame[f.id],this.component,L);
      if(!stations.length)continue;
      const segments=forceSegments(stations);
      const outline=[];
      const stems=[];
      for(const seg of segments){
        const positions=makeForcePatchCoordinates(seg,a.toArray(),axis.toArray(),
          normal.toArray(),amplitude);
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
        geometry.computeVertexNormals();
        const colour=forceSignColour(seg.sign,this.palette);
        const material=new THREE.MeshBasicMaterial({
          color:colour,transparent:false,opacity:1,side:THREE.DoubleSide,
          depthWrite:true,depthTest:true,
          polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4
        });
        const mesh=new THREE.Mesh(geometry,material);
        mesh.renderOrder=12;
        // Invisible meshes remain raycastable in Three.js, retaining
        // per-frame, per-station metadata without a draw call per patch.
        mesh.visible=false;
        const tint=new THREE.Color(colour);
        for(let i=0;i<positions.length;i+=3){
          filledPositions.push(positions[i],positions[i+1],positions[i+2]);
          filledColours.push(tint.r,tint.g,tint.b);
        }
        mesh.userData.forceSegment={segment:seg,frameId:f.id,
          component:this.component,caseName:this.app.caseName,
          origin:a.toArray(),axis:axis.toArray(),
          normal:normal.toArray(),amplitude};
        this.group.add(mesh);
        this.forceMeshes.push(mesh);
      }
      // Crisp top-edge and subdued station rods: helps the students read shape.
      for(const row of stations){
        const base=a.clone().addScaledVector(axis,row.station);
        const tip=base.clone().addScaledVector(normal,row.value*amplitude);
        outline.push(tip);
        stems.push(base,tip);
      }
      for(let i=1;i<outline.length;i++)allOutlines.push(outline[i-1],outline[i]);
      allStems.push(...stems);
      const questPreview=Boolean(this.app.isXR||this.app.desktopQuestPreview);
      if(shouldDrawForceLabel(frameIndex,r.frames.length,
        {isXR:questPreview,enabled:this.showCharacteristics})&&
        typeof document!=='undefined'){
        for(const p of characteristicStations(stations,questPreview?1:3)){
          const value=Math.abs(p.value)<1e-9?0:p.value;
          const sign=value>0?'+':'';
          const line='B'+f.id+' '+p.role+' · '+sign+value.toFixed(2)+' '+unit;
          const shade=forceSignColour(value,this.palette).toString(16).padStart(6,'0');
          const tag=this.makeLabel(line,'#'+shade);
          const point=a.clone().addScaledVector(axis,p.station)
            .addScaledVector(normal,value*amplitude);
          // Lift the tag off the diagram so it remains legible from either side.
          point.addScaledVector(normal,(this.app.maxSize||1)*.045);
          tag.position.copy(point);
          const size=(this.app.maxSize||1);
          tag.scale.set(size*.23,size*.061,1);
          tag.renderOrder=90;
          this.group.add(tag);this.characteristicSprites.push(tag);
        }
      }
    }
    if(filledPositions.length){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(filledPositions,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(filledColours,3));
      geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
        vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.84,
        depthWrite:false,depthTest:true,forceSinglePass:true,
        polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4
      }));
      mesh.name='Force diagrams - combined visible patches';
      mesh.renderOrder=12;
      this.group.add(mesh);
    }
    if(allOutlines.length)this.group.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(allOutlines),
      new THREE.LineBasicMaterial({color:colours.outline,depthTest:true,depthWrite:false})
    ));
    if(allStems.length)this.group.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(allStems),
      new THREE.LineBasicMaterial({color:colours.stems,depthTest:true,depthWrite:false})
    ));
  }
  makeLabel(label,foreground='#f9e9c1'){
    const canvas=document.createElement('canvas');
    canvas.width=640;canvas.height=150;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='rgba(8,29,41,.93)';
    ctx.beginPath();ctx.roundRect(5,6,630,138,20);ctx.fill();
    ctx.strokeStyle='rgba(119,207,221,.8)';ctx.lineWidth=4;ctx.stroke();
    ctx.fillStyle=foreground;ctx.font='bold 42px system-ui, Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(label,320,77,608);
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.SpriteMaterial({map:texture,transparent:true,
      depthTest:true,depthWrite:false});
    return new THREE.Sprite(material);
  }
  // Pointer and WebXR ray intersections use the exact same SAP station data.
  pickForce(raycaster){
    if(this.view!=='forces'||!this.forceMeshes.length)return null;
    if(this.app.worldRoot?.updateWorldMatrix)this.app.worldRoot.updateWorldMatrix(true,true);
    else this.app.contentRoot.updateMatrixWorld(true);
    const hits=raycaster.intersectObjects(this.forceMeshes,false);
    if(!hits.length)return null;
    const hit=hits[0],meta=hit.object.userData.forceSegment;
    const toLocal=(p)=>{
      const v=this.app.contentRoot.worldToLocal(new THREE.Vector3(...p));
      return v.toArray();
    };
    const readout=forceReadoutFromPoint(meta.segment,hit.point.toArray(),toLocal,
      meta.origin,meta.axis,meta.frameId,meta.component,meta.caseName);
    return {...readout,point:hit.point.clone(),markerGeometry:{
      origin:meta.origin,axis:meta.axis,normal:meta.normal,
      amplitude:meta.amplitude
    }};
  }
  // A bright perpendicular line marks the true analytical section, from
  // the beam axis to the value on its diagram. Two independent indicators
  // let students preview a section and keep a clicked one fixed in place.
  ensureSectionMarker(pinned=false){
    const key=pinned?'pinnedMarker':'hoverMarker';
    if(this[key])return this[key];
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(24),3));
    const material=new THREE.LineBasicMaterial({
      color:pinned?0xffdf72:0xffffff,depthTest:false,
      transparent:true,opacity:pinned?1:.96,depthWrite:false
    });
    const marker=new THREE.LineSegments(geometry,material);
    marker.name=pinned?'Sección fijada':'Sección señalada';
    marker.renderOrder=2000;marker.visible=false;
    this.group.add(marker);this[key]=marker;
    return marker;
  }
  updateSectionMarker(data,pinned=false){
    const key=pinned?'pinnedMarker':'hoverMarker';
    if(!data?.markerGeometry){
      if(this[key])this[key].visible=false;
      return;
    }
    const marker=this.ensureSectionMarker(pinned);
    const section=forceSectionMarker({...data.markerGeometry,station:data.station,
      value:data.value,scale:this.app.maxSize||1});
    marker.geometry.getAttribute('position').array.set(section.positions);
    marker.geometry.getAttribute('position').needsUpdate=true;
    marker.geometry.computeBoundingSphere();
    marker.visible=true;
  }
  setHoverSection(data){this.updateSectionMarker(data,false);}
  pinSection(data){
    if(!data||this.view!=='forces')return;
    this.pinnedSection=data;
    this.updateSectionMarker(data,true);
    if(this.app.isXR){this.xrPinned=true;this.showXRReadout(data);}
  }
  clearPinnedSection(){
    this.pinnedSection=null;this.xrPinned=false;
    this.updateSectionMarker(null,true);
    this.hideXRHover();
  }
  ensureXRTooltip(){
    if(this.xrTooltip || typeof document==='undefined')return;
    const label=this.makeLabel('Esfuerzo','#e8fbff');
    // World-space billboard attached to the XR scene, not the transformed SAP root.
    label.scale.set(.55,.14,1);
    label.material.depthTest=false;label.material.depthWrite=false;
    label.renderOrder=25000;
    label.visible=false;this.app.scene.add(label);
    this.xrTooltip=label;
  }
  showXRReadout(data){
    if(!data)return;
    this.xrReadout=data;
    if(data.markerGeometry){
      const section=forceSectionMarker({...data.markerGeometry,station:data.station,value:data.value,scale:this.app.maxSize||1});
      this.xrReadoutLocalPoint.fromArray(section.tip);
    }
    this.ensureXRTooltip();
    const sign=data.value>0?'+':'';
    const line='B'+data.frameId+'  '+data.component+' '+sign+data.value.toFixed(2)+' '+data.unit+
      '  ·  s='+data.station.toFixed(1)+' m';
    if(this.xrTooltip){
      if(this.xrTooltipText!==line){
        const color='#'+forceSignColour(data.value,this.palette).toString(16).padStart(6,'0');
        const sprite=this.makeLabel(line,color);
        this.xrTooltip.material.map?.dispose();
        this.xrTooltip.material.map=sprite.material.map;
        sprite.material.map=null;
        sprite.material.dispose();
        this.xrTooltip.material.needsUpdate=true;
        this.xrTooltipText=line;
      }
      this.xrTooltip.visible=true;
      this.updateXRReadoutPosition();
    }
  }
  updateXRReadoutPosition(){
    if(!this.xrTooltip?.visible||!this.xrReadout)return;
    const data=this.xrReadout;
    // Keep the label attached to the analytical diagram section even when
    // the student moves, rotates or scales the structural model.
    if(data.markerGeometry){
      this.xrReadoutPoint.copy(this.xrReadoutLocalPoint);
      this.app.contentRoot.localToWorld(this.xrReadoutPoint);
    }else this.xrReadoutPoint.copy(data.point);
    this.xrTooltip.position.copy(this.xrReadoutPoint);this.xrTooltip.position.y+=.12;
  }
  inspectXRRay(raycaster){
    const data=this.pickForce(raycaster);
    if(!data){this.endXRHover();return null;}
    this.setHoverSection(data);
    // Keep the last reading on misses and between the throttled raycasts.
    // Once the trigger fixes a section, only another trigger replaces it.
    if(!this.xrPinned)this.showXRReadout(data);
    return data;
  }
  endXRHover(){if(this.xrPinned)this.setHoverSection(null);}
  hideXRHover(){
    this.xrReadout=null;this.xrPinned=false;
    if(this.xrTooltip)this.xrTooltip.visible=false;
    this.setHoverSection(null);
  }

  drawMode(r){
    const mode=this.activeModes(r)[this.modeIndex];if(!mode)return;
    this.frequency=Number(mode.frequency_hz)||0;
    const points=this.nodePositions(r);
    // Shell edges move as a single line set, so a plate model also shows its
    // shape in the analytical "Solo SAP" view.
    const edges=areaEdges(r.areas).filter(([i,j])=>points.has(i)&&points.has(j));
    if(edges.length){
      const base=edges.flatMap(([i,j])=>[points.get(i),points.get(j)]);
      const shape=edges.flatMap(ids=>ids.map(id=>new THREE.Vector3(...(mode.jointShape?.[id]??[0,0,0]))));
      const mesh=new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(base),
        new THREE.LineBasicMaterial({color:resultColourHex(.8,this.palette),transparent:true,opacity:.55})
      );
      this.group.add(mesh);this.dynamic.push({mesh,base,shape});
      // With the plates visible they already show the buckling shape (and the
      // teaching colours); on a dense mesh the edge set would cover them.
      if(this.view==='buckling'&&!this.app.showSAPOnly)mesh.visible=false;
    }
    for(const f of r.frames){
      const a=points.get(f.i),b=points.get(f.j);if(!a||!b)continue;
      const displacements=mode.frameCurves?.[f.id]??[
        mode.jointShape?.[f.i]??[0,0,0],mode.jointShape?.[f.j]??[0,0,0]];
      if(displacements.length<2)continue;
      const base=displacements.map((_,i)=>a.clone().lerp(b,i/(displacements.length-1)));
      const shape=displacements.map(d=>new THREE.Vector3(...d));
      const mesh=new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(base),
        new THREE.LineBasicMaterial({color:resultColourHex(.8,this.palette),depthTest:false})
      );
      this.group.add(mesh);this.dynamic.push({mesh,base,shape});
    }
    this.updateModalAnimation(0,true);
  }
  prepareModalMeshes(r){
    this.modalParts=[];
    const mode=this.activeModes(r)[this.modeIndex];if(!mode)return;
    // Plates (and any model without frames) take the nodal shape directly;
    // frame meshes keep the beam-curve projection.
    const nodeSample=makeDisplacementSampler(modeNodes(r,mode,this.app.offset));
    const beamSample=r.frames.length?makeBeamFieldSampler(r,{mode,offset:this.app.offset}):nodeSample;
    let max=0;
    for(const part of this.app.parts){
      const sample=part.ifcType==='SapArea'?nodeSample:beamSample;
      const shape=new Float32Array(part.base.length);
      for(let j=0;j<shape.length;j+=3){
        const [ux,uy,uz,mag]=sample(part.base[j],part.base[j+1],part.base[j+2]);
        shape[j]=ux;shape[j+1]=uy;shape[j+2]=uz;max=Math.max(max,mag);
      }
      this.modalParts.push({part,shape});
    }
    for(const {part,shape} of this.modalParts){
      const attr=part.deformed.geometry.getAttribute('color');
      const heat=part.deformed.geometry.getAttribute('heat');
      for(let i=0;i<shape.length;i+=3){
        const mag=Math.hypot(shape[i],shape[i+1],shape[i+2])/(max||1);
        const c=new THREE.Color(resultColourHex(mag,this.palette));
        attr.setXYZ(i/3,c.r,c.g,c.b);
        heat.setX(i/3,mag);
      }
      attr.needsUpdate=true;heat.needsUpdate=true;
    }
    // Teaching layer: stresses / yield check on the plates, or a neutral colour
    // while a question hides the mode (buckling-teaching-ui.js).
    if(this.view==='buckling')this.app.bucklingTeaching?.paintPlates(this.modalParts);
    this.updateModalAnimation(0,true);
  }
  updateModalAnimation(ms,force=false){
    // A buckling mode is a static bifurcation shape: it is drawn once with
    // the amplitude slider, not animated by the render loop.
    if(this.view!=='modes'&&!(this.view==='buckling'&&force))return;
    // Real eigenfrequencies are shown in the legend, while playback is slowed
    // so modes above the headset frame rate do not alias.
    // In question mode the buckling shape stays hidden until it is revealed.
    const sine=this.view==='buckling'?(this.app.bucklingTeaching?.hideShape?0:1):
      Math.sin(2*Math.PI*this.visualHz*ms/1000);
    for(const {mesh,base,shape} of this.dynamic){
      const attr=mesh.geometry.getAttribute('position');
      for(let i=0;i<base.length;i++){
        const b=base[i],d=shape[i],s=sine*this.modalAmplitude;
        attr.setXYZ(i,b.x+s*d.x,b.y+s*d.y,b.z+s*d.z);
      }
      attr.needsUpdate=true;
      mesh.geometry.computeBoundingSphere();
    }
    this.frameNumber++;
    for(const {part,shape} of this.modalParts){
      const attr=part.deformed.geometry.getAttribute('position');
      const base=part.base,s=this.modalAmplitude*sine;
      for(let j=0;j<shape.length;j++)attr.array[j]=base[j]+s*shape[j];
      attr.needsUpdate=true;
      if(force||this.frameNumber%4===0){
        part.deformed.geometry.computeVertexNormals();
        part.deformed.geometry.computeBoundingSphere();
      }
    }
  }
}
