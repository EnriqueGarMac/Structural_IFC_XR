import test from 'node:test';
import assert from 'node:assert/strict';
import {FootbridgePractice} from '../src/footbridge-energetics.mjs';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {newPracticeRecord,recordPart1,sendEnergeticsMail,needsPartIITables} from '../src/energetics-report.js';

function setup(){
 const record=newPracticeRecord(['Test Student'],'test@example.com',false,'A'),g=new EnergeticsGuided(),p=new FootbridgePractice();
 for(let i=0;i<20&&g.stage!=='complete';i++){if(g.review)g.next();else g.completeCurrentStage();recordPart1(record,g);}
 return {record,p};
}
test('first mail is locked until all three states; sends 41 rows with no displacement or PDF',async()=>{
 const {record,p}=setup(),sent=[];
 const send=async args=>{sent.push(args);return true;};
 assert.equal(needsPartIITables(record,p),true);
 await assert.rejects(sendEnergeticsMail(record,p,{kind:'tables',code:'test',send}),/tres estados/);
 while(!p.tablesReady)assert.ok(p.teacherPass());
 assert.equal(p.stage,'parameterReview');
 assert.equal(p.tablesSent,false);
 await assert.rejects(sendEnergeticsMail(record,p,{kind:'tables',code:'test',send:async()=>{throw Error('offline');}}),/offline/);
 assert.equal(p.tablesSent,false);
 await sendEnergeticsMail(record,p,{kind:'tables',code:'test',send});
 assert.equal(p.tablesSent,true);assert.equal(needsPartIITables(record,p),false);
 assert.deepEqual(Object.keys(sent[0].files),['axials']);
 const csv=await sent[0].files.axials.text();
 assert.equal(csv.split('\r\n').length,42);
 assert.match(csv,/N_kN;n_kN;a_kN;b;sentido_virtual;sentido_P;P0_kN/);
 assert.doesNotMatch(csv,/Ux_mm|Uz_mm|desplazamiento/i);
 await assert.rejects(sendEnergeticsMail(record,p,{kind:'report',code:'test',send}),/Completa las dos partes/);
 assert.equal(sent.length,1);
});
test('second mail requires both validated displacements and accepted first mail, includes PDF plus final tables',async()=>{
 const {record,p}=setup(),sent=[];
 const send=async args=>{sent.push(args);return true;};
 const buildPDF=async()=>new Blob(['%PDF-1.4'],{type:'application/pdf'});
 while(!p.done)assert.ok(p.teacherPass());
 await assert.rejects(sendEnergeticsMail(record,p,{kind:'report',code:'test',send,buildPDF}),/correo 1/);
 await sendEnergeticsMail(record,p,{kind:'tables',code:'test',send});
 await assert.rejects(sendEnergeticsMail(record,p,{kind:'report',code:'test',send:async()=>false,buildPDF}),/confirmó/);
 assert.equal(p.reportSent,false);
 await sendEnergeticsMail(record,p,{kind:'report',code:'test',send,buildPDF});
 assert.equal(p.reportSent,true);assert.equal(sent.length,2);
 assert.deepEqual(Object.keys(sent[1].files).sort(),['axials','nodes','pdf','small']);
 assert.match(await sent[1].files.nodes.text(),/Ux_mm;Uz_mm/);
 assert.equal((await sent[1].files.nodes.text()).split('\r\n').length,23);
 assert.equal(sent[1].files.pdf.type,'application/pdf');
});
test('offline and teacher demo can still exercise the solver without email',()=>{
 const p=new FootbridgePractice();
 assert.equal(needsPartIITables({email:''},p),false);
 assert.equal(needsPartIITables({email:'prueba@example.invalid'},p),false);
 assert.equal(needsPartIITables({email:'teacher@example.com',teacher:true},p),false);
 assert.equal(needsPartIITables({email:'student@gmail.com'},p),true);
});
