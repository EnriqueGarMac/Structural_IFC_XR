// Display-only filtering: preserve slabs/forjados, columns and beams.
const structuralTypes=new Set(['IFCSLAB','IFCCOLUMN','IFCBEAM','IFCWALL','IFCMEMBER','IFCPLATE',
  'IFCSTAIR','IFCSTAIRFLIGHT','IFCROOF','IFCRAMP','IFCRAMPFLIGHT']);
const terrainTypes=new Set(['IFCSITE','IFCGEOGRAPHICELEMENT','IFCFOOTING']);
export function isTerrainElement(piece={}) {
  const type=String(piece.ifcType||'').toUpperCase().replace(/[^A-Z]/g,'');
  if(structuralTypes.has(type))return false;
  if(terrainTypes.has(type))return true;
  const name=String(piece.name||'').toLowerCase();
  // Only remove presentation-like ground/foundation surfaces. Generic IFC
  // slabs are always preserved, even when named "floor" or "ground slab".
  if(/terreno|cimentaci[oó]n|explanada|topograf[ií]a|earthwork|terrain|ground plane|site surface|foundation mat|losa de cimentaci[oó]n/.test(name))return true;
  if(/^(suelo|ground|site)(?:\s|$)/.test(name))return true;
  return false;
}
export function displayModeVisibility({showSAPOnly=false,hideGround=true,showOriginal=true,
  showDeformed=true,hasCases=false,terrain=false,forceLinesOnly=false}={}) {
  return {
    original:!forceLinesOnly&&!showSAPOnly&&showOriginal&&! (hideGround&&terrain),
    deformed:!forceLinesOnly&&!showSAPOnly&&hasCases&&showDeformed&&!(hideGround&&terrain),
    frames:true
  };
}

/**
 * Results that represent forces/reactions need the reference geometry, not an
 * additional coloured/deformed copy of every IFC element. Keep that copy
 * available only for displacement and modal views (and user opt-in visibility).
 */
export function shouldRenderDeformedLayer({view='deformation',showDeformed=true,
  hasCases=false,hasModalShape=false,showSAPOnly=false}={}){
  if(showSAPOnly||!showDeformed)return false;
  if(view==='deformation')return hasCases;
  if(view==='modes'||view==='buckling')return hasModalShape;
  return false;
}

/**
 * Loads are analytical annotations, not architectural IFC entities. Show them
 * only when the user has isolated the resisting structure or calculation
 * model. Keep the user's showLoads preference unchanged while displaying the
 * complete BIM, so it is restored automatically in structural-only views.
 */
export function shouldRenderLoadArrows({showLoads=true,showSAPOnly=false,
  showStructureOnly=false}={}){
  return Boolean(showLoads&&(showSAPOnly||showStructureOnly));
}
