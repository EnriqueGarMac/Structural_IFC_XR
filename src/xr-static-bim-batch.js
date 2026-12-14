import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Render-only spatial batching for Quest. IFC elements remain individual
// invisible picking proxies and preserve GUID/expressID; no FEM data changes.
// Small batches retain spatial frustum culling, unlike merging an entire IFC.
const XY_CELLS=4;
const Z_CELLS=3;
const MAX_BATCH_SIZE=48;

function materialKey(mat){
  // Separate transparent and opaque render passes, including exact opacity.
  return [mat.transparent?'t':'o',mat.opacity.toFixed(3),
    mat.depthWrite?'z':'n',mat.side].join(':');
}
function newMaterial(mat,vertexColors=true){
  return new THREE.MeshStandardMaterial({
    color:0xffffff,vertexColors,side:mat.side,roughness:mat.roughness,
    metalness:mat.metalness,transparent:mat.transparent,opacity:mat.opacity,
    depthWrite:mat.depthWrite,depthTest:mat.depthTest,forceSinglePass:true
  });
}
function chunk(items,limit=MAX_BATCH_SIZE){
  const out=[];
  for(let i=0;i<items.length;i+=limit)out.push(items.slice(i,i+limit));
  return out;
}
function spatialKey(point,bounds){
  const index=(v,lo,hi,n)=>{
    const span=hi-lo;
    if(span<1e-8)return 0;
    return Math.max(0,Math.min(n-1,Math.floor((v-lo)/span*n)));
  };
  return [index(point.x,bounds.min.x,bounds.max.x,XY_CELLS),
    index(point.y,bounds.min.y,bounds.max.y,XY_CELLS),
    index(point.z,bounds.min.z,bounds.max.z,Z_CELLS)].join(':');
}
function cleanGeometry(part){
  const original=part.orig;
  const source=original.geometry;
  // All batches have the same attribute layout irrespective of IFC extras.
  const intermediate=source.index?source.toNonIndexed():source.clone();
  const pos=intermediate.getAttribute('position'),normal=intermediate.getAttribute('normal');
  if(!pos||!normal||pos.itemSize!==3||normal.itemSize!==3){
    intermediate.dispose();
    throw Error('Unsupported BIM geometry');
  }
  const clean=new THREE.BufferGeometry();
  clean.setAttribute('position',pos.clone());
  clean.setAttribute('normal',normal.clone());
  const colors=new Float32Array(pos.count*3),c=original.material.color;
  for(let i=0;i<pos.count;i++){
    colors[3*i]=c.r;colors[3*i+1]=c.g;colors[3*i+2]=c.b;
  }
  clean.setAttribute('color',new THREE.BufferAttribute(colors,3));
  original.updateMatrix();
  clean.applyMatrix4(original.matrix);
  intermediate.dispose();
  return clean;
}
function makeMerged(parts,material){
  const geometries=[];
  try{
    for(const part of parts)geometries.push(cleanGeometry(part));
    const geometry=mergeGeometries(geometries,false);
    if(!geometry)throw Error('BIM geometry merge failed');
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,newMaterial(material));
    mesh.name='XR BIM spatial merged batch';
    mesh.frustumCulled=true;
    return mesh;
  }finally{
    for(const geometry of geometries)geometry.dispose();
  }
}
function makeInstanced(parts,material){
  const source=parts[0].instanceGeometry;
  const mesh=new THREE.InstancedMesh(source,newMaterial(material,false),parts.length);
  const c=new THREE.Color();
  for(let i=0;i<parts.length;i++){
    mesh.setMatrixAt(i,parts[i].instanceMatrix);
    mesh.setColorAt(i,c.copy(parts[i].orig.material.color));
  }
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.computeBoundingSphere();
  mesh.frustumCulled=true;
  mesh.name='XR IFC shared geometry instances';
  // This is a shared geometry owned by the IFC reader, NOT by the batch.
  return mesh;
}

export class XRStaticBIMBatch {
  constructor(app){
    this.app=app;this.mesh=null;this.meshes=[];
    this.members=[];this.memberSet=new Set();this.count=0;
  }
  isBatched(part){return this.memberSet.has(part);}
  clear(restoreVisibility=true){
    if(restoreVisibility)for(const part of this.members)part.orig.visible=true;
    for(const mesh of this.meshes){
      mesh.parent?.remove(mesh);
      if(!mesh.isInstancedMesh)mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.mesh=null;this.meshes=[];this.members=[];this.memberSet.clear();this.count=0;
  }
  candidates(){
    const app=this.app;
    if(!(app.isXR||app.benchmarkAllowDesktopBatch)||app.mobileAR||app.bridgeCompetition?.active||
      !app.originalGroup.visible)return [];
    return app.parts.filter(part=>{
      const mesh=part.orig,mat=mesh?.material,geom=mesh?.geometry;
      return mesh?.visible&&mat?.isMeshStandardMaterial&&geom?.getAttribute('position')&&
        geom.getAttribute('normal')&&mat.opacity>.001&&!mat.map&&
        mat.side===THREE.DoubleSide;
    });
  }
  sync(){
    const candidates=this.candidates();
    if(this.meshes.length&&candidates.length===this.members.length&&
      candidates.every((part,i)=>part===this.members[i]&&
        materialKey(part.orig.material)===this.signatures[i])){
      for(const part of this.members)part.orig.visible=false;
      return;
    }
    // updateVisualization has already recomputed the true visibility state.
    this.refresh(false);
  }
  refresh(restoreVisibility=true){
    this.clear(restoreVisibility);
    const candidates=this.candidates();
    if(candidates.length<8)return;
    const boxes=new Map(),bounds=new THREE.Box3();
    for(const part of candidates){
      const geom=part.orig.geometry;
      if(!geom.boundingBox)geom.computeBoundingBox();
      const center=geom.boundingBox.getCenter(new THREE.Vector3());
      boxes.set(part,center);bounds.expandByPoint(center);
    }
    const cells=new Map();
    for(const part of candidates){
      const key=spatialKey(boxes.get(part),bounds)+'|'+materialKey(part.orig.material);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(part);
    }
    const stagedMeshes=[],stagedMembers=[];
    try{
      for(const items of cells.values())for(const batch of chunk(items)){
        const sourceGroups=new Map();
        for(const part of batch){
          const key=part.instanceGeometry&&part.instanceMatrix?part.instanceGeometry:null;
          if(key){
            if(!sourceGroups.has(key))sourceGroups.set(key,[]);
            sourceGroups.get(key).push(part);
          }
        }
        const consumed=new Set();
        for(const parts of sourceGroups.values()){
          if(parts.length<2)continue;
          const mesh=makeInstanced(parts,parts[0].orig.material);
          stagedMeshes.push(mesh);
          for(const part of parts){consumed.add(part);stagedMembers.push(part);}
        }
        const rest=batch.filter(part=>!consumed.has(part));
        if(rest.length>=2){
          const mesh=makeMerged(rest,rest[0].orig.material);
          stagedMeshes.push(mesh);stagedMembers.push(...rest);
        }
      }
      if(!stagedMeshes.length)return;
      for(const mesh of stagedMeshes)this.app.originalGroup.add(mesh);
      this.meshes=stagedMeshes;
      this.mesh=stagedMeshes[0];
      // Preserve source order so sync can detect changes cheaply.
      const stagedSet=new Set(stagedMembers);
      this.members=candidates.filter(part=>stagedSet.has(part));
      this.memberSet=new Set(this.members);
      this.signatures=this.members.map(part=>materialKey(part.orig.material));
      this.count=this.members.length;
      for(const part of this.members)part.orig.visible=false;
    }catch(error){
      for(const mesh of stagedMeshes){
        mesh.parent?.remove(mesh);
        if(!mesh.isInstancedMesh)mesh.geometry.dispose();
        mesh.material.dispose();
      }
      this.clear(false);
      console.warn('Quest spatial BIM batching disabled for this scene:',error);
    }
  }
}
