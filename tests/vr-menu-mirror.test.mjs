import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MenuCapture,cleanMenuImages,cleanMenuPose,shareableMenuPage,MAX_MENU_IMAGE} from '../src/vr-menu-mirror.js';
import {cleanSceneState,cleanPose} from '../src/vr-spectator.js';
import {ENERGETICS_SMALL} from '../src/energetics-practice.mjs';
const image='data:image/webp;base64,AAAA';
test('menu sharing is allowlisted; registration and credentials stay local',()=>{
 for(const page of ['ptv','results','layers','placement','teaching','main','truss','energy-mail-sent'])assert.ok(shareableMenuPage(page));
 for(const page of ['energy-group','teacher-login','energy-mail-code','unknown',null])assert.equal(shareableMenuPage(page),false);
 const capture=new MenuCapture();
 capture.page='ptv';capture.images=[{rev:1,image},null];
 const app={isXR:true,xrControls:{session:{},panel:{visible:true},page:'energy-group',spectatorPaintedPage:'energy-group'}};
 assert.deepEqual(capture.sample(app,0),{images:[],pose:null});
 assert.deepEqual(capture.images,[null,null]);
});
test('menu images are bounded, limited to two and reject non-image URLs',()=>{
 assert.deepEqual(cleanMenuImages([{rev:1,image},{rev:2,image:'https://example.com'},{rev:3,image}]),[{rev:1,image},null]);
 assert.deepEqual(cleanMenuImages([{rev:1,image:'data:image/webp;base64,'+'A'.repeat(MAX_MENU_IMAGE)}]),[null,null]);
 assert.deepEqual(cleanMenuImages([{rev:-1,image},{rev:2,image:'data:image/svg+xml;base64,AAAA'}]),[null,null]);
});
test('menu transforms and controller ray positions use the structural coordinate system',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group(),panel=new THREE.Group(),controller=new THREE.Group(),rayLine=new THREE.Group();
 scene.add(root,panel,controller);controller.add(rayLine);
 root.position.set(1,2,3);root.rotation.x=-Math.PI/2;root.scale.setScalar(.25);
 panel.position.set(2,3,-4);panel.scale.setScalar(.72);
 controller.userData.xrInput={};rayLine.scale.z=2;
 scene.updateMatrixWorld(true);
 const capture=new MenuCapture();capture.page='ptv';capture.images=[{rev:7,image},null];capture.versions=[1,-1];capture.next=Infinity;
 const result=capture.sample({isXR:true,contentRoot:root,xrControls:{page:'ptv',spectatorPaintedPage:'ptv',session:{},panel,texture:{version:1},controllers:[{controller,rayLine,rayTip:{visible:true}}]}},0);
 const m=new THREE.Matrix4().multiplyMatrices(root.matrixWorld,new THREE.Matrix4().fromArray(result.pose.panels[0].matrix));
 assert.ok(m.elements.every((x,i)=>Math.abs(x-panel.matrixWorld.elements[i])<1e-8));
 const p=new THREE.Vector3().fromArray(result.pose.rays[0].b).applyMatrix4(root.matrixWorld);
 assert.ok(p.distanceTo(new THREE.Vector3(0,0,-2))<1e-8);
 assert.equal(result.pose.panels[0].rev,7);
});
test('optional UI extension is bounded and backward compatible with existing relay packets',()=>{
 const menuPose={panels:[{rev:1,matrix:new THREE.Matrix4().toArray()}],rays:[{a:[0,0,0],b:[0,0,2],tip:true}]};
 const pose=cleanPose({p:[0,0,1],q:[0,0,0,1],fov:60,menuPose});
 assert.deepEqual(pose.menuPose,cleanMenuPose(menuPose));
 assert.equal(cleanMenuPose({panels:[],rays:[]}).rays.length,0);
 assert.equal(cleanMenuPose({panels:[{rev:1,matrix:Array(16).fill(Infinity)}],rays:[]}).panels[0],null);
 const state=cleanSceneState({model:ENERGETICS_SMALL.id,loads:ENERGETICS_SMALL.loads,mode:'axial',amp:0,menuImages:[{rev:1,image}]});
 assert.deepEqual(state.menuImages,[{rev:1,image},null]);
 assert.equal(cleanPose({p:[0,0,1],q:[0,0,0,1],fov:60}).menuPose,undefined);
});
