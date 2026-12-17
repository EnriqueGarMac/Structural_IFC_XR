import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {StructuralXRControls} from '../src/xr-controls.js';
import {MAX_PRACTICE_STUDENTS,FootbridgePractice} from '../src/footbridge-energetics.mjs';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {readFileSync} from 'node:fs';
test('ray and tip render above the menu',()=>{
  const s=readFileSync(new URL('../src/xr-controls.js',import.meta.url),'utf8');
  assert.match(s,/panel\.renderOrder=20000/);
  assert.match(s,/rayLine\.renderOrder=21000/);
  assert.match(s,/rayTip\.renderOrder=21001/);
});
test('manual bridge point falls back to the same controller surface hit',()=>{
  const menu=Object.create(StructuralXRControls.prototype),input={};
  menu.scanOverlay=new THREE.Group();menu.scanPlaneMeshes=new Map();
  menu._ray=()=>({intersectObjects:()=>[]});
  menu.hitByInput=new Map([[input,{point:new THREE.Vector3(1,.8,2),normal:[0,1,0]}]]);
  const sample=menu.manualBridgeRayPoint({userData:{xrInput:input}});
  assert.equal(sample.source,'hit-test');
  assert.deepEqual(sample.point.toArray(),[1,.8,2]);
  assert.equal(menu.manualBridgeRayPoint({userData:{xrInput:{}}}),null);
});
test('opening XR energetics invokes the actual first-part model loader',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  const loaded=[];
  menu.app={openEnergeticsPart:n=>{loaded.push(n);return true;}};
  menu.ptvQuiz={reset(){}};
  menu.command('ptv-open');
  assert.deepEqual(loaded,[]);assert.equal(menu.page,'energy-group');
  menu.groupFields[0]='Ana Pérez';menu.groupFields[MAX_PRACTICE_STUDENTS]='ana@gmail.com';menu.command('group-course:B');menu.command('group-start');
  assert.deepEqual(loaded,[1]);
  assert.equal(menu.page,'ptv');
});

test('energetics opens at the statement before enabling the questions',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  menu.app={openEnergeticsPart:()=>true};menu.ptvQuiz={reset(){}};
  menu.command('ptv-open');assert.equal(menu.page,'energy-group');
  menu.groupFields[0]='Ana Pérez';menu.groupFields[MAX_PRACTICE_STUDENTS]='ana@gmail.com';menu.command('group-course:B');menu.command('group-start');assert.equal(menu.ptvIntro,true);
  menu.command('ptv-begin');assert.equal(menu.ptvIntro,false);
  menu.command('ptv-statement');assert.equal(menu.ptvIntro,true);
});
test('side panel hit targets remain independent of question hit targets',()=>{
  const menu=Object.create(StructuralXRControls.prototype);
  menu.panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial());
  menu.practicePanel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial());
  menu.panel.add(menu.practicePanel);menu.practicePanel.position.x=1.1;
  menu.hits=[{id:'question',x:0,y:0,w:768,h:1100}];
  menu.practiceHits=[{id:'ptv-vis:loads',x:0,y:0,w:768,h:1100}];
  const ray=new THREE.Raycaster(new THREE.Vector3(1.1,0,2),new THREE.Vector3(0,0,-1));
  assert.equal(menu.intersectMenu(ray)?.item.id,'ptv-vis:loads');
  assert.equal(menu.allMenuHits().length,2);
});

test('Quest registration displays and retains seven members across both pages',()=>{
 const menu=Object.create(StructuralXRControls.prototype);
 menu.app={openEnergeticsPart:()=>true};menu.ptvQuiz={reset(){}};
 menu.command('ptv-open');assert.equal(menu.groupFields.length,MAX_PRACTICE_STUDENTS+1);
 const names=['Ana Pérez','Luis García','María López','José Martín','Laura Ruiz','Pablo Gil','Lucía Díaz'];
 menu.groupFields.splice(0,MAX_PRACTICE_STUDENTS,...names);
 const fields=()=>{const ids=[];menu.paintPracticeGroup(id=>ids.push(id),()=>{});return ids.filter(id=>id.startsWith('group-field:'));};
 assert.deepEqual(fields(),['group-field:0','group-field:1','group-field:2','group-field:3','group-field:7']);
 menu.command('group-members:1');assert.equal(menu.groupField,4);
 assert.deepEqual(fields(),['group-field:4','group-field:5','group-field:6','group-field:7']);
 menu.command('group-field:7');menu.command('group-members:0');assert.equal(menu.groupField,7);
 menu.command('group-course:C');menu.command('group-start');
 assert.equal(menu.page,'ptv');
 assert.deepEqual(menu.practiceRecord.names,names);
 assert.equal(menu.practiceRecord.email,'');
});

test('energy Part I provides actionable directions for every manual stage',()=>{
 const menu=Object.create(StructuralXRControls.prototype);
 menu.app={};menu.energyGuide=new EnergeticsGuided();menu.guidedNodeInspectionActive=()=>false;
 const g=menu.energyGuide,seen=new Map();
 for(let i=0;i<20;i++){
  const texts=[];menu.paintGuidedStage(()=>{},text=>texts.push(String(text)));
  seen.set(g.stage+(g.stage==='displacement'?':'+g.objective.method:''),texts.join(' '));
  if(g.stage==='complete')break;
  assert.ok(g.review?g.next():g.completeCurrentStage());
 }
 const expected={loads:/Reparte la carga distribuida/,realAxials:/por equilibrio/,realReview:/Revisa el diagrama/,
  virtualLoad:/una sola fuerza de ±1 kN/,virtualAxials:/estado virtual por equilibrio/,castLoad:/conserva las demás cargas/,
  castAxials:/Resuelve el equilibrio en función de P/,'displacement:PTV':/suma las seis barras/,
  'displacement:Castigliano':/Evalúa N\(P\)/,objectiveReview:/Compara/,complete:/Compara/};
 for(const [stage,pattern] of Object.entries(expected))assert.match(seen.get(stage)??'',pattern,stage);
});
test('energy Part II explains solver actions and spreadsheet calculations without providing displacement answers',()=>{
 const menu=Object.create(StructuralXRControls.prototype);menu.app={};menu.practiceRecord={email:''};menu.guidedNodeInspectionActive=()=>false;
 menu.largePractice=new FootbridgePractice();const p=menu.largePractice,seen=new Map();
 for(let i=0;i<12;i++){
  const texts=[];menu.paintLargeStage(()=>{},text=>texts.push(String(text)));
  seen.set(p.stage,texts.join(' '));if(p.done)break;assert.equal(p.teacherPass(),true);
 }
 const expected={real:/Pulsa CALCULAR/,realReview:/Revisa los axiles N/,virtual:/Selecciona el nudo y la dirección/,virtualReview:/conserva sus signos/,
 parameter:/P sustituye la componente elegida/,parameterReview:/Obtén el CSV/,answerZ:/Σ Nᵢ nᵢ Lᵢ/,answerX:/Σ Nᵢ bᵢ Lᵢ/,complete:/Compara tus resultados/};
 for(const [stage,pattern] of Object.entries(expected))assert.match(seen.get(stage)??'',pattern,stage);
 for(const stage of ['answerZ','answerX'])assert.match(seen.get(stage),/Convierte m a mm/);
});

test('Part II separates the automatically calculated states from validated student displacements',()=>{
 const menu=Object.create(StructuralXRControls.prototype);menu.app={};menu.page='ptv';menu.ptvQuiz={part:2};
 menu.largePractice=new FootbridgePractice();menu.syncLargeVisual=()=>{};menu.captureEnergy=()=>{};
 const p=menu.largePractice;
 menu.command('large-calculate');assert.equal(menu.energyResponse.kind,'automatic');assert.match(menu.energyResponse.detail,/StrucVerse ha calculado los axiles reales/);
 p.next();p.selectNode('L05');p.choose('z',1);menu.command('large-calculate');
 assert.equal(menu.energyResponse.kind,'automatic');assert.match(menu.energyResponse.detail,/axiles virtuales/);
 p.next();p.selectNode('U03');p.choose('x',1);menu.command('large-calculate');
 assert.equal(menu.energyResponse.kind,'automatic');assert.match(menu.energyResponse.detail,/coeficientes a y b/);
 p.next();p.value=String(p.expected('z'));menu.command('large-submit');
 assert.equal(menu.energyResponse.ok,true);assert.equal(menu.energyResponse.kind,undefined);
 assert.match(menu.energyResponse.detail,/Desplazamiento validado/);
});


test('Part I validates each displacement with one save and opens its result review',()=>{
 const menu=Object.create(StructuralXRControls.prototype);
 menu.app={};menu.page='ptv';menu.ptvQuiz={part:1};menu.ptvIntro=false;
 menu.energyGuide=new EnergeticsGuided();menu.syncGuidedVisual=()=>{};
 const captures=[];menu.captureEnergy=label=>captures.push(label);
 const g=menu.energyGuide;
 for(const method of ['PTV','Castigliano']){
  for(let i=0;i<10&&g.stage!=='displacement';i++)assert.ok(g.review?g.next():g.completeCurrentStage());
  assert.equal(g.stage,'displacement');assert.equal(g.objective.method,method);
  const buttons=[];menu.paintGuidedStage((id)=>buttons.push(id),()=>{});
  assert.ok(buttons.includes('guide-field:delta'));assert.ok(!buttons.includes('guide-verify'));
  menu.command('guide-field:delta');g.expression='999';menu.command('guide-save');
  assert.equal(g.stage,'displacement');assert.equal(menu.energyResponse.ok,false);
  assert.equal(captures.length,method==='PTV'?0:1);
  menu.command('guide-field:delta');g.expression=String(g.isCastigliano?g.solution.castigliano_mm:g.solution.ptv_mm);
  menu.command('guide-save');
  assert.equal(g.stage,'objectiveReview');assert.equal(g.calculator,false);
  assert.equal(g.deformed,true);assert.equal(menu.energyResponse.ok,true);
  assert.equal(captures.at(-1),'I · '+method+' · displacement');
  assert.ok(g.next());
 }
 assert.equal(g.stage,'complete');assert.equal(captures.length,2);
});


test('practice node pin uses actual displayed node and respects disclosure gates',()=>{
 const menu=Object.create(StructuralXRControls.prototype),scene=new THREE.Scene(),root=new THREE.Group();
 scene.add(root);
 const n=new THREE.Mesh(new THREE.SphereGeometry(.1),new THREE.MeshBasicMaterial());
 n.position.set(1,2,3);n.userData.trussNodeId='L05';root.add(n);
 menu.app={scene,trussExperience:{active:true,root,pickNodes:[n],result:{displacements:[{nodeId:'L05',ux_m:.005,uz_m:-.0324}]}}};
 menu.ptvQuiz={part:2};let enabled=true;menu.guidedNodeInspectionActive=()=>enabled;
 assert.ok(menu.pinPracticeDisplacement('L05'));
 const probe=menu.energyNodeProbe;assert.equal(probe.pinnedId,'L05');
 assert.match(probe.formatLabel(probe.dataFor('L05')),/Uz -32,400 mm/);
 assert.equal(menu.pinPracticeDisplacement('missing'),false);
 enabled=false;assert.equal(menu.pinPracticeDisplacement('L05'),false);assert.equal(probe.dataFor('L05'),null);
 probe.dispose();
});
