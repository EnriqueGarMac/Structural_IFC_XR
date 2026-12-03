import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {questPreviewItems,desktopPreviewCommand,previewFrameStats}
  from '../src/quest-desktop-preview.mjs';
import {withXRTestMode} from '../src/xr-ab-diagnostics.mjs';
import * as THREE from 'three';

test('desktop Quest menu mirrors actual XR buttons with readable labels',()=>{
  const hits=[
    {id:'menu-handle',x:15,y:15,label:'Drag'},
    {id:'layers',x:38,y:357,label:'VISUALIZACIÓN · CAPAS Y ELEMENTOS',accent:false},
    {id:'results',x:38,y:257,label:'RESULTADOS · ESFUERZOS Y DEFORMADAS',accent:true},
    {id:'placement',x:38,y:469,label:'COLOCACIÓN EN LA SALA'},
    {id:'exit',x:38,y:1016,label:'SALIR DE REALIDAD VIRTUAL'},
    {id:'amp-slider',x:153,y:619,w:461,h:82}
  ];
  const menu=questPreviewItems(hits);
  assert.deepEqual(menu.map(item=>item.id),
    ['results','layers','amp-slider','exit']);
  assert.equal(menu[0].label,'RESULTADOS · ESFUERZOS Y DEFORMADAS');
  assert.equal(menu[0].accent,true);
  assert.equal(menu[2].control,'slider');
  assert.equal(menu[3].label,'Cerrar simulación');
});
test('desktop preview executes only commands present on the active XR menu page',()=>{
  const menu=questPreviewItems([
    {id:'layers',label:'Capas',y:100},
    {id:'xr-bim-batch',label:'Agrupación BIM',y:200},
    {id:'reset-model',label:'Recentrar',y:300},
    {id:'exit',label:'Salir',y:400},
  ]);
  assert.equal(desktopPreviewCommand('layers',menu),'layers');
  assert.equal(desktopPreviewCommand('xr-bim-batch',menu),'xr-bim-batch');
  assert.equal(desktopPreviewCommand('exit',menu),'close');
  assert.equal(desktopPreviewCommand('reset-model',menu),'reset-camera');
  assert.equal(desktopPreviewCommand('place',menu),null);
  assert.equal(desktopPreviewCommand('not-a-command',menu),null);
});
test('desktop-only A/B isolation restores visibility after rendering',()=>{
  const worldRoot=new THREE.Group(),originalGroup=new THREE.Group();
  const deformedGroup=new THREE.Group(),loadsGroup=new THREE.Group();
  const app={isXR:false,desktopQuestPreview:true,xrTestMode:'sin-bim',
    worldRoot,originalGroup,deformedGroup,loadsGroup};
  const seen=withXRTestMode(app,()=>[originalGroup.visible,deformedGroup.visible]);
  assert.deepEqual(seen,[false,false]);
  assert.equal(originalGroup.visible,true);
  assert.equal(deformedGroup.visible,true);
  app.xrTestMode='normal';
  assert.deepEqual(withXRTestMode(app,()=>[originalGroup.visible]),[true]);
});
test('desktop metrics are explicitly browser-only and retain raw draw information',()=>{
  assert.deepEqual(previewFrameStats({
    calls:2500,triangles:49000,geometries:1171,textures:9},26.1),{
    fps:26,calls:2500,triangles:49000,geometries:1171,textures:9
  });
});
test('desktop Quest preview is wired to the actual scene and HTML controls',()=>{
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  const scene=readFileSync(new URL('../src/scene.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const controls=readFileSync(new URL('../src/xr-controls.js',import.meta.url),'utf8');
  assert.match(main,/setupQuestDesktopPreview\(app\)/);
  assert.match(scene,/this\.questDesktopPreviewUI\?\.onFrame\(time\)/);
  assert.match(scene,/this\.desktopQuestPreview/);
  assert.match(html,/id="quest-desktop-open"/);
  assert.match(html,/id="quest-desktop-panel"/);
  assert.match(html,/id="quest-desktop-commands"/);
  assert.match(controls,/this\.hits\.push\(\{id,label:String\(label\),accent,x,y,w,h\}\)/);
});
