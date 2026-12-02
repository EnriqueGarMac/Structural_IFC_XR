import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldDrawForceLabel,XR_FORCE_LABEL_BUDGET} from '../src/xr-force-label-budget.mjs';

test('Quest forces view caps independent characteristic labels to 48',()=>{
  for(const n of [1,40,49,100,1000,10000]){
    const visible=Array.from({length:n},(_,i)=>
      shouldDrawForceLabel(i,n,{enabled:true,isXR:true})).filter(Boolean).length;
    assert.ok(visible<=XR_FORCE_LABEL_BUDGET);
    assert.ok(visible>0);
  }
});
test('desktop mode retains all requested characteristic labels',()=>{
  for(let i=0;i<1000;i++)
    assert.equal(shouldDrawForceLabel(i,1000,{enabled:true,isXR:false}),true);
});
test('labels are omitted entirely when option is disabled',()=>{
  assert.equal(shouldDrawForceLabel(0,100,{enabled:false,isXR:true}),false);
  assert.equal(shouldDrawForceLabel(0,100,{enabled:false,isXR:false}),false);
});
