import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE_LABEL,VIEWER_LABEL,makePresenterKey,roomLinks,parseRoomInvite,canAcceptPresenter} from '../src/vr-room-qr.mjs';
const room='SV-0123456789ABCDEF',key='A'.repeat(32);
test('separate presenter and viewer invitations round-trip without exposing the key to viewers',()=>{
 const links=roomLinks('https://example.com/app/?lang=es#old',room,key);
 assert.deepEqual(parseRoomInvite(new URL(links.presenter).hash),{role:'presenter',room,key});
 assert.deepEqual(parseRoomInvite(new URL(links.viewer).hash),{role:'viewer',room});
 assert.equal(new URL(links.viewer).search,'?lang=es');
 assert.ok(!links.viewer.includes(key));
 assert.throws(()=>roomLinks('https://example.com',room,'wrong'));
});
test('presenter keys are 128 bits and malformed invitations are rejected',()=>{
 assert.equal(makePresenterKey(new Uint8Array(16).fill(255)),'F'.repeat(32));
 assert.throws(()=>makePresenterKey(new Uint8Array(8)));
 assert.equal(parseRoomInvite('#presenter='+room),null);
 assert.equal(parseRoomInvite('#presenter='+room+'&key=wrong'),null);
 assert.equal(parseRoomInvite('#spectator=bad'),null);
});
test('only one presenter with the private capability is admitted',()=>{
 const presenter={label:SOURCE_LABEL,metadata:{key}};
 assert.equal(canAcceptPresenter(presenter,key,null),true);
 assert.equal(canAcceptPresenter(presenter,key,{}),false);
 assert.equal(canAcceptPresenter({label:VIEWER_LABEL,metadata:{key}},key,null),false);
 assert.equal(canAcceptPresenter({label:SOURCE_LABEL,metadata:{key:'B'.repeat(32)}},key,null),false);
});
