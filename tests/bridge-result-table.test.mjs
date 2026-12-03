import test from 'node:test';
import assert from 'node:assert/strict';
import {bridgeResultRows,bridgeResultPage} from '../src/bridge-result-table.mjs';
import {bridgeSampleMembers,calculateBridgeIncrementally} from '../src/bridge-competition-solver.mjs';
test('reference design passes default challenge and every member is included across pages',()=>{
 const r=calculateBridgeIncrementally({span_m:1.2,load_kN:3,members:bridgeSampleMembers()});
 assert.equal(r.status,'stable');
 const rows=bridgeResultRows(r);
 assert.equal(rows.length,r.members.length);
 assert.equal(rows[0].axial,r.members[0].axial_kN);
 assert.equal(rows[0].utilization,r.members[0].utilization*100);
 const pages=bridgeResultPage(r,'members',0).pages;
 assert.deepEqual(Array.from({length:pages},(_,i)=>bridgeResultPage(r,'members',i).rows).flat(),rows);
 assert.equal(bridgeResultRows({...r,status:'failure'}).length,0);
 assert.equal(bridgeResultRows(r,'reactions').length,r.reactions.length);
 assert.equal(bridgeResultRows(r,'displacements').length,r.displacements.length);
});
