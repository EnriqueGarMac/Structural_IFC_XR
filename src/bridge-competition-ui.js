import {BridgeCompetitionExperience,bridgeReferenceGeometry} from './bridge-competition.js';
import {BRIDGE_SECTIONS,bridgeGrid} from './bridge-competition-solver.mjs';
import {bridgeResultRows} from './bridge-result-table.mjs';

const $=id=>document.getElementById(id);
const fmt=(v,d=2)=>v===null||v===undefined?'—':Number(v).toLocaleString('es-ES',{
  minimumFractionDigits:d,maximumFractionDigits:d});
const key=(s)=>String(s??'');
function textTable(headers,rows){
  const th=headers.map(h=>'<th>'+h+'</th>').join('');
  return '<table><thead><tr>'+th+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+
    '</tbody></table>';
}
function downloadBridge(experience){
  const content=JSON.stringify({
    project:'IMIS Structural XR · Concurso de pasarelas',
    units:'m, kN, MPa',span_m:experience.span_m,
    centralLoad_kN:experience.load_kN,
    sections:BRIDGE_SECTIONS,members:experience.members,
    analysis:experience.result,
    disclaimer:'Uso exclusivamente educativo: celosía plana articulada; no valida pasarelas reales.'
  },null,2);
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='IMIS_CONCURSO_PASARELA.json';
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),12000);
}
export function setupBridgeCompetition(app,{selectWorkspace,clearPrevious,modelLabel,status}={}){
  const challenge=new BridgeCompetitionExperience(app);
  app.bridgeCompetition=challenge;
  const section=$('bridge-section');
  for(const [id,property] of Object.entries(BRIDGE_SECTIONS))
    section.add(new Option(property.label+' · A = '+fmt(property.A_m2*1e6,0)+' mm²',id));
  const from=$('bridge-from'),to=$('bridge-to');
  for(const node of bridgeGrid(challenge.span_m)){
    const title=node.id+(node.fixX?' · apoyo fijo':node.fixZ?' · apoyo móvil':'');
    from.add(new Option(title,node.id));
    to.add(new Option(title,node.id));
  }
  from.value='B0';to.value='T1';section.value=challenge.sectionId;
  const report=$('bridge-result'),detector=$('bridge-detection-status');
  function update(result){
    if(!challenge.active)return;
    $('bridge-span').value=String(Number(challenge.span_m.toFixed(3)));
    $('bridge-load').value=String(challenge.load_kN);
    $('bridge-section').value=challenge.sectionId;
    if(challenge.startNode)from.value=challenge.startNode;
    $('bridge-add').textContent=challenge.addMode?
      (challenge.startNode?'Selecciona el segundo nodo…':'Selecciona el primer nodo…'):
      'Añadir elemento a la retícula';
    if(challenge.selectedNode&&challenge.startNode!==challenge.selectedNode)
      to.value=challenge.selectedNode;
    const masses=challenge.members.reduce((sum,m)=>{
      const s=BRIDGE_SECTIONS[m.sectionId];
      const n=new Map(bridgeGrid(challenge.span_m).map(n=>[n.id,n]));
      const a=n.get(m.i),b=n.get(m.j);
      return sum+s.A_m2*Math.hypot(b.x-a.x,b.z-a.z)*s.density_kg_m3;
    },0);
    const detail=result?
      result.status==='stable'?'APTA':
      result.status==='service'?'FLECHA EXCESIVA':'NO RESISTE':'SIN COMPROBAR';
    $('bridge-stage-detail').textContent=detail+' · Vano '+fmt(challenge.span_m,2)+
      ' m · Carga '+fmt(challenge.load_kN,1)+' kN · Peso '+fmt(masses,2)+' kg';
    $('bridge-members').innerHTML=textTable(['ID','Entre','Tipo','A (mm²)'],
      challenge.members.map(m=>[m.id,m.i+'–'+m.j,
        BRIDGE_SECTIONS[m.sectionId].kind==='tie'?'Tirante':'Barra',
        fmt(BRIDGE_SECTIONS[m.sectionId].A_m2*1e6,0)]));
    if(!challenge.members.length)
      $('bridge-members').textContent='Todavía no hay elementos. Selecciona dos nodos para añadir una barra.';
    const mobileLegend=$('mobile-ar-bridge-legend');
    if(mobileLegend){
      mobileLegend.hidden=false;
      mobileLegend.textContent=result?
        'N naranja: tracción · azul: compresión · rojo: fallo · Uso '+
          (result.maxUtilization==null?'—':fmt(result.maxUtilization*100,1)+' %')+
          ' · Flecha '+fmt(result.maxDeflection_mm,2)+' mm · Peso '+fmt(result.totalMass_kg,2)+' kg':
        'Naranja: tracción · azul: compresión · rojo: fallo · deformada amplificada';
    }
    report.hidden=!result;
    $('bridge-open-analysis').disabled=result?.status!=='stable';
    const undeformed=$('bridge-undeformed');
    if(undeformed){
      undeformed.disabled=!result;
      undeformed.setAttribute('aria-pressed',String(challenge.undeformedView));
      undeformed.textContent=challenge.undeformedView?
        'Mostrar deformada calculada':'Ver geometría sin deformar';
    }
    if(result){
      const statusLabel=result.status==='stable'?'Resiste':
        result.status==='service'?'No cumple la flecha':
        result.broken?.length?'Rotura de elemento':'Mecanismo inestable';
      const failureNames={yield:'límite elástico axial',
        bending:'flexión',axial:'resistencia axial'};
      const rows=[
        ['Diagnóstico',statusLabel],
        ['Motivo',result.reason],
        ['Vano y carga',fmt(challenge.span_m,2)+' m · '+fmt(challenge.load_kN,2)+' kN'],
        ['Peso del diseño',fmt(result.totalMass_kg,2)+' kg']
      ];
      if(challenge.bestEligibleMass_kg!==null)
        rows.push(['Mejor diseño válido',fmt(challenge.bestEligibleMass_kg,2)+' kg']);
      if(result.broken?.length)
        rows.push(['Elementos que fallan',result.broken.map(f=>
          f.id+' ('+(failureNames[f.mode]??'resistencia')+
          ', '+fmt(f.utilization*100,1)+' % a '+
          fmt(f.load_kN??result.load_kN,2)+' kN)').join(', ')]);
      if(result.stages?.length>1)
        rows.push(['Redistribución tras cada fallo',result.stages.map(stage=>{
          if(stage.status==='mechanism')
            return 'A '+fmt(stage.load_kN??result.load_kN,2)+
              ' kN, tras perder '+stage.removed.join(', ')+
              ': se forma un mecanismo, sin nuevos esfuerzos calculables';
          if(stage.nextFailures?.length)
            return 'Estado '+(stage.step+1)+' ('+
              fmt(stage.load_kN??result.load_kN,2)+' kN): '+
              (stage.removed.length?'sin '+stage.removed.join(', '):'estructura inicial')+
              ' → fallan '+stage.nextFailures.map(f=>
                f.id+' ('+fmt(f.utilization*100,1)+' %)').join(', ');
          return 'Estado '+(stage.step+1)+
            ': las barras restantes recuperan el equilibrio';
        }).join(' · ')]);
      if(result.pending?.length)
        rows.push(['Barras pendientes',result.pending.length+
          ' · se cuentan en el peso, pero no en la rigidez mientras no estén conectadas']);
      if(result.maxUtilization!=null)
        rows.push(['Aprovechamiento máximo',fmt(result.maxUtilization*100,1)+' %']);
      if(result.maxDeflection_mm!=null)
        rows.push(['Flecha máxima',fmt(result.maxDeflection_mm,3)+' mm'+
          (result.serviceLimit_mm!=null?
            ' · Límite '+fmt(result.serviceLimit_mm,3)+' mm':'')]);
      if(result.bending)
        rows.push(['Carga entre nudos',result.bending.memberId+
          ' · M '+fmt(result.bending.moment_kNm,3)+' kN·m'+
          ' · σ flexión '+fmt(result.bending.stress_MPa,1)+' MPa'+
          ' · flecha local '+fmt(result.bending.localDeflection_mm,2)+' mm']);
      if(result.maxDeflection_mm==null)
        rows.push(['Resultados parciales','No se pueden obtener esfuerzos y desplazamientos válidos para un mecanismo']);
      report.innerHTML=rows.map(([label,value],index)=>
        '<div class="bridge-result-row'+(index===0?' bridge-result-status':'')+'">'+
        '<span class="bridge-result-label">'+label+'</span>'+
        '<strong class="bridge-result-value">'+value+'</strong></div>').join('');
      $('bridge-feedback').textContent=result.reason+
        (result.broken.length?' Rotura: '+result.broken.map(x=>x.id).join(', ')+'.':'');
      const memberRows=result.status==='stable'?bridgeResultRows(result).map(m=>[m.id,m.ends,fmt(m.axial,2),fmt(m.stress,2),m.utilization===null?'—':fmt(m.utilization,1)+' %',m.state]):result.members.map(m=>[
        m.id,m.i+'–'+m.j,
        fmt(m.axial_kN,2),
        fmt(m.stress_MPa,2),
        fmt(m.utilization*100,1)+' %',
        m.pending?'Pendiente de conectar':m.slack?'Holgado':m.kind==='tie'?'Tirante':'Barra'
      ]);
      const reactionRows=result.reactions.map(r=>[r.nodeId,fmt(r.rx_kN,2),fmt(r.rz_kN,2)]);
      const displacementRows=result.displacements.map(d=>[d.nodeId,fmt(d.ux_m*1000,3),fmt(d.uz_m*1000,3)]);
      $('bridge-detail').innerHTML='<div class="truss-subheading">Axiles y comprobaciones</div>'+textTable(
        ['Elemento','Nudos','N (kN)','σ axial (MPa)','Uso','Estado'],memberRows)+
        '<div class="truss-subheading">Reacciones (kN)</div>'+textTable(['Apoyo','Rx','Rz'],reactionRows)+
        '<div class="truss-subheading">Desplazamientos (mm)</div>'+textTable(['Nudo','Ux','Uz'],displacementRows);
    }else{
      report.innerHTML='';
      $('bridge-detail').textContent='Pulsa «Aplicar carga y comprobar resistencia».';
      $('bridge-feedback').textContent=challenge.startNode?
        'Primer nodo: '+challenge.startNode+'. Selecciona el segundo para crear el elemento.':
        'Diseño editable. Elige dos nodos y un tipo de elemento.';
    }
    $('num-nodes').textContent=String(bridgeGrid(challenge.span_m).length);
    $('num-frames').textContent=String(challenge.members.length);
    $('max-u').textContent=result?.maxDeflection_mm!==null&&result?
      fmt(result.maxDeflection_mm,3)+' mm':'—';
    app.updateTeachingAnalysis?.('bridge',result,challenge);
    app.xrControls.dirty=true;
  }
  challenge.onChange=update;
  challenge.onLoadProgress=(appliedLoad,targetLoad,fraction)=>{
    // The computed target remains unchanged; this label reports the
    // currently displayed quasi-static loading step, not a new load case.
    const suffix=appliedLoad<targetLoad-1e-4&&fraction>=1?
      ' · primer límite resistente':'';
    $('bridge-stage-detail').textContent='CARGA PROGRESIVA · '+
      fmt(appliedLoad,2)+' / '+fmt(targetLoad,2)+' kN'+suffix;
  };
  challenge.onFailureProgress=(stage,stageResult)=>{
    // Use the actual, newly solved stage. Never redraw the 3D experience
    // here, because that would restart the progressive collapse.
    const label=stage.status==='mechanism'?
      'Mecanismo tras perder '+stage.removed.join(', ')+
        ' · no existe equilibrio estático posterior':
      stage.nextFailures?.length?
        'Nuevo equilibrio → '+stage.nextFailures.length+
        ' barra(s) críticas: '+stage.nextFailures.map(f=>
          f.id+' ('+fmt(f.utilization*100,1)+' %)').join(', '):
        'Los elementos restantes recuperan el equilibrio';
    $('bridge-stage-detail').textContent='ROTURA PROGRESIVA · '+
      fmt(stage.load_kN??challenge.load_kN,2)+' kN · '+label;
    $('bridge-feedback').textContent=label;
    if(stageResult){
      const entries=stageResult.members.map(m=>[
        m.id,
        m.pending?'—':fmt(m.axial_kN,2),
        m.pending?'—':fmt(m.stress_MPa,2),
        m.pending?'—':fmt(m.utilization*100,1)+' %',
        stage.removed.includes(m.id)?'Rota':
          m.pending?'Sin resistencia':m.kind==='tie'?'Tirante':'Barra'
      ]);
      const reactions=stageResult.reactions.map(r=>[
        'Apoyo '+r.nodeId,'Rx '+fmt(r.rx_kN,2)+' kN',
        'Rz '+fmt(r.rz_kN,2)+' kN','—','Reacción'
      ]);
      $('bridge-detail').innerHTML=textTable(
        ['Elemento','N (kN) / Rx','σ (MPa) / Rz','Uso','Estado'],
        [...entries,...reactions]);
      $('max-u').textContent=fmt(stageResult.maxDeflection_mm,3)+' mm';
    }else{
      $('bridge-detail').textContent=
        'Mecanismo inestable: no existen esfuerzos, tensiones ni deformaciones estáticas calculables después de esta etapa.';
      $('max-u').textContent='—';
    }
    // Reuses the same force-diagram, reaction and legend renderers as the
    // rest of Analysis, without recreating the fracture scene.
    app.updateTeachingAnalysis?.('bridge',stageResult,challenge);
    app.xrControls.dirty=true;
  };
  const run=()=>{
    if(challenge.active)return;
    clearPrevious?.();
    app.showSAPOnly=false;app.showOriginal=true;app.showDeformed=false;
    app.showFrames=false;app.showSupports=false;app.showLoads=false;
    app.showAxes=false;app.hideGround=true;app.showStructureOnly=false;
    app.offset=[0,0,0];
    for(const [id,value] of [
      ['show-sap-only',false],['show-original',true],
      ['show-displaced',false],['show-frames',false],['show-supports',false],
      ['show-loads',false],['show-axes',false],['hide-ground',true]
    ]){const el=$(id);if(el)el.checked=value;}
    app.setResults(null);
    app.setModel(bridgeReferenceGeometry());
    app.targetMeters=challenge.span_m;
    app.updateScale();app.recenterCamera();
    challenge.activate();
    $('bridge-controls').hidden=false;
    $('bridge-stage-status').hidden=false;
    $('stage').classList.add('bridge-mode');
    $('num-elements').textContent='—';
    $('sap-state').textContent='Resultados: concurso de pasarelas';
    modelLabel?.('Concurso · Pasarela entre mesas');
    status?.('PASARELA · DISEÑO DOCENTE');
  };
  $('bridge-start').addEventListener('click',()=>{
    run();selectWorkspace?.('teaching');
  });
  $('bridge-span').addEventListener('change',event=>{
    try{
      event.target.value='1.2';
      detector.textContent='Luz de cálculo fija: 1,20 m.';
    }catch(e){detector.textContent=e.message;}
  });
  $('bridge-load').addEventListener('change',event=>{
    try{challenge.setLoad(Number(event.target.value));}
    catch(e){$('bridge-feedback').textContent=e.message;}
  });
  section.addEventListener('change',event=>challenge.setSection(event.target.value));
  $('bridge-add').addEventListener('click',()=>{
    challenge.beginAdd();
    $('bridge-feedback').textContent=
      'Selecciona el primer nodo con el ratón o mando. La barra seguirá al puntero hasta seleccionar el segundo.';
  });
  $('bridge-remove').addEventListener('click',()=>{
    if(challenge.selectedMemberId)challenge.removeMember(challenge.selectedMemberId);
    else challenge.removeMode=!challenge.removeMode;
    $('bridge-feedback').textContent=challenge.removeMode?
      'Modo eliminar activo: señala una barra para retirarla.':'Selecciona una barra con el mando o el ratón para eliminarla.';
  });
  $('bridge-undo').addEventListener('click',()=>{
    const last=challenge.members.at(-1);
    if(last)challenge.removeMember(last.id);
  });
  $('bridge-example').addEventListener('click',()=>{
    if(challenge.members.length&&!window.confirm('¿Sustituir el diseño actual por el ejemplo editable?'))return;
    challenge.sample();
  });
  $('bridge-clear').addEventListener('click',()=>challenge.reset());
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&challenge.active&&challenge.addMode)challenge.cancelAdd();
  });
  $('bridge-evaluate').addEventListener('click',()=>challenge.evaluate());
  $('bridge-undeformed').addEventListener('click',()=>{
    if(challenge.result)challenge.setUndeformedView(!challenge.undeformedView);
  });
  $('bridge-export').addEventListener('click',()=>downloadBridge(challenge));
  $('bridge-detect').addEventListener('click',()=>{
    if(!challenge.active)run();
    if(!app.isXR||app.xrMode!=='ar'){
      detector.textContent='Entra en Quest RM o Android AR para seleccionar los dos puntos de apoyo. Luz de cálculo fija: 1,20 m.';
      return;
    }
    if(app.mobileAR){
      app.startMobileBridgeScan();
      // Guided two-point placement is mandatory; preserve its instructions.
      return;
    }
    app.xrControls.command('bridge-scan');
    detector.textContent='Selecciona los dos apoyos con el mando derecho. Luz de cálculo: 1,20 m.';
  });
  return challenge;
}
