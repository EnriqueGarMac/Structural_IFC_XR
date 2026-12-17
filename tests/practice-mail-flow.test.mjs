import test from 'node:test';
import assert from 'node:assert/strict';
import {FootbridgePractice} from '../src/footbridge-energetics.mjs';
import {fitMailPDF,MAIL_TARGET_BYTES,MAIL_MAX_BYTES,MAIL_PDF_PROFILES,registeredMail,mailAlreadySent,markMailSent,tablesGate,practiceDownloadAccess,practiceReportControls} from '../src/practice-mail-flow.mjs';
test('mail PDF uses progressive compression and accounts for CSV attachments',async()=>{
 const profiles=[];
 const pdf=await fitMailPDF(async options=>{profiles.push(options);return {size:profiles.length===1?3000000:2500000};},150000);
 assert.equal(pdf.size,2500000);
 assert.equal(profiles.length,2);
 assert.ok(profiles[1].scale<profiles[0].scale);
 assert.ok(profiles[1].quality<profiles[0].quality);
 assert.ok(pdf.size+150000<=MAIL_TARGET_BYTES);
});
test('oversize PDFs are rejected after all profiles, not sent',async()=>{
 let count=0;
 await assert.rejects(fitMailPDF(async()=>{count++;return {size:MAIL_MAX_BYTES+1}}),/límite/);
 assert.equal(count,MAIL_PDF_PROFILES.length);
});
test('first mail gates the Excel transition only for registered groups with completed states',()=>{
 const record={email:'group@example.com'},large={stage:'parameterReview',tablesReady:true};
 assert.equal(registeredMail(record),true);
 assert.equal(tablesGate(record,large),true);
 assert.equal(tablesGate(record,{...large,tablesReady:false}),false);
 assert.equal(tablesGate({email:'prueba@example.invalid'},large),false);
 assert.equal(tablesGate(record,{...large,stage:'answerZ'}),false);
 markMailSent(record,'tables');
 assert.equal(mailAlreadySent(record,'tables'),true);
 assert.equal(tablesGate(record,large),false);
 assert.equal(mailAlreadySent(record,'report'),false);
 markMailSent(record,'report');
 assert.equal(mailAlreadySent(record,'report'),true);
});

test('downloads are released at the pedagogical milestones, independent of email',()=>{
 const record={names:['Ana Pérez'],group:'A',email:''};
 for(const stage of ['real','realReview','virtual','virtualReview','parameter'])
  assert.deepEqual(practiceDownloadAccess(record,{stage,tablesReady:true}),{tables:false,final:false});
 for(const stage of ['parameterReview','answerZ','answerX']){
  assert.deepEqual(practiceDownloadAccess(record,{stage,tablesReady:true}),{tables:true,final:false});
  assert.deepEqual(practiceDownloadAccess(record,{stage,tablesReady:false}),{tables:false,final:false});
 }
 assert.deepEqual(practiceDownloadAccess(record,{stage:'complete',done:true,tablesReady:true}),{tables:true,final:true});
 assert.deepEqual(practiceDownloadAccess(null,{stage:'complete',done:true,tablesReady:true}),{tables:false,final:false});
});

test('local group exports follow actual calculation and rollback stages',()=>{
 const record={names:['Ana Pérez'],group:'B',email:''},p=new FootbridgePractice();
 assert.equal(practiceDownloadAccess(record,p).tables,false);
 for(let i=0;i<5;i++)assert.equal(p.teacherPass(),true);
 assert.equal(p.stage,'parameterReview');
 assert.deepEqual(practiceDownloadAccess(record,p),{tables:true,final:false});
 assert.ok(p.csv().length>0);assert.equal(p.nodalCSV(),'');assert.equal(p.axialCSV(),'');
 assert.equal(p.teacherPass(),true);assert.equal(p.teacherPass(),true);
 assert.deepEqual(practiceDownloadAccess(record,p),{tables:true,final:false});
 assert.equal(p.teacherPass(),true);
 assert.deepEqual(practiceDownloadAccess(record,p),{tables:true,final:true});
 assert.ok(p.nodalCSV().length>0);
 assert.equal(p.previous(),true);
 assert.deepEqual(practiceDownloadAccess(record,p),{tables:true,final:false});
 assert.equal(p.previous(),true);assert.equal(p.previous(),true);
 assert.deepEqual(practiceDownloadAccess(record,p),{tables:false,final:false});
});

test('intermediate export never exposes PDF, solved nodal values, share or teacher-test options',()=>{
 const large={stage:'answerZ',tablesReady:true};
 const mail=practiceReportControls({email:'a@gmail.com'},large,{teacher:true});
 assert.deepEqual(mail,{csv:true,pdf:false,nodes:false,share:false,mailTables:true,mailReport:false,mailTest:false,directCSV:false});
 assert.deepEqual(practiceReportControls({email:''},large,{teacher:true}),{...mail,mailTables:false,directCSV:true});
 assert.equal(practiceReportControls({email:'a@gmail.com',mailSent:{tables:true}},large).mailTables,false);
 const final=practiceReportControls({email:'a@gmail.com'},{stage:'complete',done:true,tablesReady:true},{teacher:true});
 assert.deepEqual(final,{csv:true,pdf:true,nodes:true,share:true,mailTables:false,mailReport:true,mailTest:true,directCSV:false});
});
