import test from 'node:test';
import assert from 'node:assert/strict';
import {TeacherMode} from '../src/teacher-mode.mjs';
test('teacher mode is locked by default and requires the exact classroom password',()=>{
 const changes=[],mode=new TeacherMode(v=>changes.push(v));
 assert.equal(mode.enabled,false);
 assert.equal(mode.unlock('wrong'),false);
 assert.equal(mode.enabled,false);
 assert.equal(mode.unlock('profe12345'),true);
 assert.equal(mode.enabled,true);
 mode.lock();assert.equal(mode.enabled,false);
 assert.deepEqual(changes,[true,false]);
 assert.equal(new TeacherMode().enabled,false);
});
