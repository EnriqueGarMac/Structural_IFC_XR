import test from 'node:test';
import assert from 'node:assert/strict';
import {smallPracticeCSV,sendPracticeAttachments} from '../src/practice-mail.mjs';
import {ENERGETICS_SMALL} from '../src/energetics-practice.mjs';
test('small CSV exposes validated inputs only',()=>{
 const csv=smallPracticeCSV(ENERGETICS_SMALL,{part1:{realAxials:{'1':-2.5},displacements:{x:123456}}});
 assert.match(csv,/Barra;Nudo_i;Nudo_j;/);assert.match(csv,/1;A;B;4;0,001;210000000;-2,5/);assert.ok(!csv.includes('123456'));assert.equal(csv.split('\r\n').length,7);
});
test('direct mail sends binary files and checks server acceptance',async()=>{
 let payload;
 const ok=await sendPracticeAttachments({email:'student@example.com',code:'123',files:{axials:new Blob(['abc'])},fetcher:async(url,o)=>{payload=JSON.parse(o.body);return {ok:true,json:async()=>({ok:true})}}});
 assert.equal(ok,true);assert.equal(payload.axials,'YWJj');assert.equal(payload.code,'123');
 await assert.rejects(sendPracticeAttachments({email:'',code:'123',files:{axials:new Blob(['abc'])}}),/correo/);
 await assert.rejects(sendPracticeAttachments({email:'student@example.com',code:'123',files:{axials:new Blob(['abc'])},fetcher:async()=>({ok:false,status:401,json:async()=>({error:'Código incorrecto'})})}),/Código incorrecto/);
});
