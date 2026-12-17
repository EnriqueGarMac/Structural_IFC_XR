import test from 'node:test';
import assert from 'node:assert/strict';
import {energyFeedbackPresentation} from '../src/energetics-guided.mjs';
import {practiceBrowserRows,practiceBrowserColumns,guidedDesktopNodeQuery} from '../src/practice-browser-ui.js';

test('browser practice keeps shared text and answer controls on the same row',()=>{
 const rows=practiceBrowserRows([
  {kind:'button',id:'guide-field:1',x:365,y:655,w:365,h:45,enabled:true},
  {kind:'text',text:'1 · A–B',x:55,y:677,size:21},
  {kind:'text',text:'2 · B–C',x:55,y:728,size:21},
  {kind:'button',id:'guide-field:2',x:365,y:706,w:365,h:45,enabled:true},
  {kind:'button',id:'guide-verify',x:38,y:983,w:692,h:66,enabled:true}
 ]);
 assert.equal(rows.length,3);
 assert.deepEqual(rows[0].map(x=>x.text??x.id),['1 · A–B','guide-field:1']);
 assert.deepEqual(rows[1].map(x=>x.text??x.id),['2 · B–C','guide-field:2']);
 assert.equal(rows[2][0].id,'guide-verify');
});
test('browser rows preserve all columns and disabled controls',()=>{
 const rows=practiceBrowserRows([
  {kind:'text',text:'Barra',x:55,y:663},
  {kind:'text',text:'a (kN)',x:340,y:663},
  {kind:'text',text:'b (—)',x:607,y:663},
  {kind:'button',id:'guide-P:x:1',x:38,y:731,w:335,h:58,enabled:false},
  {kind:'button',id:'guide-P:x:-1',x:395,y:731,w:335,h:58,enabled:false}
 ]);
 assert.deepEqual(rows.map(row=>row.length),[3,2]);
 assert.equal(rows[1][0].enabled,false);
});

test('practice heading and teacher button get readable widths, including on mobile',()=>{
 const rows=practiceBrowserRows([
  {kind:'text',text:'PARTE I · RESOLUCIÓN MANUAL',x:38,y:213,size:24},
  {kind:'button',id:'teacher-toggle',label:'MODO PROFESOR',x:502,y:190,w:228,h:42,enabled:true}
 ]);
 assert.equal(rows.length,1);
 assert.equal(practiceBrowserColumns(rows[0]),'minmax(0, 2fr) minmax(0, 1fr)');
});
test('answer labels, buttons, tables and single-row text use consistent grid fractions',()=>{
 const label={kind:'text',text:'1 · A–B',size:21};
 const button={kind:'button',w:692};
 assert.equal(practiceBrowserColumns([label,button]),'minmax(0, 1fr) minmax(0, 1fr)');
 assert.equal(practiceBrowserColumns([label,label,label]),'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)');
 assert.equal(practiceBrowserColumns([button]),'minmax(0, 1fr)');
});

test('automatic solver feedback is informational while student answers retain congratulations',()=>{
 const automatic=energyFeedbackPresentation({ok:true,kind:'automatic'});
 assert.equal(automatic.tone,'info');
 assert.match(automatic.heading,/CÁLCULO AUTOMÁTICO/);
 assert.doesNotMatch(automatic.prefix,/Enhorabuena/i);
 assert.match(energyFeedbackPresentation({ok:false,kind:'automatic'}).heading,/CARGA AUXILIAR/);
 assert.match(energyFeedbackPresentation({ok:true}).heading,/ENHORABUENA/);
});


test('completed Part II deformation retains practice-specific desktop inspection rules',()=>{
 let enabled=false;
 const app={isXR:false,showResultInspection:false,trussExperience:{active:true,previewOnly:false,energeticsVisual:{guided:true}},
  xrControls:{page:'ptv',guidedNodeInspectionActive:()=>enabled}};
 assert.ok(guidedDesktopNodeQuery(app,'deformation')); // even if toggle is off, never fall back to generic inspection
 enabled=true;assert.ok(guidedDesktopNodeQuery(app,'deformation'));
 enabled=false;assert.equal(guidedDesktopNodeQuery(app,'forces'),false);
 app.trussExperience.previewOnly=true;assert.ok(guidedDesktopNodeQuery(app,'forces')); // pre-validation privacy
 app.isXR=true;assert.equal(guidedDesktopNodeQuery(app,'deformation'),false);
});
