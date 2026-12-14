import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ENERGETICS_SMALL} from '../src/energetics-practice.mjs';
import {FOOTBRIDGE} from '../src/footbridge-energetics.mjs';
import {makeRoomCode,normalizeRoomCode,cleanSceneState,cleanPose,capturePose,captureScene,SPECTATOR_INTERVAL_MS} from '../src/vr-spectator.js';
const snapshot=(model=ENERGETICS_SMALL)=>({model:model.id,loads:model.loads,visual:{guided:true,bars:true},mode:'axial',amp:0,preview:true,palette:'violet',node:model.nodes[0].id});
const close=(a,b,tol=1e-8)=>assert.ok(a.every((x,i)=>Math.abs(x-b[i])<tol),JSON.stringify({a,b}));
test('room codes are case insensitive, complete and URL safe',()=>{
 const code=makeRoomCode(Uint8Array.of(0,1,2,3,4,5,6,255));
 assert.equal(code,'SV-00010203040506FF');
 assert.equal(normalizeRoomCode(' '+code.toLowerCase()+' '),code);
 for(const bad of ['', 'SV-0','SV-00010203040506GG','https://foo'])assert.equal(normalizeRoomCode(bad),null);
 assert.throws(()=>makeRoomCode(new Uint8Array(2)));
});
test('scene whitelist retains visible state but drops identities and answer records',()=>{
 const raw=snapshot();
 raw.email='private@example.com';raw.groupNames=['Private'];raw.answers={};raw.visual.secret='private';
 raw.visual.guidedParameter={nodeId:raw.node,axis:'x',sign:1,original:10,answer:999};
 const s=cleanSceneState(raw);
 assert.ok(s);assert.equal(s.palette,'violet');
 assert.equal(s.preview,true);assert.equal(s.visual.guidedParameter.original,10);
 assert.equal(s.visual.guidedParameter.answer,undefined);
 assert.equal(s.email,undefined);assert.equal(s.groupNames,undefined);assert.equal(s.answers,undefined);assert.equal(s.visual.secret,undefined);
 assert.ok(cleanSceneState(snapshot(FOOTBRIDGE)));
});
test('malformed scene and invalid coordinates are rejected',()=>{
 const raw=snapshot();
 for(const bad of [{...raw,model:'other'},{...raw,amp:NaN},{...raw,amp:-1},
   {...raw,loads:[{nodeId:'unknown',fx_kN:0,fz_kN:1}]},
   {...raw,loads:[{nodeId:raw.node,fx_kN:Infinity,fz_kN:1}]},
   {...raw,loads:[{nodeId:raw.node,fx_kN:0,fz_kN:1},{nodeId:raw.node,fx_kN:0,fz_kN:1}]}]){
   assert.equal(cleanSceneState(bad),null);
 }
 assert.equal(cleanPose({p:[0,0,0],q:[0,0,0,0],fov:50}),null);
 assert.equal(cleanPose({p:[0,NaN,0],q:[0,0,0,1],fov:50}),null);
 assert.equal(cleanPose({p:[0,0,0],q:[0,0,0,1],fov:0}),null);
 assert.ok(cleanPose({p:[0,1,2],q:[0,0,0,1],fov:50}));
});
test('world-space XR eye matrices are sampled relative to the model, not to the room',()=>{
 const model=new THREE.Group();
 model.position.set(1,2,3);model.rotation.x=-Math.PI/2;model.scale.setScalar(.25);
 model.updateMatrixWorld(true);
 const local=new THREE.Vector3(4,8,2);
 const world=model.localToWorld(local.clone());
 const q=model.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.3));
 const eye=(offset)=>{
   const c=new THREE.PerspectiveCamera(70,1,.01,100);
   c.matrixWorld.compose(world.clone().add(new THREE.Vector3(offset,0,0)),q,new THREE.Vector3(1,1,1));
   return c;
 };
 const app={isXR:true,contentRoot:model,renderer:{xr:{getCamera:()=>({cameras:[eye(-.03),eye(.03)]})}}};
 const pose=capturePose(app);
 assert.ok(pose);close(pose.p,local.toArray());
 close(pose.q,new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.3).toArray());
 assert.ok(Math.abs(pose.fov-70)<1e-8);
});
test('desktop and paused scene cases are supported',()=>{
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(45,1,.01,100);
 camera.position.set(3,4,5);camera.updateMatrixWorld(true);
 close(capturePose({isXR:false,camera,contentRoot:root}).p,[3,4,5]);
 assert.equal(captureScene({trussExperience:{active:false}}),null);
 assert.equal(captureScene({trussExperience:{active:true,model:ENERGETICS_SMALL}}),null);
 const data=captureScene({trussExperience:{active:true,model:ENERGETICS_SMALL,loads:ENERGETICS_SMALL.loads,energeticsVisual:{guided:true},mode:'axial',ampFactor:0,previewOnly:true},practiceRecord:{email:'private'}});
 assert.ok(data);assert.equal(data.preview,true);assert.equal(data.practiceRecord,undefined);
 assert.equal(SPECTATOR_INTERVAL_MS,1000/15);
});
