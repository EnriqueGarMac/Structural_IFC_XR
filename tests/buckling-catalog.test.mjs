import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeBucklingCatalog,bucklingModels,fetchBucklingCatalog} from '../src/buckling-catalog.mjs';
import {StructuralXRControls} from '../src/xr-controls.js';

const published=JSON.parse(readFileSync(new URL('../public/pandeo/catalog.json',import.meta.url),'utf8'));

test('every model in the published catalogue has its JSON in public/pandeo',()=>{
  const models=bucklingModels(normalizeBucklingCatalog(published));
  assert.ok(models.length>=3);
  for(const m of models){
    const data=JSON.parse(readFileSync(new URL(`../public/pandeo/${m.id}.json`,import.meta.url),'utf8'));
    assert.ok(data.bucklingModes?.length,m.id+' has buckling modes');
    assert.ok(m.title&&m.summary,m.id+' has title and summary');
  }
});

test('catalogue normalisation drops malformed models and empty groups',()=>{
  const c=normalizeBucklingCatalog({groups:[
    {id:'A',title:'Piezas',models:[{id:'A1',title:'A1 · Euler'},{id:'../x'},{title:'sin id'}]},
    {id:'B',title:'Vacío',models:[]},{models:'no'}]});
  assert.deepEqual(c.groups.map(g=>g.id),['A']);
  assert.deepEqual(bucklingModels(c).map(m=>[m.id,m.short]),[['A1','A1 · EULER']]);
  assert.equal(normalizeBucklingCatalog(null).groups.length,0);
});

test('a missing catalogue (dev server fallback page) is reported',async()=>{
  const html=async()=>({ok:true,headers:{get:()=>'text/html'},json:async()=>({})});
  await assert.rejects(fetchBucklingCatalog(html),/catálogo/);
});

test('Quest menu: Recursos docentes -> 04 · Pandeo -> model -> teaching page',async()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  const opened=[];
  menu.app={openBucklingModel:async id=>{opened.push(id);menu.app.bucklingModelId=id;return true;}};
  menu.page='teaching';
  menu.command('buckling-menu');assert.equal(menu.page,'buckling-pick');
  menu.command('back');assert.equal(menu.page,'teaching');
  menu.command('buckling-menu');
  await menu.openBucklingModel('A1');
  assert.deepEqual(opened,['A1']);
  assert.equal(menu.page,'buckling');assert.equal(menu.selected,'A1');
  menu.command('buckling-menu');assert.equal(menu.page,'buckling-pick');
});

test('Quest menu stays on the picker when a model cannot be opened',async()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  menu.app={openBucklingModel:async()=>false};menu.page='buckling-pick';
  await menu.openBucklingModel('ZZ');
  assert.equal(menu.page,'buckling-pick');assert.match(menu.notice,/ZZ/);
});
