import test from 'node:test';
import assert from 'node:assert/strict';
import {analyticalGlyphScale} from '../src/analytical-glyph-scale.mjs';
import {readFileSync} from 'node:fs';
test('slender analytical bars use 0.15 percent of the structural span',()=>{
  const r={nodes:[{x:0,y:0,z:0},{x:20,y:0,z:8}]};
  const g=analyticalGlyphScale(r);
  assert.equal(g.width,.03);
  assert.ok(Math.abs(g.jointRadius-.048)<1e-12);
  assert.ok(g.width<20*.005*.31);
});
test('result inspection is opt-in and both interfaces use the same setting',()=>{
  const src=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  assert.match(src('src/scene.js'),/this\.showResultInspection=false/);
  assert.match(src('src/main.js'),/app\.showResultInspection=!app\.showResultInspection/);
  assert.match(src('src/xr-controls.js'),/id==='result-inspection'/);
  assert.match(src('index.html'),/id="toggle-result-inspection"[^>]+aria-pressed="false"/);
});

test('bar thickness is adjustable without changing nodal radius or structural span',()=>{
  const results={nodes:[{x:0,y:0,z:0},{x:20,y:0,z:8}]};
  const base=analyticalGlyphScale(results);
  assert.equal(analyticalGlyphScale(results,.25).width,base.width*.25);
  assert.equal(analyticalGlyphScale(results,3).width,base.width*3);
  assert.equal(analyticalGlyphScale(results,100).width,base.width*3);
  assert.equal(analyticalGlyphScale(results,2).jointRadius,base.jointRadius);
});
