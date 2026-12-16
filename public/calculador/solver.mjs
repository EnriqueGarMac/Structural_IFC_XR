// Linear elastic planar Euler–Bernoulli frame, kN, m, rad.
// User properties: E [GPa], A [cm²], I [cm⁴]. Positive global Y upward.
const zeros=n=>Array(n).fill(0);
const matrix=n=>Array.from({length:n},()=>zeros(n));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const mul=(A,x)=>A.map(row=>dot(row,x));
const trans=A=>A[0].map((_,i)=>A.map(r=>r[i]));
const mm=(A,B)=>{const Bt=trans(B);return A.map(r=>Bt.map(c=>dot(r,c)));};
const finite=(v,label)=>{const n=Number(v);if(v===''||v===null||!Number.isFinite(n))throw Error(label+' debe ser un número.');return n;};
const positive=(v,label)=>{const n=finite(v,label);if(n<=0)throw Error(label+' debe ser positivo.');return n;};
const GLX=[-.8611363115940526,-.3399810435848563,.3399810435848563,.8611363115940526];
const GLW=[.3478548451374539,.6521451548625461,.6521451548625461,.3478548451374539];
function integrate(a,b,fn){
 if(b<=a)return 0;
 const h=(b-a)/2,m=(b+a)/2;
 return h*GLX.reduce((s,t,i)=>s+GLW[i]*fn(m+h*t),0);
}
function solve(A,b){
 const n=b.length;if(!n)return [];
 // Scale translational and rotational equations by their diagonal stiffness.
 const d=A.map((r,i)=>Math.sqrt(Math.abs(r[i])));
 if(d.some(v=>!Number.isFinite(v)||v===0))throw Error('Estructura inestable: revisa apoyos, rótulas y conectividad.');
 const a=A.map((r,i)=>r.map((v,j)=>v/(d[i]*d[j])).concat(b[i]/d[i]));
 for(let i=0;i<n;i++){
  let p=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;
  if(Math.abs(a[p][i])<1e-10)throw Error('Estructura inestable o mecanismo: revisa apoyos, rótulas y barras.');
  [a[i],a[p]]=[a[p],a[i]];
  for(let j=i+1;j<n;j++){
   const k=a[j][i]/a[i][i];if(k===0)continue;
   for(let c=i;c<=n;c++)a[j][c]-=k*a[i][c];
  }
 }
 const x=zeros(n);
 for(let i=n-1;i>=0;i--){let t=a[i][n];for(let j=i+1;j<n;j++)t-=a[i][j]*x[j];x[i]=t/a[i][i];}
 return x.map((v,i)=>v/d[i]);
}
const presets={free:[false,false,false],pin:[true,true,false],rollerY:[false,true,false],rollerX:[true,false,false],fixed:[true,true,true]};
export const SUPPORTS=Object.freeze(presets);
function memberStiffness(EA,EI,L){
 const a=EA/L,b=12*EI/L**3,c=6*EI/L**2,d=4*EI/L,e=2*EI/L;
 return [[a,0,0,-a,0,0],[0,b,c,0,-b,c],[0,c,d,0,-c,e],[-a,0,0,a,0,0],[0,-b,-c,0,b,-c],[0,c,e,0,-c,d]];
}
function transform(c,s){
 return [[c,s,0,0,0,0],[-s,c,0,0,0,0],[0,0,1,0,0,0],[0,0,0,c,s,0],[0,0,0,-s,c,0],[0,0,0,0,0,1]];
}
function shape(x,L){
 const t=x/L,t2=t*t,t3=t2*t;
 return {ax:[1-t,0,0,t,0,0],
   bend:[0,1-3*t2+2*t3,L*(t-2*t2+t3),0,3*t2-2*t3,L*(-t2+t3)],
   rot:[0,(-6*t+6*t2)/L,1-4*t+3*t2,0,(6*t-6*t2)/L,-2*t+3*t2]};
}
function localDirection(dir,c,s){
 switch(dir){
 case 'gx':return [c,-s];case 'gy':return [s,c];case 'lx':return [1,0];case 'ly':return [0,1];
 default:throw Error('Dirección de carga no válida.');
 }
}
function normalizeMemberLoad(load,L,c,s){
 const position=(v,label)=>{const x=finite(v,label);if(x<0||x>L+1e-9)throw Error(label+' está fuera de la barra (L = '+L.toFixed(3)+' m).');return Math.min(x,L);};
 if(load.type==='point'){
  const x=position(load.x,'Posición de carga puntual'),[dx,dy]=localDirection(load.dir,c,s),p=finite(load.p,'Carga puntual');
  return {type:'point',x,px:p*dx,py:p*dy,m:0};
 }
 if(load.type==='moment')return {type:'point',x:position(load.x,'Posición del momento'),px:0,py:0,m:finite(load.p,'Momento')};
 if(load.type==='dist'){
  const a=position(load.a,'Inicio de carga distribuida'),b=position(load.b,'Fin de carga distribuida');
  if(b<=a)throw Error('El fin de una carga distribuida debe ser mayor que su inicio.');
  const q0=finite(load.q0,'q inicial'),q1=finite(load.q1,'q final'),[dx,dy]=localDirection(load.dir,c,s);
  return {type:'dist',a,b,q0,q1,dx,dy};
 }
 throw Error('Tipo de carga en barra no válido.');
}
const qAt=(l,x)=>l.q0+(l.q1-l.q0)*(x-l.a)/(l.b-l.a);
function equivalentLoads(loads,L){
 const f=zeros(6);
 for(const l of loads){
  if(l.type==='point'){
   const n=shape(l.x,L);
   for(let i=0;i<6;i++)f[i]+=l.px*n.ax[i]+l.py*n.bend[i]+l.m*n.rot[i];
  }else for(let i=0;i<6;i++){
   f[i]+=integrate(l.a,l.b,x=>{const n=shape(x,L);return qAt(l,x)*(l.dx*n.ax[i]+l.dy*n.bend[i]);});
  }
 }
 return f;
}
function condense(k,f,released){
 const active=[0,1,2,3,4,5].filter(i=>!released.includes(i));
 if(!released.length)return {k,f,recover:u=>u.slice()};
 const rr=released.map(i=>released.map(j=>k[i][j]));
 const ra=released.map(i=>active.map(j=>k[i][j]));
 const fr=released.map(i=>f[i]);
 const X=active.map((_,j)=>solve(rr,ra.map(r=>r[j]))),z=solve(rr,fr);
 const kc=matrix(6),fc=zeros(6);
 for(const i of active){
  const ar=released.map(j=>k[i][j]);
  fc[i]=f[i]-dot(ar,z);
  active.forEach((j,jj)=>{kc[i][j]=k[i][j]-dot(ar,X[jj]);});
 }
 return {k:kc,f:fc,recover:u=>{
  const out=u.slice();const a=active.map(i=>u[i]);
  const r=solve(rr,fr.map((v,i)=>v-dot(ra[i],a)));
  released.forEach((j,i)=>{out[j]=r[i];});return out;
 }};
}
// Integrate the exact section resultants of a member rather than interpolating
// end forces. Left/right samples at point loads preserve jumps in N/V/M.
export function sectionAt(member,x,side='right'){
 x=Math.max(0,Math.min(member.L,x));
 const {e,u,EA,EI,loads}=member;
 const moment=(axis,p)=>{
  let acc=0;
  for(const l of loads){
   if(l.type==='point'){
    if(l.x<x-1e-10||(Math.abs(l.x-x)<=1e-10&&side==='right')){
     const v=axis==='x'?l.px:axis==='y'?l.py:l.m;
     acc+=v*(p===0?1:Math.max(0,x-l.x)**p);
    }
   }else if(axis!=='m')acc+=(axis==='x'?l.dx:l.dy)*integrate(l.a,Math.min(x,l.b),t=>qAt(l,t)*(p===0?1:(x-t)**p));
  }
  return acc;
 };
 const N=-e[0]-moment('x',0);
 const V=e[1]+moment('y',0);
 const M=-e[2]+e[1]*x+moment('y',1)-moment('m',0);
 const ux=u[0]+(-e[0]*x-moment('x',1))/EA;
 const uy=u[1]+u[2]*x+(-e[2]*x*x/2+e[1]*x**3/6+moment('y',3)/6-moment('m',2)/2)/EI;
 const rot=u[2]+(-e[2]*x+e[1]*x*x/2+moment('y',2)/2-moment('m',1))/EI;
 return {x,side,N,V,M,ux,uy,rot,dx:member.c*ux-member.s*uy,dy:member.s*ux+member.c*uy};
}
export function sampleMember(member,n=100){
 const xs=new Set(Array.from({length:n+1},(_,i)=>member.L*i/n));
 const jumps=member.loads.filter(l=>l.type==='point').map(l=>l.x);
 for(const l of member.loads){if(l.type==='point')xs.add(l.x);else{xs.add(l.a);xs.add(l.b);}}
 return [...xs].sort((a,b)=>a-b).flatMap(x=>{
  const jump=jumps.some(j=>Math.abs(j-x)<1e-10);
  if(jump&&x>1e-10&&x<member.L-1e-10)return [sectionAt(member,x,'left'),sectionAt(member,x,'right')];
  return [sectionAt(member,x,x>=member.L-1e-10?'left':'right')];
 });
}
export function solveFrame(model){
 if(!model||!Array.isArray(model.nodes)||!Array.isArray(model.members)||!Array.isArray(model.loads))throw Error('Modelo no válido.');
 if(model.nodes.length<2||model.members.length<1)throw Error('Define al menos dos nudos y una barra.');
 if(model.nodes.length>100||model.members.length>200||model.loads.length>500)throw Error('Límite docente: 100 nudos, 200 barras y 500 cargas.');
 const nodes=model.nodes.map(n=>{
  if(typeof n.id!=='string'||!n.id||!Object.hasOwn(presets,n.support))throw Error('Nudo o apoyo no válido.');
  return {...n,x:finite(n.x,'X de '+n.id),y:finite(n.y,'Y de '+n.id)};
 });
 const ids=new Map(nodes.map((n,i)=>[n.id,i]));if(ids.size!==nodes.length)throw Error('Hay identificadores de nudo duplicados.');
 const mids=new Set(model.members.map(m=>m.id));if(mids.size!==model.members.length)throw Error('Hay identificadores de barra duplicados.');
 const n=nodes.length*3,K=matrix(n),F=zeros(n),members=[];
 const attached=new Set(),hasRot=Array(nodes.length).fill(false);
 for(const l of model.loads){
  if(l.type==='node'){
   const i=ids.get(l.node);if(i===undefined)throw Error('Carga en nudo inexistente.');
   F[i*3]+=finite(l.fx,'Fx');F[i*3+1]+=finite(l.fy,'Fy');F[i*3+2]+=finite(l.m,'Momento');
  }else if(!mids.has(l.member))throw Error('Carga en barra inexistente.');
 }
 for(const m of model.members){
  const i=ids.get(m.i),j=ids.get(m.j);
  if(i===undefined||j===undefined||i===j)throw Error('Conectividad no válida en '+m.id+'.');
  const a=nodes[i],b=nodes[j],L=Math.hypot(b.x-a.x,b.y-a.y);
  if(L<1e-6)throw Error('Longitud nula en '+m.id+'.');
  attached.add(i);attached.add(j);
  const c=(b.x-a.x)/L,s=(b.y-a.y)/L,E=positive(m.E,'E de '+m.id)*1e6,
    EA=E*positive(m.A,'A de '+m.id)*1e-4,EI=E*positive(m.I,'I de '+m.id)*1e-8;
  const loads=model.loads.filter(l=>l.type!=='node'&&l.member===m.id).map(l=>normalizeMemberLoad(l,L,c,s));
  const k=memberStiffness(EA,EI,L),f=equivalentLoads(loads,L),released=[];
  if(m.releaseI||a.hinge)released.push(2);else hasRot[i]=true;
  if(m.releaseJ||b.hinge)released.push(5);else hasRot[j]=true;
  const condensed=condense(k,f,released),T=transform(c,s),TT=trans(T),
    Kg=mm(mm(TT,condensed.k),T),Fg=mul(TT,condensed.f),dof=[i*3,i*3+1,i*3+2,j*3,j*3+1,j*3+2];
  dof.forEach((p,r)=>{F[p]+=Fg[r];dof.forEach((q,col)=>K[p][q]+=Kg[r][col]);});
  members.push({...m,a,b,L,c,s,EA,EI,k,f,loads,T,dof,condensed,released});
 }
 if(attached.size!==nodes.length)throw Error('Hay nudos sin barras conectadas.');
 const free=[],fixed=[],inactive=[];
 nodes.forEach((nd,i)=>presets[nd.support].forEach((fix,j)=>{
  const d=i*3+j;
  if(fix)fixed.push(d);
  else if(j===2&&!hasRot[i]){
   if(Math.abs(F[d])>1e-9)throw Error('No se puede aplicar un momento nodal en una rótula sin barra que transmita giro: '+nd.id+'.');
   inactive.push(d);
  }else free.push(d);
 }));
 const displ=zeros(n),sol=solve(free.map(i=>free.map(j=>K[i][j])),free.map(i=>F[i]));
 free.forEach((d,i)=>displ[d]=sol[i]);
 const residual=mul(K,displ).map((v,i)=>v-F[i]);
 const reaction=nodes.map((nd,i)=>({id:nd.id,x:nd.x,y:nd.y,support:nd.support,
  Rx:presets[nd.support][0]?residual[i*3]:0,Ry:presets[nd.support][1]?residual[i*3+1]:0,M:presets[nd.support][2]?residual[i*3+2]:0,
  ux:displ[i*3],uy:displ[i*3+1],theta:inactive.includes(i*3+2)?null:displ[i*3+2]}));
 for(const m of members){
  m.u=m.condensed.recover(mul(m.T,m.dof.map(i=>displ[i])));
  m.e=mul(m.k,m.u).map((v,i)=>v-m.f[i]);
  m.samples=sampleMember(m);
 }
 return {nodes:reaction,members,maxResidual:Math.max(0,...free.map(i=>Math.abs(residual[i])))};
}
