// Desktop preview uses the SAME XR menu hit targets and command IDs, but
// exposes them as accessible, full-size HTML controls rather than controller
// raycasts. Physical placement and spatial scanning are XR-only.
const XR_ONLY=new Set([
  'menu-handle','menu-move','placement','place',
  'bridge-scan','bridge-manual','bridge-confirm','bridge-prev','bridge-next'
]);

export function questPreviewItems(hits=[]){
  return hits
    .filter(hit=>hit?.id&&(!XR_ONLY.has(hit.id))&&
      (hit.id==='amp-slider'||typeof hit.label==='string'))
    .map(hit=>({
      id:hit.id,
      label:hit.id==='exit'?'Cerrar simulación':
        hit.id==='reset-model'?'Centrar cámara':
        hit.id==='amp-slider'?'Amplificación de deformada':hit.label,
      accent:Boolean(hit.accent),
      x:hit.x??0,y:hit.y??0,
      control:hit.id==='amp-slider'?'slider':'button'
    }))
    .sort((a,b)=>a.y-b.y||a.x-b.x);
}
export function desktopPreviewCommand(id,commands=[]){
  // Never run an XR command not present on the current active menu page.
  if(!commands.some(item=>item.id===id))return null;
  if(id==='exit')return 'close';
  if(id==='reset-model')return 'reset-camera';
  if(id==='amp-slider')return 'set-amplification';
  return id;
}
export function previewFrameStats(info={},fps=0){
  return {
    fps:Number.isFinite(fps)?Math.round(fps):0,
    calls:info.calls??0,
    triangles:info.triangles??0,
    geometries:info.geometries??0,
    textures:info.textures??0
  };
}
