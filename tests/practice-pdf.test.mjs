import test from 'node:test';
import assert from 'node:assert/strict';
import {jpegPagesToPDF} from '../src/practice-pdf.mjs';
test('PDF page tree and cross-reference offsets are correct',async()=>{
 const p=jpegPagesToPDF([new Uint8Array([255,216,255,217]),new Uint8Array([255,216,255,217])]);
 const s=new TextDecoder('latin1').decode(await p.arrayBuffer());
 assert.match(s,/%PDF-1.4/);assert.match(s,/\/Count 2/);
 const x=Number(s.match(/startxref\n(\d+)/)[1]);assert.equal(s.slice(x,x+4),'xref');
 const offsets=s.slice(x).split('\n').slice(3,11);offsets.forEach((row,i)=>assert.ok(s.slice(Number(row.slice(0,10))).startsWith((i+1)+' 0 obj')));
});
