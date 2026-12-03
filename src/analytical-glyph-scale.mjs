import {structuralSpan} from './deformation-scale.mjs';
// Schematic member diameter based on the structural nodes, never IFC terrain.
export function clampBarThickness(value){
  const number=Number(value);
  return Number.isFinite(number)?Math.max(.25,Math.min(3,number)):1;
}
export function analyticalGlyphScale(results,thickness=1){
  const span=structuralSpan(results);
  return {width:span*.0015*clampBarThickness(thickness),jointRadius:span*.0024};
}
