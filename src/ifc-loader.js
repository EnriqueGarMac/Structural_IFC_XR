import * as THREE from 'three';
import * as WebIFC from 'web-ifc';

let api = null;
let openedModel = null;
export async function readIFC(file,onProgress=()=>{}) {
  if (file.size>300*1024*1024) throw new Error('El IFC supera 300 MB. Este prototipo está pensado para modelos pequeños o medianos.');
  if (!api) {
    api = new WebIFC.IfcAPI();
    api.SetWasmPath(new URL('wasm/', document.baseURI).href);
    await api.Init();
  }
  if (openedModel !== null) { api.CloseModel(openedModel); openedModel=null; }
  const data = new Uint8Array(await file.arrayBuffer());
  onProgress('Interpretando el archivo IFC…');
  const modelId = api.OpenModel(data);
  openedModel = modelId;
  const items = [];
  // Keep the source mesh for repeated IFC geometry, as well as an analytical
  // world-coordinate copy. Quest reuses source meshes with instance matrices.
  const sourceGeometries = new Map();
  let count=0;
  try {
    api.StreamAllMeshes(modelId,(flatMesh,idx,total)=>{
      count++;
      if (count%150===0) onProgress(`Leyendo elementos IFC: ${count} de ${total}…`);
      let name=`IFC #${flatMesh.expressID}`;
      let guid='';
      let ifcType='';
      try {
        const p=api.GetLine(modelId,flatMesh.expressID);
        ifcType=api.GetNameFromTypeCode(p?.type)||'';
        name=p?.Name?.value || `${ifcType || 'IFC'} #${flatMesh.expressID}`;
        guid=p?.GlobalId?.value || '';
      } catch { /* some geometries are not IFC products */ }
      for(let k=0;k<flatMesh.geometries.size();k++){
        const pg=flatMesh.geometries.get(k);
        let source=sourceGeometries.get(pg.geometryExpressID);
        if(!source){
          const wasmGeometry=api.GetGeometry(modelId,pg.geometryExpressID);
          const verts=api.GetVertexArray(wasmGeometry.GetVertexData(),wasmGeometry.GetVertexDataSize());
          const faces=api.GetIndexArray(wasmGeometry.GetIndexData(),wasmGeometry.GetIndexDataSize());
          const n=Math.floor(verts.length/6);
          if(!n||!faces.length){wasmGeometry.delete?.();continue;}
          const pos=new Float32Array(n*3),normal=new Float32Array(n*3);
          for(let v=0;v<n;v++){
            pos[3*v]=verts[6*v];pos[3*v+1]=verts[6*v+1];pos[3*v+2]=verts[6*v+2];
            normal[3*v]=verts[6*v+3];normal[3*v+1]=verts[6*v+4];normal[3*v+2]=verts[6*v+5];
          }
          source=new THREE.BufferGeometry();
          source.setAttribute('position',new THREE.BufferAttribute(pos,3));
          source.setAttribute('normal',new THREE.BufferAttribute(normal,3));
          source.setIndex(new THREE.BufferAttribute(new Uint32Array(faces),1));
          sourceGeometries.set(pg.geometryExpressID,source);
          wasmGeometry.delete?.();
        }
        const instanceMatrix=new THREE.Matrix4().fromArray(pg.flatTransformation);
        const g=source.clone().applyMatrix4(instanceMatrix);
        const c=pg.color;
        // IFC colours are sRGB values (as typed in any BIM tool): read them as such, otherwise
        // three.js takes them as linear and they are drawn much paler. Elements without a
        // colour keep the previous default grey.
        const unit=v=>Math.max(0,Math.min(1,v));
        const col=c?new THREE.Color().setRGB(unit(c.x),unit(c.y),unit(c.z),THREE.SRGBColorSpace):
          new THREE.Color(.71,.78,.84);
        // IFC surface transparency (e.g. a see-through façade); 1 when absent.
        const alpha=Number.isFinite(c?.w)?Math.max(0,Math.min(1,c.w)):1;
        items.push({geometry:g,name,guid,ifcType,expressId:flatMesh.expressID,color:col,alpha,
          geometryExpressID:pg.geometryExpressID,instanceGeometry:source,instanceMatrix});
      }
    });
  } catch(e){
    for(const it of items)it.geometry.dispose();
    for(const geom of sourceGeometries.values())geom.dispose();
    throw e;
  }
  if(!items.length){
    for(const geom of sourceGeometries.values())geom.dispose();
    throw new Error('El IFC no contiene geometría renderizable.');
  }
  return {items,modelId,elementCount:count};
}
