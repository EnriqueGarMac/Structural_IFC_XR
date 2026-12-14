import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {EnergeticsGuided} from '../src/energetics-guided.mjs';
import {EnergeticsNodeProbe,energeticsDisplacementLabel} from '../src/energetics-node-probe.js';
test('displacement inspection is only enabled on the validated real deformed state',()=>{
 const g=new EnergeticsGuided();g.deformed=true;
 assert.equal(g.canInspectNodes,false);
 g.stage='objectiveReview';assert.equal(g.canInspectNodes,true);
 g.inspectNodes=false;assert.equal(g.canInspectNodes,false);
 g.inspectNodes=true;g.view='virtual';assert.equal(g.canInspectNodes,false);
});
test('probe picks displayed node and returns physical rather than amplified displacement',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
 root.position.set(1,.8,2);root.scale.setScalar(.1);
 const marker=new THREE.Mesh(new THREE.SphereGeometry(.31,10,8),new THREE.MeshBasicMaterial());
 marker.position.set(4.2,0,3.8);marker.userData.trussNodeId='C';root.add(marker);
 const app={scene,trussExperience:{active:true,root,pickNodes:[marker],result:{displacements:[{nodeId:'C',ux_m:.001,uz_m:-.002}]}}};
 let enabled=false;const probe=new EnergeticsNodeProbe(app,()=>enabled);
 const point=marker.getWorldPosition(new THREE.Vector3());
 const ray=new THREE.Raycaster(point.clone().add(new THREE.Vector3(0,0,1)),new THREE.Vector3(0,0,-1));
 assert.equal(probe.pick(ray),null);enabled=true;
 const data=probe.pick(ray);assert.equal(data.id,'C');assert.equal(data.ux,.001);assert.equal(data.uz,-.002);
 assert.equal(data.magnitude,Math.hypot(.001,.002));
 probe.pin(data);assert.equal(probe.highlight.visible,true);
 assert.ok(probe.highlight.position.distanceTo(point)<1e-10);
 enabled=false;probe.clear();assert.equal(probe.highlight.visible,false);probe.dispose();
});

test('energy node tooltip displays only physical X and Z components',()=>{
 const s=energeticsDisplacementLabel({id:'C',ux:.001,uz:-.002,uy:0,magnitude:Math.hypot(.001,.002)});
 assert.equal(s,'Nodo C\nUx 1,000 mm\nUz -2,000 mm');
 assert.doesNotMatch(s,/Uy|\|u\|/);
});
