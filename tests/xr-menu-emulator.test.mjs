import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  XR_MENU_CANVAS,XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT,
  XR_MENU_HEAD_OFFSET,nextXRMenuHit,xrMenuHitAtUV
} from '../src/xr-menu-layout.mjs';
import {StructuralXRControls} from '../src/xr-controls.js';

test('Quest XR near-field menu is readable and retains aspect ratio',()=>{
  assert.equal(XR_MENU_CANVAS.width,768);
  assert.equal(XR_MENU_CANVAS.height,1100);
  assert.ok(XR_MENU_PHYSICAL_WIDTH>=1);
  assert.ok(XR_MENU_PHYSICAL_HEIGHT>=1.5);
  assert.ok(Math.abs(XR_MENU_PHYSICAL_WIDTH/XR_MENU_PHYSICAL_HEIGHT-
    XR_MENU_CANVAS.width/XR_MENU_CANVAS.height)<1e-8);
  assert.ok(Math.abs(XR_MENU_HEAD_OFFSET.z)<1.5);
});
test('menu hit transforms ray UV coordinates to existing canvas button areas',()=>{
  const hits=[{id:'menu-handle',x:15,y:15,w:738,h:80},
    {id:'results',x:38,y:257,w:692,h:84},
    {id:'layers',x:38,y:357,w:692,h:84}];
  const pt={x:(38+220)/768,y:1-(257+40)/1100};
  assert.equal(xrMenuHitAtUV(hits,pt)?.id,'results');
  assert.equal(xrMenuHitAtUV(hits,{x:.5,y:.5}),null);
  assert.equal(xrMenuHitAtUV(hits,null),null);
});
test('keyboard navigation skips menu drag handle and advances cyclically',()=>{
  const hits=[{id:'menu-handle'},{id:'one'},{id:'amp-slider'},
    {id:'two'},{id:'three'}];
  assert.equal(nextXRMenuHit(hits,null,1),'one');
  assert.equal(nextXRMenuHit(hits,'one',1),'two');
  assert.equal(nextXRMenuHit(hits,'one',-1),'three');
  assert.equal(nextXRMenuHit(hits,'three',1),'one');
});
test('emulator keyboard activates menu commands without controller rays',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  const commands=[],prevented=[];
  menu.session={};
  menu.hits=[{id:'menu-handle'},{id:'results'},{id:'layers'},{id:'back'}];
  menu.command=id=>commands.push(id);
  menu.repaint=()=>{};
  menu.resetPanel=()=>commands.push('reset-panel');
  const evt=key=>({key,target:{tagName:'BODY'},
    preventDefault:()=>prevented.push(key),stopPropagation:()=>{}});
  assert.equal(menu.onKeyboardMenu(evt(']')),true);
  assert.equal(menu.keyboardHover,'results');
  assert.equal(menu.onKeyboardMenu(evt(']')),true);
  assert.equal(menu.keyboardHover,'layers');
  assert.equal(menu.onKeyboardMenu(evt('p')),true);
  assert.equal(menu.keyboardHover,'results');
  assert.equal(menu.onKeyboardMenu(evt('n')),true);
  assert.equal(menu.keyboardHover,'layers');
  assert.equal(menu.onKeyboardMenu(evt('Enter')),true);
  assert.deepEqual(commands,['layers']);
  assert.equal(menu.onKeyboardMenu(evt('Backspace')),true);
  assert.deepEqual(commands,['layers','back']);
  assert.equal(menu.onKeyboardMenu(evt('r')),true);
  assert.deepEqual(commands,['layers','back','reset-panel']);
  assert.equal(prevented.length,7);
  menu.session=null;
  assert.equal(menu.onKeyboardMenu(evt(']')),false);
});
test('desktop mouse ray can hit enlarged XR panel directly',()=>{
  const camera=new THREE.PerspectiveCamera(80,4/3,.01,100);
  camera.position.set(0,1.6,0);
  camera.lookAt(0,1.6,-1);
  camera.updateMatrixWorld(true);
  const canvas={getBoundingClientRect:()=>({left:0,top:0,width:800,height:600})};
  const menu=Object.create(StructuralXRControls.prototype);
  menu.app={mobileAR:false,renderer:{domElement:canvas,
    xr:{getCamera:()=>camera}}};
  menu.session={};
  menu.raycaster=new THREE.Raycaster();
  menu.panel=new THREE.Mesh(
    new THREE.PlaneGeometry(XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT),
    new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  menu.panel.position.set(0,1.6,XR_MENU_HEAD_OFFSET.z);
  menu.panel.updateMatrixWorld(true);
  menu.hits=[{id:'select',x:0,y:0,w:768,h:1100}];
  const events=[];
  menu.command=id=>events.push(id);
  menu.desktopMenuHit({clientX:400,clientY:300});
  assert.equal(menu.desktopMenuHit({clientX:400,clientY:300})?.item.id,'select');
  menu.onDesktopPointer({clientX:400,clientY:300,pointerType:'mouse',
    preventDefault(){events.push('prevented');},
    stopPropagation(){events.push('stopped');},
    stopImmediatePropagation(){events.push('stopped-immediate');}});
  assert.deepEqual(events,['prevented','stopped','stopped-immediate','select']);
});
