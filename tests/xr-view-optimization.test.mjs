import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldRenderDeformedLayer} from '../src/view-filters.mjs';

test('forces and reactions omit duplicate deformed IFC geometry',()=>{
  for(const view of ['forces','reactions']){
    assert.equal(shouldRenderDeformedLayer({view,hasCases:true,showDeformed:true}),false);
  }
});
test('deformation and modal views retain displaced layers when requested',()=>{
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'buckling',hasModalShape:true}),true);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'modes',hasModalShape:true,showDeformed:false}),false);
  assert.equal(shouldRenderDeformedLayer({view:'deformation',hasCases:true,showSAPOnly:true}),false);
});
