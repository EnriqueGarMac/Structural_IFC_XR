import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {TrussExperience,trussGeometry} from '../src/truss-experience.js';
import {ENERGETICS_SMALL,ENERGETICS_LARGE} from '../src/energetics-practice.mjs';

test('both practice parts construct a complete and valid Three.js truss',()=>{
  for(const [model,expected] of [
    [ENERGETICS_SMALL,6],[ENERGETICS_LARGE,49]
  ]){
    const geometry=trussGeometry(model);
    assert.equal(geometry.length,expected);
    assert.ok(geometry.every(piece=>piece.geometry?.getAttribute('position')?.count>0));
    assert.ok(geometry.every(piece=>piece.preserveStructuralOrigin===true));
    for(const piece of geometry)piece.geometry.dispose();
  }
});
test('manual preview draws visible neutral and undeformed bars plus nodal loads',()=>{
  const contentRoot=new THREE.Group(),app={contentRoot,xrControls:{dirty:false}};
  const experience=new TrussExperience(app);
  experience.previewOnly=true;
  experience.setModel(ENERGETICS_SMALL,{loads:ENERGETICS_SMALL.loads});
  experience.activate();
  assert.equal(experience.active,true);
  assert.equal(experience.root.visible,true);
  assert.equal(experience.pickBars.length,6);
  assert.equal(experience.deformationAmplification,0);
  assert.ok(experience.pickBars.every(mesh=>
    new THREE.Color(mesh.material.color).getHex()===0x75838a));
  assert.ok(experience.root.children.some(obj=>obj.type==='ArrowHelper'));
  // Manual preview must not contain transparent duplicate deformation ghosts.
  assert.equal(experience.root.children.filter(obj=>
    obj.material?.transparent&&obj.material.opacity===.14).length,0);
  experience.deactivate();
});
test('large computational preview keeps axial sign colours and its 49 interactive bars',()=>{
  const contentRoot=new THREE.Group(),app={contentRoot,xrControls:{dirty:false}};
  const experience=new TrussExperience(app);
  experience.setModel(ENERGETICS_LARGE,{loads:ENERGETICS_LARGE.loads});
  experience.activate();
  assert.equal(experience.pickBars.length,49);
  assert.ok(experience.deformationAmplification>0);
  assert.ok(experience.pickBars.some(mesh=>
    new THREE.Color(mesh.material.color).getHex()!==0x75838a));
  experience.deactivate();
});
test('worksheet opens and switches parts by loading the matching scene automatically',()=>{
  const ui=readFileSync(new URL('../src/ptv-castigliano-ui.js',import.meta.url),'utf8');
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  const truss=readFileSync(new URL('../src/truss-lesson-ui.js',import.meta.url),'utf8');
  assert.match(ui,/function showViewer\(\{guided=false\}=\{\}\)/);
  assert.match(ui,/loads:guided&&part===1\?\[\]:model\.loads/);
  assert.match(ui,/part===1\?ENERGETICS_SMALL:guided\?FOOTBRIDGE:ENERGETICS_LARGE/);
  assert.match(ui,/app\.setModel\(trussGeometry\(model\)\)/);
  assert.match(ui,/lesson\.previewOnly=part===1/);
  assert.match(ui,/app\.recenterCamera\(\)/);
  assert.match(ui,/part=Number\(tab\.dataset\.energyPart\);reveal=false;persist\(\);render\(\);\s*showViewer\(\);/);
  assert.match(ui,/start\.addEventListener\('click',[\s\S]*?root\.scrollIntoView/);
  assert.match(truss,/app\.startTrussLesson=start/);
  assert.match(main,/setupPTVCastigliano\(app,\{modelLabel:setModelLabel\}\)/);
  assert.match(ui,/app\.clearTeachingAnalysis\?\.\(\)/);
});
