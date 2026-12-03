// The plate is centred at z=-.054, with .042 m depth in local Z.
export const BRIDGE_BASE=1.2;
export const SUPPORT_BOTTOM=.075;
export const SUPPORT_CLEARANCE=.003;
export function supportPlacementElevation(gap,span,adjustment=0){
  const left=gap.surfaceStartY??gap.start.y,right=gap.surfaceEndY??gap.end.y;
  return Math.max(left,right)+SUPPORT_BOTTOM*span/BRIDGE_BASE+SUPPORT_CLEARANCE+adjustment;
}
