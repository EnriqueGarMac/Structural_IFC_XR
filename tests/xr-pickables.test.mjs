import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {xrPickableMeshes} from '../src/xr-pickables.mjs';

test('XR picking preserves invisible IFC proxies inside a rendering batch',()=>{
  const originalGroup=new THREE.Group(),deformedGroup=new THREE.Group();
  const original=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  original.userData={guid:'IFC-GUID-123',expressId:77};
  original.visible=false;originalGroup.add(original);
  const displaced=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  displaced.visible=false;deformedGroup.add(displaced);
  const part={orig:original,deformed:displaced};
  const app={originalGroup,deformedGroup,parts:[part],
    xrStaticBatch:{isBatched:p=>p===part}};
  const meshes=xrPickableMeshes(app);
  assert.deepEqual(meshes,[original]);
  const raycaster=new THREE.Raycaster(new THREE.Vector3(0,0,2),new THREE.Vector3(0,0,-1));
  assert.equal(raycaster.intersectObjects(meshes,false)[0]?.object,original);
  assert.equal(original.userData.expressId,77);
  app.originalGroup.visible=false;
  assert.deepEqual(xrPickableMeshes(app),[]);
});

test('visible unbatched IFC remains pickable and visible deformed layer is included',()=>{
  const originalGroup=new THREE.Group(),deformedGroup=new THREE.Group();
  const orig=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  const deformed=orig.clone();
  originalGroup.add(orig);deformedGroup.add(deformed);
  const app={originalGroup,deformedGroup,parts:[{orig,deformed}],
    xrStaticBatch:{isBatched:()=>false}};
  assert.deepEqual(xrPickableMeshes(app),[orig,deformed]);
});
