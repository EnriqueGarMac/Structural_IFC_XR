import * as THREE from 'three';
import {BenchmarkFrameRecorder,benchmarkReport,benchmarkCSV} from './performance-benchmark.mjs';

// Integrates the pure recorder with the real Three.js scene. Everything that
// changes during a benchmark is snapshotted/restored, also on cancellation.
export class PerformanceBenchmarkController {
  constructor(app,{onUpdate=()=>{}}={}){
    this.app=app;this.onUpdate=onUpdate;this.active=false;
    this.report=null;this.stage=null;this.progress={index:0,total:0};
    this.recorder=null;this.saved=null;
    this.startedFromXR=false;
  }
  get status(){
    const total=this.progress.total;
    return {
      active:this.active,stage:this.stage,
      completed:this.progress.index,total,
      label:this.stage?.label??null,
      batch:this.stage?.batch??null,
      hasReport:!!this.report
    };
  }
  snapshot(){
    const app=this.app;
    return {
      position:app.worldRoot.position.clone(),
      quaternion:app.worldRoot.quaternion.clone(),
      scale:app.worldRoot.scale.clone(),
      cameraPosition:app.camera.position.clone(),
      cameraQuaternion:app.camera.quaternion.clone(),
      target:app.controls.target.clone(),
      controlsEnabled:app.controls.enabled,
      damping:app.controls.enableDamping,
      batchEnabled:app.xrStaticBatchEnabled,
      desktopBatch:app.benchmarkAllowDesktopBatch,
      testMode:app.xrTestMode
    };
  }
  start(){
    if(this.active||!this.app.parts?.length)return false;
    const app=this.app;
    this.saved=this.snapshot();
    this.startedFromXR=app.isXR;
    this.active=true;app.benchmarkActive=true;
    this.report=null;
    this.metadata={
      createdAt:new Date().toISOString(),
      userAgent:typeof navigator!=='undefined'?navigator.userAgent:'unknown',
      xr:!!app.isXR,mode:app.isXR?(app.xrMode??'xr'):'desktop',
      renderer:'Three.js WebGLRenderer',
      model:typeof document!=='undefined'?document.getElementById('scene-label')?.textContent??'unknown':'unknown',
      modelParts:app.parts.length,
      loadRepresentation:app.optimizedLoadsEnabled?'spatial-instanced':'legacy-arrowhelper',
      loadSymbols:app.loadBatchStats?.arrows??null,
      loadDrawObjects:app.loadBatchStats?.drawObjects??null,
      originalSceneView:app.sapVisuals?.view??null,
      pixelRatio:app.renderer.getPixelRatio?.()??1,
      source:typeof location!=='undefined'?location.pathname:'unknown'
    };
    // Desktop benchmarks are not controlled by OrbitControls damping.
    if(!app.isXR){app.controls.enabled=false;app.controls.enableDamping=false;}
    // For desktop, the same Quest batch path can be measured in WebGL.
    app.benchmarkAllowDesktopBatch=!app.isXR;
    app.xrTestMode='normal';
    app.xrStaticBatch?.clear();
    app.xrStaticBatchEnabled=false;
    this.bounds=new THREE.Box3();
    app.worldRoot.updateMatrixWorld(true);
    this.bounds.setFromObject(app.originalGroup);
    if(this.bounds.isEmpty())this.bounds.setFromObject(app.contentRoot);
    this.center=this.bounds.isEmpty()?new THREE.Vector3():this.bounds.getCenter(new THREE.Vector3());
    this.distance=this.bounds.isEmpty()?3:Math.max(1,this.bounds.getSize(new THREE.Vector3()).length()*1.25);
    this.recorder=new BenchmarkFrameRecorder({
      onStage:(stage,index,total)=>this.applyStage(stage,index,total),
      onFinish:rows=>this.finish(rows),
      onProgress:()=>this.onUpdate(this.status)
    });
    this.recorder.start();
    this.onUpdate(this.status);
    return true;
  }
  applyStage(stage,index,total){
    const app=this.app;
    this.stage=stage;this.progress={index,total};
    app.xrStaticBatch?.clear();
    app.xrStaticBatchEnabled=stage.batch;
    app.xrTestMode=stage.isolation;
    if(stage.batch&&stage.isolation==='normal')app.xrStaticBatch?.refresh();
    this.placeView();
    if(app.xrControls)app.xrControls.dirty=true;
  }
  placeView(){
    if(!this.active||!this.stage||!this.saved)return;
    const app=this.app,saved=this.saved;
    if(app.isXR){
      // Head pose is provided by WebXR. Move the scene instead of trying to
      // override tracked camera matrices; do not modify scale or placement.
      const turn=new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0,1,0),this.stage.yaw);
      app.worldRoot.quaternion.copy(turn.multiply(saved.quaternion));
      app.worldRoot.position.copy(saved.position);
    }else{
      const angle=this.stage.yaw,elev=this.stage.elevation,dist=this.distance;
      app.camera.position.copy(this.center).add(new THREE.Vector3(
        Math.sin(angle)*dist*Math.cos(elev),Math.sin(elev)*dist,
        Math.cos(angle)*dist*Math.cos(elev)));
      app.controls.target.copy(this.center);
      app.camera.lookAt(this.center);
      app.camera.updateMatrixWorld();
    }
  }
  beforeFrame(){
    // Controllers can otherwise rotate/translate the world between stages.
    if(this.active)this.placeView();
  }
  wantsDrawSample(){return this.active&&this.recorder?.wantsDrawSample();}
  noteDrawSample(data){this.recorder?.noteDrawSample(data);}
  afterFrame(time){
    if(!this.active)return;
    const app=this.app,info=app.renderer.info;
    this.recorder.tick(time,{
      calls:info.render.calls,triangles:info.render.triangles,
      geometries:info.memory.geometries,textures:info.memory.textures,
      batchItems:app.xrStaticBatch?.count??0,
      batchMeshes:app.xrStaticBatch?.meshes?.length??0
    });
  }
  restore(){
    const app=this.app,saved=this.saved;
    if(!saved)return;
    app.xrStaticBatch?.clear();
    app.benchmarkAllowDesktopBatch=saved.desktopBatch??false;
    app.xrStaticBatchEnabled=saved.batchEnabled;
    app.xrTestMode=saved.testMode;
    app.worldRoot.position.copy(saved.position);
    app.worldRoot.quaternion.copy(saved.quaternion);
    app.worldRoot.scale.copy(saved.scale);
    app.camera.position.copy(saved.cameraPosition);
    app.camera.quaternion.copy(saved.cameraQuaternion);
    app.controls.target.copy(saved.target);
    app.controls.enableDamping=saved.damping;
    app.controls.enabled=saved.controlsEnabled;
    app.benchmarkActive=false;
    if(app.isXR&&saved.batchEnabled)app.xrStaticBatch?.refresh();
    this.saved=null;this.active=false;this.stage=null;
    if(app.xrControls)app.xrControls.dirty=true;
  }
  finish(rows){
    this.report=benchmarkReport(this.metadata,rows);
    this.restore();
    this.progress={index:rows.length,total:rows.length};
    this.onUpdate(this.status);
  }
  cancel(){
    if(!this.active)return false;
    this.recorder?.cancel();
    this.restore();
    this.onUpdate(this.status);
    return true;
  }
  download(format='json'){
    if(!this.report||typeof document==='undefined')return false;
    const ext=format==='csv'?'csv':'json';
    const contents=ext==='csv'?benchmarkCSV(this.report):
      JSON.stringify(this.report,null,2);
    const mime=ext==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8';
    const url=URL.createObjectURL(new Blob([contents],{type:mime}));
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download='imis-xr-benchmark-'+
      this.report.createdAt.replaceAll(':','-')+'.'+ext;
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    // URL remains valid for the download task; revoke shortly afterwards.
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    return true;
  }
}
