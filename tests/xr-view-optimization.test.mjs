import test from 'node:test';
import assert from 'node:assert/strict';
import {displayModeVisibility,shouldRenderDeformedLayer,shouldRenderLoadArrows} from '../src/view-filters.mjs';
import {readFileSync} from 'node:fs';

test('forces and reactions omit duplicate deformed IFC geometry',()=>{
  for(const view of ['forces','reactions']){
    assert.equal(shouldRenderDeformedLayer({view,hasCases:true,showDeformed:true}),false);
  }
});
test('deformation and modal views retain displaced layers when requested',()=>{
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'buckling',hasModalShape:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:true,showDeformed:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:true,showSAPOnly:true}),false);
});

test('full IFC never draws analytical load glyphs, even when preference is enabled',()=>{
  assert.equal(shouldRenderLoadArrows({showLoads:true}),false);
  assert.equal(shouldRenderLoadArrows({
    showLoads:true,showSAPOnly:false,showStructureOnly:false}),false);
  assert.equal(shouldRenderLoadArrows({
    showLoads:false,showSAPOnly:false,showStructureOnly:false}),false);
});
test('both isolated structural views restore the user load preference',()=>{
  for(const mode of [{showSAPOnly:true},{showStructureOnly:true}]){
    assert.equal(shouldRenderLoadArrows({showLoads:true,...mode}),true);
    assert.equal(shouldRenderLoadArrows({showLoads:false,...mode}),false);
  }
  assert.equal(shouldRenderLoadArrows({showLoads:true,
    showSAPOnly:true,showStructureOnly:true}),true);
});
test('rendering prevents allocation of hidden load geometry and XR controls follow the rule',()=>{
  const scene=readFileSync(new URL('../src/scene.js',import.meta.url),'utf8');
  const xr=readFileSync(new URL('../src/xr-controls.js',import.meta.url),'utf8');
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(scene,/this\.loadsGroup\.visible=shouldRenderLoadArrows\(this\)/);
  assert.match(scene,/if\(!this\.loadsGroup\.visible\)return;/);
  assert.match(xr,/CARGAS: SOLO ESTRUCTURA/);
  assert.match(main,/applyViewControls\(\$\('analysis-view'\)\.value\)/);
});

 test('force diagram view hides solid geometry without changing the user settings',()=>{
  const preferences={showOriginal:true,showSAPOnly:false,hasCases:true,showDeformed:true};
  assert.equal(displayModeVisibility({...preferences,forceLinesOnly:true}).original,false);
  assert.equal(displayModeVisibility({...preferences,forceLinesOnly:true}).deformed,false);
  assert.equal(displayModeVisibility(preferences).original,true);
  const scene=readFileSync(new URL('../src/scene.js',import.meta.url),'utf8');
  assert.match(scene,/if\(this\.showFrames\|\|this\.forceLinesOnly\)/);
  assert.match(scene,/this\.supportGroup\.visible=this\.showSupports&&!this\.forceLinesOnly/);
  assert.match(scene,/const joints=this\.forceLinesOnly\?\[\]/);
  assert.match(scene,/if\(this\.showSAPOnly&&!this\.forceLinesOnly&&points\.length\)/);
});
