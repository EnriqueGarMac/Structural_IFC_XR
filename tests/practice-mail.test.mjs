import test from 'node:test';
import assert from 'node:assert/strict';
import {smallPracticeCSV,smallTablesReady,sendPracticeAttachments,sendPracticeTestMail} from '../src/practice-mail.mjs';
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

test('small table checks every coefficient and omits unavailable Castigliano columns for PTV',()=>{
 const ids=ENERGETICS_SMALL.bars.map(b=>b.id),record={part1:{realAxials:Object.fromEntries(ids.map(i=>[i,0])),virtualAxials:Object.fromEntries(ids.map(i=>[i,0]))}};
 assert.ok(smallTablesReady(ENERGETICS_SMALL,record,{ptvOnly:true}));
 assert.equal(smallTablesReady(ENERGETICS_SMALL,record),false);
 assert.ok(smallPracticeCSV(ENERGETICS_SMALL,record,{ptvOnly:true}).split('\r\n').every(l=>l.split(';').length===9&&l.split(';').every(Boolean)));
});

test('test email attachment matches the deployed CSV header',async()=>{
 const fetcher=async(url,options)=>{
  const body=JSON.parse(options.body);
  const csv=Buffer.from(body.axials,'base64').toString('utf8').replace(/^\ufeff/,'');
  assert.ok(csv.startsWith('Barra;L [m];A [m2];E [kN/m2];N real [kN];N virtual [kN];dN/dP [-]\r\n'));
  assert.ok(csv.includes('PRUEBA - NO SON RESULTADOS'));
  assert.ok(Buffer.byteLength(csv)<200);
  assert.equal(csv.trim().split('\r\n')[1].split(';').length,7);
  return {ok:true,json:async()=>({ok:true})};
 };
 assert.equal(await sendPracticeTestMail({email:'test@gmail.com',code:'test',fetcher}),true);
});
