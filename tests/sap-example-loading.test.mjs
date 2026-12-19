import test from 'node:test';
import assert from 'node:assert/strict';
import {preferLightSapExample,fetchSapExample} from '../src/sap-example-loading.mjs';

test('iPhone and iPad desktop-site mode use the lightweight calculation model; Quest and desktop preserve BIM',()=>{
 assert.ok(preferLightSapExample({userAgent:'Mozilla iPhone Safari'}));
 assert.ok(preferLightSapExample({platform:'MacIntel',maxTouchPoints:5}));
 assert.ok(preferLightSapExample({userAgent:'Android Mobile'}));
 assert.equal(preferLightSapExample({userAgent:'Android OculusBrowser'}),false);
 assert.equal(preferLightSapExample({platform:'MacIntel',maxTouchPoints:0}),false);
});
const raw={frames:[{id:'1'}],cases:[{name:'PP'}]};
const json=()=>({ok:true,headers:new Map([['content-type','application/octet-stream']]),text:async()=>JSON.stringify(raw)});
test('mobile loads only the SAP results and retains the IFC download link',async()=>{
 const paths=[];
 const asset=await fetchSapExample('bernabeu',{light:true,fetcher:async path=>{paths.push(path);return json();},
  readContext:()=>assert.fail('IFC import should not run on mobile')});
 assert.deepEqual(paths,['ejemplos/bernabeu.json']);
 assert.deepEqual(asset.raw,raw);assert.equal(asset.context,null);assert.equal(asset.ifcUrl,'ejemplos/bernabeu.ifc');
});
test('failed IFC fetch or parser does not prevent SAP results from loading',async()=>{
 for(const failure of ['fetch','parser']){
  const asset=await fetchSapExample('bernabeu',{fetcher:async path=>{
   if(path.endsWith('.json'))return json();
   if(failure==='fetch')throw Error('network');
   return {ok:true,headers:new Map(),blob:async()=>new Blob(['IFC'])};
  },readContext:async()=>{throw Error('WASM');}});
  assert.equal(asset.context,null);assert.ok(asset.contextError);assert.deepEqual(asset.raw,raw);
 }
});
test('valid desktop IFC context is preserved; JSON errors remain actionable',async()=>{
 const asset=await fetchSapExample('bernabeu',{fetcher:async path=>path.endsWith('.json')?json():
  {ok:true,headers:new Map(),blob:async()=>new Blob(['IFC'])},readContext:async()=>({items:[1]})});
 assert.deepEqual(asset.context.result,{items:[1]});
 await assert.rejects(fetchSapExample('bernabeu',{fetcher:async()=>({ok:false,status:404})}),/Resultados SAP2000: HTTP 404/);
});
