// Academic view of the actual solved state: independent of the XR compositor,
// headset pose and WebGL readback. Coordinates are in the structural XZ plane.
export function reportGeometry(model,result,amplification=0){
  const displacements=new Map((result?.displacements??[]).map(d=>[d.nodeId,d]));
  const amp=Number.isFinite(amplification)?Math.max(0,amplification):0;
  return model.nodes.map(n=>{
    const d=displacements.get(n.id);
    return {...n,dx:n.x+(d?.ux_m??0)*amp,dz:n.z+(d?.uz_m??0)*amp};
  });
}
export function paintSolvedState(c,model,result,loads,{width=2000,height=1000,amplification=0,parameter=null,showAxials=false,language='es'}={}){
  const nodes=reportGeometry(model,result,amplification),map=new Map(nodes.map(n=>[n.id,n]));
  const results=new Map((result?.bars??[]).map(b=>[b.id,b.axial_kN]));
  const xs=nodes.flatMap(n=>[n.x,n.dx]),zs=nodes.flatMap(n=>[n.z,n.dz]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const large=model.nodes.length>10;
  const en=language==='en',maxAxial=Math.max(1e-8,...[...results.values()].map(Math.abs));
  const marginX=large?155:250,marginZ=large?155:180;
  const scale=Math.min((width-2*marginX)/Math.max(maxX-minX,.01),(height-2*marginZ)/Math.max(maxZ-minZ,.01));
  const project=(x,z)=>[width/2+(x-(minX+maxX)/2)*scale,height/2-(z-(minZ+maxZ)/2)*scale];
  const orig=n=>project(n.x,n.z),moved=n=>project(n.dx,n.dz);
  c.save();c.fillStyle='#fff';c.fillRect(0,0,width,height);
  c.lineCap='round';c.lineJoin='round';
  function line(a,b,color,w,dash=[]){c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();c.setLineDash([]);}
  function label(value,x,y,{size=32,color='#26343b',align='center',back=true}={}){
    c.font='600 '+size+'px Arial, sans-serif';c.textAlign=align;c.textBaseline='middle';
    if(back){const w=c.measureText(value).width;c.fillStyle='#fff';c.fillRect(x-(align==='center'?w/2:align==='right'?w:0)-5,y-size*.56,w+10,size*1.12);}
    c.fillStyle=color;c.fillText(value,x,y);
  }
  function arrow(start,end,color,w=6){
    line(start,end,color,w);const t=Math.atan2(end[1]-start[1],end[0]-start[0]),l=18;
    c.fillStyle=color;c.beginPath();c.moveTo(...end);c.lineTo(end[0]-l*Math.cos(t-.48),end[1]-l*Math.sin(t-.48));c.lineTo(end[0]-l*Math.cos(t+.48),end[1]-l*Math.sin(t+.48));c.closePath();c.fill();
  }
  const axialColor=v=>v>1e-8?'#a34319':v< -1e-8?'#15618a':'#56656d';
  if(amplification>0)for(const b of model.bars)line(orig(map.get(b.i)),orig(map.get(b.j)),'#9aa5aa',4,[12,8]);
  for(const b of model.bars){
    const a=map.get(b.i),z=map.get(b.j),v=results.get(b.id)??0;
    line(moved(a),moved(z),amplification>0?'#006c78':showAxials?axialColor(v):'#344c58',showAxials?(large?3:5)+(large?7:5)*Math.abs(v)/maxAxial:large?5:7);
    if(showAxials&&!large){const [x0,y0]=moved(a),[x1,y1]=moved(z),d=Math.hypot(x1-x0,y1-y0)||1;
      label(b.id+': '+Number(v.toFixed(2))+' kN',(x0+x1)/2+22*(y1-y0)/d,(y0+y1)/2-22*(x1-x0)/d,{size:31,color:axialColor(v)});}
  }
  for(const n of nodes){
    const [x,y]=moved(n);c.fillStyle='#344c58';c.beginPath();c.arc(x,y,large?5:8,0,Math.PI*2);c.fill();
    if(n.fixX||n.fixZ){
      const [u,v]=orig(n),w=large?19:25,h=large?26:34;
      line([u,v],[u-w,v+h],'#344c58',4);line([u-w,v+h],[u+w,v+h],'#344c58',4);line([u+w,v+h],[u,v],'#344c58',4);
      if(!n.fixX&&n.fixZ)for(const s of [-1,1]){c.beginPath();c.arc(u+s*10,v+h+7,5,0,Math.PI*2);c.strokeStyle='#344c58';c.lineWidth=3;c.stroke();}
    }
    if(!large||['L00','L05','L10','U03'].includes(n.id))label(n.id,x+14,y+(n.z===minZ?43:-37),{size:large?27:34,align:'left'});
  }
  const rows=(loads??[]).map(l=>({...l}));
  if(parameter){
    let row=rows.find(l=>l.nodeId===parameter.nodeId);
    if(!row){row={nodeId:parameter.nodeId,fx_kN:0,fz_kN:0};rows.push(row);}
    row[parameter.axis==='x'?'fx_kN':'fz_kN']=parameter.sign*Math.max(1,Math.abs(parameter.original??0));
  }
  const maxLoad=Math.max(1,...rows.flatMap(l=>[Math.abs(l.fx_kN??0),Math.abs(l.fz_kN??0)]));
  for(const l of rows){
    const n=map.get(l.nodeId);if(!n)continue;const [x,y]=moved(n);
    for(const [axis,value] of [['x',l.fx_kN],['z',l.fz_kN]]){
      if(!Number.isFinite(value)||Math.abs(value)<1e-8)continue;
      const sign=Math.sign(value),length=(large?48:76)+(large?40:65)*Math.abs(value)/maxLoad;
      const dx=axis==='x'?sign:0,dy=axis==='z'?-sign:0;
      const end=[x-12*dx,y-12*dy],start=[end[0]-length*dx,end[1]-length*dy];
      const symbolic=parameter?.nodeId===l.nodeId&&parameter.axis===axis,color=symbolic?'#6c369b':'#b42d24';
      arrow(start,end,color,large?4:6);
      if(symbolic||!large||rows.length===1)label(symbolic?'P':Number(value.toFixed(3))+' kN',start[0]+(axis==='z'?20:0),start[1]-(axis==='x'?22:0),{size:large?28:32,color,align:axis==='z'?'left':'center'});
    }
  }
  if(amplification>0){
    line([60,height-55],[132,height-55],'#9aa5aa',4,[12,8]);label('Original',150,height-55,{align:'left',size:28});
    line([340,height-55],[412,height-55],'#006c78',7);label(en?'Deformed':'Deformada',430,height-55,{align:'left',size:28});
  }else if(showAxials){
    for(const [x,color,caption] of [[60,'#a34319',en?'Tension (+)':'Tracción (+)'],[470,'#15618a',en?'Compression (−)':'Compresión (−)'],[960,'#56656d',en?'Zero':'Nulo']]){
      line([x,height-50],[x+65,height-50],color,8);label(caption,x+82,height-50,{align:'left',size:30,color});
    }
  }
  c.restore();
}
export function solvedStateImage(model,result,loads,options={}){
  if(!model?.nodes?.length||!result)return null;
  const canvas=document.createElement('canvas');
  canvas.width=2000;canvas.height=model.nodes.length>10?720:1500;
  paintSolvedState(canvas.getContext('2d'),model,result,loads,{...options,width:canvas.width,height:canvas.height});
  return canvas.toDataURL('image/png');
}
