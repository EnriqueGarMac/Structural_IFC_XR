// Buckling teaching layer of the viewer (desktop panel and Quest menu page):
//   * what the plates show in the buckling view: the mode shape, the stresses
//     before buckling, or "does it buckle or yield first?";
//   * question mode: after reading the statement (the data for a hand
//     calculation) the student orders the pieces, identifies the type of each
//     mode on its shape, points where it buckles (shape hidden) and estimates
//     lambda (hidden until the reveal).
// Pure logic and the answer key: buckling-teaching.mjs. Data: the JSON fields
// teaching, areaStresses, supports and materials (scripts/sap2000_to_xr.py).
import * as THREE from 'three';
import './buckling-teaching.css';
import {lessonCases,typeQuestion,magnitudeQuestion,orderAnswer,checkOrder,whereScore,WHERE_THRESHOLD,
  stressSummary,areaValue,divergingColour,utilisationColour,VERDICT_TEXT,answersCSV,typeLabel,
  caseModes,roundNice,lessonStatement} from './buckling-teaching.mjs';
import {makeDisplacementSampler,modeNodes} from './results.mjs';

const $=id=>document.getElementById(id);
const fmt=(v,d=2)=>Number.isFinite(v)?Number(v).toLocaleString('es-ES',
  {minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const fmtG=v=>Number.isFinite(v)?Number(roundNice(v)).toLocaleString('es-ES'):'—';
export const DISPLAYS={shape:'Forma del modo',stress:'Tensiones antes de pandear',
  yield:'¿Pandea o plastifica?'};
const HIDDEN_COLOUR=[.55,.66,.72];

export class BucklingTeaching{
  constructor(app){
    this.app=app;this.display='shape';this.atBuckling=false;
    this.quiz=null;this.log=[];this.student='';this.marker=null;
    // Name of each piece floating over it (one group, moved with the model offset).
    this.labels=new THREE.Group();this.labels.name='Pandeo: nombres de las piezas';this.labels.visible=false;
    app.contentRoot?.add(this.labels);
    this.buildPanel();
  }
  // ------------------------------------------------------------- state
  get results(){return this.app.results;}
  get available(){return Boolean(this.results?.bucklingModes?.length);}
  get hasStresses(){return Object.keys(this.results?.areaStresses??{}).length>0;}
  get hasLesson(){return lessonCases(this.results).length>0;}
  // During the questions lambda stays hidden until the reveal; the shape is
  // shown (the type is identified on it) except while asking where it buckles.
  get hideLambda(){return Boolean(this.quiz&&!this.quiz.revealed);}
  get hideShape(){return this.hideLambda&&(this.quiz.step==='where'||this.quiz.step==='statement');}
  get statement(){return lessonStatement(this.results);}
  get awaitingWhere(){return this.quiz?.step==='where'&&!this.quiz.feedback;}
  currentMode(){
    const sv=this.app.sapVisuals;
    return sv?.view==='buckling'?(this.results?.bucklingModes??[])[sv.modeIndex]:null;
  }
  selectMode(index){
    const select=$('mode-select');
    if(select&&select.value!==String(index)){select.value=String(index);select.dispatchEvent(new Event('change'));}
    else this.app.sapVisuals?.setMode(index);
  }
  refreshScene(){this.app.updateVisualization();this.render();this.markDirty();}
  markDirty(){if(this.app.xrControls)this.app.xrControls.dirty=true;}

  onResults(){this.quiz=null;this.display='shape';this.atBuckling=false;this.clearMarker();this.buildLabels();this.render();}
  // The piece a mode belongs to: its place in the teaching block and its name.
  pieceOf(mode){
    const cases=lessonCases(this.results),k=cases.findIndex(c=>c.name===mode?.case);
    return k<0?null:{n:k+1,of:cases.length,label:cases[k].spec.label??cases[k].name};
  }
  get intro(){return this.results?.teaching?.intro??'';}
  // A label over each piece, at the top of the joints its first mode moves.
  // Skipped when the pieces overlap: one structure under several load cases (B5).
  buildLabels(){
    for(const s of [...this.labels.children]){this.labels.remove(s);s.material.map?.dispose();s.material.dispose();}
    const cases=lessonCases(this.results);
    if(cases.length<2)return;
    const byId=new Map((this.results.nodes??[]).map(n=>[String(n.id),n]));
    const boxes=cases.map(c=>{
      const box=new THREE.Box3();
      for(const id of Object.keys(c.shown.mode.jointShape??{})){
        const n=byId.get(String(id));if(n)box.expandByPoint(new THREE.Vector3(n.x,n.y,n.z));
      }
      return box;
    });
    if(boxes.some(b=>b.isEmpty()))return;
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)if(boxes[i].intersectsBox(boxes[j]))return;
    const all=boxes.reduce((a,b)=>a.union(b),new THREE.Box3()),size=all.getSize(new THREE.Vector3());
    const h=Math.max(size.x,size.y,size.z)*.04;
    cases.forEach((c,k)=>{
      const sprite=labelSprite((k+1)+' · '+(c.spec.label??c.name),h);
      const centre=boxes[k].getCenter(new THREE.Vector3());
      sprite.position.set(centre.x,centre.y,boxes[k].max.z+h*1.2);
      this.labels.add(sprite);
    });
  }
  onView(){if(this.app.sapVisuals?.view!=='buckling'&&this.quiz)this.stopQuiz();this.render();}

  setDisplay(display){
    this.display=DISPLAYS[display]?display:'shape';
    this.refreshScene();
  }
  setAtBuckling(on){this.atBuckling=Boolean(on);this.refreshScene();}

  // ------------------------------------------------- plate colours / legend
  // Called by SAPVisuals after it has painted the mode shape on the plates.
  paintPlates(modalParts){
    const mode=this.currentMode();
    if(!mode)return;
    if(this.hideShape){
      for(const {part} of modalParts)fill(part,()=>HIDDEN_COLOUR);
      if(this.display==='shape')return;
    }
    if(this.display==='shape')return;
    const summary=stressSummary(this.results,mode);
    if(!summary)return;
    const table=this.results.areaStresses[summary.stressCase];
    const lambda=summary.lambda;
    const scale=Math.max(1e-12,Math.abs(summary.compressionMax),
      ...Object.values(table).map(r=>Math.abs(r[0])));
    for(const {part} of modalParts){
      const ids=part.orig.userData?.faceAreaIds;
      if(!ids)continue;
      fill(part,tri=>{
        const row=table[ids[tri]];
        if(!row)return HIDDEN_COLOUR;
        if(this.display==='yield')return utilisationColour(areaValue(row,'yield',{lambda,fy:summary.fy}));
        return divergingColour(row[0]/scale);
      });
    }
  }
  legend(mode){
    if(this.hideLambda)return {title:'MODO PREGUNTA · λ OCULTO',lo:this.hideShape?'Forma oculta':'Forma del modo',
      hi:'λ oculto',gradient:this.hideShape?'linear-gradient(90deg,#8ca8b8,#8ca8b8)':null};
    if(this.display==='shape')return null;
    const s=stressSummary(this.results,mode);
    if(!s)return {title:'SIN TENSIONES PARA ESTE CASO',lo:'—',hi:'—',gradient:null};
    // Utilisation at the buckling load: green up to 0.5, yellow towards 1 and red
    // above 1 (that plate would already have yielded before buckling).
    if(this.display==='yield')return {title:'σ_vm / fy CON LA CARGA DE PANDEO λ·P',lo:'0',
      hi:'1 · rojo: > 1, plastifica antes',
      gradient:'linear-gradient(90deg,#2ea861 0%,#2ea861 40%,#f7cc33 80%,#d62e26 80%,#d62e26 100%)'};
    const k=this.atBuckling?s.lambda:1;
    return {title:'σ MEMBRANA MÍNIMA · '+(this.atBuckling?'a λ·P':'a la carga de referencia'),
      lo:fmtG(s.compressionMax*k)+' MPa',hi:'tracción',
      gradient:'linear-gradient(90deg,#2160d9,#dbe0e6,#db4529)'};
  }

  // -------------------------------------------------------------- quiz
  startQuiz(seed=Date.now()){
    const cases=lessonCases(this.results);
    if(!cases.length)return;
    this.student=$('bt-student')?.value?.trim()??this.student;
    let s=seed>>>0;
    const random=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);
      t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
    this.quiz={cases,random,i:0,picked:[],score:0,total:0,revealed:false,feedback:null,step:'statement'};
    this.showStatement=false;
    if(this.statement){this.selectMode(cases[0].shown.index);this.question=null;}
    else this.afterStatement();
    this.display='shape';this.refreshScene();
  }
  afterStatement(){
    const q=this.quiz;
    if(this.results.teaching?.order_question&&q.cases.length>1){
      q.step='order';this.selectMode(q.cases[0].shown.index);this.question={kind:'order'};
    }else this.enterCase();
  }
  stopQuiz(){this.quiz=null;this.question=null;this.showStatement=false;this.clearMarker();this.refreshScene();}
  enterCase(){
    const q=this.quiz,c=q.cases[q.i];
    q.revealed=false;q.feedback=null;q.step='type';
    this.question=typeQuestion(this.results,c.spec,q.random);
    this.clearMarker();
    this.selectMode(c.shown.index);
  }
  record(question,answer,correct,ok){
    const q=this.quiz,c=q.cases[q.i];
    q.total++;if(ok)q.score++;
    this.log.push({model:this.results.teaching?.title??this.results.meta?.name??'',
      case:question==='orden'?'todos':c.spec.label??c.name,question,answer,correct,ok,
      time:new Date().toISOString()});
  }
  pickOrder(name){
    const q=this.quiz;if(!q||q.step!=='order'||q.feedback)return;
    if(!q.picked.includes(name))q.picked.push(name);
    if(q.picked.length===q.cases.length){
      const ok=checkOrder(q.cases,q.picked),label=n=>q.cases.find(c=>c.name===n)?.spec.label??n;
      const right=orderAnswer(q.cases).map(label).join(' < ');
      this.record('orden',q.picked.map(label).join(' < '),right,ok);
      q.feedback={ok,text:(ok?'Correcto: ':'El orden es: ')+right};
    }
    this.render();this.markDirty();
  }
  answer(key){
    const q=this.quiz,question=this.question;
    if(!q||q.feedback||!question)return;
    if(question.kind==='type'){
      const ok=key===question.answer;
      this.record('tipo',typeLabel(key,this.results),typeLabel(question.answer,this.results),ok);
      q.feedback={ok,text:ok?'Correcto.':'No: es '+typeLabel(question.answer,this.results)+'.'};
    }else if(question.kind==='magnitude'){
      const ok=key===question.answer;
      const value=o=>fmtG(question.options.find(x=>x.key===o)?.value);
      this.record('λ',value(key),value(question.answer),ok);
      q.feedback={ok,text:ok?'Correcto.':'No: λ ≈ '+value(question.answer)+'.'};
    }
    this.render();this.markDirty();
  }
  next(){
    const q=this.quiz;if(!q)return;
    const c=q.cases[q.i];
    q.feedback=null;
    if(q.step==='statement')this.afterStatement();
    else if(q.step==='order'){this.enterCase();}
    else if(q.step==='type'){
      if(c.spec.ask_where){q.step='where';this.question={kind:'where'};}
      else this.toMagnitude();
    }else if(q.step==='where')this.toMagnitude();
    else if(q.step==='magnitude'){q.step='reveal';q.revealed=true;this.question=null;}
    else if(q.step==='reveal'){
      if(q.i+1<q.cases.length){q.i++;this.enterCase();}
      else{q.step='end';q.revealed=true;}
    }
    this.refreshScene();
  }
  toMagnitude(){
    const q=this.quiz;q.step='magnitude';
    const c=q.cases[q.i];
    this.question=magnitudeQuestion(c.shown.mode.factor,q.random,
      c.spec.magnitude_prompt??this.results.teaching?.magnitude_prompt);
  }
  // "Where does it buckle?": point on the structure (mouse or Quest ray).
  pickWhere(raycaster){
    if(!this.awaitingWhere)return false;
    const app=this.app;
    const targets=[...app.deformedGroup.children,...app.originalGroup.children].filter(o=>o.visible);
    const hit=raycaster.intersectObjects(targets,false)[0];
    if(!hit)return true;
    const local=app.contentRoot.worldToLocal(hit.point.clone());
    const point=[local.x-app.offset[0],local.y-app.offset[1],local.z-app.offset[2]];
    const mode=this.quiz.cases[this.quiz.i].shown.mode;
    const score=whereScore(makeDisplacementSampler(modeNodes(this.results,mode)),point);
    const ok=score>=WHERE_THRESHOLD;
    this.record('dónde',Math.round(score*100)+' % de la amplitud máxima','≥ '+WHERE_THRESHOLD*100+' %',ok);
    this.quiz.feedback={ok,text:ok?'Bien: ahí está la mayor deformación del modo ('+Math.round(score*100)+' %).':
      'Ahí el modo apenas se mueve ('+Math.round(score*100)+' % del máximo). Al revelar el modo verás dónde.'};
    this.setMarker(local,ok);
    this.render();this.markDirty();
    return true;
  }
  setMarker(local,ok){
    this.clearMarker();
    const size=(this.app.maxSize||5)*.012;
    this.marker=new THREE.Mesh(new THREE.SphereGeometry(size,16,12),
      new THREE.MeshBasicMaterial({color:ok?0x3fd17a:0xf26b4f,depthTest:false}));
    this.marker.renderOrder=3000;this.marker.position.copy(local);
    this.app.contentRoot.add(this.marker);
  }
  clearMarker(){
    if(!this.marker)return;
    this.app.contentRoot.remove(this.marker);this.marker.geometry.dispose();this.marker.material.dispose();
    this.marker=null;
  }
  downloadCSV(){
    const csv=answersCSV(this.log,this.student);
    const url=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;
    a.download='RESPUESTAS_PANDEO_'+(this.student||'alumno').replace(/\W+/g,'_')+'.csv';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);
  }

  // ------------------------------------------------------ text helpers
  pieceLine(){
    const p=this.pieceOf(this.currentMode());
    return p?'Pieza '+p.n+' de '+p.of+' · '+p.label:'';
  }
  summaryLines(){
    const mode=this.currentMode();
    if(!mode||this.hideLambda)return [];
    const s=stressSummary(this.results,mode);
    const lines=['λ_cr = '+fmtG(mode.factor)];
    if(s){
      lines.push('σ_vm,máx = '+fmtG(s.sigmaVmMax)+' MPa a la carga de referencia · fy = '+fmtG(s.fy)+' MPa');
      if(s.lambdaY){
        lines.push('λ_y = fy/σ_vm,máx = '+fmtG(s.lambdaY)+' (primera plastificación)');
        lines.push('λ̄ = √(λ_y/λ_cr) = '+fmt(s.slenderness,2)+' · '+VERDICT_TEXT[s.verdict]);
      }
      if(s.lambdaY&&this.display==='yield')lines.push('Con la carga de pandeo, σ_vm/fy llega a '+
        fmt(s.lambda/s.lambdaY,2)+(s.lambda>s.lambdaY?': las placas en rojo ya habrían plastificado.':
        ': ninguna placa llega a plastificar antes de pandear.'));
      if(s.excluded)lines.push('Sin contar '+s.excluded+' placas junto a los apoyos.');
    }
    return lines;
  }
  quizView(){
    const q=this.quiz;if(!q)return null;
    const c=q.cases[q.i];
    const head=q.step==='statement'?'Enunciado':
      q.step==='order'?'Ordena las piezas de menor a mayor carga crítica':
      q.step==='end'?'Fin · '+q.score+' de '+q.total+' aciertos':
      (c.spec.label??c.name)+' · pregunta '+(q.i+1)+' de '+q.cases.length;
    let prompt='',options=[],next=null,statement=null;
    if(q.step==='statement'){
      statement=this.statement;prompt='Léelo antes de empezar: lo necesitarás para estimar λ.';
      next='Empezar preguntas';
    }else if(q.step==='order'){
      prompt='Pulsa las piezas en orden ('+q.picked.length+'/'+q.cases.length+').';
      options=q.cases.map(x=>({id:'order:'+x.name,label:x.spec.label??x.name,
        done:q.picked.includes(x.name)}));
    }else if(q.step==='type'||q.step==='magnitude'){
      prompt=this.question.prompt;
      options=this.question.options.map(o=>({id:'answer:'+o.key,
        label:this.question.kind==='magnitude'?'λ ≈ '+fmtG(o.value):o.label}));
    }else if(q.step==='where'){
      prompt='Señala con el ratón o con el mando dónde pandea la pieza.';
    }else if(q.step==='reveal'){
      prompt='λ = '+fmtG(c.shown.mode.factor)+' · '+typeLabel(c.spec.type,this.results)+'. '+(c.spec.explain??'');
    }else if(q.step==='end'){
      prompt='Puedes descargar tus respuestas en CSV o volver a empezar.';
    }
    if(q.feedback||q.step==='reveal')next=q.step==='reveal'&&q.i+1>=q.cases.length?'Terminar':'Siguiente';
    if(q.step==='where'&&!q.feedback)next='No lo sé';
    // After the reveal, the asked mode and the other modes of interest can be
    // viewed in any order: one button each, the one on screen marked active.
    const current=this.app.sapVisuals?.modeIndex;
    const also=q.step==='reveal'?[
      {index:c.shown.index,label:typeLabel(c.spec.type,this.results)+' · λ = '+fmtG(c.shown.mode.factor)},
      ...(c.spec.also??[]).map(a=>{
        const m=caseModes(this.results,c.name)[(a.rank|0)-1];
        return m?{index:m.index,label:(a.note??typeLabel(a.type,this.results))+' · λ = '+fmtG(m.mode.factor)}:null;
      }).filter(Boolean)].map(v=>({...v,active:v.index===current})):[];
    return {head,prompt,options,feedback:q.feedback,next,also:also.length>1?also:[],end:q.step==='end',
      statement,canReadStatement:Boolean(this.statement)&&q.step!=='statement'};
  }

  // ------------------------------------------------------ desktop panel
  buildPanel(){
    const anchor=$('modal-amplitude')?.closest('.range-control');
    if(!anchor||$('bt-panel'))return;
    const panel=document.createElement('section');
    panel.id='bt-panel';panel.className='bt-panel';panel.hidden=true;
    panel.innerHTML=`
      <p id="bt-intro" class="bt-intro"></p>
      <p id="bt-piece" class="bt-piece"></p>
      <div class="control"><label for="bt-display">Mostrar en las placas</label>
        <select id="bt-display">${Object.entries(DISPLAYS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div>
      <label class="checkrow" id="bt-at-row"><input id="bt-at-buckling" type="checkbox"/> A la carga crítica (× λ)</label>
      <div id="bt-summary" class="bt-summary"></div>
      <details id="bt-statement" class="bt-statement"><summary>Enunciado</summary><div id="bt-statement-body"></div></details>
      <div class="bt-quiz-head"><strong>Modo pregunta</strong>
        <input id="bt-student" type="text" placeholder="Nombre del alumno" autocomplete="off"/>
        <button id="bt-start" type="button">Empezar</button><button id="bt-stop" type="button">Salir</button></div>
      <div id="bt-quiz" class="bt-quiz"></div>
      <button id="bt-csv" type="button" class="bt-csv">Descargar respuestas (CSV)</button>`;
    anchor.after(panel);
    $('bt-display').addEventListener('change',e=>this.setDisplay(e.target.value));
    $('bt-at-buckling').addEventListener('change',e=>this.setAtBuckling(e.target.checked));
    $('bt-start').addEventListener('click',()=>this.startQuiz());
    $('bt-stop').addEventListener('click',()=>this.stopQuiz());
    $('bt-csv').addEventListener('click',()=>this.downloadCSV());
    $('bt-quiz').addEventListener('click',e=>{
      const id=e.target.closest('button')?.dataset.id;if(id)this.command(id);
    });
  }
  command(id){
    if(id==='next')this.next();
    else if(id.startsWith('order:'))this.pickOrder(id.slice(6));
    else if(id.startsWith('answer:'))this.answer(id.slice(7));
    else if(id.startsWith('mode:'))this.selectMode(Number(id.slice(5)));
    else if(id==='start')this.startQuiz();
    else if(id==='stop')this.stopQuiz();
    else if(id==='display')this.setDisplay(nextKey(DISPLAYS,this.display));
    else if(id==='at-buckling')this.setAtBuckling(!this.atBuckling);
    else if(id==='statement'){this.showStatement=!this.showStatement;this.render();}
  }
  render(){
    const panel=$('bt-panel');if(!panel)return;
    const show=this.app.sapVisuals?.view==='buckling'&&this.available;
    panel.hidden=!show;
    this.labels.visible=show;
    const off=this.app.offset??[0,0,0];this.labels.position.set(off[0],off[1],off[2]);
    const modeRow=$('mode-select')?.closest('.control');
    if(modeRow)modeRow.classList.toggle('bt-hidden',this.hideLambda);
    if(!show)return;
    $('bt-intro').textContent=this.intro;$('bt-intro').hidden=!this.intro;
    const piece=this.pieceLine();$('bt-piece').textContent=piece;$('bt-piece').hidden=!piece;
    $('bt-display').value=this.display;$('bt-display').disabled=!this.hasStresses;
    $('bt-at-row').classList.toggle('bt-hidden',this.display!=='stress');
    $('bt-at-buckling').checked=this.atBuckling;
    $('bt-summary').innerHTML=this.summaryLines().map(l=>`<div>${l}</div>`).join('');
    const st=this.statement;
    $('bt-statement').hidden=!st;
    if(st)$('bt-statement-body').innerHTML=statementHTML(st);
    $('bt-start').hidden=Boolean(this.quiz)||!this.hasLesson;
    $('bt-student').hidden=Boolean(this.quiz)||!this.hasLesson;
    $('bt-stop').hidden=!this.quiz;
    $('bt-csv').hidden=!this.log.length;
    const v=this.quizView(),box=$('bt-quiz');
    if(!v){box.innerHTML=this.hasLesson?'':'<p class="bt-note">Este modelo no incluye preguntas.</p>';return;}
    box.innerHTML=`<p class="bt-head">${v.head}</p>`+(v.statement?statementHTML(v.statement):'')+`<p>${v.prompt}</p>`+
      v.options.map(o=>`<button type="button" data-id="${o.id}" ${o.done?'disabled':''}>${o.label}</button>`).join('')+
      (v.feedback?`<p class="bt-feedback ${v.feedback.ok?'ok':'ko'}">${v.feedback.text}</p>`:'')+
      v.also.map(a=>`<button type="button" class="bt-also${a.active?' active':''}" data-id="mode:${a.index}" ${a.active?'disabled':''}>${a.active?'Viendo':'Ver'}: ${a.label}</button>`).join('')+
      (v.next?`<button type="button" class="bt-next" data-id="next">${v.next}</button>`:'');
  }

  // ------------------------------------------------------ Quest menu page
  xrPaint(btn,txt){
    btn('back','‹ Volver',38,117,230,66);
    btn('buckling-menu','OTRO MODELO',430,117,300,66);
    txt('PANDEO · DOCENCIA',38,222,28,'#e6f6fc');
    const st=this.statement;
    if(st&&(this.showStatement||this.quiz?.step==='statement')){
      this.xrPaintStatement(btn,txt,st);return;
    }
    if(st)btn('bt:statement','ENUNCIADO',500,196,230,50);
    const piece=this.pieceLine();
    if(piece)txt(piece.length>58?piece.slice(0,57)+'…':piece,38,252,20,'#f5d899');
    btn('bt:display','PLACAS: '+DISPLAYS[this.display].toUpperCase(),38,272,692,60,true,this.hasStresses);
    btn('bt:at-buckling',this.atBuckling?'TENSIONES A λ·P':'TENSIONES A P (REFERENCIA)',
      38,338,692,56,false,this.display==='stress');
    this.summaryLines().slice(0,3).forEach((l,k)=>txt(l,38,420+k*30,18,'#a6eeea'));
    const v=this.quizView();
    if(!v){
      btn('bt:start','MODO PREGUNTA: EMPEZAR',38,530,692,80,true,this.hasLesson);
      if(!this.hasLesson)txt('Este modelo no incluye preguntas.',38,640,19);
      return;
    }
    txt(v.head,38,530,22,'#e6f6fc');
    wrap(v.prompt,62).slice(0,4).forEach((l,k)=>txt(l,38,568+k*28,18,'#d4eef5'));
    let y=690;
    for(const o of v.options.slice(0,4)){
      btn('bt:'+o.id,o.label,38,y,692,62,false,!o.done&&!v.feedback);y+=70;
    }
    if(v.feedback){wrap(v.feedback.text,62).slice(0,2).forEach((l,k)=>
      txt(l,38,y+12+k*26,18,v.feedback.ok?'#8ff0b6':'#ffb09c'));y+=62;}
    for(const a of v.also){
      if(y>=950)break;
      btn('bt:mode:'+a.index,(a.active?'VIENDO: ':'VER: ')+a.label,38,y,692,54,false,!a.active);y+=60;
    }
    if(v.next)btn('bt:next',v.next.toUpperCase(),38,Math.max(y,960),335,62,true);
    btn('bt:stop','SALIR DE PREGUNTAS',395,Math.max(y,960),335,62);
  }
  xrPaintStatement(btn,txt,st){
    txt('ENUNCIADO',38,262,24,'#8ce9da');
    let y=300;
    for(const line of wrap(st.text,60).slice(0,9)){txt(line,38,y,19,'#d4eef5');y+=29;}
    y+=12;
    for(const [label,value] of st.data.slice(0,12)){
      txt(label,38,y,19,'#a6eeea');txt(value,730,y,19,'#f3ffff','right');y+=31;
    }
    if(this.quiz?.step==='statement'){
      btn('bt:next','EMPEZAR PREGUNTAS',38,980,450,70,true);
      btn('bt:stop','SALIR',508,980,222,70);
    }else btn('bt:statement','CERRAR ENUNCIADO',38,980,692,70,true);
  }
  xrCommand(id){this.command(id.slice(3));this.markDirty();}
}

function fill(part,colourOfTriangle){
  const attr=part.deformed.geometry.getAttribute('color');
  for(let v=0;v<attr.count;v++){
    const [r,g,b]=colourOfTriangle(Math.floor(v/3));
    attr.setXYZ(v,r,g,b);
  }
  attr.needsUpdate=true;
}
// Text on a dark plate, always facing the viewer and drawn over the model.
function labelSprite(text,height){
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({depthTest:false,depthWrite:false,transparent:true}));
  sprite.renderOrder=3001;sprite.userData.label=text;
  if(typeof document==='undefined')return sprite;
  const canvas=document.createElement('canvas'),c=canvas.getContext?.('2d');
  if(!c)return sprite;
  const font='600 44px system-ui, Arial';c.font=font;
  canvas.width=Math.ceil(c.measureText(text).width)+48;canvas.height=72;
  c.font=font;c.fillStyle='rgba(12,34,48,.82)';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#f5d899';c.textBaseline='middle';c.fillText(text,24,38);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  sprite.material.map=texture;sprite.material.needsUpdate=true;
  sprite.scale.set(height*canvas.width/canvas.height,height,1);
  return sprite;
}
function nextKey(obj,key){const keys=Object.keys(obj);return keys[(keys.indexOf(key)+1)%keys.length];}
function wrap(text,width){
  const out=[];let line='';
  for(const word of String(text).split(/\s+/)){
    if((line+' '+word).trim().length>width){out.push(line);line=word;}else line=(line+' '+word).trim();
  }
  if(line)out.push(line);
  return out;
}

const escapeHTML=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function statementHTML(st){
  return `<div class="bt-statement-text">${escapeHTML(st.text)}</div>`+
    (st.data.length?`<table class="bt-data">${st.data.map(([l,v])=>
      `<tr><th>${escapeHTML(l)}</th><td>${escapeHTML(v)}</td></tr>`).join('')}</table>`:'');
}
