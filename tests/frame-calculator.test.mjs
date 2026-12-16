import test from 'node:test';
import assert from 'node:assert/strict';
import {solveFrame,sectionAt} from '../public/calculador/solver.mjs';
const m=(id,i,j,extra={})=>({id,i,j,E:210,A:30,I:8000,...extra});
const n=(id,x,y,support='free',extra={})=>({id,x,y,support,...extra});
const close=(actual,expected,tol=1e-7)=>assert.ok(Math.abs(actual-expected)<tol*Math.max(1,Math.abs(expected)),actual+' != '+expected);
const beam=(loads,support='pin',right='rollerY',L=6,extra={})=>solveFrame({nodes:[n('A',0,0,support),n('B',L,0,right)],members:[m('1','A','B',extra)],loads});
test('simply supported beam with uniform load: reactions, shear, sagging moment and exact deflection',()=>{
 const r=beam([{type:'dist',member:'1',dir:'gy',a:0,b:6,q0:-10,q1:-10}]);
 close(r.nodes[0].Ry,30);close(r.nodes[1].Ry,30);
 const e=r.members[0],mid=sectionAt(e,3);
 close(mid.V,0);close(mid.M,45);close(mid.uy,-5*10*6**4/(384*e.EI));close(sectionAt(e,0).M,0);close(sectionAt(e,6).M,0);
});
test('interior point force with shear jump, exact reactions and moment',()=>{
 const r=beam([{type:'point',member:'1',dir:'gy',x:2,p:-12}]),e=r.members[0];
 close(r.nodes[0].Ry,8);close(r.nodes[1].Ry,4);
 close(sectionAt(e,2,'left').V,8);close(sectionAt(e,2).V,-4);close(sectionAt(e,2).M,16);
});
test('trapezoidal partial load and triangular limit',()=>{
 let r=beam([{type:'dist',member:'1',dir:'gy',a:0,b:5,q0:-2,q1:-6}],'pin','rollerY',5);
 close(r.nodes[0].Ry,25/3);close(r.nodes[1].Ry,35/3);
 r=beam([{type:'dist',member:'1',dir:'gy',a:1,b:5,q0:0,q1:-8}]);
 close(r.nodes[0].Ry,16*(6-(1+8/3))/6);close(r.nodes[0].Ry+r.nodes[1].Ry,16);
});
test('cantilever with point load and end couple; exact displacement',()=>{
 let r=beam([{type:'node',node:'B',fx:0,fy:-12,m:0}],'fixed','free'),e=r.members[0];
 close(r.nodes[0].Ry,12);close(r.nodes[0].M,72);
 close(sectionAt(e,6).uy,-12*6**3/(3*e.EI));close(sectionAt(e,6).uy,r.nodes[1].uy);
 r=beam([{type:'moment',member:'1',x:3,p:7}],'fixed','free');e=r.members[0];
 close(r.nodes[0].M,-7);close(sectionAt(e,3,'left').M,7);close(sectionAt(e,3,'right').M,0);
});
test('released member ends have zero moments and reproduce simply supported beam',()=>{
 const r=beam([{type:'dist',member:'1',dir:'gy',a:0,b:6,q0:-10,q1:-10}],'pin','rollerY',6,{releaseI:true,releaseJ:true});
 close(r.members[0].e[2],0);close(r.members[0].e[5],0);close(sectionAt(r.members[0],3).M,45);
 assert.equal(r.nodes[0].theta,null);
});
test('Gerber beam with internal hinge transmits shear but no moment',()=>{
 const r=solveFrame({nodes:[n('A',0,0,'fixed'),n('B',4,0,'free',{hinge:true}),n('C',8,0,'rollerY')],members:[m('1','A','B'),m('2','B','C')],loads:[{type:'dist',member:'2',dir:'gy',a:0,b:4,q0:-10,q1:-10}]});
 close(r.nodes[0].Ry,20);close(r.nodes[2].Ry,20);close(r.nodes[0].M,80);
 close(r.members[0].e[5],0);close(r.members[1].e[2],0);
 close(sectionAt(r.members[0],4).dy,r.nodes[1].uy);close(sectionAt(r.members[1],0).dy,r.nodes[1].uy);
});
test('portal frame with global loads: complete force and moment equilibrium',()=>{
 const r=solveFrame({nodes:[n('A',0,0,'fixed'),n('B',0,3),n('C',6,3),n('D',6,0,'fixed')],members:[m('1','A','B'),m('2','B','C'),m('3','D','C')],loads:[{type:'dist',member:'2',dir:'gy',a:0,b:6,q0:-10,q1:-10},{type:'node',node:'C',fx:5,fy:0,m:0}]});
 close(r.nodes[0].Rx+r.nodes[3].Rx,-5);close(r.nodes[0].Ry+r.nodes[3].Ry,60);
 close(r.nodes[0].M+r.nodes[3].M+6*r.nodes[3].Ry,195);
 for(const e of r.members){const s=sectionAt(e,e.L);const end=r.nodes.find(n=>n.id===e.j);close(s.dx,end.ux);close(s.dy,end.uy);}
});
test('unstable mechanism and unsupported moment rejected',()=>{
 assert.throws(()=>beam([],'free','free'),/inestable|mecanismo/);
 assert.throws(()=>beam([{type:'node',node:'A',fx:0,fy:0,m:5}],'pin','rollerY',6,{releaseI:true,releaseJ:true}),/rótula/);
});
test('two-span continuous beam: hogging moment and support reactions',()=>{
 const r=solveFrame({nodes:[n('A',0,0,'pin'),n('B',5,0,'rollerY'),n('C',10,0,'rollerY')],members:[m('1','A','B'),m('2','B','C')],loads:['1','2'].map(member=>({type:'dist',member,dir:'gy',a:0,b:5,q0:-8,q1:-8}))});
 close(r.nodes[0].Ry,15);close(r.nodes[1].Ry,50);close(r.nodes[2].Ry,15);
 close(sectionAt(r.members[0],5,'left').M,-25);close(sectionAt(r.members[1],0).M,-25);
});
test('inclined cantilever: transformation and axial elongation',()=>{
 const r=solveFrame({nodes:[n('A',0,0,'fixed'),n('B',3,4)],members:[m('1','A','B')],loads:[{type:'point',member:'1',dir:'lx',x:5,p:20}]});
 const b=r.members[0];close(r.nodes[0].Rx,-12);close(r.nodes[0].Ry,-16);close(r.nodes[0].M,0);
 close(sectionAt(b,4).N,20);close(sectionAt(b,5,'left').ux,100/b.EA);
 close(r.nodes[1].ux,60/b.EA);close(r.nodes[1].uy,80/b.EA);
});
