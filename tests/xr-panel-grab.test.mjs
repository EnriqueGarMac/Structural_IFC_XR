import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {beginPanelGrab,updatePanelGrab,panelScaleAfterStick,PANEL_SCALE_MIN,PANEL_SCALE_MAX} from '../src/xr-panel-grab.mjs';
import {StructuralXRControls} from '../src/xr-controls.js';
test('ray-relative panel grabbing does not jump and follows controller rotation',()=>{
  const panel=new THREE.Object3D(),controller=new THREE.Object3D(),head=new THREE.Vector3();
  panel.position.set(.2,0,-1.2);
  const initial=panel.position.clone(),grab=beginPanelGrab(panel,controller);
  updatePanelGrab(panel,controller,head,grab);
  assert.ok(panel.position.distanceTo(initial)<1e-8);
  controller.rotation.y=-.3;
  updatePanelGrab(panel,controller,head,grab);
  assert.ok(panel.position.x>initial.x);
  assert.equal(panel.quaternion.angleTo(new THREE.Quaternion()),0);
});
test('stick scales only within a bounded range, with a dead zone',()=>{
  assert.equal(panelScaleAfterStick(.72,.1,.05),.72);
  assert.ok(panelScaleAfterStick(.72,-1,.05)>.72);
  assert.ok(panelScaleAfterStick(.72,1,.05)<.72);
  assert.equal(panelScaleAfterStick(PANEL_SCALE_MAX,-1,.05),PANEL_SCALE_MAX);
  assert.equal(panelScaleAfterStick(PANEL_SCALE_MIN,1,.05),PANEL_SCALE_MIN);
});
test('left trigger grabs the panel in ordinary models without testing menu buttons',()=>{
  const menu=Object.create(StructuralXRControls.prototype),controller=new THREE.Object3D();
  controller.userData.xrInput={handedness:'left'};
  menu.session={};menu.app={};menu.panel=new THREE.Object3D();menu.locatePanel=()=>{};
  menu.onSelectStart(controller);
  assert.equal(menu.drag.kind,'menu');
  menu.facePanelToUser=()=>{};
  menu.onRelease(controller,'select');
  assert.equal(menu.drag,null);
});
