import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPORT_FONT,buildPracticePDF} from '../src/academic-practice-report.js';
import {FootbridgePractice} from '../src/footbridge-energetics.mjs';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {recordPart1} from '../src/energetics-report.js';
import {setLanguage} from '../src/i18n.mjs';

test('academic report flows on A4, contains both statements and only requested displacements',async()=>{
 const realDocument=globalThis.document,realImage=globalThis.Image;
 const drawn=[],pages=[];
 globalThis.Image=class{width=1000;height=460;set src(v){queueMicrotask(()=>this.onload?.());}};
 globalThis.document={documentElement:{},createElement(){
  const target={width:0,height:0};
  const c={font:'26px Arial',fillText(v,x,y){drawn.push({v:String(v),y,x});},measureText(v){return {width:String(v).length*(parseInt(this.font.match(/\d+px/)?.[0]??'26')*.45)};}};
  for(const k of ['fillRect','drawImage','save','restore','beginPath','moveTo','lineTo','stroke','fill','arc','closePath'])c[k]=()=>{};
  target.getContext=()=>c;target.toDataURL=(type)=>{if(target.width===1240&&target.height===1754)pages.push(drawn.length);return 'data:image/jpeg;base64,/9j/2Q==';};return target;
 }};
 try{
  const g=new EnergeticsGuided(),record={group:'B',names:['Ana Pérez'],email:'ana@gmail.com',started:'2026-12-03',part1:{},deformedViews:{I:{model:'data:image/jpeg;base64,/9j/2Q==',amplification:3},II:{model:'data:image/jpeg;base64,/9j/2Q==',amplification:5}}};
  for(let j=0;j<20&&g.stage!=='complete';j++){if(g.review)g.next();else g.completeCurrentStage();recordPart1(record,g);}
  const large=new FootbridgePractice();while(!large.done)assert.ok(large.teacherPass());
  for(const lang of ['es','en']){
   drawn.length=0;pages.length=0;setLanguage(lang,{persist:false});
   const pdf=await buildPracticePDF(record,large,{logoURL:'logo.jpg'});
   const text=drawn.map(t=>t.v).join(' ');
   assert.ok(pdf.size>500);assert.ok(pages.length>=3&&pages.length<=7,'Unexpected page count '+pages.length);
   assert.doesNotMatch(text,/IMIS-Lab|IMIS.lab/i);
   assert.match(text,lang==='es'?/Proyecto de Innovación Docente/:/Teaching Innovation Project/);
   assert.match(text,lang==='es'?/Enunciado/:/Problem statement/);
   assert.match(text,lang==='es'?/Se pide/:/Required/);
   assert.match(text,/u_z\(L05\) =/);
   assert.match(text,/uₓ\(U03\) =/);
   assert.doesNotMatch(text,/ux \(mm\).*uz \(mm\)/i);
   assert.ok(drawn.every(({y})=>Number.isFinite(y)&&y>=0&&y<1754));
   assert.match(REPORT_FONT,/Arial Narrow/);
  }
 }finally{setLanguage('es',{persist:false});globalThis.document=realDocument;globalThis.Image=realImage;}
});
