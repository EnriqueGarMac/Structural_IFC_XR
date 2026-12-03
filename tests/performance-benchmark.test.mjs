import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BENCHMARK_VIEWS,makeBenchmarkStages,BenchmarkFrameRecorder,
  summarizeStage,benchmarkReport,benchmarkCSV,percentile
} from '../src/performance-benchmark.mjs';
import {PerformanceBenchmarkController} from '../src/performance-benchmark-controller.js';

test('benchmark covers identical front/side/back cameras with batch on and off',()=>{
  const stages=makeBenchmarkStages();
  assert.equal(stages.length,9);
  for(const view of BENCHMARK_VIEWS){
    const paired=stages.filter(s=>s.view===view.id&&s.isolation==='normal');
    assert.equal(paired.length,2);
    assert.deepEqual(paired.map(s=>s.batch),[false,true]);
    assert.equal(paired[0].yaw,paired[1].yaw);
  }
  assert.deepEqual(stages.slice(-3).map(s=>s.isolation),
    ['sin-bim','solo-bim','sin-modelo']);
});
test('recorder excludes warm-up frames and records per-stage frame intervals',()=>{
  const stages=[{id:'one',view:'front',batch:false,isolation:'normal'},
    {id:'two',view:'front',batch:true,isolation:'normal'}];
  const events=[],done=[];
  const recorder=new BenchmarkFrameRecorder({
    warmupFrames:2,measureFrames:3,stages,
    onStage:s=>events.push(s.id),onFinish:rows=>done.push(rows)
  });
  assert.equal(recorder.start(),true);
  assert.equal(recorder.start(),false);
  for(let i=0;i<5;i++){
    if(i===3)recorder.noteDrawSample({
      total:8,transparent:2,byLayer:{original:6,'xr-ui':2}
    });
    recorder.tick(i*20,{calls:25,triangles:800,geometries:20,textures:2,
      batchItems:0,batchMeshes:0});
  }
  assert.deepEqual(events,['one','two']);
  for(let i=0;i<5;i++)
    recorder.tick(100+i*10,{calls:6,triangles:300,geometries:5,textures:1,
      batchItems:12,batchMeshes:3});
  assert.equal(done.length,1);
  assert.equal(recorder.running,false);
  assert.equal(done[0][0].samples,3);
  assert.equal(done[0][0].fps,50);
  assert.equal(done[0][0].drawCalls,25);
  assert.deepEqual(done[0][0].drawByLayer,{original:6,'xr-ui':2});
  assert.equal(done[0][1].samples,3);
  assert.equal(done[0][1].fps,100);
  assert.equal(done[0][1].batchMeshes,3);
  assert.equal(recorder.cancel(),false);
});
test('frame-time percentiles, A/B report, and CSV export are deterministic',()=>{
  assert.equal(percentile([10,20,30,40,50],.95),48);
  const a=summarizeStage({id:'front-individual',view:'front',isolation:'normal',batch:false},
    [{frameMs:40,calls:120,triangles:300,geometries:12,textures:1,batchItems:0,batchMeshes:0}]);
  const b=summarizeStage({id:'front-batch',view:'front',isolation:'normal',batch:true},
    [{frameMs:20,calls:15,triangles:600,geometries:3,textures:1,batchItems:12,batchMeshes:2}]);
  const report=benchmarkReport({createdAt:'2026-12-03T10:00:00Z',model:'IFC, "Test"'},[a,b]);
  assert.equal(report.comparisons[0].fpsDifference,25);
  assert.equal(report.comparisons[0].callsDifference,-105);
  assert.equal(report.comparisons[0].batchedElements,12);
  assert.equal(report.stages.length,2);
  assert.ok(benchmarkCSV(report).includes('"front-batch"'));
  assert.ok(benchmarkCSV(report).includes('"front-individual"'));
  assert.ok(benchmarkCSV(report).startsWith('\ufeffid,'));
});
function fakeApp(isXR=false){
  const scene=new THREE.Scene(),worldRoot=new THREE.Group(),originalGroup=new THREE.Group();
  scene.add(worldRoot);worldRoot.add(originalGroup);
  originalGroup.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
  const contentRoot=new THREE.Group();worldRoot.add(contentRoot);
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(6,5,8);
  const controls={target:new THREE.Vector3(1,2,3),enabled:true,enableDamping:true};
  const calls={clear:0,refresh:0};
  const xrStaticBatch={clear(){calls.clear++;},refresh(){calls.refresh++;},
    count:0,meshes:[]};
  const app={scene,worldRoot,originalGroup,contentRoot,camera,controls,parts:[{}],
    isXR,xrMode:isXR?'vr':null,xrStaticBatch,
    xrStaticBatchEnabled:false,xrTestMode:'normal',
    renderer:{getPixelRatio:()=>1,info:{render:{calls:10,triangles:20},
      memory:{geometries:2,textures:0}}},
    xrControls:{dirty:false}};
  return {app,calls};
}
test('desktop benchmark starts and cancel restores camera and renderer options',()=>{
  const {app,calls}=fakeApp();
  const camera=app.camera.position.clone(),target=app.controls.target.clone();
  const runner=new PerformanceBenchmarkController(app);
  assert.equal(runner.start(),true);
  assert.equal(app.benchmarkActive,true);
  assert.equal(app.controls.enabled,false);
  assert.equal(app.benchmarkAllowDesktopBatch,true);
  runner.applyStage({id:'test',view:'side',yaw:Math.PI/2,elevation:0.2,
    batch:true,isolation:'normal'},0,1);
  assert.equal(app.xrStaticBatchEnabled,true);
  assert.ok(calls.refresh>0);
  assert.equal(runner.cancel(),true);
  assert.equal(app.benchmarkActive,false);
  assert.equal(app.xrStaticBatchEnabled,false);
  assert.equal(app.controls.enabled,true);
  assert.equal(app.controls.enableDamping,true);
  assert.ok(app.camera.position.equals(camera));
  assert.ok(app.controls.target.equals(target));
});
test('Quest benchmark rotates model temporarily but restores exact placement',()=>{
  const {app}=fakeApp(true);
  app.worldRoot.position.set(5,2,-1);
  app.worldRoot.rotation.set(.3,.4,.5);
  const position=app.worldRoot.position.clone(),quat=app.worldRoot.quaternion.clone();
  const runner=new PerformanceBenchmarkController(app);
  assert.equal(runner.start(),true);
  runner.applyStage({id:'side',view:'side',yaw:Math.PI/2,elevation:.2,
    batch:false,isolation:'normal'},0,1);
  assert.ok(!app.worldRoot.quaternion.equals(quat));
  runner.cancel();
  assert.ok(app.worldRoot.position.equals(position));
  assert.ok(app.worldRoot.quaternion.equals(quat));
});
