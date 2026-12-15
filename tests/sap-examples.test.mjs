import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeResults,typicalFrameLength} from '../src/results.mjs';

// Teaching examples computed in SAP2000 (public/ejemplos/, see main.js SAP_EXAMPLES).
test('the Bernabéu roof example loads as a frame model with its three static cases',()=>{
  const raw=JSON.parse(readFileSync(new URL('../public/ejemplos/bernabeu.json',import.meta.url),'utf8'));
  const data=normalizeResults(raw);
  assert.equal(data.nodes.length,1462);
  assert.equal(data.frames.length,3136);
  assert.deepEqual(data.cases.map(c=>c.name),['PP','DEMO_Q','DEMO_CARRIL']);
  // Largest displacement under self-weight, as in the SAP2000 validation (620 mm).
  const pp=data.cases.find(c=>c.name==='PP');
  const umax=Math.max(...pp.displacements.map(d=>Math.hypot(d.ux,d.uy,d.uz)));
  assert.ok(Math.abs(umax-0.620)<0.002,'max |u| = '+umax);
});

test('typical bar length is the median frame length (glyph sizing of dense lattices)',()=>{
  const results={nodes:[{id:'a',x:0,y:0,z:0},{id:'b',x:3,y:0,z:0},{id:'c',x:3,y:4,z:0},{id:'d',x:3,y:4,z:10}],
    frames:[{i:'a',j:'b'},{i:'b',j:'c'},{i:'c',j:'d'}]};
  assert.equal(typicalFrameLength(results),4);
  assert.equal(typicalFrameLength({nodes:[],frames:[]}),Infinity);
});

test('the Bernabéu IFC names every analysed bar like the SAP2000 frame (structure vs context)',()=>{
  const raw=JSON.parse(readFileSync(new URL('../public/ejemplos/bernabeu.json',import.meta.url),'utf8'));
  const ifc=readFileSync(new URL('../public/ejemplos/bernabeu.ifc',import.meta.url),'latin1');
  const names=new Set([...ifc.matchAll(/=IFC(?:BEAM|MEMBER|COLUMN)\('[^']*',#\d+,'([^']*)'/g)].map(m=>m[1]));
  const frames=raw.frames.map(f=>String(f.id));
  assert.equal(frames.filter(id=>names.has(id)).length,frames.length);
});
