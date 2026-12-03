import * as THREE from 'three';

// Rendering-only batching for SAP load symbols. Point-load values, directions,
// signs, and positions are unchanged. In particular NO load glyph may cast or
// receive shadows in VR, AR, or desktop preview.
const CELL_COUNTS=[3,3,2];
const MAX_ITEMS_PER_BATCH=128;
const UP=new THREE.Vector3(0,1,0);
const coneGeometry=new THREE.ConeGeometry(.5,1,10);
const finite=v=>Number.isFinite(v);
const asColor=value=>value?.isColor?value.clone():new THREE.Color(value);

function cellIndex(v,lo,hi,n){
  if(hi-lo<1e-8)return 0;
  return Math.min(n-1,Math.max(0,Math.floor(n*(v-lo)/(hi-lo))));
}
function makeLines(items){
  const coords=[],colors=[];
  const point=(v,c)=>{
    coords.push(v.x,v.y,v.z);
    colors.push(c.r,c.g,c.b);
  };
  for(const item of items){
    if(item.kind==='line'){
      point(item.start,item.startColor);
      point(item.end,item.endColor);
    }else{
      const shaftLength=Math.max(0,item.length-item.headLength);
      if(shaftLength<1e-9)continue;
      point(item.origin,item.color);
      point(item.origin.clone().addScaledVector(item.direction,shaftLength),item.color);
    }
  }
  if(!coords.length)return null;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeBoundingSphere();
  const mesh=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
    vertexColors:true,toneMapped:false,depthTest:true,depthWrite:true
  }));
  mesh.name='Optimized structural load shafts and distributed load lines';
  mesh.frustumCulled=true;
  mesh.castShadow=false;mesh.receiveShadow=false;
  return mesh;
}
function makeHeads(items){
  const arrows=items.filter(item=>item.kind==='arrow');
  if(!arrows.length)return null;
  // Share one immutable cone mesh across ALL heads, with separate transforms
  // and colours. Geometry is deliberately never attached to a shadow pass.
  const mesh=new THREE.InstancedMesh(coneGeometry,
    new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,
      depthTest:true,depthWrite:true}),arrows.length);
  const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion();
  const scale=new THREE.Vector3(),position=new THREE.Vector3();
  for(let i=0;i<arrows.length;i++){
    const arrow=arrows[i];
    rotation.setFromUnitVectors(UP,arrow.direction);
    position.copy(arrow.origin).addScaledVector(arrow.direction,
      arrow.length-arrow.headLength*.5);
    scale.set(arrow.headWidth,arrow.headLength,arrow.headWidth);
    matrix.compose(position,rotation,scale);
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,arrow.color);
  }
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.computeBoundingSphere();
  mesh.name='Optimized structural load arrow heads';
  mesh.frustumCulled=true;
  mesh.castShadow=false;mesh.receiveShadow=false;
  return mesh;
}

export class LoadGlyphBatch {
  constructor(){this.items=[];this.arrowCount=0;this.lineCount=0;}
  addArrow(direction,origin,length,color,headLength=length*.2,headWidth=headLength*.2){
    if(!direction||!origin||!finite(length)||length<=0)return false;
    const axis=direction.clone();
    if(axis.lengthSq()<1e-15)return false;
    axis.normalize();
    const h=Math.max(1e-7,Math.min(length,Number(headLength)||length*.2));
    const w=Math.max(1e-7,Number(headWidth)||h*.2);
    const start=origin.clone();
    if(![start.x,start.y,start.z,axis.x,axis.y,axis.z,h,w].every(finite))return false;
    const tip=start.clone().addScaledVector(axis,length);
    this.items.push({kind:'arrow',origin:start,tip,
      direction:axis,length,headLength:h,headWidth:w,color:asColor(color),
      center:start.clone().add(tip).multiplyScalar(.5)});
    this.arrowCount++;
    return true;
  }
  addLineSegments(positions,colors){
    if(!positions?.length||positions.length!==colors?.length||
      positions.length%6!==0)return false;
    for(let i=0;i<positions.length;i+=6){
      const start=new THREE.Vector3(...positions.slice(i,i+3));
      const end=new THREE.Vector3(...positions.slice(i+3,i+6));
      if(![...start.toArray(),...end.toArray()].every(finite))continue;
      this.items.push({kind:'line',start,end,
        startColor:new THREE.Color().setRGB(...colors.slice(i,i+3)),
        endColor:new THREE.Color().setRGB(...colors.slice(i+3,i+6)),
        center:start.clone().add(end).multiplyScalar(.5)});
      this.lineCount++;
    }
    return true;
  }
  build(group){
    if(!this.items.length)return{arrows:0,lines:0,drawObjects:0,batches:0};
    const bounds=new THREE.Box3();
    for(const item of this.items)bounds.expandByPoint(item.center);
    const cells=new Map();
    for(const item of this.items){
      const c=item.center;
      const key=[cellIndex(c.x,bounds.min.x,bounds.max.x,CELL_COUNTS[0]),
        cellIndex(c.y,bounds.min.y,bounds.max.y,CELL_COUNTS[1]),
        cellIndex(c.z,bounds.min.z,bounds.max.z,CELL_COUNTS[2])].join(':');
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(item);
    }
    let drawObjects=0,batches=0;
    for(const bucket of cells.values()){
      for(let i=0;i<bucket.length;i+=MAX_ITEMS_PER_BATCH){
        const items=bucket.slice(i,i+MAX_ITEMS_PER_BATCH);
        const lines=makeLines(items),heads=makeHeads(items);
        if(lines){group.add(lines);drawObjects++;}
        if(heads){group.add(heads);drawObjects++;}
        batches++;
      }
    }
    return {arrows:this.arrowCount,lines:this.lineCount,drawObjects,batches};
  }
}
