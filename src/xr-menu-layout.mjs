// XR menu visibility: use a larger near-field panel that can be read in Quest
// and in Meta's Immersive Web Emulator at a typical standing eye height.
// Canvas hit coordinates remain 768 x 1100, regardless of physical scale.
export const XR_MENU_CANVAS={width:768,height:1100};
export const XR_MENU_PHYSICAL_WIDTH=1.18;
export const XR_MENU_PHYSICAL_HEIGHT=
  XR_MENU_PHYSICAL_WIDTH*XR_MENU_CANVAS.height/XR_MENU_CANVAS.width;
export const XR_MENU_HEAD_OFFSET={x:-0.12,y:-0.02,z:-1.22};

// Browser keyboard fallback for the immersive web emulator. Skip the drag
// handle and continuous sliders; +/- buttons still adjust the same values.
export function selectableXRMenuHits(hits=[]){
  return hits.filter(hit=>hit?.id&&hit.id!=='menu-handle'&&
    hit.id!=='amp-slider');
}
export function nextXRMenuHit(hits,current,direction=1){
  const options=selectableXRMenuHits(hits);
  if(!options.length)return null;
  const index=options.findIndex(hit=>hit.id===current);
  const next=index<0?(direction<0?options.length-1:0):
    (index+(direction<0?-1:1)+options.length)%options.length;
  return options[next].id;
}
export function xrMenuHitAtUV(hits,uv){
  if(!uv||!Number.isFinite(uv.x)||!Number.isFinite(uv.y))return null;
  const x=uv.x*XR_MENU_CANVAS.width,
    y=(1-uv.y)*XR_MENU_CANVAS.height;
  return hits.find(hit=>x>=hit.x&&x<=hit.x+hit.w&&
    y>=hit.y&&y<=hit.y+hit.h)??null;
}
