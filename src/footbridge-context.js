import {FOOTBRIDGE as m,FOOTBRIDGE_DATA as d} from './footbridge-energetics.mjs';
// Animated isometric projection on the right-hand XR canvas. Reuses the
// exact nodes and bars of the computational model; no decorative geometry
// is interpreted as part of the planar analysis.
export function paintFootbridgeContext(c,stage,phase=1,{academic=false}={}){
 const p=(x,y,z)=>[55+18*x+20*y,365-5*x+11*y-32*z],nodes=new Map(m.nodes.map(n=>[n.id,n]));
 const ink=color=>academic?({'#ffae78':'#b32924','#8bd8d3':'#34454e','#3b5a66':'#b7bfc3','#a6bdc2':'#778389','#a78bdf':'#6945a3'}[color]??color):color;
 const line=(a,b,color,width=2)=>{c.strokeStyle=ink(color);c.lineWidth=width;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();};
 const arrow=(x,y,z,len=1.5,color='#ffae78',dx=0)=>{const a=p(x-dx,y,z+len),b=p(x,y,z);line(a,b,color,2.4);const t=Math.atan2(b[1]-a[1],b[0]-a[0]);for(const s of [-1,1])line(b,[b[0]-9*Math.cos(t+s*.45),b[1]-9*Math.sin(t+s*.45)],color,2.4);};
 c.save();
 const deck=[p(0,0,0),p(d.span,0,0),p(d.span,d.width,0),p(0,d.width,0)];
 c.fillStyle=academic?'#e4e9ec':'#567c8c';c.beginPath();deck.forEach((v,i)=>i?c.lineTo(...v):c.moveTo(...v));c.closePath();c.fill();
 for(const y of [0,d.width])for(const b of m.bars){const i=nodes.get(b.i),j=nodes.get(b.j);line(p(i.x,y,i.z),p(j.x,y,j.z),stage===3&&y===d.width?'#3b5a66':'#8bd8d3',2.4);}
 for(let i=0;i<=10;i++)line(p(i*3,0,0),p(i*3,3,0),'#a6bdc2',1.8);
 if(stage===0||stage===1){for(let i=0;i<10;i++)for(let j=0;j<3;j++){const y=stage===0?.5+j:((j<1.5)?0:3);arrow(1.5+i*3,y,0,1.3*phase);}}
 if(stage===2){for(let i=0;i<=30;i++)arrow(i,0,0,1.2*phase);}
 if(stage===3){for(let i=0;i<=10;i++){arrow(i*3,0,0,(i===0||i===10?.7:1.55)*phase);arrow(i*3,0,.2,0,'#a78bdf',i===0||i===10?.4:.8);}}
 c.fillStyle=academic?'#343434':'#e7f7fa';c.font=academic?'21px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif':'21px system-ui';c.fillText('30 m · ancho 3 m · canto 3 m',75,445);c.restore();
}
export const CONTEXT_TEXT=[
 ['Sobrecarga superficial','q = 5 kN/m² · IAP-11 §4.1.8','Carga vertical total: 450 kN.'],
 ['Reparto transversal','Dos cerchas iguales; 1,5 m tributarios por cara.','Cada cercha recibe 225 kN.'],
 ['Carga lineal de una cercha','q = 5 × 1,5 = 7,5 kN/m.','Panel de 3 m.'],
 ['Cargas equivalentes','Extremos: 11,25 kN; interiores: 22,5 kN.','Fx = 10 % de la carga vertical por nudo.']
];
