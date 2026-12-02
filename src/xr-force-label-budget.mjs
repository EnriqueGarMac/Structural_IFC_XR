// Sparse characteristic labels in the headset: one sprite is one draw call
// (typically twice for the two eyes). Exact values remain accessible by ray.
export const XR_FORCE_LABEL_BUDGET=48;
export function shouldDrawForceLabel(frameIndex,totalFrames,{isXR=false,enabled=false}={}){
  if(!enabled)return false;
  if(!isXR)return true;
  if(totalFrames<=0||frameIndex<0||frameIndex>=totalFrames)return false;
  const stride=Math.max(1,Math.ceil(totalFrames/XR_FORCE_LABEL_BUDGET));
  return frameIndex%stride===0&&frameIndex/stride<XR_FORCE_LABEL_BUDGET;
}
