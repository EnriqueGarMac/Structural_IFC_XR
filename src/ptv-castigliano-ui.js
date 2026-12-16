import {
  ENERGETICS_SMALL,ENERGETICS_LARGE,solveEnergetics,
  evaluateEnergeticsPart1,evaluateEnergeticsPart2,energeticsCSV
} from './energetics-practice.mjs';
import {trussGeometry} from './truss-experience.js';
import {FOOTBRIDGE} from './footbridge-energetics.mjs';
import {ENERGY_INITIAL_SIZE,energySize} from './energetics-xr-view.mjs';

const $=id=>document.getElementById(id);
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
const fmt=(n,d=3)=>Number(n).toLocaleString('es-ES',
  {maximumFractionDigits:d,minimumFractionDigits:d});
const KEY='imis-energeticos-dos-partes-v1';
const TEACHER_EMAIL='enriquegm@ugr.es';
const px=n=>Math.round(n*100)/100;

function arrow(x1,y1,x2,y2,{color='#e56d56',width=2.3}={}){
  const angle=Math.atan2(y2-y1,x2-x1),len=9;
  return '<path d="M'+px(x1)+','+px(y1)+' L'+px(x2)+','+px(y2)+
    '" fill="none" stroke="'+color+'" stroke-width="'+width+'" />'+
    '<path d="M'+px(x2-len*Math.cos(angle-.46))+','+
    px(y2-len*Math.sin(angle-.46))+' L'+px(x2)+','+px(y2)+
    ' L'+px(x2-len*Math.cos(angle+.46))+','+
    px(y2-len*Math.sin(angle+.46))+'" fill="none" stroke="'+color+
    '" stroke-width="'+width+'" />';
}
function graph(model,{small=false}={}){
  const bx=small?96:62,by=small?365:255;
  const span=small?245:635,height=small?302:116;
  const sx=span/model.span_m,sz=height/model.height_m;
  const point=node=>({x:bx+node.x*sx,y:by-node.z*sz});
  const byId=new Map(model.nodes.map(node=>[node.id,node]));
  const content=[];
  for(const bar of model.bars){
    const a=point(byId.get(bar.i)),b=point(byId.get(bar.j));
    content.push('<line x1="'+px(a.x)+'" y1="'+px(a.y)+'" x2="'+px(b.x)+
      '" y2="'+px(b.y)+'" stroke="#7ee1d8" stroke-width="'+(small?4:2.4)+'"/>');
    if(small){
      const midpoint={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      content.push('<text x="'+px(midpoint.x+8)+'" y="'+
        px(midpoint.y-7)+'" fill="#ffda91" font-size="16">'+bar.id+'</text>');
    }
  }
  for(const node of model.nodes){
    const p=point(node);
    if(node.fixX||node.fixZ){
      content.push('<path d="M'+px(p.x)+','+px(p.y+6)+' l-11,19 h22 z" '+
        'fill="#536b79" stroke="#c9e6e5" stroke-width="1.5"/>');
      if(!node.fixX){
        content.push('<circle cx="'+px(p.x-6)+'" cy="'+px(p.y+29)+
          '" r="4" fill="#a2c6cd"/><circle cx="'+px(p.x+6)+
          '" cy="'+px(p.y+29)+'" r="4" fill="#a2c6cd"/>');
      }
    }
    content.push('<circle cx="'+px(p.x)+'" cy="'+px(p.y)+
      '" r="'+(small?4:2.5)+'" fill="#ebf7fa" />');
    if(small||node.id==='L00'||node.id==='L06'||node.id==='L12'||
      node.id==='U06'||node.id==='U08'){
      content.push('<text x="'+px(p.x+5)+'" y="'+px(p.y-10)+
        '" fill="#eaf9fa" font-size="'+(small?16:11)+'">'+node.id+'</text>');
    }
  }
  if(small){
    const a=point(byId.get('A')),b=point(byId.get('B')),
      c=point(byId.get('C')),d=point(byId.get('D'));
    for(let i=0;i<13;i++){
      const y=a.y+(c.y-a.y)*i/12;
      content.push(arrow(a.x-35,y,a.x-10,y,{width:1.6}));
    }
    content.push(arrow(c.x,c.y-48,c.x,c.y-5));
    content.push(arrow(d.x+35,d.y-35,d.x+4,d.y-4));
    content.push('<g fill="#ffc48f" font-size="15">'+
      '<text x="7" y="188">3 kN/m →</text>'+
      '<text x="104" y="20">10 kN ↓</text>'+
      '<text x="342" y="138">10√2 kN</text>'+
      '<text x="192" y="399">5 m</text>'+
      '<text x="379" y="215">4 m</text>'+
      '<text x="379" y="72">4 m</text></g>');
  }else{
    const max=Math.max(1,...model.loads.map(load=>
      Math.hypot(load.fx_kN,load.fz_kN)));
    for(const load of model.loads){
      const node=byId.get(load.nodeId),p=point(node);
      const fx=load.fx_kN/max,fz=-load.fz_kN/max;
      const length=23+23*Math.hypot(fx,fz);
      const norm=Math.hypot(fx,fz);
      if(!norm)continue;
      content.push(arrow(p.x-length*fx/norm,p.y-length*fz/norm,p.x,p.y,
        {color:'#ffa274',width:1.7}));
    }
    content.push('<text x="341" y="292" fill="#b9dbe0" font-size="14">'+
      '12 vanos × 3 m = 36 m · canto 4 m</text>');
  }
  const width=small?460:750,h=small?425:310;
  return '<svg class="energetics-diagram" viewBox="0 0 '+width+' '+h+
    '" role="img" aria-label="'+escapeHTML(small?
      'Celosía del enunciado, seis barras A B C D E, cargas distribuidas y concentradas':
      'Celosía Pratt de 36 metros, 26 nudos y 49 barras, cargas en varios paneles')+
    '" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="'+width+
    '" height="'+h+'" rx="12" fill="#0d2b37"/>'+content.join('')+'</svg>';
}
function input(name,label,{type='number',unit='',hint='',wide=false}={}){
  const id='energetics-'+name;
  if(type==='textarea')return '<label class="energetics-field '+(wide?'wide':'')+
    '" for="'+id+'"><span>'+escapeHTML(label)+'</span><textarea rows="4" id="'+id+
    '" data-energy-answer="'+name+'" placeholder="'+escapeHTML(hint)+'"></textarea></label>';
  return '<label class="energetics-field" for="'+id+'"><span>'+escapeHTML(label)+
    '</span><div class="energetics-input-wrap"><input id="'+id+
    '" data-energy-answer="'+name+'" type="'+type+'" '+(type==='number'?
      'step="any" inputmode="decimal"':'')+' placeholder="'+escapeHTML(hint)+
    '" />'+(unit?'<small>'+escapeHTML(unit)+'</small>':'')+'</div></label>';
}
function select(name,label,options){
  return '<label class="energetics-field" for="energetics-'+name+'"><span>'+
    escapeHTML(label)+'</span><select id="energetics-'+name+
    '" data-energy-answer="'+name+'"><option value="">Seleccionar…</option>'+
    options.map(([value,txt])=>'<option value="'+escapeHTML(value)+'">'+
      escapeHTML(txt)+'</option>').join('')+'</select></label>';
}
function manualContent(){
  const m=ENERGETICS_SMALL;
  const rows=m.bars.map(bar=>{
    const i=bar.id;
    const a=m.nodes.find(n=>n.id===bar.i),b=m.nodes.find(n=>n.id===bar.j);
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    const cols=[
      input('N'+i,'N'+i,{unit:'kN'}),
      input('nx'+i,'n'+i+' virtual x',{hint:'1 kN en C →'}),
      input('cx'+i,'Aportación PTV '+i,{unit:'mm'}),
      input('nd'+i,'dN'+i+'/dP',{hint:'P ↓ en C'})
    ];
    return '<tr><th scope="row">'+i+' · '+bar.i+'–'+bar.j+'</th><td>'+
      fmt(length,3)+'</td>'+cols.map(t=>'<td>'+t+'</td>').join('')+'</tr>';
  }).join('');
  return '<p class="energetics-lead">Resolución individual o en grupos, <strong>sin consultar el cálculo numérico</strong>. Reproduce el enunciado del documento: 5 nudos, 6 barras, E = 21.000 kN/cm² y A = 10 cm².</p>'+
    graph(m,{small:true})+
    '<p class="energetics-given"><strong>Cargas:</strong> 3 kN/m horizontales hacia la derecha a lo largo de AC, 10 kN hacia abajo en C y 10√2 kN a 45° hacia abajo y hacia la izquierda en D.</p>'+
    '<div class="energetics-task"><strong>1.</strong> Transforma la carga horizontal de 3 kN/m en cargas equivalentes en los nudos de la celosía. Calcula las reacciones y los seis axiles reales N, con tracción positiva.</div>'+
    select('loadEquivalent','Cargas equivalentes (A, B y C)',[
      ['6-12-6','6 / 12 / 6 kN hacia la derecha'],
      ['12-12-0','12 / 12 / 0 kN hacia la derecha'],
      ['3-3-3','3 / 3 / 3 kN hacia la derecha']
    ])+
    '<div class="energetics-fields">'+
      input('RAx','Reacción horizontal A',{unit:'kN'})+
      input('RAz','Reacción vertical A',{unit:'kN'})+
      input('REx','Reacción horizontal E',{unit:'kN'})+
      input('REz','Reacción vertical E',{unit:'kN'})+
    '</div>'+
    '<div class="energetics-task"><strong>2.</strong> Estado virtual: elimina las cargas reales y aplica 1 kN horizontal hacia la derecha en C. Calcula n en cada barra y las contribuciones N·n·L/(EA).</div>'+
    '<div class="energetics-task"><strong>3.</strong> Castigliano: introduce una carga auxiliar P hacia abajo en C, deriva Nᵢ(P) y evalúa ∂U/∂P. Escribe el desplazamiento vertical global con z positivo hacia arriba.</div>'+
    '<div class="energetics-table-scroll"><table class="energetics-table"><thead><tr>'+
      '<th>Barra</th><th>L (m)</th><th>N real (kN)</th><th>n virtual x</th>'+
      '<th>PTV por barra (mm)</th><th>dN/dP (P ↓)</th>'+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<div class="energetics-fields">'+
      input('deltaX','uₓ(C) mediante PTV',{unit:'mm',hint:'positivo →'})+
      input('deltaZ','u_z(C) mediante Castigliano',{unit:'mm',hint:'positivo ↑'})+
      input('castDown','∂U/∂P (P ↓)',{unit:'mm',hint:'positivo ↓'})+
      input('energy','Energía axial total U',{unit:'J'})+
      input('derivation','Justifica la derivación de Castigliano y el signo de cada desplazamiento',
        {type:'textarea',wide:true,hint:'Escribe U(P), deriva y explica la relación con el estado virtual.'})+
    '</div><div class="energetics-actions">'+
      '<button type="button" class="secondary-btn" data-energy-action="viewer">Mostrar / recentrar estructura en 3D</button>'+
    '</div>';
}
function largeContent(){
  const m=ENERGETICS_LARGE;
  const loads=m.givenLoads.map(s=>'<li>'+escapeHTML(s)+'</li>').join('');
  return '<p class="energetics-lead">Aplicación computacional del mismo método sobre una <strong>celosía Pratt de 12 vanos, 26 nudos y 49 barras</strong>. Resolver a mano todos sus axiles, estados virtuales y sumas energéticas sería muy laborioso.</p>'+
    graph(m)+
    '<p class="energetics-given"><strong>Geometría:</strong> luz 36 m, altura 4 m, paneles de 3 m, E = 210 GPa. Barras articuladas y únicamente deformación axial.</p>'+
    '<p class="energetics-given"><strong>Secciones:</strong> cordón inferior A = 40 cm², superior 30 cm², montantes 20 cm² y diagonales 25 cm².</p>'+
    '<ul class="energetics-loads">'+loads+'</ul>'+
    '<div class="energetics-task"><strong>1.</strong> Comprueba el grado de hiperestatismo y plantea los 49 esfuerzos reales Nᵢ bajo las cargas dadas.</div>'+
    '<div class="energetics-task"><strong>2.</strong> Aplica una carga virtual <strong>+1 kN hacia arriba en L06</strong> y obtiene los 49 esfuerzos nᵢ. Evalúa u_z(L06)=ΣNᵢnᵢLᵢ/(EᵢAᵢ).</div>'+
    '<div class="energetics-task"><strong>3.</strong> Define U(Q)=Σ[Nᵢ+Qnᵢ]²Lᵢ/(2EᵢAᵢ). Calcula ∂U/∂Q en Q=0 y verifica el resultado con la rigidez matricial.</div>'+
    '<div class="energetics-task"><strong>4.</strong> Interpreta físicamente los esfuerzos de tracción/compresión y comprueba por qué no basta con emplear un único valor de EA en todas las barras.</div>'+
    '<div class="energetics-fields">'+
      select('systemType','Clasificación del sistema',[['isostatic','Isostática (m+r=2j)'],['hyperstatic','Hiperestática'],['mechanism','Mecanismo']])+
      select('unitDirection','Dirección de la carga virtual para u_z(L06)',[
        ['z-positive','+1 kN vertical hacia arriba en L06'],
        ['z-negative','−1 kN vertical hacia abajo en L06'],
        ['x-positive','+1 kN horizontal en L06']])+
      input('ptv','u_z(L06) por PTV',{unit:'mm',hint:'positivo ↑'})+
      input('castigliano','u_z(L06) por Castigliano',{unit:'mm',hint:'positivo ↑'})+
      input('matrix','u_z(L06) por matriz de rigidez',{unit:'mm'})+
      input('energy','Energía axial U',{unit:'J'})+
      input('comparison','Discute la equivalencia de métodos y los efectos del reparto de EA',
        {type:'textarea',wide:true,hint:'Analiza signos, unidades, error relativo y cuáles son las barras más relevantes.'})+
    '</div>'+
    '<div class="energetics-actions">'+
      '<button type="button" class="secondary-btn" data-energy-action="template">Descargar tabla de 49 barras (CSV)</button>'+
      '<button type="button" class="secondary-btn" data-energy-action="viewer">Recentrar la celosía en el visor 3D</button>'+
      '<button type="button" class="secondary-btn" data-energy-action="reference">Mostrar solución matricial para contrastar</button>'+
    '</div><div id="energetics-computed" class="energetics-computed" hidden></div>';
}
export function setupPTVCastigliano(app=null,{modelLabel=()=>{}}={}){
  const root=$('ptv-castigliano-root'),start=$('ptv-castigliano-start');
  if(!root||!start)return;
  let part=1,answers={1:{},2:{}},checked={1:false,2:false},reveal=false,group='';
  try{
    const saved=JSON.parse(localStorage.getItem(KEY)||'null');
    if(saved){part=[1,2].includes(saved.part)?saved.part:1;
      answers={1:saved.answers?.[1]||{},2:saved.answers?.[2]||{}};
      checked={1:!!saved.checked?.[1],2:!!saved.checked?.[2]};
      group=saved.group||'';
    }
  }catch{}
  const persist=()=>{try{localStorage.setItem(KEY,
    JSON.stringify({part,answers,checked,group}));}catch{}};
  const solved={
    1:solveEnergetics(ENERGETICS_SMALL),
    2:solveEnergetics(ENERGETICS_LARGE)
  };
  const evaluated=()=>part===1?
    evaluateEnergeticsPart1(answers[1]):evaluateEnergeticsPart2(answers[2]);
  const download=(text,filename,type)=>{
    const url=URL.createObjectURL(new Blob([text],{type}));
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download=filename;
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),12000);
  };
  const status=(msg,ok=false)=>{
    const el=$('energetics-feedback');
    if(el){el.textContent=msg;el.dataset.ok=String(ok);}
  };
  function revealResults(){
    const target=$('energetics-computed');
    if(!target||!reveal)return;
    const s=solved[2];
    target.hidden=false;
    target.replaceChildren();
    const p=document.createElement('p');
    p.textContent='Solución de referencia (modelo matricial): u_z(L06) = '+
      fmt(s.matrix_mm,4)+' mm · U = '+fmt(s.energy_J,3)+' J. '+
      'Comprueba que PTV y Castigliano reproducen el mismo desplazamiento.';
    target.appendChild(p);
    const downloadButton=document.createElement('button');
    downloadButton.type='button';
    downloadButton.className='secondary-btn';
    downloadButton.textContent='Descargar tabla resuelta (CSV)';
    downloadButton.addEventListener('click',()=>download(
      energeticsCSV(ENERGETICS_LARGE,s,true),
      'IMIS_energeticos_parte_II_solucion.csv','text/csv;charset=utf-8'));
    target.appendChild(downloadButton);
  }
  function showViewer({guided=false}={}){
    if(app)app.energeticsLoadError='';
    if(!app?.trussExperience){
      if(app)app.energeticsLoadError='El visor tridimensional no está disponible en esta sesión.';
      status('El visor tridimensional no está disponible en esta sesión. Usa el diagrama y el CSV.');
      return false;
    }
    try{
      const model=part===1?ENERGETICS_SMALL:guided?FOOTBRIDGE:ENERGETICS_LARGE;
      // Activate the existing lesson/rendering stack rather than changing
      // only the worksheet or relying on a hidden button in Part II.
      if(!app.trussExperience.active)app.startTrussLesson?.();
      if(!app.trussExperience.active)
        throw new Error('No se pudo activar el visor de celosías.');
      if(app.benchmark?.active)app.benchmark.cancel();
      const lesson=app.trussExperience;
      const previousEnergy=Boolean(lesson.energeticsVisual);
      const anchor=previousEnergy?app.arAnchorPoint?.clone():null;
      if(!previousEnergy||part===1)app.targetMeters=ENERGY_INITIAL_SIZE;
      else app.targetMeters=energySize(app.targetMeters,model);
      app.arAnchorPoint=null;
      // Configure the visibility before setModel: the reference structure
      // must not be obscured by the previous building or displaced IFC mesh.
      app.showSAPOnly=false;
      app.showOriginal=false;app.showDeformed=false;
      app.showFrames=false;app.showSupports=false;
      app.showLoads=false;app.showAxes=false;app.hideGround=true;
      app.showStructureOnly=false;
      lesson.previewOnly=part===1||guided;
      lesson.ampFactor=part===1||guided?0:1;
      lesson.showAxialLabels=false;
      lesson.mode='axial';
      // Previous building results are not valid for this new truss.
      app.setResults(null);
      app.setModel(trussGeometry(model));
      lesson.setModel(model,{loads:guided&&part===1?[]:model.loads,energeticsVisual:{originalLoads:part===1&&!guided,guided,loads:true,
        bars:true,nodes:true,supports:true,labels:true,reference:true,thickness:1}});
      lesson.root.visible=true;
      app.arAnchorPoint=anchor??null;
      app.updateScale();
      app.updateVisualization();
      // The reference geometry is intentionally hidden in favour of the
      // interactive teaching rods; both use the same physical coordinates.
      app.originalGroup.visible=false;
      $('truss-controls').hidden=true;
      $('truss-stage-status').hidden=true;
      $('stage').classList.add('truss-mode');
      for(const [id,value] of [
        ['show-sap-only',false],['show-original',false],
        ['show-displaced',false],['show-frames',false],
        ['show-supports',false],['show-loads',false],
        ['show-axes',false],['hide-ground',true]
      ]){const input=$(id);if(input)input.checked=value;}
      modelLabel(model.name);
      $('num-nodes').textContent=String(model.nodes.length);
      $('num-frames').textContent=String(model.bars.length);
      $('num-elements').textContent=String(model.bars.length);
      $('sap-state').textContent=part===1?
        'Ejercicio manual · modelo sin resultados visibles':
        'Celosía computacional · resultados por rigidez';
      if(part===1||guided){
        // No displacements or force legends should give away the manual
        // answer. The underlying numeric solver is used for validation only.
        app.clearTeachingAnalysis?.();
        $('max-u').textContent='—';
        const title=$('legend-title'),lo=$('legend-min'),hi=$('legend-max');
        if(title)title.textContent='GEOMETRÍA · SIN RESULTADOS';
        if(lo)lo.textContent='—';
        if(hi)hi.textContent='—';
      }
      app.recenterCamera();
      if(app.isXR&&app.xrMode==='vr'){
        app.worldRoot.position.copy(app.xrControls.vrPosition);
        app.worldRoot.quaternion.copy(app.xrControls.baseQuat);
        app.worldRoot.visible=true;
      }
      app.xrControls&&(app.xrControls.dirty=true);
      status('Estructura cargada automáticamente: '+model.name+
        '. '+model.nodes.length+' nudos y '+model.bars.length+
        ' barras. Gira con el ratón o entra en Quest VR.',true);
      return true;
    }catch(error){app.energeticsLoadError=String(error?.message??error);status('No se pudo mostrar el modelo 3D: '+app.energeticsLoadError);return false;}
  }
  const render=()=>{
    root.hidden=false;
    root.innerHTML='<div class="energetics-practice">'+
      '<button type="button" id="ptv-close" class="secondary-btn">← Volver a experiencias docentes</button>'+
      '<div class="teaching-active-head"><strong>Práctica de métodos energéticos</strong>'+
      '<span>Dos partes · Resolución manual y aplicación computacional</span></div>'+
      '<label class="energetics-group">Código de grupo (opcional) '+
      '<input id="energetics-group" type="text" placeholder="Grupo / integrantes" value="'+
      escapeHTML(group)+'"></label>'+
      '<div class="energetics-tabs" role="tablist" aria-label="Partes de la práctica">'+
      '<button type="button" role="tab" data-energy-part="1" aria-selected="'+(part===1)+
      '">Parte I · Manual (6 barras)</button>'+
      '<button type="button" role="tab" data-energy-part="2" aria-selected="'+(part===2)+
      '">Parte II · Computacional (49 barras)</button></div>'+
      (part===1?manualContent():largeContent())+
      '<div class="energetics-actions">'+
      '<button type="button" class="secondary-btn teaching-primary" data-energy-action="check">Comprobar respuestas de esta parte</button>'+
      '<button type="button" class="secondary-btn" data-energy-action="report">Descargar hoja de entrega</button>'+
      '<button type="button" class="secondary-btn" data-energy-action="reset">Reiniciar esta parte</button>'+
      '</div><p id="energetics-feedback" role="status" aria-live="polite"></p>'+
      '<p class="energetics-caution">Los resultados de referencia no se muestran en la Parte I. '+
      'En la Parte II puedes utilizar el cálculo matricial tras plantear las expresiones energéticas. '+
      'Todos los desplazamientos se expresan con x positivo hacia la derecha y z positivo hacia arriba.</p>'+
      '</div>';
    for(const field of root.querySelectorAll('[data-energy-answer]')){
      const key=field.dataset.energyAnswer;
      field.value=answers[part][key]??'';
      field.addEventListener('input',()=>{
        answers[part][key]=field.value;checked[part]=false;persist();
      });
    }
    $('energetics-group').addEventListener('input',e=>{group=e.target.value;persist();});
    for(const tab of root.querySelectorAll('[data-energy-part]')){
      tab.addEventListener('click',()=>{
        part=Number(tab.dataset.energyPart);reveal=false;persist();render();
        showViewer();
      });
    }
    for(const button of root.querySelectorAll('[data-energy-action]')){
      button.addEventListener('click',()=>{
        const action=button.dataset.energyAction;
        if(action==='viewer'){showViewer();return;}
        if(action==='template'){
          download(energeticsCSV(ENERGETICS_LARGE,solved[2]),
            'IMIS_energeticos_parte_II_plantilla.csv','text/csv;charset=utf-8');
          return;
        }
        if(action==='reference'){reveal=true;revealResults();return;}
        if(action==='check'){
          const e=evaluated();checked[part]=e.correct;persist();
          const failed=Object.entries(e.checks).filter(([,pass])=>!pass).map(([id])=>id);
          status(e.correct?'Parte '+part+' completada. Los cálculos y la justificación están registrados.':
            'Comprobaciones '+e.correctCount+'/'+e.totalChecks+
            '. Revisa: '+failed.join(', ')+'.',e.correct);
          return;
        }
        if(action==='reset'){
          if(!confirm('¿Borrar solo las respuestas de la parte '+part+'?'))return;
          answers[part]={};checked[part]=false;reveal=false;persist();render();
          return;
        }
        if(action==='report'){
          const lines=[
            'IMIS-LAB · PRÁCTICA DE MÉTODOS ENERGÉTICOS',
            'Parte I: celosía de 6 barras · Parte II: celosía de 49 barras',
            'Grupo: '+(group||'—'),
            'Fecha: '+new Date().toISOString(),
            'Comprobación Parte I: '+(checked[1]?'completa':'pendiente'),
            'Comprobación Parte II: '+(checked[2]?'completa':'pendiente')
          ];
          for(const n of [1,2]){
            lines.push('','PARTE '+n);
            for(const [key,value] of Object.entries(answers[n]))
              lines.push(key+' = '+String(value).replaceAll('\n',' '));
          }
          lines.push('','Corrección automática orientativa; valorar procedimiento, '+
            'planteamiento, justificación y participación.');
          download(lines.join('\n'),'IMIS_energeticos_'+
            (group||'grupo').replace(/[^a-z0-9_-]/gi,'_')+'.txt',
            'text/plain;charset=utf-8');
        }
      });
    }
    root.querySelector('#ptv-close')?.addEventListener('click',()=>{
      root.hidden=true;$('teaching-picker').hidden=false;
    });
    revealResults();
  };
  // Same real model loader used by both the worksheet and the XR quiz.
  if(app)app.openEnergeticsPart=(number,options={})=>{
    part=number===2?2:1;reveal=false;persist();
    $('teaching-picker').hidden=true;
    if(options.guided){root.hidden=false;root.innerHTML='<div class="teaching-active-head"><strong>Práctica guiada · StrucVerse</strong><span>Puedes continuar en el navegador o mediante el menú de Quest.</span></div><button type="button" class="secondary-btn" id="guided-report">Guion PDF / tablas y correo</button><button type="button" class="secondary-btn" id="guided-restart">Nuevo grupo</button>';root.querySelector('#guided-report').addEventListener('click',()=>app.openEnergeticsReport?.());root.querySelector('#guided-restart').addEventListener('click',()=>app.xrControls.command('ptv-reset'));}else render();
    return showViewer(options);
  };
  start.addEventListener('click',()=>{
    if(app?.practiceBrowserUI&&!app.isXR){app.practiceBrowserUI.open();return;}
    if(app?.questDesktopPreviewUI&&!app.isXR){app.questDesktopPreviewUI.open();app.xrControls.command('ptv-open');return;}
    $('teaching-picker').hidden=true;render();
    showViewer();
    root.scrollIntoView({behavior:'smooth',block:'start'});
  });
}
