import {PERFORMANCE_DIAGNOSTICS} from './feature-flags.mjs';
import {PerformanceBenchmarkController} from './performance-benchmark-controller.js';

// Desktop access to the same benchmark used by the in-headset Quest menu.
export function setupPerformanceBenchmark(app){
  const $=id=>document.getElementById(id);
  const panel=$('benchmark-panel'),open=$('benchmark-open');
  const start=$('benchmark-start'),cancel=$('benchmark-cancel');
  const json=$('benchmark-json'),csv=$('benchmark-csv');
  const status=$('benchmark-status'),summary=$('benchmark-summary');
  const fmt=(n,d=1)=>Number.isFinite(n)?Number(n).toFixed(d):'—';
  const benchmark=new PerformanceBenchmarkController(app,{onUpdate:state=>{
    if(state.active){
      status.textContent='Midiendo '+(state.completed+1)+'/'+state.total+
        ' · '+state.label+' · '+(state.batch?'BIM agrupado':'BIM individual');
    }else if(benchmark.report){
      status.textContent='Medición completada. Descarga el informe JSON o CSV.';
    }else status.textContent='Listo para medir.';
    start.disabled=state.active;cancel.disabled=!state.active;
    json.disabled=!state.hasReport;csv.disabled=!state.hasReport;
    if(!state.active&&benchmark.report){
      const report=benchmark.report;
      summary.replaceChildren();
      const p=document.createElement('p');
      p.textContent='Medición '+report.environment.mode+' · '+
        report.environment.modelParts+' piezas de modelo. FPS de escritorio ≠ FPS de Quest.';
      summary.appendChild(p);
      const table=document.createElement('table');
      const head=document.createElement('thead'),hr=document.createElement('tr');
      for(const field of ['Vista','Agrupación','FPS','p95 (ms)','Draw','Triángulos','Lotes'])
      {const th=document.createElement('th');th.textContent=field;hr.appendChild(th);}
      head.appendChild(hr);table.appendChild(head);
      const body=document.createElement('tbody');
      for(const row of report.stages){
        const tr=document.createElement('tr');
        for(const value of [row.label,row.isolation!=='normal'?row.isolation:(row.batch?'Sí':'No'),
          fmt(row.fps),fmt(row.p95FrameMs),fmt(row.drawCalls,0),
          fmt(row.triangles,0),String(row.batchMeshes??0)]){
          const td=document.createElement('td');td.textContent=value;tr.appendChild(td);
        }
        body.appendChild(tr);
      }
      table.appendChild(body);summary.appendChild(table);
      const layers=document.createElement('p');
      const example=report.stages.find(s=>s.id==='front-individual');
      const breakdown=example?.drawByLayer;
      layers.textContent=breakdown?
        'Draws por capa (frente, individual, muestra): '+
        Object.entries(breakdown).map(([k,v])=>k+' '+v).join(' · '):
        'No se pudo capturar el desglose de draws por capas.';
      summary.appendChild(layers);
      const note=document.createElement('p');
      note.textContent='El informe JSON incluye todas las capas, los datos de cada vista, '+
        'la comparación A/B y las limitaciones de medición.';
      summary.appendChild(note);
    }
    app.xrControls&&(app.xrControls.dirty=true);
  }});
  app.benchmark=benchmark;
  open.hidden=!PERFORMANCE_DIAGNOSTICS;
  if(!PERFORMANCE_DIAGNOSTICS)panel.hidden=true;
  open.addEventListener('click',()=>{
    if(!PERFORMANCE_DIAGNOSTICS)return;
    panel.hidden=!panel.hidden;
    open.setAttribute('aria-expanded',String(!panel.hidden));
  });
  start.addEventListener('click',()=>{
    if(!benchmark.start())status.textContent=
      'Carga primero una maqueta y termina cualquier benchmark activo.';
  });
  cancel.addEventListener('click',()=>benchmark.cancel());
  json.addEventListener('click',()=>benchmark.download('json'));
  csv.addEventListener('click',()=>benchmark.download('csv'));
  start.disabled=false;cancel.disabled=true;json.disabled=true;csv.disabled=true;
  return benchmark;
}
