import {solveFrame,sectionAt,SUPPORTS} from './solver.mjs';
const $=id=>document.getElementById(id);
const fmt=(n,d=3)=>Number.isFinite(n)?Number(n.toFixed(d)).toLocaleString('es-ES',{maximumFractionDigits:d}):'—';
const clone=o=>JSON.parse(JSON.stringify(o));
const node=(id,x,y,support='free',hinge=false)=>({id,x,y,support,hinge});
const mem=(id,i,j)=>({id,i,j,E:210,A:30,I:8000,releaseI:false,releaseJ:false});
const dist=(member,L,q0=-10,q1=q0)=>({id:'Q'+member,type:'dist',member,dir:'gy',a:0,b:L,q0,q1});
const examples={
 simple:{nodes:[node('N1',0,0,'pin'),node('N2',6,0,'rollerY')],members:[mem('B1','N1','N2')],loads:[dist('B1',6)]},
 cantilever:{nodes:[node('N1',0,0,'fixed'),node('N2',4,0)],members:[mem('B1','N1','N2')],loads:[{id:'P1',type:'node',node:'N2',fx:0,fy:-12,m:0}]},
 continuous:{nodes:[node('N1',0,0,'pin'),node('N2',5,0,'rollerY'),node('N3',10,0,'rollerY')],members:[mem('B1','N1','N2'),mem('B2','N2','N3')],loads:[dist('B1',5,-8),dist('B2',5,-8,-14)]},
 gerber:{nodes:[node('N1',0,0,'fixed'),node('N2',4,0,'free',true),node('N3',8,0,'rollerY')],members:[mem('B1','N1','N2'),mem('B2','N2','N3')],loads:[dist('B2',4)]},
 portal:{nodes:[node('N1',0,0,'fixed'),node('N2',0,3),node('N3',6,3),node('N4',6,0,'fixed')],members:[mem('B1','N1','N2'),mem('B2','N2','N3'),mem('B3','N4','N3')],loads:[dist('B2',6),{id:'P1',type:'node',node:'N3',fx:5,fy:0,m:0}]}
};
const KEY='strucverse-planar-frame-v1';
function sane(v){
 if(!v||!Array.isArray(v.nodes)||!Array.isArray(v.members)||!Array.isArray(v.loads)||v.nodes.length>100||v.members.length>200||v.loads.length>500)throw Error('Archivo JSON no válido o demasiado grande.');
 const number=(x)=>{if(x===''||x===null||!Number.isFinite(Number(x)))throw Error('El archivo contiene valores no numéricos.');return Number(x);};
 const id=x=>{if(typeof x!=='string'||!(/^[A-Za-z0-9_-]{1,40}$/).test(x))throw Error('Identificador no válido.');return x;};
 const nodes=v.nodes.map(n=>{
  if(!Object.hasOwn(SUPPORTS,n.support))throw Error('Apoyo no válido.');
  return {...node(id(n.id),number(n.x),number(n.y),n.support,Boolean(n.hinge))};
 });
 const nd=new Set(nodes.map(n=>n.id));
 const members=v.members.map(b=>{
  if(!nd.has(b.i)||!nd.has(b.j)||b.i===b.j)throw Error('Conectividad no válida.');
  const m={id:id(b.id),i:b.i,j:b.j,E:number(b.E),A:number(b.A),I:number(b.I),releaseI:!!b.releaseI,releaseJ:!!b.releaseJ};
  if(m.E<=0||m.A<=0||m.I<=0)throw Error('Propiedades de barra no positivas.');
  return m;
 });
 const md=new Set(members.map(b=>b.id));
 const loads=v.loads.map(q=>{
  const base={id:id(q.id),type:q.type};
  if(q.type==='node'){
   if(!nd.has(q.node))throw Error('Carga en nudo inexistente.');
   return {...base,node:q.node,fx:number(q.fx),fy:number(q.fy),m:number(q.m)};
  }
  if(!md.has(q.member))throw Error('Carga en barra inexistente.');
  if(q.type==='moment')return {...base,member:q.member,x:number(q.x),p:number(q.p)};
  if(!['gx','gy','lx','ly'].includes(q.dir))throw Error('Dirección de carga no válida.');
  if(q.type==='point')return {...base,member:q.member,dir:q.dir,x:number(q.x),p:number(q.p)};
  if(q.type==='dist')return {...base,member:q.member,dir:q.dir,a:number(q.a),b:number(q.b),q0:number(q.q0),q1:number(q.q1)};
  throw Error('Tipo de carga no válido.');
 });
 if(nd.size!==nodes.length||md.size!==members.length||new Set(loads.map(l=>l.id)).size!==loads.length)throw Error('Hay identificadores duplicados.');
 return {nodes,members,loads};
}
let model=clone(examples.simple);
try{const saved=localStorage.getItem(KEY);if(saved)model=sane(JSON.parse(saved));}catch{}
let result=null,selectedNode=null,selectedMember=null,selectedLoad=null,tab='nodes',tool='select',barFirst=null,view='geometry';
let camera={x:3,y:0,scale:70},w=1,h=1,span=6,autoAmp=1,drag=null,hover=null,gridStep=.5;
const canvas=$('plot'),ctx=canvas.getContext('2d');
const nd=id=>model.nodes.find(n=>n.id===id),mb=id=>model.members.find(b=>b.id===id);
const length=b=>b&&nd(b.i)&&nd(b.j)?Math.hypot(nd(b.j).x-nd(b.i).x,nd(b.j).y-nd(b.i).y):0;
function id(prefix,list){let n=1;while(list.some(o=>o.id===prefix+n))n++;return prefix+n;}
function val(id){const e=$(id);if(e.value.trim()===''||!Number.isFinite(Number(e.value)))throw Error('Completa los campos numéricos.');return Number(e.value);}
function message(text,kind=''){const e=$('status');e.textContent=text;e.className=kind;}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(model));}catch{}}
function invalidate(text='Modelo actualizado. Pulsa «Calcular estructura».'){
 result=null;view='geometry';persist();updateResultUI();message(text);draw();
}
function changed(text){invalidate(text);updateLists();refreshSelectors();}
function switchTab(name){tab=name;for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===name));for(const name of ['nodes','members','loads'])$('tab-'+name).hidden=name!==tab;}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
function setTool(t){tool=t;barFirst=null;for(const b of document.querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',String(b.dataset.tool===t));$('plot-hint').textContent={select:'Toca un nudo o una barra para seleccionarlo.',node:'Pulsa en el dibujo para crear un nudo. Edita X/Y después.',member:'Pulsa el nudo inicial y luego el final.',pan:'Arrastra para desplazar el dibujo.'}[t];draw();}
document.querySelectorAll('[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
function optionList(el,items,preferred){const prev=preferred??el.value;el.replaceChildren();if(!items.length){const o=new Option('—','');el.add(o);}for(const [v,t] of items)el.add(new Option(t,v));if([...el.options].some(o=>o.value===prev))el.value=prev;}
function refreshSelectors(){
 const ns=model.nodes.map(n=>[n.id,n.id+' ('+fmt(n.x,2)+', '+fmt(n.y,2)+')']),bs=model.members.map(b=>[b.id,b.id+' · '+b.i+'–'+b.j]);
 for(const x of ['mi','mj','ln'])optionList($(x),ns);
 optionList($('lb'),bs);optionList($('query-bar'),bs);
 if(!selectedMember&&model.nodes.length>1&&$('mi').value===$('mj').value)$('mj').value=model.nodes.find(n=>n.id!==$('mi').value).id;
 updateLoadFields(false);
}
const supportName={free:'Libre',pin:'Articulado',rollerY:'Móvil Y',rollerX:'Móvil X',fixed:'Empotrado'};
const dirName={gx:'X',gy:'Y',lx:'x local',ly:'y local'};
function loadName(q){
 if(q.type==='node')return [q.id+' · '+q.node,'Fx '+fmt(q.fx)+' · Fy '+fmt(q.fy)+' · M '+fmt(q.m)];
 if(q.type==='point'||q.type==='moment')return [q.id+' · '+q.member,(q.type==='moment'?'M ':'P ')+fmt(q.p)+(q.type==='moment'?' kN·m':' kN '+dirName[q.dir])+' @ '+fmt(q.x)+' m'];
 return [q.id+' · '+q.member,fmt(q.q0)+' → '+fmt(q.q1)+' kN/m · '+dirName[q.dir]];
}
function list(el,data,describe,selected,click){
 el.replaceChildren();
 for(const it of data){
  const [a,b]=describe(it),btn=document.createElement('button');btn.type='button';btn.setAttribute('aria-pressed',String(it.id===selected));
  for(const s of [a,b]){const e=document.createElement('span');e.textContent=s;btn.append(e);}
  btn.addEventListener('click',()=>click(it.id));el.append(btn);
 }
}
function updateLists(){
 list($('nodes-list'),model.nodes,n=>[n.id+' · ('+fmt(n.x,2)+', '+fmt(n.y,2)+')',supportName[n.support]+(n.hinge?' · rótula':'')],selectedNode,selectNode);
 list($('members-list'),model.members,b=>[b.id+' · '+b.i+'–'+b.j,fmt(length(b),2)+' m'+(b.releaseI||b.releaseJ?' · rótula':'')],selectedMember,selectMember);
 list($('loads-list'),model.loads,loadName,selectedLoad,selectLoad);
 $('counts').textContent=model.nodes.length+' nudos · '+model.members.length+' barras';
}
function selectNode(id){
 const n=nd(id);if(!n)return;selectedNode=id;selectedMember=null;switchTab('nodes');
 $('nx').value=n.x;$('ny').value=n.y;$('support').value=n.support;$('hinge').checked=!!n.hinge;
 $('node-title').textContent='Editar '+id;$('node-add').textContent='Guardar cambios';$('node-delete').hidden=false;updateLists();draw();
}
function clearNode(){
 selectedNode=null;$('nx').value='';$('ny').value='';$('support').value='free';$('hinge').checked=false;
 $('node-title').textContent='Nuevo nudo';$('node-add').textContent='Añadir nudo';$('node-delete').hidden=true;updateLists();draw();
}
function selectMember(id){
 const b=mb(id);if(!b)return;selectedMember=id;selectedNode=null;switchTab('members');refreshSelectors();
 for(const [key,input] of [['i','mi'],['j','mj'],['E','E'],['A','A'],['I','I']])$(input).value=b[key];
 $('releaseI').checked=!!b.releaseI;$('releaseJ').checked=!!b.releaseJ;
 $('member-title').textContent='Editar '+id+' · L = '+fmt(length(b),3)+' m';$('member-add').textContent='Guardar cambios';$('member-delete').hidden=false;
 if(result){$('query-bar').value=id;updateQuery();}
 updateLists();draw();
}
function clearMember(){
 selectedMember=null;refreshSelectors();$('member-title').textContent='Nueva barra';$('member-add').textContent='Añadir barra';$('member-delete').hidden=true;
 $('releaseI').checked=$('releaseJ').checked=false;updateLists();draw();
}
function clearLoad(){
 selectedLoad=null;$('load-title').textContent='Nueva carga';$('load-add').textContent='Añadir carga';$('load-delete').hidden=true;refreshSelectors();updateLoadFields(true);updateLists();
}
function updateLoadFields(reset=false){
 const t=$('load-type').value,atNode=t==='node',isDist=['uniform','triangle','trapezoid'].includes(t),moment=t==='moment';
 $('load-node').hidden=!atNode;$('load-member').hidden=atNode;$('load-point').hidden=atNode||isDist;$('load-dist').hidden=!isDist;$('load-direction').hidden=moment;
 $('p-label').firstChild.textContent=moment?'M (kN·m)':'P (kN)';
 const L=length(mb($('lb').value));$('member-length').textContent='Longitud: '+fmt(L,3)+' m. Distancias medidas desde el nudo i.';
 for(const i of ['lx','la','le'])$(i).max=String(L);
 if(reset){$('la').value=0;$('le').value=L;$('lx').value=L/2;if(t==='triangle')$('q0').value=0;}
 if(t==='uniform')$('q1').value=$('q0').value;
 // Hidden numeric inputs must not invalidate an unrelated load form.
 for(const box of ['load-node','load-member','load-point','load-dist','load-direction']){
  const container=$(box);for(const field of container.querySelectorAll('input,select'))field.disabled=field.closest('#load-node[hidden],#load-member[hidden],#load-point[hidden],#load-dist[hidden],#load-direction[hidden]')!==null;
 }
 $('q1').disabled=t==='uniform'||!isDist;
 $('dist-hint').textContent=t==='uniform'?'q(b) es igual a q(a).':t==='triangle'?'Uno de los extremos debe ser cero.':'La intensidad varía linealmente entre a y b.';
}
function selectLoad(id){
 const q=model.loads.find(l=>l.id===id);if(!q)return;selectedLoad=id;switchTab('loads');
 $('load-title').textContent='Editar '+q.id;$('load-add').textContent='Guardar cambios';$('load-delete').hidden=false;
 $('load-type').value=q.type==='dist'?(q.q0===q.q1?'uniform':q.q0===0||q.q1===0?'triangle':'trapezoid'):q.type;
 if(q.type==='node'){$('ln').value=q.node;$('lfx').value=q.fx;$('lfy').value=q.fy;$('lm').value=q.m;}
 else{$('lb').value=q.member;if(q.dir)$('ldir').value=q.dir;if(q.type==='dist'){$('la').value=q.a;$('le').value=q.b;$('q0').value=q.q0;$('q1').value=q.q1;}else{$('lx').value=q.x;$('lp').value=q.p;}}
 updateLoadFields();updateLists();draw();
}
$('new-node').onclick=clearNode;$('new-member').onclick=clearMember;$('new-load').onclick=clearLoad;
$('load-type').onchange=()=>updateLoadFields(true);$('lb').onchange=()=>updateLoadFields(true);
$('q0').oninput=()=>{if($('load-type').value==='uniform')$('q1').value=$('q0').value;};
function action(fn){try{fn();}catch(e){message(String(e.message??e),'bad');}}
function addNode(x,y,fields={}){
 if(model.nodes.length>=100)throw Error('Límite de 100 nudos.');
 if(model.nodes.some(n=>Math.hypot(n.x-x,n.y-y)<1e-6))throw Error('Ya existe un nudo en esa posición.');
 const n={...node(id('N',model.nodes),x,y),...fields};model.nodes.push(n);changed();selectNode(n.id);return n;
}
$('node-form').onsubmit=e=>{e.preventDefault();action(()=>{
 const x=val('nx'),y=val('ny'),fields={support:$('support').value,hinge:$('hinge').checked};
 if(selectedNode){
  if(model.nodes.some(n=>n.id!==selectedNode&&Math.hypot(n.x-x,n.y-y)<1e-6))throw Error('Ya existe un nudo en esa posición.');
  Object.assign(nd(selectedNode),{x,y,...fields});changed();selectNode(selectedNode);
 }else addNode(x,y,fields);
});};
$('node-delete').onclick=()=>action(()=>{
 if(!selectedNode)return;
 const linked=model.members.filter(b=>b.i===selectedNode||b.j===selectedNode).map(b=>b.id);
 if((linked.length||model.loads.some(l=>l.node===selectedNode))&&!confirm('Se eliminarán también las barras y cargas conectadas. ¿Continuar?'))return;
 model.loads=model.loads.filter(l=>l.node!==selectedNode&&!linked.includes(l.member));
 model.members=model.members.filter(b=>!linked.includes(b.id));model.nodes=model.nodes.filter(n=>n.id!==selectedNode);
 clearNode();clearMember();clearLoad();changed();
});
function properties(){const E=val('E'),A=val('A'),I=val('I');if(Math.min(E,A,I)<=0)throw Error('E, A e I deben ser positivos.');return {E,A,I,releaseI:$('releaseI').checked,releaseJ:$('releaseJ').checked};}
function addMember(i,j,props){
 if(!nd(i)||!nd(j)||i===j)throw Error('Selecciona dos nudos distintos.');
 if(model.members.length>=200)throw Error('Límite de 200 barras.');
 if(model.members.some(b=>(b.i===i&&b.j===j)||(b.i===j&&b.j===i)))throw Error('Ya existe una barra entre esos nudos.');
 const b={id:id('B',model.members),i,j,...props};model.members.push(b);changed();selectMember(b.id);return b;
}
$('member-form').onsubmit=e=>{e.preventDefault();action(()=>{
 const i=$('mi').value,j=$('mj').value,p=properties();
 if(!nd(i)||!nd(j)||i===j)throw Error('Selecciona dos nudos distintos.');
 if(selectedMember){
  if(model.members.some(b=>b.id!==selectedMember&&((b.i===i&&b.j===j)||(b.i===j&&b.j===i))))throw Error('Ya existe una barra entre esos nudos.');
  Object.assign(mb(selectedMember),{i,j,...p});changed();selectMember(selectedMember);
 }else addMember(i,j,p);
});};
$('member-delete').onclick=()=>action(()=>{
 if(!selectedMember)return;
 if(model.loads.some(l=>l.member===selectedMember)&&!confirm('Se eliminarán también las cargas de la barra. ¿Continuar?'))return;
 model.loads=model.loads.filter(l=>l.member!==selectedMember);model.members=model.members.filter(m=>m.id!==selectedMember);clearMember();clearLoad();changed();
});
$('load-form').onsubmit=e=>{e.preventDefault();action(()=>{
 const t=$('load-type').value,lid=selectedLoad??id('C',model.loads);let q;
 if(t==='node'){const n=$('ln').value;if(!nd(n))throw Error('Selecciona un nudo.');q={id:lid,type:t,node:n,fx:val('lfx'),fy:val('lfy'),m:val('lm')};}
 else{
  const b=mb($('lb').value);if(!b)throw Error('Selecciona una barra.');const L=length(b),dir=$('ldir').value;
  if(t==='point'||t==='moment'){const x=val('lx'),p=val('lp');if(x<0||x>L+1e-9)throw Error('La carga está fuera de la barra.');q={id:lid,type:t,member:b.id,dir,x,p};}
  else{const a=val('la'),end=val('le'),q0=val('q0'),q1=t==='uniform'?q0:val('q1');
   if(a<0||end>L+1e-9||end<=a)throw Error('Comprueba el intervalo de carga dentro de la barra.');
   if(t==='triangle'&&q0!==0&&q1!==0)throw Error('Una carga triangular debe tener un extremo de intensidad nula.');
   q={id:lid,type:'dist',member:b.id,dir,a,b:end,q0,q1};}
 }
 if(selectedLoad)model.loads.splice(model.loads.findIndex(l=>l.id===selectedLoad),1,q);
 else{if(model.loads.length>=500)throw Error('Límite de 500 cargas.');model.loads.push(q);}
 changed();selectLoad(q.id);
});};
$('load-delete').onclick=()=>{if(!selectedLoad)return;model.loads=model.loads.filter(l=>l.id!==selectedLoad);clearLoad();changed();};
function replaceModel(newModel){
 model=sane(newModel);selectedNode=selectedMember=selectedLoad=null;clearNode();clearMember();clearLoad();switchTab('nodes');setTool('select');changed();fit();
}
$('example').onchange=()=>{const name=$('example').value;if(name&&(!model.nodes.length||confirm('¿Sustituir el modelo actual por el ejemplo?'))){replaceModel(clone(examples[name]));}$('example').value='';};
$('new').onclick=()=>{if(!model.nodes.length||confirm('¿Crear un modelo vacío? Guarda antes los cambios si quieres conservarlos.'))replaceModel({nodes:[],members:[],loads:[]});};
function download(text,name,type){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('save').onclick=()=>download(JSON.stringify({version:1,...model},null,2),'StrucVerse_estructura_2D.json','application/json');
$('load').onclick=()=>$('file').click();$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{if(f.size>1000000)throw Error('Archivo demasiado grande.');const newModel=sane(JSON.parse(await f.text()));if(!model.nodes.length||confirm('¿Sustituir el modelo actual por el archivo?'))replaceModel(newModel);}catch(e){message(e.message,'bad');}$('file').value='';};
// Canvas scene: a single 2D coordinate transform, no WebGL or dependencies.
function fit(){
 let xs=model.nodes.map(n=>n.x),ys=model.nodes.map(n=>n.y);
 if(!xs.length){xs=[0,10];ys=[0,4];}
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const dx=maxX-minX,dy=maxY-minY;span=Math.max(dx,dy,2);
 camera={x:(minX+maxX)/2,y:(minY+maxY)/2,scale:Math.max(3,Math.min((w-85)/Math.max(dx,span*.2),(h-105)/Math.max(dy,span*.2)))};
 draw();
}
const screen=(x,y)=>[w/2+(x-camera.x)*camera.scale,h/2-(y-camera.y)*camera.scale];
const world=(x,y)=>[camera.x+(x-w/2)/camera.scale,camera.y-(y-h/2)/camera.scale];
function line(a,b,color='#263f48',width=1,dash=[]){ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.setLineDash([]);}
function path(points,color,width=2,dash=[]){if(!points.length)return;ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.moveTo(...points[0]);points.slice(1).forEach(p=>ctx.lineTo(...p));ctx.stroke();ctx.setLineDash([]);}
function circle(p,r,fill,stroke,width=1){ctx.beginPath();ctx.arc(...p,r,0,Math.PI*2);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
function text(t,x,y,color='#314d55',size=12,align='center',back=true){ctx.font='600 '+size+'px system-ui';ctx.textAlign=align;ctx.textBaseline='middle';if(back){let tw=ctx.measureText(t).width;ctx.fillStyle='#f8fbfbe8';ctx.fillRect(align==='left'?x-3:align==='right'?x-tw-3:x-tw/2-3,y-size/2-2,tw+6,size+4);}ctx.fillStyle=color;ctx.fillText(t,x,y);}
function arrow(from,to,color,width=1.6){line(from,to,color,width);const a=Math.atan2(to[1]-from[1],to[0]-from[0]);path([[to[0]-8*Math.cos(a-.48),to[1]-8*Math.sin(a-.48)],to,[to[0]-8*Math.cos(a+.48),to[1]-8*Math.sin(a+.48)]],color,width);}
function momentArrow(p,m,col){if(!m)return;const r=19,sign=Math.sign(m),a0=sign>0?.4:Math.PI-.4,a1=sign>0?-Math.PI*1.12:Math.PI*2.12;ctx.beginPath();ctx.arc(p[0],p[1],r,a0,a1,sign>0);ctx.strokeStyle=col;ctx.lineWidth=1.7;ctx.stroke();const end=[p[0]+r*Math.cos(a1),p[1]+r*Math.sin(a1)],a=a1-sign*Math.PI/2;path([[end[0]-7*Math.cos(a-.5),end[1]-7*Math.sin(a-.5)],end,[end[0]-7*Math.cos(a+.5),end[1]-7*Math.sin(a+.5)]],col,1.7);}
function grid(){
 let step=Number($('grid').value)||.5;while(step*camera.scale<22)step*=2;while(step*camera.scale>95)step/=2;const [xl,yt]=world(0,0),[xr,yb]=world(w,h);
 for(let x=Math.ceil(xl/step)*step;x<=xr;x+=step){const p=screen(x,0);line([p[0],0],[p[0],h],Math.abs(x)<1e-8?'#a1bcc1':'#e3ecec',Math.abs(x)<1e-8?1.3:1);}
 for(let y=Math.ceil(yb/step)*step;y<=yt;y+=step){const p=screen(0,y);line([0,p[1]],[w,p[1]],Math.abs(y)<1e-8?'#a1bcc1':'#e3ecec',Math.abs(y)<1e-8?1.3:1);}
}
function support(n,p){
 if(n.support==='free')return;const [x,y]=p,col='#477c85';
 if(n.support==='fixed'){line([x-15,y+9],[x+15,y+9],col,3);for(let dx=-12;dx<=12;dx+=6)line([x+dx,y+9],[x+dx-5,y+16],col,1);line([x,y],[x,y+9],col,2);return;}
 const rotate=n.support==='rollerX',map=(dx,dy)=>rotate?[x+dy,y+dx]:[x+dx,y+dy];
 path([map(0,3),map(-10,16),map(10,16),map(0,3)],col,1.7);
 const roller=n.support!=='pin';
 if(roller){circle(map(-5,20),3,null,col);circle(map(5,20),3,null,col);}
 const g=roller?24:17;line(map(-14,g),map(14,g),col,1.5);
}
function getDirection(b,dir){const a=nd(b.i),z=nd(b.j),L=length(b),c=(z.x-a.x)/Math.max(1e-9,L),s=(z.y-a.y)/Math.max(1e-9,L);
 return dir==='gx'?[1,0]:dir==='gy'?[0,1]:dir==='lx'?[c,s]:[-s,c];}
function memberPoint(b,x){const a=nd(b.i),z=nd(b.j),L=length(b);return [a.x+(z.x-a.x)*x/L,a.y+(z.y-a.y)*x/L];}
function forceGlyph(p,fx,fy,magMax,col,label=true){
 const m=Math.hypot(fx,fy);if(m<1e-10)return;
 const len=22+38*m/Math.max(1e-10,magMax),tail=[p[0]-fx/m*len,p[1]+fy/m*len];arrow(tail,p,col,1.7);
 if(label)text((fx&&fy?'':fx?'Fx ':'Fy ')+fmt(m,2)+' kN',tail[0]+(fx>=0?-3:3),tail[1]-8,col,11);
}
function drawLoads(){
 const forceMax=Math.max(1,...model.loads.map(q=>q.type==='node'?Math.hypot(q.fx,q.fy):q.type==='point'?Math.abs(q.p):0));
 const distMax=Math.max(1,...model.loads.filter(q=>q.type==='dist').flatMap(q=>[Math.abs(q.q0),Math.abs(q.q1)]));
 for(const q of model.loads){
  const col=q.id===selectedLoad?'#be4d26':'#c3663d';
  if(q.type==='node'){
   const n=nd(q.node);if(!n)continue;const p=screen(n.x,n.y);
   if(q.fx){forceGlyph(p,q.fx,0,forceMax,col,false);text(fmt(q.fx,2)+' kN',p[0]-Math.sign(q.fx)*43,p[1]-8,col,11);}
   if(q.fy){forceGlyph(p,0,q.fy,forceMax,col,false);text(fmt(q.fy,2)+' kN',p[0]+8,p[1]+Math.sign(q.fy)*48,col,11,'left');}
   if(q.m){momentArrow(p,q.m,col);text(fmt(q.m,2)+' kN·m',p[0]+22,p[1]+23,col,11,'left');}
  }else{
   const b=mb(q.member);if(!b||length(b)<1e-9)continue;
   if(q.type==='moment'){const p=screen(...memberPoint(b,q.x));momentArrow(p,q.p,col);text(fmt(q.p,2)+' kN·m',p[0]+20,p[1]+24,col,11,'left');continue;}
   const [dx,dy]=getDirection(b,q.dir);
   if(q.type==='point'){
    const p=screen(...memberPoint(b,q.x));forceGlyph(p,dx*q.p,dy*q.p,forceMax,col,false);text(fmt(q.p,2)+' kN',p[0]-dx*Math.sign(q.p)*40+8,p[1]+dy*Math.sign(q.p)*40-8,col,11);
   }else{
    const count=Math.max(2,Math.min(16,Math.ceil(Math.abs(q.b-q.a)*camera.scale/33)));
    const tails=[];
    for(let i=0;i<=count;i++){const t=i/count,x=q.a+(q.b-q.a)*t,intensity=q.q0+(q.q1-q.q0)*t,p=screen(...memberPoint(b,x)),a=35*intensity/distMax,tail=[p[0]-dx*a,p[1]+dy*a];tails.push(tail);if(Math.abs(a)>3)arrow(tail,p,col,1.2);}
    path(tails,col,1.2);const label=q.q0===q.q1?fmt(q.q0,2):fmt(q.q0,2)+' → '+fmt(q.q1,2),center=tails[Math.floor(tails.length/2)];
    text(label+' kN/m',center[0]+(Math.abs(dx)>.7?0:8),center[1]-13,col,11);
   }
  }
 }
}
function nearestNode(px,py,tol=15){let best=null,d=tol;for(const n of model.nodes){const p=screen(n.x,n.y),a=Math.hypot(px-p[0],py-p[1]);if(a<d){d=a;best=n;}}return best;}
function nearestBar(px,py,tol=13){let best=null,d=tol;for(const b of model.members){const a=screen(nd(b.i).x,nd(b.i).y),z=screen(nd(b.j).x,nd(b.j).y),vx=z[0]-a[0],vy=z[1]-a[1],d2=vx*vx+vy*vy;if(d2<1e-9)continue;const t=Math.max(0,Math.min(1,((px-a[0])*vx+(py-a[1])*vy)/d2)),dd=Math.hypot(px-a[0]-t*vx,py-a[1]-t*vy);if(dd<d){d=dd;best={bar:b,t};}}return best;}
function drawDiagram(){
 if(!result||!['N','V','M'].includes(view))return;
 const max=Math.max(1e-12,...result.members.flatMap(m=>m.samples.map(s=>Math.abs(s[view])))),size=Math.min(80,h*.2)/max;
 for(const m of result.members){
  const base=s=>screen(m.a.x+m.c*s.x,m.a.y+m.s*s.x),offset=s=>{const p=base(s);return[p[0]-m.s*s[view]*size,p[1]-m.c*s[view]*size];};
  for(let i=1;i<m.samples.length;i++){
   const a=m.samples[i-1],b=m.samples[i],p=base(a),q=base(b),v=offset(a),z=offset(b);ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...v);ctx.lineTo(...z);ctx.lineTo(...q);ctx.closePath();ctx.fillStyle=(a[view]+b[view])>=0?'#279d9b40':'#d3884045';ctx.fill();line(v,z,(a[view]+b[view])>=0?'#238381':'#b96b30',2);
  }
  const high=m.samples.reduce((a,b)=>Math.abs(a[view])>=Math.abs(b[view])?a:b),p=offset(high);
  if(Math.abs(high[view])>max*.005)text(fmt(high[view],2),p[0],p[1]-10,high[view]>=0?'#1e7272':'#a45e2d',12);
 }
}
function deformationAmp(){return autoAmp*Number($('amp').value);}
function drawDeformed(){
 if(view!=='deformation'||!result)return;
 const amp=deformationAmp();
 for(const m of result.members){path(m.samples.map(s=>screen(m.a.x+m.c*s.x+amp*s.dx,m.a.y+m.s*s.x+amp*s.dy)),'#bd542f',2.4);}
 for(const n of result.nodes)circle(screen(n.x+amp*n.ux,n.y+amp*n.uy),3,'#bd542f',null);
}
function drawReactions(){
 if(view!=='reactions'||!result)return;const max=Math.max(1,...result.nodes.flatMap(n=>[Math.abs(n.Rx),Math.abs(n.Ry)])),col='#167a60';
 for(const n of result.nodes){const p=screen(n.x,n.y),t=1e-8;
 if(Math.abs(n.Rx)>t){forceGlyph(p,n.Rx,0,max,col,false);text('Rx '+fmt(n.Rx,2),p[0]-Math.sign(n.Rx)*40,p[1]+14,col,11);}
 if(Math.abs(n.Ry)>t){forceGlyph(p,0,n.Ry,max,col,false);text('Ry '+fmt(n.Ry,2),p[0]+9,p[1]+Math.sign(n.Ry)*50,col,11,'left');}
 if(Math.abs(n.M)>t){momentArrow(p,n.M,col);text('M '+fmt(n.M,2),p[0]+22,p[1]-17,col,11,'left');}
 }
}
function draw(){
 if(!ctx||w<2||h<2)return;ctx.clearRect(0,0,w,h);ctx.fillStyle='#f8fbfb';ctx.fillRect(0,0,w,h);grid();
 if(!model.nodes.length){text('Añade nudos con el botón + Nudo o desde el formulario.',w/2,h/2,'#54757d',12);return;}
 drawDiagram();
 for(const b of model.members){
  const a=nd(b.i),z=nd(b.j);if(!a||!z)continue;
  const p=screen(a.x,a.y),q=screen(z.x,z.y),selected=b.id===selectedMember;
  line(p,q,selected?'#218c9b':'#344f58',selected?4:2.6,view==='deformation'?[5,4]:[]);
  if(view==='geometry'){const x=(p[0]+q[0])/2,y=(p[1]+q[1])/2;text(b.id,x,y-10,selected?'#187581':'#627b82',11);}
  const dx=q[0]-p[0],dy=q[1]-p[1],L=Math.hypot(dx,dy);
  if(L>=15){if(b.releaseI&&!a.hinge)circle([p[0]+dx/L*10,p[1]+dy/L*10],4,'#fff','#b97635',2);if(b.releaseJ&&!z.hinge)circle([q[0]-dx/L*10,q[1]-dy/L*10],4,'#fff','#b97635',2);}
 }
 if(view==='geometry')drawLoads();
 for(const n of model.nodes){
  const p=screen(n.x,n.y),active=n.id===selectedNode||n.id===barFirst;
  support(n,p);circle(p,n.hinge?6:active?5.5:3.7,n.hinge?'#fff':active?'#218c9b':'#294a54',n.hinge?'#b97635':active?'#fff':null,2);
  text(n.id,p[0]+8,p[1]-12,active?'#146e7a':'#314d55',11,'left');
 }
 drawReactions();drawDeformed();
 if(tool==='member'&&barFirst&&hover){const a=nd(barFirst);if(a)line(screen(a.x,a.y),hover,'#218c9b',2,[5,4]);}
}
function resize(){const rect=canvas.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);if(rect.width<1||rect.height<1)return;const first=w===1;w=rect.width;h=rect.height;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);if(first)fit();else draw();}
new ResizeObserver(resize).observe($('plot-wrap'));
$('fit').onclick=fit;$('zoom-in').onclick=()=>{camera.scale=Math.min(10000,camera.scale*1.25);draw();};$('zoom-out').onclick=()=>{camera.scale=Math.max(.2,camera.scale/1.25);draw();};
$('grid').onchange=()=>{gridStep=Number($('grid').value);draw();};
function point(e){const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];}
canvas.addEventListener('wheel',e=>{e.preventDefault();const p=point(e),before=world(...p);camera.scale=Math.max(.2,Math.min(10000,camera.scale*Math.exp(-e.deltaY*.001)));const after=world(...p);camera.x+=before[0]-after[0];camera.y+=before[1]-after[1];draw();},{passive:false});
canvas.addEventListener('pointerdown',e=>{const p=point(e);drag={p,prev:p,moved:false};canvas.setPointerCapture?.(e.pointerId);});
canvas.addEventListener('pointermove',e=>{
 const p=point(e),[x,y]=world(...p);hover=p;$('cursor').textContent='X '+fmt(x,2)+' · Y '+fmt(y,2);
 if(drag){if(Math.hypot(p[0]-drag.p[0],p[1]-drag.p[1])>5)drag.moved=true;if(drag.moved&&(tool==='pan'||tool==='select')){camera.x-=(p[0]-drag.prev[0])/camera.scale;camera.y+=(p[1]-drag.prev[1])/camera.scale;}drag.prev=p;}
 if(drag?.moved||tool==='member')draw();
 const hit=result&&view!=='geometry'?nearestBar(...p,22):null,tip=$('plot-tip');
 if(hit&&!drag){const m=result.members.find(b=>b.id===hit.bar.id),s=sectionAt(m,hit.t*m.L);tip.hidden=false;tip.textContent=m.id+' · x = '+fmt(s.x,2)+' m\nN '+fmt(s.N,2)+' kN · V '+fmt(s.V,2)+' kN\nM '+fmt(s.M,2)+' kN·m';tip.style.left=Math.max(4,Math.min(w-165,p[0]+12))+'px';tip.style.top=Math.max(4,Math.min(h-90,p[1]+12))+'px';}else tip.hidden=true;
});
canvas.addEventListener('pointercancel',()=>{drag=null;hover=null;draw();});
canvas.addEventListener('pointerleave',()=>{$('plot-tip').hidden=true;hover=null;});
canvas.addEventListener('pointerup',e=>{const p=point(e),moved=drag?.moved;drag=null;if(moved||tool==='pan')return;action(()=>{
 const n=nearestNode(...p),b=nearestBar(...p);
 if(tool==='node'){
  if(n){selectNode(n.id);return;}let[x,y]=world(...p);if($('snap').checked){x=Math.round(x/gridStep)*gridStep;y=Math.round(y/gridStep)*gridStep;}addNode(Number(x.toFixed(5)),Number(y.toFixed(5)));return;
 }
 if(tool==='member'){
  if(!n){message('Pulsa sobre un nudo para conectar la barra.','bad');return;}
  if(!barFirst){barFirst=n.id;$('plot-hint').textContent='Inicio '+n.id+'. Ahora selecciona el nudo final.';draw();}
  else{const first=barFirst;barFirst=null;addMember(first,n.id,properties());$('plot-hint').textContent='Barra creada. Selecciona otro nudo inicial.';}return;
 }
 if(n){selectNode(n.id);return;}if(b){selectMember(b.bar.id);if(result){$('query-bar').value=b.bar.id;$('query-x').value=(b.t*length(b.bar)).toFixed(3);updateQuery();}return;}
 selectedNode=selectedMember=null;updateLists();draw();
});});
function setView(v){if(v!=='geometry'&&!result)return;view=v;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));$('scale-controls').hidden=view!=='deformation';$('amp-value').textContent='×'+fmt(deformationAmp(),1);draw();}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$('amp').oninput=()=>{$('amp-value').textContent='×'+fmt(deformationAmp(),1);draw();};
function metric(label,value){const d=document.createElement('div');d.className='metric';const small=document.createElement('small');small.textContent=label;const big=document.createElement('strong');big.textContent=value;d.append(small,big);return d;}
function table(target,headers,rows){const t=document.createElement('table'),thead=document.createElement('thead'),tr=document.createElement('tr');for(const v of headers){const th=document.createElement('th');th.textContent=v;tr.append(th);}thead.append(tr);t.append(thead);const body=document.createElement('tbody');for(const row of rows){const r=document.createElement('tr');for(const v of row){const td=document.createElement('td');td.textContent=v;r.append(td);}body.append(r);}t.append(body);$(target).replaceChildren(t);}
function extrema(m,key){const vs=m.samples.map(s=>s[key]);return[Math.min(...vs),Math.max(...vs)];}
function updateQuery(){
 if(!result)return;const m=result.members.find(b=>b.id===$('query-bar').value)??result.members[0];let x=Number($('query-x').value);
 $('query-x').max=String(m.L);if(!Number.isFinite(x)||x<0||x>m.L+1e-8){$('query-value').textContent='Introduce x entre 0 y '+fmt(m.L,3)+' m.';return;}
 const s=sectionAt(m,x,$('query-side').value);$('query-value').textContent='N = '+fmt(s.N)+' kN    ·    V = '+fmt(s.V)+' kN    ·    M = '+fmt(s.M)+' kN·m\nUx = '+fmt(1000*s.dx,4)+' mm    ·    Uy = '+fmt(1000*s.dy,4)+' mm    ·    θ = '+fmt(s.rot*1000,4)+' mrad';
}
$('query-bar').onchange=()=>{$('query-x').value=0;updateQuery();};$('query-x').oninput=updateQuery;$('query-side').onchange=updateQuery;
function updateResultUI(){
 for(const b of document.querySelectorAll('[data-view]')){b.disabled=b.dataset.view!=='geometry'&&!result;b.setAttribute('aria-pressed',String(b.dataset.view===view));}
 $('csv').disabled=!result;$('summary').hidden=$('query').hidden=$('tables').hidden=!result;$('scale-controls').hidden=view!=='deformation';
 if(!result)return;
 const peak=k=>Math.max(0,...result.members.flatMap(m=>m.samples.map(s=>Math.abs(s[k]))));
 const maxU=Math.max(0,...result.members.flatMap(m=>m.samples.map(s=>Math.hypot(s.dx,s.dy))));
 autoAmp=maxU?Math.max(.01,Math.min(1e6,span*.12/maxU)):1;
 $('amp-value').textContent='×'+fmt(deformationAmp(),1);
 $('summary').replaceChildren(metric('Máx. |N| (kN)',fmt(peak('N'),2)),metric('Máx. |V| (kN)',fmt(peak('V'),2)),metric('Máx. |M| (kN·m)',fmt(peak('M'),2)),metric('Máx. |u| (mm)',fmt(maxU*1000,3)));
 table('node-results',['Nudo','Rx (kN)','Ry (kN)','M (kN·m)','Ux (mm)','Uy (mm)','θ (mrad)'],result.nodes.map(n=>[n.id,fmt(n.Rx),fmt(n.Ry),fmt(n.M),fmt(n.ux*1000,4),fmt(n.uy*1000,4),n.theta===null?'Rótula':fmt(n.theta*1000,4)]));
 table('member-results',['Barra','L (m)','N mín.','N máx.','V mín.','V máx.','M mín.','M máx.','M i','M j'],result.members.map(m=>[m.id,fmt(m.L),...['N','V','M'].flatMap(k=>extrema(m,k).map(v=>fmt(v))),fmt(sectionAt(m,0).M),fmt(sectionAt(m,m.L,'left').M)]));
 optionList($('query-bar'),result.members.map(m=>[m.id,m.id+' · '+m.i+'–'+m.j]),selectedMember);$('query-x').value=0;updateQuery();
}
function calculate(){try{result=solveFrame(model);view='M';updateResultUI();setView('M');message('Cálculo completado · equilibrio residual '+result.maxResidual.toExponential(1)+' (kN / kN·m) · extremos muestreados.','good');}catch(e){result=null;view='geometry';updateResultUI();message(e.message,'bad');draw();}}
$('solve').onclick=calculate;
$('csv').onclick=()=>{if(!result)return;const num=n=>n===null?'':Number(n.toPrecision(10)).toString().replace('.',',');const rows=['Nudos;Rx (kN);Ry (kN);M (kN·m);Ux (mm);Uy (mm);Giro (mrad)'];for(const n of result.nodes)rows.push([n.id,...[n.Rx,n.Ry,n.M,n.ux*1000,n.uy*1000,n.theta===null?null:1000*n.theta].map(num)].join(';'));rows.push('','Barra;x (m);Lado;N (kN);V (kN);M (kN·m);Ux (mm);Uy (mm);Giro (mrad)');for(const m of result.members)for(const s of m.samples)rows.push([m.id,num(s.x),s.side,...[s.N,s.V,s.M,s.dx*1000,s.dy*1000,s.rot*1000].map(num)].join(';'));download('\ufeff'+rows.join('\r\n')+'\r\n','StrucVerse_resultados_2D.csv','text/csv;charset=utf-8');};
refreshSelectors();updateLists();clearNode();clearMember();clearLoad();switchTab('nodes');resize();fit();
