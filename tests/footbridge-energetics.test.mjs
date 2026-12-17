import test from 'node:test';
import assert from 'node:assert/strict';
import {FOOTBRIDGE,FootbridgePractice,validGroup,groupValidationError,MAX_PRACTICE_STUDENTS} from '../src/footbridge-energetics.mjs';
test('pedestrian load is conserved on a 30 m side truss',()=>{
 assert.equal(FOOTBRIDGE.nodes.length,22);assert.equal(FOOTBRIDGE.bars.length,41);
 assert.equal(FOOTBRIDGE.loads.reduce((s,l)=>s+l.fz_kN,0),-225);
 assert.equal(FOOTBRIDGE.loads.reduce((s,l)=>s+l.fx_kN,0),22.5);
 assert.equal(FOOTBRIDGE.loads[0].fz_kN,-11.25);
});
test('wrong auxiliary load can be calculated but does not advance; teacher completes the actual solver flow',()=>{
 const p=new FootbridgePractice();p.teacherPass();p.next();
 p.selectNode('L03');p.choose('z',1);p.calculate();assert.equal(p.virtual.correct,false);p.next();assert.equal(p.stage,'virtual');
 for(let i=0;i<7&&!p.done;i++)assert.ok(p.teacherPass());
 assert.ok(p.done);assert.equal(p.rows().length,41);
 assert.ok(Math.abs(p.expected('z'))>0);assert.ok(Math.abs(p.expected('x'))>0);
 const d=p.real.displacements;const W=FOOTBRIDGE.loads.reduce((s,l)=>{const u=d.find(n=>n.nodeId===l.nodeId);return s+(l.fx_kN*u.ux_m+l.fz_kN*u.uz_m)/2;},0);
 const U=p.rows().reduce((s,r)=>s+r.N*r.N*r.L/(2*r.E*r.A),0);
 assert.ok(Math.abs(W-U)<1e-8);
});
test('group requires full names; Gmail is optional',()=>{assert.equal(validGroup(['Ana Pérez'],'ana@gmail.com','B'),true);assert.equal(validGroup(['Ana Pérez'],'ana@example.org','B'),false);assert.equal(validGroup(['Ana'],'a@gmail.com','B'),false);});
test('export is locked until all three states are correct, including teacher mode',()=>{const p=new FootbridgePractice();p.teacherPass();assert.equal(p.tablesReady,false);assert.equal(p.csv(),'');p.teacherPass();p.teacherPass();assert.equal(p.tablesReady,false);p.teacherPass();p.teacherPass();assert.equal(p.tablesReady,true);const rows=p.csv().split('\r\n');assert.equal(rows.length,42);assert.ok(rows.slice(1).every(row=>row.split(';').length===7&&row.split(';').every(v=>v!=='')));assert.ok(!p.csv().includes('Ux_mm'));});

test('course group is required',()=>{for(const group of ['A','B','C'])assert.equal(validGroup(['Ana Pérez'],'ana@gmail.com',group),true);for(const group of ['',undefined,'D'])assert.equal(validGroup(['Ana Pérez'],'ana@gmail.com',group),false);});

test('Castigliano axial force is affine in P and equals the actual axial force at P0',()=>{
 const p=new FootbridgePractice();while(!p.done)assert.ok(p.teacherPass());
 for(const r of p.rows()){
  assert.ok(Math.abs(r.NP0-(r.a+r.b*p.param.P0))<1e-10);
  assert.ok(Math.abs(r.NP0-r.N)<1e-8);
 }
 assert.match(p.csv(),/N real \[kN\];N virtual \[kN\];dN\/dP \[-\]/);
 assert.match(p.axialCSV(),/Barra;L \[m\];A \[m2\];E \[kN\/m2\];N real \[kN\]/);
 assert.match(p.nodalCSV(),/Nudo;Fx \[kN\];Fz \[kN\];Ux \[mm\];Uz \[mm\]/);
});

test('exported auxiliary columns retain the chosen signs for either direction',()=>{
 for(const sign of [-1,1]){
  const p=new FootbridgePractice();p.teacherPass();p.next();p.selectNode('L05');p.choose('z',sign);p.calculate();p.next();p.selectNode('U03');p.choose('x',sign);p.calculate();
  const rows=p.csv().split('\r\n').slice(1).map(l=>l.split(';').slice(1).map(Number));
  assert.ok(rows.every(r=>r.every(Number.isFinite)));
  const z=rows.reduce((s,[L,A,E,N,n])=>s+N*n*L/(E*A),0)*1000;
  const x=rows.reduce((s,[L,A,E,N,n,b])=>s+N*b*L/(E*A),0)*1000;
  assert.ok(Math.abs(sign*z-p.expected('z'))<1e-6);assert.ok(Math.abs(sign*x-p.expected('x'))<1e-6);
  assert.ok(Math.abs(rows[0][4]-p.rows()[0].n)<1e-9);assert.ok(Math.abs(rows[0][5]-p.rows()[0].b)<1e-9);
  assert.ok(!p.csv().includes(','));
 }
});

test('registration identifies the specific invalid field',()=>{
 assert.match(groupValidationError(['Ana Pérez'],'ana@gmail.com',''),/grupo/);
 assert.match(groupValidationError(['Ana'],'ana@gmail.com','B'),/apellido/);
 assert.match(groupValidationError(['Ana Pérez'],'ana@ugr.es','B'),/@gmail.com/);
 assert.equal(groupValidationError(['Ana Pérez'],' ANA@gmail.com ','B'),'');
});

test('revisiting Part II preserves the editable answer and locks invalidated exports',()=>{
 const p=new FootbridgePractice();assert.equal(p.previous(),false);
 while(!p.done)assert.ok(p.teacherPass());
 const x=p.answers.x,z=p.answers.z;
 assert.ok(p.previous());assert.equal(p.stage,'answerX');assert.equal(Number(p.value),x);assert.equal(p.answers.z,z);assert.equal(p.nodalCSV(),'');
 assert.ok(p.previous());assert.equal(p.stage,'answerZ');assert.equal(Number(p.value),z);
 assert.ok(p.previous());assert.equal(p.stage,'parameter');assert.equal(p.node,'U03');assert.equal(p.direction.axis,'x');assert.equal(p.tablesReady,false);assert.equal(p.csv(),'');
 assert.ok(p.previous());assert.equal(p.stage,'virtual');assert.equal(p.node,'L05');assert.equal(p.direction.axis,'z');
 assert.ok(p.previous());assert.equal(p.stage,'real');assert.equal(p.real,null);
 while(!p.done)assert.ok(p.teacherPass());assert.ok(p.tablesReady);
});

test('identified group can work locally without an email',()=>{
 assert.equal(validGroup(['Ana Pérez','Luis García'],'','B'),true);
 assert.equal(validGroup(['Ana Pérez'],'   ','A'),true);
 assert.equal(validGroup(['Ana'],'','A'),false);
 assert.equal(validGroup(['Ana Pérez'],'',''),false);
 assert.equal(validGroup(['Ana Pérez'],'invalid','B'),false);
});

test('registration accepts one through seven students but rejects eight',()=>{
 const names=['Ana Pérez','Luis García','María López','José Martín','Laura Ruiz','Pablo Gil','Lucía Díaz','Eva Ramos'];
 assert.equal(MAX_PRACTICE_STUDENTS,7);
 for(let count=1;count<=7;count++){
  assert.equal(validGroup(names.slice(0,count),'','A'),true);
  assert.equal(validGroup(names.slice(0,count),'grupo@gmail.com','B'),true);
 }
 assert.match(groupValidationError(names,'','C'),/máximo de 7/);
 assert.equal(validGroup([...names.slice(0,7),''],'','C'),true);
});

test('displacements accept scientific and decimal notation in mm only',()=>{
 for(const literal of ['-32.40','-32,40','-3.24E+01','-3,24e1','−3,24E+01']){
  const p=new FootbridgePractice();
  while(p.stage!=='answerZ')assert.ok(p.teacherPass());
  p.value=literal;assert.ok(p.submit(),literal);assert.equal(p.answers.z,-32.4);
  p.value=p.expected('x').toExponential(3);assert.ok(p.submit());assert.ok(p.done);
 }
 const p=new FootbridgePractice();
 while(p.stage!=='answerZ')assert.ok(p.teacherPass());
 for(const wrong of ['-3.24E-02','-0.0324','NaN','-3.24E','']){
  p.value=wrong;assert.equal(p.submit(),false);assert.equal(p.stage,'answerZ');
 }
 p.value='-3.24E-02';assert.equal(p.submit(),false);assert.match(p.feedback,/multiplícalo por 1000/);
});
