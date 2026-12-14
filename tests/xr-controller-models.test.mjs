import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {StructuralXRControls} from '../src/xr-controls.js';
import {readFileSync} from 'node:fs';
test('each tracked grip gets its own profile-based controller model',()=>{
  const context=new Proxy({},{get:(target,key)=>target[key]??(()=>({width:0})),set:(target,key,value)=>{target[key]=value;return true;}});
  const old=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>context}),getElementById:()=>null};
  try{
    const app={scene:new THREE.Scene(),worldRoot:new THREE.Group(),renderer:{xr:{getController:()=>new THREE.Group(),getControllerGrip:()=>new THREE.Group()}}};
    const menu=new StructuralXRControls(app);
    assert.equal(menu.controllers.length,2);
    for(const item of menu.controllers){
      assert.equal(item.model.parent,item.grip);
      assert.equal(item.model.visible,false);
      assert.equal(item.rayLine.parent,item.controller);
      assert.equal(item.grip.parent,app.scene);
    }
    assert.notEqual(menu.controllers[0].model,menu.controllers[1].model);
  }finally{globalThis.document=old;}
});
test('StrucVerse branding and clean XR header are consistent',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert.match(read('index.html'),/<title>StrucVerse/);
  assert.match(read('README.md'),/^# StrucVerse/);
  assert.match(read('src/xr-controls.js'),/txt\('StrucVerse'/);
  assert.doesNotMatch(read('src/xr-controls.js'),/btn\('xr-test'/);
});
