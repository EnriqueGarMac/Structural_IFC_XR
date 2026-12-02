// XR hit-test targets are independent of their rendering representation.
// Batching hides draw meshes but leaves their individual GUID/expressID proxies
// raycastable. Parent layer visibility still gates picking.
export function xrPickableMeshes(app){
  const originals=app.originalGroup?.visible?
    (app.parts||[]).filter(p=>p.orig&&(p.orig.visible||
      app.xrStaticBatch?.isBatched(p))).map(p=>p.orig):[];
  const displaced=app.deformedGroup?.visible?
    (app.parts||[]).filter(p=>p.deformed?.visible).map(p=>p.deformed):[];
  return [...originals,...displaced];
}
