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

test('an IFC element named like a frame follows that frame, not the nearest one',async()=>{
  const {makeBeamFieldSampler}=await import('../src/beam-field.mjs');
  const results={nodes:[{id:'a',x:0,y:0,z:0},{id:'b',x:10,y:0,z:0},{id:'c',x:10,y:1,z:0}],
    frames:[{id:'F1',i:'a',j:'b'},{id:'F2',i:'b',j:'c'}],
    cases:[{name:'PP',displacements:[]}],
    frameCurves:{PP:{F1:[[0,0,0],[0,0,-1],[0,0,0]],F2:[[0,0,0],[0,0,-5]]}}};
  const sample=makeBeamFieldSampler(results,{caseName:'PP'});
  // Mid-span of F1, but closer to F2: the search picks F2, the name keeps F1.
  assert.deepEqual(sample(5,0,0,'F1').slice(0,3),[0,0,-1]);
  assert.equal(sample(9.9,.9,0)[2],-4.5);
  assert.ok(Math.abs(sample(9.9,.9,0,'F1')[2]+0.02)<1e-9);
});
