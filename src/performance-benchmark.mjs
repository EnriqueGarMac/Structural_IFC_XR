// Frame-loop benchmark for desktop WebGL and Meta Quest WebXR.
// CPU frame intervals are observed, not GPU disjoint-timer measurements.
// The same scene / orientations are compared with and without BIM batching.

export const BENCHMARK_VIEWS=Object.freeze([
  {id:'front',label:'Frente',yaw:0,elevation:0.22},
  {id:'side',label:'Lateral',yaw:Math.PI/2,elevation:0.22},
  {id:'back',label:'Posterior',yaw:Math.PI,elevation:0.32}
]);
export const BENCHMARK_WARMUP_FRAMES=18;
export const BENCHMARK_MEASURE_FRAMES=90;

export function makeBenchmarkStages(){
  const stages=[];
  for(const view of BENCHMARK_VIEWS){
    for(const batch of [false,true]){
      stages.push({id:view.id+'-'+(batch?'batch':'individual'),view:view.id,
        label:view.label, yaw:view.yaw,elevation:view.elevation,
        batch,isolation:'normal'});
    }
  }
  stages.push({id:'without-bim',view:'front',label:'Sin IFC',yaw:0,elevation:.22,
    batch:false,isolation:'sin-bim'});
  stages.push({id:'only-bim',view:'front',label:'Solo IFC',yaw:0,elevation:.22,
    batch:false,isolation:'solo-bim'});
  stages.push({id:'empty',view:'front',label:'Sin modelo',yaw:0,elevation:.22,
    batch:false,isolation:'sin-modelo'});
  return stages;
}
export function percentile(values,p){
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const x=(sorted.length-1)*p,lo=Math.floor(x),hi=Math.ceil(x);
  return sorted[lo]+(sorted[hi]-sorted[lo])*(x-lo);
}
const round=(x,places=2)=>Number.isFinite(x)?Number(x.toFixed(places)):null;
const average=values=>values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;
function sumStats(rows,name){
  return round(average(rows.map(row=>row[name]).filter(Number.isFinite)));
}
export function summarizeStage(stage,frames,drawSample,skippedFrames=0){
  const times=frames.map(f=>f.frameMs),mean=average(times);
  return {
    ...stage,samples:frames.length,excludedFrames:skippedFrames,
    fps:mean?round(1000/mean,1):null,
    meanFrameMs:round(mean),
    p50FrameMs:round(percentile(times,.5)),
    p95FrameMs:round(percentile(times,.95)),
    drawCalls:sumStats(frames,'calls'),
    triangles:sumStats(frames,'triangles'),
    geometries:frames.length?frames.at(-1).geometries:null,
    textures:frames.length?frames.at(-1).textures:null,
    batchItems:frames.length?frames.at(-1).batchItems:null,
    batchMeshes:frames.length?frames.at(-1).batchMeshes:null,
    drawByLayer:drawSample?.byLayer?{...drawSample.byLayer}:null,
    renderPasses:drawSample?.total??null,
    transparentPasses:drawSample?.transparent??null
  };
}
export function benchmarkReport(meta,rows){
  const comparisons=[];
  for(const view of BENCHMARK_VIEWS){
    const base=rows.find(r=>r.view===view.id&&r.batch===false&&r.isolation==='normal');
    const batched=rows.find(r=>r.view===view.id&&r.batch===true&&r.isolation==='normal');
    if(!base||!batched)continue;
    comparisons.push({
      view:view.id,individualFps:base.fps,batchedFps:batched.fps,
      fpsDifference:base.fps!==null&&batched.fps!==null?
        round(batched.fps-base.fps,1):null,
      callsDifference:base.drawCalls!==null&&batched.drawCalls!==null?
        round(batched.drawCalls-base.drawCalls):null,
      batchedElements:batched.batchItems,
      note:batched.batchItems===0?'Sin elementos agrupables; comparación no concluyente':null
    });
  }
  return {
    schema:'imis-xr-benchmark-v1',
    createdAt:meta.createdAt??null,
    environment:meta,
    stages:rows,
    comparisons,
    limitations:[
      'FPS derivados de intervalos de requestAnimationFrame/WebXR; no son tiempos GPU aislados.',
      'Draw calls y triángulos proceden de renderer.info, con el comportamiento multivista de Three.js.',
      'El desglose por capas es una muestra de onBeforeRender, no una medición de tiempo GPU.',
      'En Quest, las vistas cambian la rotación del modelo; el seguimiento físico de la cabeza no se desactiva.',
      'FPS de Chrome/PC y emulador WebXR no equivalen al rendimiento de Meta Quest.'
    ]
  };
}
const csvCell=value=>{
  const str=value==null?'':typeof value==='object'?JSON.stringify(value):String(value);
  return '"'+str.replaceAll('"','""')+'"';
};
export function benchmarkCSV(report){
  const cols=['id','label','view','batch','isolation','samples','fps','meanFrameMs',
    'p50FrameMs','p95FrameMs','drawCalls','triangles','geometries','textures',
    'batchItems','batchMeshes','drawByLayer','renderPasses','transparentPasses'];
  return '\ufeff'+[cols.join(','),...report.stages.map(stage=>
    cols.map(key=>csvCell(stage[key])).join(','))].join('\r\n')+'\r\n';
}

// No timers or DOM required; integration lives in the Three.js animation loop.
export class BenchmarkFrameRecorder {
  constructor({warmupFrames=BENCHMARK_WARMUP_FRAMES,measureFrames=BENCHMARK_MEASURE_FRAMES,
    stages=makeBenchmarkStages(),onStage=()=>{},onFinish=()=>{},onProgress=()=>{}}={}){
    this.warmupFrames=warmupFrames;this.measureFrames=measureFrames;
    this.stages=stages;this.onStage=onStage;this.onFinish=onFinish;
    this.onProgress=onProgress;this.running=false;this.rows=[];this.index=-1;
  }
  start(){
    if(this.running)return false;
    this.running=true;this.rows=[];this.index=0;this.nextStage();
    return true;
  }
  nextStage(){
    this.tickCount=0;this.lastTime=null;this.frames=[];this.drawSample=null;
    this.skippedFrames=0;
    this.onStage(this.stages[this.index],this.index,this.stages.length);
    this.onProgress(this.stages[this.index],this.index,this.stages.length);
  }
  wantsDrawSample(){
    return this.running&&!this.drawSample&&
      this.tickCount>=this.warmupFrames+5;
  }
  noteDrawSample(data){
    if(this.running&&!this.drawSample)this.drawSample=data;
  }
  tick(time,info={}){
    if(!this.running)return;
    const dt=this.lastTime===null?null:time-this.lastTime;
    this.lastTime=time;
    this.tickCount++;
    if(this.tickCount<=this.warmupFrames)return;
    if(dt!==null&&dt>0&&dt<250){
      this.frames.push({frameMs:dt,calls:info.calls??0,triangles:info.triangles??0,
        geometries:info.geometries??0,textures:info.textures??0,
        batchItems:info.batchItems??0,batchMeshes:info.batchMeshes??0});
    }else this.skippedFrames++;
    if(this.frames.length<this.measureFrames)return;
    this.rows.push(summarizeStage(this.stages[this.index],this.frames,
      this.drawSample,this.skippedFrames));
    this.index++;
    if(this.index>=this.stages.length){
      this.running=false;
      this.onFinish(this.rows);
    }else this.nextStage();
  }
  cancel(){if(!this.running)return false;this.running=false;return true;}
}
