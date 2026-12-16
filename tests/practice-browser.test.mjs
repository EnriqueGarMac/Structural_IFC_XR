import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceBrowserRows} from '../src/practice-browser-ui.js';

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
