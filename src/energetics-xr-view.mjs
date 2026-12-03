import * as THREE from 'three';
export const ENERGY_INITIAL_SIZE=.55;
export const ENERGY_MIN_SIZE=.06;
export const ENERGY_MAX_SIZE=1.5;
export function energySize(value){return Math.max(ENERGY_MIN_SIZE,Math.min(ENERGY_MAX_SIZE,Number.isFinite(value)?value:ENERGY_INITIAL_SIZE));}
export function energyStickSize(size,y,dt){return energySize(size*Math.exp(-y*2.6*dt));}
// Fixed physical reference, independent of decorative labels and visibility.
export function energyModelBounds(model){
  const box=new THREE.Box3();
  for(const n of model.nodes){
    box.expandByPoint(new THREE.Vector3(n.x-.16,-.16,n.z-.16));
    box.expandByPoint(new THREE.Vector3(n.x+.16,.16,n.z+.16));
    if(n.fixX||n.fixZ)box.expandByPoint(new THREE.Vector3(n.x,0,n.z-(n.fixX?.53:.678)));
  }
  return box;
}
export function paintEnergyDiagram(c,model,{x=38,y=220,w=692,h=310,academic=false}={}){
  if(!model)return;
  const small=model.id==='manual';
  const scale=Math.min((w-(small?205:100))/model.span_m,(h-(small?(academic?115:75):65))/model.height_m);
  const sx=x+(w-model.span_m*scale)/2,sy=y+(h+model.height_m*scale)/2-12;
  const point=n=>[sx+n.x*scale,sy-n.z*scale];
  const nodes=new Map(model.nodes.map(n=>[n.id,n]));
  c.save();
  c.fillStyle=academic?'#ffffff':'#102f3b';c.fillRect(x,y,w,h);
  const ink=color=>academic?({'#7ed6d3':'#34454e','#e7f7fa':'#242424','#ffdb98':'#414141','#efa074':'#b32924','#a0c4c6':'#6a7479','#e1c78d':'#666666'}[color]??color):color;
  const line=(a,b,color='#7ed6d3',width=2.5)=>{c.strokeStyle=ink(color);c.lineWidth=width;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();};
  const text=(str,px,py,color='#e7f7fa',size=17,align='center')=>{c.font=size+'px '+(academic?'"Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif':'system-ui');c.fillStyle=ink(color);c.textAlign=align;c.textBaseline='middle';c.fillText(str,px,py);};
  const arrow=(a,b)=>{line(a,b,'#efa074',1.8);const t=Math.atan2(b[1]-a[1],b[0]-a[0]);for(const sign of [-1,1])line(b,[b[0]-8*Math.cos(t+sign*.5),b[1]-8*Math.sin(t+sign*.5)],'#efa074',1.8);};
  for(const b of model.bars){const u=point(nodes.get(b.i)),v=point(nodes.get(b.j));line(u,v);if(small)text(b.id,(u[0]+v[0])/2+10,(u[1]+v[1])/2-9,'#ffdb98',16);}
  for(const n of model.nodes){
    const [px,py]=point(n);
    c.fillStyle=academic?'#35434a':'#e2f5f4';c.beginPath();c.arc(px,py,small?3.5:2,0,Math.PI*2);c.fill();
    if(n.fixX||n.fixZ){line([px,py+4],[px-9,py+16],'#a0c4c6',1.5);line([px-9,py+16],[px+9,py+16],'#a0c4c6',1.5);line([px+9,py+16],[px,py+4],'#a0c4c6',1.5);if(academic&&n.fixZ&&!n.fixX){for(const offset of [-5,5]){c.beginPath();c.arc(px+offset,py+20,2.5,0,Math.PI*2);c.strokeStyle=ink('#a0c4c6');c.stroke();}}}
    if(small||['L00','L05','L06','L10','L12','U03','U06','U07','U09'].includes(n.id))text(n.id,px+9,py+(small?-13:25),'#e7f7fa',small?17:13,'left');
  }
  const dim=(u,v,label,vertical=false)=>{line(u,v,'#e1c78d',1.2);for(const q of [u,v])line(vertical?[q[0]-5,q[1]]:[q[0],q[1]-5],vertical?[q[0]+5,q[1]]:[q[0],q[1]+5],'#e1c78d',1.2);text(label,(u[0]+v[0])/2+(vertical?19:0),(u[1]+v[1])/2+(vertical?0:11),'#e1c78d',16);};
  if(small){
    const A=point(nodes.get('A')),B=point(nodes.get('B')),C=point(nodes.get('C')),D=point(nodes.get('D')),E=point(nodes.get('E'));
    for(let i=0;i<13;i++){const yy=A[1]+(C[1]-A[1])*i/12;arrow([A[0]-33,yy],[A[0]-5,yy]);}
    arrow([C[0],C[1]-27],[C[0],C[1]-5]);arrow([D[0]+29,D[1]-29],[D[0]+4,D[1]-4]);
    text('3 kN/m',A[0]-42,(A[1]+C[1])/2,'#efa074',16,'right');
    text('10 kN',C[0]+12,C[1]-25,'#efa074',16,'left');
    text('10√2 kN',D[0]+34,D[1]-33,'#efa074',16,'left');
    line([D[0],D[1]],[D[0]+48,D[1]],'#e1c78d',1);
    c.beginPath();c.strokeStyle=ink('#e1c78d');c.lineWidth=1.2;c.arc(D[0],D[1],23,-Math.PI/4,0);c.stroke();
    text('45°',D[0]+39,D[1]-11,'#e1c78d',15,'left');
    arrow([x+40,y+h-30],[x+78,y+h-30]);arrow([x+40,y+h-30],[x+40,y+h-68]);
    text('+X',x+89,y+h-30,'#e7f7fa',14,'left');text('+Z',x+40,y+h-78,'#e7f7fa',14);
    dim([A[0],A[1]+26],[E[0],E[1]+26],'5 m');
    const dx=D[0]+88;
    dim([dx,C[1]],[dx,B[1]],'4 m',true);dim([dx,B[1]],[dx,A[1]],'4 m',true);
  }else{
    for(const l of model.loads){const q=point(nodes.get(l.nodeId)),norm=Math.hypot(l.fx_kN,l.fz_kN);if(norm)arrow([q[0]-22*l.fx_kN/norm,q[1]+22*l.fz_kN/norm],q);}
    dim([sx,sy+27],[sx+model.span_m*scale,sy+27],model.span_m+' m = '+(model.span_m/3)+' × 3 m');
    dim([sx+model.span_m*scale+27,sy-model.height_m*scale],[sx+model.span_m*scale+27,sy],model.height_m+' m',true);
  }
  c.restore();
}
