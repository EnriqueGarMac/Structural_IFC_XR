import * as THREE from 'three';
import {planeFromDetection} from './ar-placement.mjs';
import {BRIDGE_BASE,SUPPORT_BOTTOM,SUPPORT_CLEARANCE,supportPlacementElevation} from './bridge-placement-geometry.mjs';

// Detect facing edges of TWO distinct approximately horizontal tabletops.
// Only plane polygons reveal extent. Simple WebXR hit-tests cannot tell
// whether a ray has hit the first or second table, or estimate their widths.
function axisOverlap(a,b,axis){
  const min=Math.max(a.bounds.min[axis],b.bounds.min[axis]);
  const max=Math.min(a.bounds.max[axis],b.bounds.max[axis]);
  return {min,max,length:max-min,centre:(min+max)/2};
}
export function bridgeGapBetween(a,b,{minGap=.45,maxGap=4,heightTolerance=.18}={}){
  if(!a||!b||Math.abs(a.top-b.top)>heightTolerance)return null;
  // Fragments of one tabletop can appear as distinct WebXR planes.
  // Reject nearby fragments and strongly overlapping bounding boxes.
  if(a.bounds.intersectsBox(b.bounds))return null;
  let candidates=[];
  const oz=axisOverlap(a,b,'z'),ox=axisOverlap(a,b,'x');
  if(oz.length>.12){
    if(a.bounds.max.x<=b.bounds.min.x){
      candidates.push({gap:b.bounds.min.x-a.bounds.max.x,
        start:new THREE.Vector3(a.bounds.max.x,(a.top+b.top)/2,oz.centre),
        end:new THREE.Vector3(b.bounds.min.x,(a.top+b.top)/2,oz.centre)});
    }
    if(b.bounds.max.x<=a.bounds.min.x){
      candidates.push({gap:a.bounds.min.x-b.bounds.max.x,
        start:new THREE.Vector3(b.bounds.max.x,(a.top+b.top)/2,oz.centre),
        end:new THREE.Vector3(a.bounds.min.x,(a.top+b.top)/2,oz.centre)});
    }
  }
  if(ox.length>.12){
    if(a.bounds.max.z<=b.bounds.min.z){
      candidates.push({gap:b.bounds.min.z-a.bounds.max.z,
        start:new THREE.Vector3(ox.centre,(a.top+b.top)/2,a.bounds.max.z),
        end:new THREE.Vector3(ox.centre,(a.top+b.top)/2,b.bounds.min.z)});
    }
    if(b.bounds.max.z<=a.bounds.min.z){
      candidates.push({gap:a.bounds.min.z-b.bounds.max.z,
        start:new THREE.Vector3(ox.centre,(a.top+b.top)/2,b.bounds.max.z),
        end:new THREE.Vector3(ox.centre,(a.top+b.top)/2,a.bounds.min.z)});
    }
  }
  candidates=candidates.filter(c=>c.gap>=minGap&&c.gap<=maxGap);
  if(!candidates.length)return null;
  const best=candidates.sort((u,v)=>u.gap-v.gap)[0];
  const firstIsA=best.start.x>=a.bounds.min.x-1e-8&&best.start.x<=a.bounds.max.x+1e-8&&best.start.z>=a.bounds.min.z-1e-8&&best.start.z<=a.bounds.max.z+1e-8;
  return {...best,span_m:best.gap,surfaceStartY:firstIsA?a.top:b.top,surfaceEndY:firstIsA?b.top:a.top,
    direction:best.end.clone().sub(best.start).normalize(),
    source:'WebXR plane-detection'};
}
// Fallback for browsers without plane polygons (commonly Android WebXR).
// The student aims the hit-test reticle at each INNER tabletop edge and
// explicitly records the two points. We measure the horizontal distance
// between those points; these are not automatically discovered plane edges.
export function bridgeGapFromHitPoints(first,second,{
  minGap=.3,maxGap=4,heightTolerance=.18
}={}){
  if(!first||!second||![first.x,first.y,first.z,
    second.x,second.y,second.z].every(Number.isFinite))
    throw Error('Se necesitan dos puntos de superficie detectados.');
  if(Math.abs(first.y-second.y)>heightTolerance)
    throw Error('Los bordes de ambas mesas deben estar a una altura similar.');
  const dx=second.x-first.x,dz=second.z-first.z;
  const span=Math.hypot(dx,dz);
  if(span<minGap||span>maxGap)
    throw Error('El vano medido debe estar entre '+
      minGap.toFixed(2).replace('.',',')+' y '+
      maxGap.toFixed(2).replace('.',',')+' m.');
  const height=(first.y+second.y)/2;
  const start=new THREE.Vector3(first.x,height,first.z);
  const end=new THREE.Vector3(second.x,height,second.z);
  return {span_m:span,start,end,surfaceStartY:first.y,surfaceEndY:second.y,
    direction:end.clone().sub(start).normalize(),
    source:'Dos bordes señalados con hit-test (sin detección de contornos)'};
}
export function detectBridgeTableGap(frame,referenceSpace){
  if(!frame?.detectedPlanes||!referenceSpace)return null;
  const surfaces=[];
  for(const plane of frame.detectedPlanes){
    try{
      const item=planeFromDetection(plane,frame,referenceSpace);
      if(!item)continue;
      // Reject large floor/wall planes, accept measured tabletop candidates.
      const label=item.label.toLowerCase();
      if(label&&label!=='table'&&label!=='desk'&&label!=='unknown')continue;
      if(item.width<.4||item.depth<.35||item.width>2.8||item.depth>2.8)continue;
      if(item.area<.2||item.area>7.5)continue;
      // XR local coordinates are relative to the session origin, NOT the
      // floor. On phones, tabletop tops can have negative Y; absolute
      // [0.35,1.75] would silently reject every detected plane.
      surfaces.push(item);
    }catch{/* Ignore individual unsupported planes. */}
  }
  if(surfaces.length<2)return null;
  const options=[];
  for(let i=0;i<surfaces.length;i++){
    for(let j=i+1;j<surfaces.length;j++){
      const proposal=bridgeGapBetween(surfaces[i],surfaces[j]);
      if(proposal)options.push(proposal);
    }
  }
  // If multiple pairs match, choose the smallest compatible gap and require
  // repeat observations in the XR controller before accepting placement.
  return options.sort((a,b)=>a.span_m-b.span_m)[0]??null;
}
// Accumulate plane observations across frames: individual WebXR frames may
// report only a subset of the room. Track plane identities without assuming
// that a complete room mesh is available to the browser.
export class BridgeRoomScan {
  constructor(){this.reset();}
  reset(){this.surfaces=new Map();this.frameCount=0;this.candidate=null;this.stability=0;this.options=[];}
  observe(frame,referenceSpace){
    this.frameCount++;
    if(!frame?.detectedPlanes||!referenceSpace)return this.status();
    for(const plane of frame.detectedPlanes){
      let item;
      try{item=planeFromDetection(plane,frame,referenceSpace);}catch{continue;}
      if(!item)continue;
      const label=item.label.toLowerCase();
      if(label&&['wall','ceiling','floor','door','window'].includes(label))continue;
      if(item.width<.30||item.depth<.30||item.width>5||item.depth>5||
         item.area<.15||item.area>20)continue;
      const old=this.surfaces.get(plane);
      this.surfaces.set(plane,{...item,observations:(old?.observations??0)+1,
        lastSeen:this.frameCount});
    }
    for(const [key,item] of this.surfaces){
      if(this.frameCount-item.lastSeen>180)this.surfaces.delete(key);
    }
    const stable=[...this.surfaces.values()].filter(s=>s.observations>=5);
    const options=[];
    for(let i=0;i<stable.length;i++)for(let j=i+1;j<stable.length;j++){
      const gap=bridgeGapBetween(stable[i],stable[j]);
      if(!gap)continue;
      // Reject a span that crosses another tabletop in the intervening row.
      const blocked=stable.some((other,k)=>{
        if(k===i||k===j||Math.abs(other.top-gap.start.y)>.22)return false;
        const box=other.bounds.clone().expandByScalar(.06);
        const direction=gap.end.clone().sub(gap.start);
        const ray=new THREE.Ray(gap.start.clone(),direction.clone().normalize());
        const hit=ray.intersectBox(box,new THREE.Vector3());
        return hit&&hit.distanceTo(gap.start)<direction.length()-.04;
      });
      if(!blocked)options.push(gap);
    }
    this.options=options.sort((a,b)=>a.span_m-b.span_m).slice(0,12);
    const best=this.options[0]??null;
    const prev=this.candidate;
    const same=best&&prev&&Math.abs(best.span_m-prev.span_m)<.04&&
      best.start.distanceTo(prev.start)<.08&&best.end.distanceTo(prev.end)<.08;
    this.stability=best?(same?this.stability+1:1):0;
    this.candidate=best;
    return this.status();
  }
  status(){return {surfaces:this.surfaces.size,frames:this.frameCount,
    gap:this.stability>=12?this.candidate:null,
    candidate:this.candidate,stability:this.stability,options:this.options};}
}
export function applyBridgeGapPlacement(app,gap,experience){
  if(!gap||!experience)throw Error('Selecciona primero los dos apoyos.');
  const span=Math.hypot(gap.end.x-gap.start.x,gap.end.z-gap.start.z);
  if(span<.3||span>3)throw Error('Vano fuera de rango (0,30–3 m).');
  experience.detectedGap=null;
  experience.heightAdjustment_m=0;
  // Room dimensions affect the rendering transform only. The competition's
  // mechanical model always uses the nominal 1.20 m span.
  if(experience.span_m!==BRIDGE_BASE)experience.setSpan(BRIDGE_BASE);
  // Detach the teaching structure from the house's scaled/translated IFC root.
  // The bridge uses a local 1.2 m baseline and is placed directly in XR metres.
  if(experience.root.parent!==app.scene)app.scene.add(experience.root);
  // Reset any transforms inherited from previous attempts before placement.
  experience.root.position.copy(gap.start);
  experience.root.position.y=supportPlacementElevation(gap,span);
  experience.root.scale.set(span/1.2,span/1.2,span/1.2);
  // The bridge is drawn in local XZ (Z is its height). Align X to the
  // measured span while keeping local Z vertical in the XR world.
  const axisX=gap.end.clone().sub(gap.start);axisX.y=0;axisX.normalize();
  const up=new THREE.Vector3(0,1,0);
  const axisY=new THREE.Vector3().crossVectors(up,axisX).normalize();
  const axisZ=new THREE.Vector3().crossVectors(axisX,axisY).normalize();
  experience.root.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(axisX,axisY,axisZ));
  experience.root.updateMatrixWorld(true);
  const actualA=experience.root.localToWorld(new THREE.Vector3(0,0,-SUPPORT_BOTTOM));
  const actualB=experience.root.localToWorld(new THREE.Vector3(BRIDGE_BASE,0,-SUPPORT_BOTTOM));
  // Check plan alignment separately from the vertical bearing offset.
  const error=Math.max(Math.hypot(actualA.x-gap.start.x,actualA.z-gap.start.z),Math.hypot(actualB.x-gap.end.x,actualB.z-gap.end.z));
  if(error>0.005)throw Error('Desajuste de apoyos: '+(error*100).toFixed(1)+' cm');
  // The actual support nodes must be the ends of the bridge's 1.2 m grid.
  // Do not accept a placement merely because preview markers coincide.
  experience.supportPlacementError_m=error;
  app.arAnchorPoint=null;
  experience.detectedGap=gap;
  experience.draw?.();
  return span;
}
