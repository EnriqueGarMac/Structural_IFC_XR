import test from 'node:test';
import assert from 'node:assert/strict';
import {fitMailPDF,MAIL_TARGET_BYTES,MAIL_MAX_BYTES,MAIL_PDF_PROFILES,registeredMail,mailAlreadySent,markMailSent,tablesGate} from '../src/practice-mail-flow.mjs';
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
