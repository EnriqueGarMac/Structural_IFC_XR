import test from 'node:test';
import assert from 'node:assert/strict';
import {relayRoomURL,joinMessage,connectRelay} from '../src/vr-relay.mjs';
const room='SV-0123456789ABCDEF',token='A'.repeat(32),key='B'.repeat(32);
test('Cloudflare relay room URL and credentials are role-specific',()=>{
 assert.equal(relayRoomURL(room),'wss://strucverse-relay.imis-laboratory.workers.dev/room/'+room);
 assert.throws(()=>relayRoomURL('../x'));
 assert.deepEqual(joinMessage('host',token,key),{type:'join',role:'host',token,key});
 assert.deepEqual(joinMessage('presenter',token,key),{type:'join',role:'presenter',key});
 assert.deepEqual(joinMessage('viewer',token,key),{type:'join',role:'viewer'});
});
test('transport waits for server acknowledgement, handles status and closes explicitly',()=>{
 let socket;
 class FakeSocket {
   constructor(url){socket=this;this.url=url;this.readyState=0;this.sent=[];}
   send(raw){this.sent.push(JSON.parse(raw));}
   close(){this.readyState=3;this.onclose?.();}
   receive(data){this.onmessage({data:JSON.stringify(data)});}
 }
 const phases=[],messages=[];
 const conn=connectRelay({room,role:'host',token,key,Socket:FakeSocket,onStatus:p=>phases.push(p),onMessage:m=>messages.push(m)});
 try{
   assert.equal(conn.ready,false);
   socket.readyState=1;socket.onopen();
   assert.deepEqual(socket.sent,[joinMessage('host',token,key)]);
   assert.equal(conn.send({type:'ping'}),false);
   socket.receive({type:'joined',role:'host'});
   assert.equal(conn.ready,true);
   socket.receive({type:'status',viewers:2,presenter:true});
   assert.equal(messages.at(-1).viewers,2);
   conn.close(true);assert.deepEqual(socket.sent.at(-1),{type:'close'});
   assert.deepEqual(phases,['connecting','connected']);
 }finally{conn.close();}
});
test('invalid room is reported as terminal, rather than an endless retry',()=>{
 let socket;
 class FakeSocket{constructor(){socket=this;this.readyState=1;}send(){}close(){this.onclose?.();}}
 const phases=[];
 const conn=connectRelay({room,role:'viewer',Socket:FakeSocket,onStatus:(p,d)=>phases.push([p,d])});
 try{socket.onmessage({data:JSON.stringify({type:'error',code:'room-not-found',message:'La sala todavía no existe'})});
 assert.equal(conn.ready,false);assert.deepEqual(phases.at(-1),['failed','La sala todavía no existe']);}finally{conn.close();}
});
