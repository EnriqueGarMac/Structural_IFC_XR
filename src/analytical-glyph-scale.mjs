import {structuralSpan} from './deformation-scale.mjs';
// Schematic member diameter based on the structural nodes, never IFC terrain.
export function analyticalGlyphScale(results){
  const span=structuralSpan(results);
  return {width:span*.0015,jointRadius:span*.0024};
}
