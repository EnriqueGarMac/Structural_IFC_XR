import test from 'node:test';
import assert from 'node:assert/strict';
import {loadChoices,loadChoice,loadSelectionLabel} from '../src/load-selection.mjs';
import {industrialTeaching} from '../src/industrial-teaching-model.mjs';
test('teaching loads and calculated responses share one choice per action',()=>{
  const results=industrialTeaching.results;
  const list=loadChoices(results);
  assert.equal(loadSelectionLabel(results),'Patrón de cargas');
  assert.deepEqual(list.map(x=>x.value),['','DEAD','WIND_X']);
  assert.equal(loadChoice(results,'DEAD').caseName,'DEAD');
  assert.equal(loadChoice(results,'DEAD').pattern,'DEAD');
  assert.equal(loadChoice(results,'').pattern,null);
});
test('unverified SAP pattern-case mappings are not invented',()=>{
  const results={cases:[{name:'DEAD'},{name:'ULS'}],loads:[{pattern:'DEAD'}],pointLoads:[{pattern:'WIND'}]};
  const list=loadChoices(results);
  assert.equal(loadChoice(results,'DEAD').pattern,null);
  assert.equal(loadChoice(results,'ULS').pattern,null);
  const pattern=list.find(x=>x.pattern==='DEAD');
  assert.equal(pattern.caseName,'');
  assert.equal(loadChoice(results,pattern.value,'forces').value,'');
  assert.equal(loadChoices(results,'forces').length,3);
  assert.ok(list.some(x=>x.pattern==='WIND'));
});
