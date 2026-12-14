import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPORT_FONT,buildPracticePDF} from '../src/academic-practice-report.js';
import {FootbridgePractice,HOMEWORK,HOMEWORK_EN} from '../src/footbridge-energetics.mjs';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {recordPart1,capturePracticeEvidence,captureReportPanels,newPracticeRecord} from '../src/energetics-report.js';
import {setLanguage} from '../src/i18n.mjs';

test('academic report flows on A4, contains both statements and only requested displacements',async()=>{
 const realDocument=globalThis.document,realImage=globalThis.Image;
 const drawn=[],pages=[];
 globalThis.Image=class{width=1000;height=460;set src(v){queueMicrotask(()=>this.onload?.());}};
 globalThis.document={documentElement:{},createElement(){
  const target={width:0,height:0};
  const c={font:'26px Arial',fillText(v,x,y){drawn.push({v:String(v),y,x});},measureText(v){return {width:String(v).length*(parseInt(this.font.match(/\d+px/)?.[0]??'26')*.45)};}};
  for(const k of ['fillRect','drawImage','save','restore','beginPath','moveTo','lineTo','stroke','fill','arc','closePath','scale','setLineDash'])c[k]=()=>{};
  target.getContext=()=>c;target.toDataURL=(type)=>{if(target.width===2480&&target.height===3508)pages.push(drawn.length);return 'data:image/jpeg;base64,/9j/2Q==';};return target;
 }};
 try{
  const g=new EnergeticsGuided(),record={group:'B',names:['Ana Pérez'],email:'ana@gmail.com',started:'2026-12-03',part1:{},evidence:[{label:'I · PTV · realAxials',part:'I',stage:'realAxials',method:'PTV',view:'data:image/jpeg;base64,/9j/2Q=='},{label:'II · virtual',part:'II',stage:'virtual',view:'data:image/jpeg;base64,/9j/2Q=='},{label:'II · parameter',part:'II',stage:'parameter',view:'data:image/jpeg;base64,/9j/2Q=='}],deformedViews:{I:{model:'data:image/jpeg;base64,/9j/2Q==',amplification:3},II:{model:'data:image/jpeg;base64,/9j/2Q==',amplification:5}}};
  for(let j=0;j<20&&g.stage!=='complete';j++){if(g.review)g.next();else g.completeCurrentStage();recordPart1(record,g);}
  const large=new FootbridgePractice();while(!large.done)assert.ok(large.teacherPass());
  for(const lang of ['es','en']){
   drawn.length=0;pages.length=0;setLanguage(lang,{persist:false});
   const pdf=await buildPracticePDF(record,large,{logoURL:'logo.jpg'});
   const text=drawn.map(t=>t.v).join(' ');
   assert.ok(pdf.size>500);assert.ok(pages.length>=3&&pages.length<=10,'Unexpected page count '+pages.length);
   assert.doesNotMatch(text,/IMIS-Lab|IMIS.lab|Clapeyron/i);
   assert.match(text,/enriquegm@ugr\.es/);
   assert.match(text,lang==='es'?/conservación de la energía/:/conservation of energy/);
   assert.doesNotMatch(text,/Registro gráfico de la práctica|Graphical record of the exercise|Capturas directas|Direct captures/);
   assert.match(text,lang==='es'?/Tracción \(\+\)/:/Tension \(\+\)/);
   assert.match(text,lang==='es'?/Configuración deformada del estado real/:/Deformed shape under actual loads/);
   assert.match(text,/U10/);assert.match(text,/B41/);
   assert.equal(HOMEWORK.length,4);assert.equal(HOMEWORK_EN.length,4);
   assert.match(text,lang==='es'?/Proyecto de Innovación Docente/:/Teaching Innovation Project/);
   assert.match(text,/PID 26-152/);
   assert.match(text,/XR-EDU/);
   assert.match(text,lang==='es'?/patrimonio construido/:/built heritage/);
   assert.match(text,lang==='es'?/Enunciado/:/Problem statement/);
   assert.match(text,lang==='es'?/Se pide/:/Required/);
   assert.match(text,/Nᵢ\(P\) = aᵢ \+ bᵢ · P/);
   assert.match(text,/N\(P₀\) \(kN\)/);
   assert.match(text,lang==='es'?/Estado virtual del PTV/:/PVW virtual load case/);
   assert.match(text,lang==='es'?/Estado paramétrico de Castigliano/:/Castigliano parametric load case/);
   assert.match(text,/u_z\(L05\) =/);
   assert.match(text,/uₓ\(U03\) =/);
   assert.doesNotMatch(text,/ux \(mm\).*uz \(mm\)/i);
   assert.ok(drawn.every(({y})=>Number.isFinite(y)&&y>=0&&y<1754));
   assert.match(REPORT_FONT,/Arial Narrow/);
  }
 }finally{setLanguage('es',{persist:false});globalThis.document=realDocument;globalThis.Image=realImage;}
});

test('validated stages no longer retain menu images or oblique XR readbacks',()=>{
 const record=newPracticeRecord(['Ana Pérez'],'ana@gmail.com',true,'B');
 const queue=[],menu={practiceRecord:record,app:{},energyGuide:{objective:{method:'PTV'},canDeform:false},repaint(){},canvas:{toDataURL:()=> 'data:image/jpeg;base64,/9j/2Q=='},queueStudentView:item=>queue.push(item)};
 capturePracticeEvidence(menu,'I · realAxials');
 capturePracticeEvidence(menu,'I · PTV · realAxials');
 assert.equal(record.evidence.length,1);
 assert.equal(record.evidence[0].stage,'realAxials');
 assert.equal(record.evidence[0].panel,undefined);
 assert.equal(queue.length,0);
 menu.energyGuide.canDeform=true;capturePracticeEvidence(menu,'I · displacement');
 assert.equal(record.evidence.length,2);
 assert.equal(record.deformedViews.I,record.evidence[1]);
});

test('report panels are repainted at double resolution and live contexts are restored',()=>{
 const oldDocument=globalThis.document,liveCtx={},livePractice={},hits=[{id:'one'}],practiceHits=[{id:'two'}],scales=[];
 globalThis.document={createElement(){const target={width:0,height:0,getContext(){return {scale(x,y){scales.push([x,y]);}}},toDataURL(){return this.width+'x'+this.height;}};return target;}};
 const menu={ctx:liveCtx,practiceCtx:livePractice,canvas:{width:768,height:1100},practiceCanvas:{width:768,height:1100},practicePanel:{visible:true},hits,practiceHits,dirty:true,repaint(){assert.notEqual(this.ctx,liveCtx);this.hits=[];this.practiceHits=[];this.dirty=false;}};
 try{assert.deepEqual(captureReportPanels(menu),{panel:'1536x2200',controls:'1536x2200'});assert.deepEqual(scales,[[2,2],[2,2]]);assert.equal(menu.ctx,liveCtx);assert.equal(menu.practiceCtx,livePractice);assert.equal(menu.hits,hits);assert.equal(menu.practiceHits,practiceHits);assert.equal(menu.dirty,true);}
 finally{globalThis.document=oldDocument;}
});
