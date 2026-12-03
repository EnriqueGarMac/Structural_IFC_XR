export const BRIDGE_RESULT_PAGE_SIZE=7;
export function bridgeResultRows(result,kind='members'){
  if(result?.status!=='stable')return [];
  if(kind==='reactions')return (result.reactions??[]).map(r=>({id:r.nodeId,rx:r.rx_kN,rz:r.rz_kN}));
  if(kind==='displacements')return (result.displacements??[]).map(d=>({id:d.nodeId,ux:d.ux_m*1000,uz:d.uz_m*1000}));
  return (result.members??[]).map(m=>({id:m.id,ends:m.i+'–'+m.j,
    axial:m.pending?null:m.axial_kN,stress:m.pending?null:m.stress_MPa,
    utilization:m.pending?null:m.utilization*100,bendingStress:m.bendingStress_MPa??null,
    state:m.pending?'Sin conectar':m.slack?'Holgado':m.kind==='tie'?'Tirante':'Barra'}));
}
export function bridgeResultPage(result,kind,index=0){
  const rows=bridgeResultRows(result,kind),pages=Math.max(1,Math.ceil(rows.length/BRIDGE_RESULT_PAGE_SIZE));
  const page=Math.max(0,Math.min(pages-1,index));
  return {page,pages,rows:rows.slice(page*BRIDGE_RESULT_PAGE_SIZE,(page+1)*BRIDGE_RESULT_PAGE_SIZE)};
}
