import * as THREE from 'three';
import {PERFORMANCE_DIAGNOSTICS} from './feature-flags.mjs';
import {loadChoice} from './load-selection.mjs';
import {analyticalGlyphScale,clampBarThickness} from './analytical-glyph-scale.mjs';
import {xrSceneInventory} from './xr-scene-inventory.mjs';
import {XRDrawSampler} from './xr-draw-sampler.mjs';
import {XRStaticBIMBatch} from './xr-static-bim-batch.js';
import {LoadGlyphBatch} from './load-glyph-batch.js';
import {withXRTestMode} from './xr-ab-diagnostics.mjs';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import { caseNodes, makeDisplacementSampler, maxDisplacement, selectedLoads, loadMagnitude, analyticalNodePositions, areaEdges, typicalFrameLength } from './results.mjs';
import { StructuralXRControls } from './xr-controls.js';
import {isTerrainElement,displayModeVisibility,shouldRenderDeformedLayer,
  shouldRenderLoadArrows} from './view-filters.mjs';
import {makeStructuralGroundGrid,makeColumnFootMarkers} from './ground-reference.js';
import {makeBeamFieldSampler} from './beam-field.mjs';
import {sessionOptions} from './xr-session-config.mjs';
import {createVREnvironment} from './vr-environment.js';
import {ifcElementOpacity,normalizedScope} from './ifc-opacity.mjs';
import {buildSupportSymbols} from './support-symbols.js';
import {visibleModelBounds,fitPerspectiveToBounds,fitPerspectiveToParts,visibleTeachingBounds} from './camera-framing.mjs';
import {resultColourHex,cssResultGradient} from './visual-palettes.mjs';
import {WebSun} from './web-sun.js';
import {placeModelOnSurface,matchingTablePlane,tableFitSize} from './ar-placement.mjs';
import {energyModelBounds,energySize} from './energetics-xr-view.mjs';
import {applyBridgeGapPlacement,
  bridgeGapFromHitPoints} from './bridge-table-detection.mjs';
const vector=(n)=>new THREE.Vector3(n.x,n.y,n.z);
const lerp=(a,b,t)=>a.clone().lerp(b,t);
const colorMap=(t,palette)=>new THREE.Color(resultColourHex(t,palette));
const $=(id)=>document.getElementById(id);
export class StructuralScene {
  constructor(container){
    this.container=container;
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(45,1,.01,1000);
    this.camera.position.set(4.6,3.5,5.8);
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:false});
    this.renderer.setClearColor(0x07131d,0);
    // Quest XR uses the headset's native render target; avoid oversampling the 2D canvas.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    this.renderer.xr.enabled=true;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.4;
    container.appendChild(this.renderer.domElement);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=true;
    this.controls.target.set(0,.65,0);
    this.controls.maxDistance=150;
    this.scene.add(new THREE.HemisphereLight(0xd9f3ff,0x304a63,2.2));
    const key=new THREE.DirectionalLight(0xfff7e7,3.4);key.position.set(5,9,6);this.scene.add(key);
    const rim=new THREE.DirectionalLight(0x72cdeb,1.2);rim.position.set(-5,4,-6);this.scene.add(rim);
    // Mobile passthrough: real-time simulated shadows on a fully transparent
    // support plane. Does not change the physical lighting of the room.
    this.mobileShadowLight=new THREE.DirectionalLight(0xffffff,1.65);
    this.mobileShadowLight.position.set(3,6,4);
    this.mobileShadowLight.castShadow=true;
    this.mobileShadowLight.shadow.mapSize.set(1024,1024);
    this.mobileShadowLight.shadow.camera.left=-8;
    this.mobileShadowLight.shadow.camera.right=8;
    this.mobileShadowLight.shadow.camera.top=8;
    this.mobileShadowLight.shadow.camera.bottom=-8;
    this.mobileShadowLight.shadow.camera.near=.05;
    this.mobileShadowLight.shadow.camera.far=40;
    this.mobileShadowLight.shadow.bias=-.00015;
    this.mobileShadowLight.shadow.normalBias=.025;
    this.mobileShadowLight.visible=false;
    this.scene.add(this.mobileShadowLight,this.mobileShadowLight.target);
    this.mobileShadowPlane=new THREE.Mesh(
      new THREE.PlaneGeometry(24,24),
      new THREE.ShadowMaterial({color:0x091119,opacity:.36,depthWrite:false,side:THREE.DoubleSide})
    );
    this.mobileShadowPlane.rotation.x=-Math.PI/2;
    this.mobileShadowPlane.receiveShadow=true;
    this.mobileShadowPlane.visible=false;
    this.scene.add(this.mobileShadowPlane);
    this.vrEnvironment=createVREnvironment();
    this.scene.add(this.vrEnvironment);
    this.worldRoot=new THREE.Group();this.worldRoot.rotation.x=-Math.PI/2;this.scene.add(this.worldRoot);
    this.contentRoot=new THREE.Group();this.worldRoot.add(this.contentRoot);
    this.webSun=new WebSun(this);
    this.originalGroup=new THREE.Group();this.deformedGroup=new THREE.Group();
    this.loadsGroup=new THREE.Group();this.framesGroup=new THREE.Group();this.supportGroup=new THREE.Group();
    this.contentRoot.add(this.originalGroup,this.deformedGroup,this.loadsGroup,this.framesGroup,this.supportGroup);
    this.mobileSAPShadowGroup=new THREE.Group();
    this.mobileSAPShadowGroup.visible=false;
    this.contentRoot.add(this.mobileSAPShadowGroup);
    this.grid=new THREE.GridHelper(11,22,0x557b89,0x244453);
    // Structural coordinates are Z-up. The reference must share the same
    // parent transform as the structure and rotate into the XY ground plane.
    this.grid.rotation.x=Math.PI/2;
    this.worldRoot.add(this.grid);
    this.groundMarkers=new THREE.Group();
    this.worldRoot.add(this.groundMarkers);
    this.axes=new THREE.AxesHelper(1.5);this.contentRoot.add(this.axes);
    this.parts=[];this.results=null;this.caseName='';this.loadSelection='';this.pattern=null;this.offset=[0,0,0];this.maxU=0;this.bounds=null;
    this.amp=25;this.targetMeters=2.5;this.showLoads=true;this.showDeformed=false;this.showOriginal=true;
    this.showResultInspection=false;this.barThickness=1;
    // Calculation model in its original position, drawn faintly under the deformed one.
    this.undeformedTransparency=.75;
    this.showFrames=true;this.showSupports=true;this.showStructureOnly=false;this.ifcOpacity=1;this.ifcOpacityScope='envelope';this.showAxes=true;this.hideGround=true;this.showSAPOnly=false;this.isXR=false;this.xrSession=null;this.xrMode=null;
    this.mobileAR=false;this.mobileARState=null;this.webcamActive=false;this.arAnchorPoint=null;
    this.mobileOriginalShadowMap=false;this.mobileCastShadowState=new Map();
    this.pickRaycaster=new THREE.Raycaster();this.mouse=new THREE.Vector2();
    this.xrControls=new StructuralXRControls(this);
    this.renderer.domElement.addEventListener('pointerdown',(evt)=>this.pickStart={x:evt.clientX,y:evt.clientY});
    this.renderer.domElement.addEventListener('pointerup',(evt)=>this.pickElement(evt));
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);
    this.xrPerf={fps:0,calls:0,triangles:0,geometries:0,textures:0};
    this.xrInventory=null;
    this.xrTestMode='normal';
    this.xrDrawSampler=new XRDrawSampler(this);
    this.xrStaticBatch=new XRStaticBIMBatch(this);
    // Spatially partitioned IFC batches; disable in Quest menu for A/B tests.
    this.xrStaticBatchEnabled=true;
    this.loadBatchStats=null;
    this._xrPerfStart=0;this._xrPerfFrames=0;
    this.renderer.setAnimationLoop((time,frame)=>{
      if(this.isXR){
        if(this.mobileAR)this.updateMobileAR(frame);
        else this.xrControls.update(time,frame);
      }else if(!this.vrSpectator?.following)this.controls.update();
      this.vrSpectator?.beforeFrame(time);
      // Competition is a standalone experience. Never render the house/IFC
      // behind the bridge: it shares worldRoot and can appear enormous in AR.
      const bridgeActive=Boolean(this.bridgeCompetition?.active);
      if(bridgeActive&&!this._bridgeHiddenGroups){
        this._bridgeHiddenGroups=new Map();
        for(const child of this.contentRoot.children){
          if(child===this.bridgeCompetition.root)continue;
          this._bridgeHiddenGroups.set(child,child.visible);
          child.visible=false;
        }
      }else if(!bridgeActive&&this._bridgeHiddenGroups){
        for(const [child,visible] of this._bridgeHiddenGroups)child.visible=visible;
        this._bridgeHiddenGroups=null;
      }
      if(bridgeActive&&this._bridgeHiddenGroups){
        for(const child of this._bridgeHiddenGroups.keys())child.visible=false;
      }
      // The competition's XR geometry is independent of house/IFC scale.
      if(bridgeActive&&this.bridgeCompetition.root.parent===this.scene){
        this.worldRoot.visible=false;
      }else if(!bridgeActive&&this.worldRoot.visible===false){
        this.worldRoot.visible=true;
      }
      // Return the bridge to its normal parent outside the XR competition.
      if(!bridgeActive&&this.bridgeCompetition?.root.parent===this.scene){
        this.contentRoot.add(this.bridgeCompetition.root);
        this.bridgeCompetition.root.position.set(0,0,0);
        this.bridgeCompetition.root.quaternion.identity();
        this.bridgeCompetition.root.scale.setScalar(1);
        this.bridgeCompetition.detectedGap=null;
      }
      this.sapVisuals?.updateModalAnimation(time);
      if(this.isXR&&this.xrMode==='ar'&&this.bridgeCompetition?.breakAnimation)
        this.bridgeCompetition.observeFloor(frame,this.renderer.xr.getReferenceSpace());
      this.bridgeCompetition?.animate(time);
      this.benchmark?.beforeFrame();
      // One sampled frame per benchmark stage; ordinary XR sampling remains
      // at 5-second intervals outside the benchmark.
      const benchmarking=Boolean(this.benchmark?.active);
      const capture=benchmarking?
        (this.benchmark.wantsDrawSample()?this.xrDrawSampler.sample():null):
        (PERFORMANCE_DIAGNOSTICS&&(this.isXR||this.desktopQuestPreview)&&time-(this._xrLastDrawCapture||0)>=5000
          ?this.xrDrawSampler.sample():null);
      withXRTestMode(this,()=>this.renderer.render(this.scene,this.camera));
      this.vrSpectator?.afterFrame(time);
      // Capture only after the XR camera has been updated and the normal frame rendered.
      this.xrControls.captureQueuedStudentView?.();
      if(capture){
        const draws=capture();
        if(benchmarking)this.benchmark.noteDrawSample(draws);
        else this._xrLastDrawCapture=time;
      }
      this.benchmark?.afterFrame(time);
      if(PERFORMANCE_DIAGNOSTICS&&(this.isXR||this.desktopQuestPreview)){
        if(!this._xrPerfStart)this._xrPerfStart=time;
        this._xrPerfFrames++;
        if(time-this._xrPerfStart>=1000){
          const info=this.renderer.info;
          this.xrPerf={fps:Math.round(this._xrPerfFrames*1000/(time-this._xrPerfStart)),
            calls:info.render.calls,triangles:info.render.triangles,
            geometries:info.memory.geometries,textures:info.memory.textures};
          // Count actual visible objects by layer once per second. This is
          // independent of the GPU draw-call counter and never changes the scene.
          this.xrInventory=xrSceneInventory(this);
          this._xrPerfStart=time;this._xrPerfFrames=0;
          if(this.xrControls)this.xrControls.dirty=true;
        }
      }else{this._xrPerfStart=0;this._xrPerfFrames=0;}
      this.questDesktopPreviewUI?.onFrame(time);
      this.practiceBrowserUI?.onFrame(time);
    });
    this.resize();
  }
  resize(){let w=this.container.clientWidth,h=this.container.clientHeight;if(w<1||h<1)return;const changed=Math.abs(this.camera.aspect-w/h)>1e-4;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);if(changed&&!this.isXR&&this.xrControls?.page==='ptv'&&this.xrControls.ptvIntro&&this.trussExperience?.active&&this.trussExperience.model?.id==='manual')this.recenterCamera();}
  clearGroup(group,disposeGeometry=true){
    for(const child of [...group.children]){
      group.remove(child);
      child.traverse(o=>{
        if(o.isInstancedMesh)o.dispose();
        if(o.geometry&&disposeGeometry)o.geometry.dispose();
        if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m.dispose());}
      });
    }
  }
  setModel(items){
    this.benchmark?.cancel();
    // Remove any XR-only merged mesh before disposing the original model.
    this.xrStaticBatch?.clear();
    // Shared source geometries live across IFC realignment, but are released
    // when an entirely different model replaces them.
    const nextSources=new Set(items.map(p=>p.instanceGeometry).filter(Boolean));
    for(const source of this._instanceSources||[])if(!nextSources.has(source))source.dispose();
    this._instanceSources=nextSources;
    this.clearGroup(this.originalGroup);this.clearGroup(this.deformedGroup);this.clearGroup(this.loadsGroup);this.clearGroup(this.framesGroup);
    this.parts=[];
    const bbox=new THREE.Box3(),allBounds=new THREE.Box3();
    const hasExplicitRoles=items.some(p=>p.structural===true);
    for(const piece of items){
      const originalGeom=piece.geometry;
      const copiedGeom=originalGeom.clone();
      const origMat=new THREE.MeshStandardMaterial({color:piece.color??0xb2c7d1,side:THREE.DoubleSide,roughness:.77,transparent:false,opacity:1,depthWrite:true,forceSinglePass:true});
      const displacedMat=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,roughness:.54,metalness:.04,forceSinglePass:true});
      const a=new THREE.Mesh(originalGeom,origMat),b=new THREE.Mesh(copiedGeom,displacedMat);
      a.userData={name:piece.name,guid:piece.guid,expressId:piece.expressId,ifcType:piece.ifcType,
        faceNames:piece.faceNames,faceAreaIds:piece.faceAreaIds};
      b.userData=a.userData;
      a.castShadow=b.castShadow=false;
      this.originalGroup.add(a);this.deformedGroup.add(b);
      allBounds.expandByObject(a);
      // Size the educational model using the resisting system, not the
      // much larger landscaped parcel or external parking areas.
      if(hasExplicitRoles?
        (piece.structural===true&&!isTerrainElement(piece)):
        !isTerrainElement(piece))bbox.expandByObject(a);
      const pos=copiedGeom.getAttribute('position');
      const colors=new Float32Array(pos.count*3);
      for(let j=0;j<pos.count;j++){colors[3*j]=.35;colors[3*j+1]=.72;colors[3*j+2]=.85;}
      copiedGeom.setAttribute('color',new THREE.BufferAttribute(colors,3));
      // Normalized displacement amplitudes are also used as UVs for USDZ,
      // because Quick Look may discard THREE's per-vertex colours.
      copiedGeom.setAttribute('heat',new THREE.Float32BufferAttribute(new Float32Array(pos.count),1));
      this.parts.push({orig:a,deformed:b,terrain:isTerrainElement(piece),
        structural:piece.structural??null,
        ifcType:piece.ifcType??null,
        analysisIncluded:piece.analysisIncluded??null,
        baseColor:piece.color??0xb2c7d1,
        ifcAlpha:piece.alpha??1,
        instanceGeometry:piece.instanceGeometry??null,
        instanceMatrix:piece.instanceMatrix??null,
        geometryExpressID:piece.geometryExpressID??null,
        base:originalGeom.getAttribute('position').array.slice(),name:piece.name});
    }
    if(allBounds.isEmpty())throw new Error('No se ha recibido geometría 3D.');
    if(bbox.isEmpty()){
      // A terrain-only IFC should remain inspectable rather than disappear.
      this.hideGround=false;
      const toggle=document.getElementById('hide-ground');
      if(toggle)toggle.checked=false;
      bbox.copy(allBounds);
    }
    this.bounds=bbox;
    // Rebuild the reference for the actual footprint, instead of a small
    // fixed-size helper in unrelated scene coordinates.
    this.worldRoot.remove(this.grid);
    this.grid.geometry.dispose();this.grid.material.dispose();
    this.grid=makeStructuralGroundGrid(bbox);
    this.worldRoot.add(this.grid);
    const c=bbox.getCenter(new THREE.Vector3());
    // Demo roof coordinates are already engineering coordinates: the
    // pillar-foot level is Z=0 and the centre of the plan is X=Y=0.
    // Do not let bounding-box recentering move that elevation or the origin.
    // Imported IFC and the legacy frame retain their original auto-centring.
    const fixedStructuralOrigin=items.length>0&&items.every(
      piece=>piece.preserveStructuralOrigin===true
    );
    this.clearGroup(this.groundMarkers);
    if(fixedStructuralOrigin){
      // Highlight all ten column feet exactly on the Z=0 structural plane.
      const footMarkers=makeColumnFootMarkers(items);
      this.groundMarkers.add(...footMarkers.children);
      this.contentRoot.position.set(0,0,0);
      this.axes.position.set(0,0,0);
    }else{
      this.contentRoot.position.set(-c.x,-c.y,-bbox.min.z);
      this.axes.position.set(bbox.min.x,bbox.min.y,bbox.min.z);
    }
    this.axes.scale.setScalar(bbox.getSize(new THREE.Vector3()).length()/13);
    this.updateScale();this.recenterCamera();this.updateVisualization();
  }
  updateScale(){
    if(!this.bounds)return;
    const energy=this.trussExperience?.active&&this.trussExperience.energeticsVisual;
    const size=(energy?energyModelBounds(this.trussExperience.model):this.bounds).getSize(new THREE.Vector3());
    if(energy)this.targetMeters=energySize(this.targetMeters,this.trussExperience.model);
    this.maxSize=Math.max(size.x,size.y,size.z,.1);
    this.worldRoot.scale.setScalar(this.targetMeters/this.maxSize);
    if(energy)this.trussExperience.updateEnergyNodeLabelScale?.();
    if(this.isXR&&this.xrMode==='ar'&&this.arAnchorPoint)
      placeModelOnSurface(this,this.arAnchorPoint);
    // The grid now inherits the exact same worldRoot scale as the columns.
    this.grid.visible=this.showAxes&&!this.showSAPOnly&&!this.forceLinesOnly&&!this.isXR;
    this.groundMarkers.visible=this.grid.visible;
  }
  recenterCamera(){
    if(!this.bounds||this.isXR)return;
    this.worldRoot.updateWorldMatrix(true,true);
    const lesson=this.trussExperience;
    // Keep lesson annotations, analysis overlays and touch/XR framing on the
    // existing generous fit. Ordinary desktop BIM models use their real silhouette.
    const compactFit=window.matchMedia('(min-width:701px) and (hover:hover) and (pointer:fine)').matches
      &&!lesson?.active&&!this.showDeformed&&!this.showSAPOnly&&!this.forceLinesOnly
      &&!this.caseName&&!this.pattern&&!this.loadSelection;
    const partBounds=compactFit?[]:null;
    const bounds=visibleModelBounds(this.parts,{
      hideGround:this.hideGround,showStructureOnly:this.showStructureOnly,partBounds
    });
    if(lesson?.active&&lesson.energeticsVisual&&lesson.model?.id==='manual')bounds.union(visibleTeachingBounds(lesson.root));
    if(bounds.isEmpty())return;
    const result=(compactFit&&fitPerspectiveToParts(this.camera,bounds,partBounds))||fitPerspectiveToBounds(this.camera,bounds);
    if(!result)return;
    this.controls.target.copy(result.center);
    this.controls.maxDistance=Math.max(150,result.distance*8);
    this.controls.update();
  }
  setResults(results){this.results=results;this.caseName='';this.loadSelection='';this.showDeformed=false;this.pattern=null;this.updateVisualization();}
  setLoadSelection(value,view=this.sapVisuals?.view??'deformation'){
    const selected=loadChoice(this.results,value,view);
    this.loadSelection=selected.value;this.caseName=selected.caseName;this.pattern=selected.pattern;
    if(view==='deformation')this.showDeformed=Boolean(this.caseName);
    this.updateVisualization();
  }
  setCase(name){this.setLoadSelection(name);}
  setPattern(name){this.pattern=name;this.updateVisualization();}
  setOffset(offset){this.offset=offset;this.updateVisualization();}
  setHideGround(enabled){this.hideGround=!!enabled;this.updateVisualization();}
  setIFCOpacity(opacity){this.ifcOpacity=Math.max(0,Math.min(1,Number(opacity)||0));this.updateVisualization(false);}
  setIFCOpacityScope(scope){this.ifcOpacityScope=normalizedScope(scope);this.updateVisualization(false);}

  setSAPOnly(enabled){
    // Avoid showing an empty environment if SAP geometry has not been imported.
    if(enabled&&(!(this.results?.frames?.length||this.results?.areas?.length)||!this.parts.length))return false;
    this.showSAPOnly=!!enabled;
    if(enabled)this.showFrames=true;
    this.updateVisualization();
    return true;
  }
  setUndeformedTransparency(value){
    const t=Math.max(0,Math.min(1,Number(value)));
    if(!Number.isFinite(t))return;
    const hadGhost=this.undeformedTransparency<1;
    this.undeformedTransparency=t;
    let found=false;
    this.framesGroup.traverse(obj=>{if(obj.name==='Modelo sin deformar'){found=true;obj.visible=t<1;obj.material.opacity=1-t;}});
    // The ghost is built only while visible: rebuild it when it is turned back on.
    if(!found&&!hadGhost&&t<1)this.updateOverlays();
    if(this.xrControls)this.xrControls.dirty=true;
  }
  setBarThickness(value){
    this.barThickness=clampBarThickness(value);
    // Update the wide-line uniform directly: no geometry allocations or FEM work.
    const width=this.analyticalBarWidth();
    this.framesGroup.traverse(obj=>{if(obj.isLineSegments2&&obj.name==='Barras analíticas')obj.material.linewidth=width;});
    if(this.xrControls)this.xrControls.dirty=true;
  }
  // Width of the calculation-model bars. LineMaterial worldUnits widths are in
  // scene units and ignore the model scale, so in a large model (a 290 m stadium
  // roof shown at 2.5 m) span*0.15 % was 13 % of the model and the 3-6 m bars
  // merged into a solid. It is also kept below 1/4 of the typical bar length as
  // shown at the default 2.5 m size (like the width, it does not follow later size
  // changes); the building and hall examples are below that limit.
  analyticalBarWidth(){
    const width=analyticalGlyphScale(this.results,1).width;
    const scale=2.5/(this.maxSize||1);
    const cap=this.results?.areas?.length?Infinity:typicalFrameLength(this.results)*scale*.25;
    return Math.min(width,cap)*this.barThickness;
  }
  get forceLinesOnly(){return this.sapVisuals?.view==='forces'&&Boolean(this.results?.frames?.length);}
  updateVisualization(rebuildOverlays=true){
    const hasCases=Boolean(this.results?.cases?.some(c=>c.name===this.caseName));
    const nodes=hasCases?caseNodes(this.results,this.caseName,this.offset):[];
    this.maxU=maxDisplacement(nodes);
    if(this.results?.meta?.planarFrame){
      for(const curve of Object.values(this.results.frameCurves?.[this.caseName]??{}))
        for(const d of curve)this.maxU=Math.max(this.maxU,Math.hypot(...d));
    }
    const view=this.sapVisuals?.view||'deformation';
    const shapes=view==='buckling'?this.results?.bucklingModes:view==='modes'?this.results?.modes:null;
    const isModal=Boolean(shapes?.length);
    const hasBeamCurves=Boolean(this.results?.frameCurves?.[this.caseName]);
    // Plates sit exactly on the SAP joints: they always take nodal values.
    const nodeSample=makeDisplacementSampler(nodes);
    const beamSample=hasCases&&hasBeamCurves?
      makeBeamFieldSampler(this.results,{caseName:this.caseName,offset:this.offset}):
      nodeSample;
    const deform=hasCases&&this.showDeformed&&view==='deformation';
    // IFC elements named like SAP2000 frames follow their own frame (beam-field.mjs).
    const frameIds=deform&&hasBeamCurves?new Set(this.results.frames.map(f=>String(f.id))):null;
    this.axes.visible=this.showAxes&&!this.showSAPOnly&&!this.forceLinesOnly;
    this.grid.visible=this.showAxes&&!this.isXR&&!this.showSAPOnly&&!this.forceLinesOnly;
    this.groundMarkers.visible=this.grid.visible;
    const visibility=displayModeVisibility({showSAPOnly:this.showSAPOnly,forceLinesOnly:this.forceLinesOnly,
      hideGround:this.hideGround,showOriginal:this.showOriginal,
      showDeformed:this.showDeformed,hasCases:hasCases||isModal});
    this.originalGroup.visible=visibility.original;
    this.deformedGroup.visible=shouldRenderDeformedLayer({view,showDeformed:this.showDeformed,
      hasCases,hasModalShape:isModal,showSAPOnly:this.showSAPOnly});
    for(const part of this.parts){
      const visible=!(this.hideGround&&part.terrain)&&
        (!this.showStructureOnly||part.structural!==false);
      part.orig.visible=visible;
      // A partition, glazed façade or piece of furniture does not acquire
      // an invented FEM displacement field: only the analysed frame meshes
      // deform in the educational examples. Imported IFC stays compatible.
      part.deformed.visible=visible&&part.structural!==false&&part.analysisIncluded!==false;
      const structuralDeformation=part.structural!==false&&part.analysisIncluded!==false&&(deform||isModal);
      // The IFC's own transparency (part.ifcAlpha) is a ceiling for the slider.
      const alpha=Math.min(part.ifcAlpha??1,ifcElementOpacity({
        opacity:this.ifcOpacity,scope:this.ifcOpacityScope,
        ifcType:part.ifcType,elementName:part.name,structuralDeformation
      }));
      const mat=part.orig.material;
      const transparent=alpha<.999;
      if(mat.transparent!==transparent){mat.transparent=transparent;mat.needsUpdate=true;}
      mat.opacity=alpha;
      // An invisible wall must never write to the depth buffer.
      mat.depthWrite=!transparent;
      // External IFC results may also contain wall meshes in the displaced
      // layer. Fade these too, otherwise they would conceal the interior.
      const displacedAlpha=Math.min(part.ifcAlpha??1,ifcElementOpacity({
        opacity:this.ifcOpacity,scope:this.ifcOpacityScope,ifcType:part.ifcType,elementName:part.name
      }));
      const dmat=part.deformed.material;
      const displacedTransparent=displacedAlpha<.999;
      if(dmat.transparent!==displacedTransparent){
        dmat.transparent=displacedTransparent;dmat.needsUpdate=true;
      }
      dmat.opacity=displacedAlpha;
      dmat.depthWrite=!displacedTransparent;
      if(isModal){
        const attrs=part.deformed.geometry.getAttribute('position');
        attrs.array.set(part.base);attrs.needsUpdate=true;
        continue;
      }
      if(!deform)continue;
      // Context elements (structural or analysisIncluded false) never show a
      // displaced copy: do not spend time computing one.
      if(part.structural===false||part.analysisIncluded===false)continue;
      const sample=part.ifcType==='SapArea'?nodeSample:beamSample;
      const frameId=frameIds?.has(String(part.name))?String(part.name):null;
      const attrs=part.deformed.geometry.getAttribute('position');
      const cs=part.deformed.geometry.getAttribute('color');
      const hs=part.deformed.geometry.getAttribute('heat');
      const src=part.base;
      for(let i=0;i<attrs.count;i++){
        const j=3*i;
        const [ux,uy,uz,mag]=sample(src[j],src[j+1],src[j+2],frameId);
        attrs.array[j]=src[j]+this.amp*ux;
        attrs.array[j+1]=src[j+1]+this.amp*uy;
        attrs.array[j+2]=src[j+2]+this.amp*uz;
        const intensity=this.maxU>0?mag/this.maxU:0;
        const c=colorMap(intensity,this.sapVisuals?.palette);
        cs.array[j]=c.r;cs.array[j+1]=c.g;cs.array[j+2]=c.b;
        hs.array[i]=intensity;
      }
      attrs.needsUpdate=true;cs.needsUpdate=true;hs.needsUpdate=true;
      part.deformed.geometry.computeVertexNormals();
      part.deformed.geometry.computeBoundingSphere();
    }
    if(rebuildOverlays){this.updateOverlays();this.sapVisuals?.refresh();this.reactionVisuals?.refresh();
      if(this.showResultInspection)this.nodeProbe?.refresh();else this.nodeProbe?.clear();}
    // The loop above reset modal meshes; a static buckling shape is not
    // redrawn by the render loop, so restore it here.
    else if(isModal)this.sapVisuals?.updateModalAnimation(0,true);
    $('legend-title').textContent=deform?'DESPLAZAMIENTO |u|':'INTENSIDAD DE CARGA';
    $('legend-min').textContent=deform?'0 mm':'0 kN/m';
    const visibleLoads=this.results?selectedLoads(this.results,this.pattern):[];
    const maxLoad=visibleLoads.reduce((max,load)=>Math.max(max,loadMagnitude(load)),0);
    $('legend-max').textContent=deform?`${(this.maxU*1000).toFixed(2)} mm`:`${maxLoad.toFixed(2)} kN/m`;
    if(view==='deformation'){
      const bar=document.querySelector('#legend .legend-bar');
      if(bar)bar.style.background=cssResultGradient(this.sapVisuals?.palette);
    }
    $('max-u').textContent=hasCases?`${(this.maxU*1000).toFixed(2)} mm`:'—';
    this.sapVisuals?.updateLegend();
    this.reactionVisuals?.updateLegend();
    this.webSun?.update();
    // Keep XR batching synchronized after materials and visibility are set.
    // The existing merged geometry is reused when only amplitude changes.
    if(this.xrStaticBatchEnabled)this.xrStaticBatch?.sync();
    else if(this.xrStaticBatch?.mesh)this.xrStaticBatch.clear();
  }
  updateOverlays(){
    this.clearGroup(this.loadsGroup);this.clearGroup(this.framesGroup);this.clearGroup(this.supportGroup);
    this.loadBatchStats=null;
    // Keep architectural IFC views clean. In structural/calculation-only
    // views, restore the requested load symbols without changing the model.
    this.loadsGroup.visible=shouldRenderLoadArrows(this)&&!this.forceLinesOnly&&
      (this.sapVisuals?.view==='buckling'||this.pattern!==null);
    if(!this.results)return;
    const nodes=caseNodes(this.results,this.caseName,this.offset);
    const size=Math.max(.08,Math.min(.6,(this.maxSize||8)*.028));
    this.supportGroup.visible=this.showSupports&&!this.forceLinesOnly;
    if(this.supportGroup.visible)this.supportGroup.add(buildSupportSymbols(this.results.nodes,this.offset,size,this.results.supports,this.results.frames));
    const showAnalyticalDeformation=this.sapVisuals?.view==='deformation'&&this.showSAPOnly&&this.showDeformed&&
      Boolean(this.results.cases?.some(c=>c.name===this.caseName));
    const displayedNodes=analyticalNodePositions(nodes,this.amp,showAnalyticalDeformation);
    const nodeMap=new Map(displayedNodes.map(n=>[n.id,vector(n)]));
    const frameMap=new Map(this.results.frames.map(f=>[f.id,f]));
    if(this.showFrames||this.forceLinesOnly){
      const points=[],colors=[];
      const glyphScale=analyticalGlyphScale(this.results,this.barThickness);
      const scaledColors=showAnalyticalDeformation&&this.maxU>0;
      const heat=new Map(displayedNodes.map(n=>[
        n.id,scaledColors?colorMap(n.magnitude/this.maxU,this.sapVisuals?.palette):new THREE.Color(0x53f0e1)
      ]));
      const originalMap=new Map(nodes.map(n=>[n.id,vector(n)]));
      for(const f of this.results.frames){
        const a=nodeMap.get(f.i),b=nodeMap.get(f.j);
        if(!a||!b)continue;
        const curve=showAnalyticalDeformation&&this.results.meta?.planarFrame&&this.results.frameCurves?.[this.caseName]?.[f.id];
        if(curve?.length>1){
          const p=originalMap.get(f.i),q=originalMap.get(f.j);
          let previous=null,previousColor=null;
          for(let k=0;k<curve.length;k++){
            const d=curve[k],position=p.clone().lerp(q,k/(curve.length-1)).addScaledVector(new THREE.Vector3(...d),this.amp);
            const c=scaledColors?colorMap(Math.hypot(...d)/this.maxU,this.sapVisuals?.palette):heat.get(f.i);
            if(previous){points.push(...previous.toArray(),...position.toArray());colors.push(...previousColor.toArray(),...c.toArray());}
            previous=position;previousColor=c;
          }
        }else{
          points.push(...a.toArray(),...b.toArray());
          colors.push(...heat.get(f.i).toArray(),...heat.get(f.j).toArray());
        }
      }
      // In calculation-only mode use one batched world-space wide line for
      // the frame members, not one mesh per bar. Shell edges remain thin.
      if(this.showSAPOnly&&!this.forceLinesOnly&&points.length){
        const g=new LineSegmentsGeometry();
        g.setPositions(points);g.setColors(colors);
        const m=new LineMaterial({color:0xffffff,vertexColors:true,
          worldUnits:true,linewidth:this.analyticalBarWidth(),
          toneMapped:false});
        const bars=new LineSegments2(g,m);
        bars.name='Barras analíticas';
        bars.castShadow=false;bars.receiveShadow=false;
        this.framesGroup.add(bars);
        points.length=0;colors.length=0;
      }
      // Undeformed calculation model, faint and neutral, to compare with the deformed one.
      if(showAnalyticalDeformation&&this.undeformedTransparency<1&&!this.forceLinesOnly){
        const original=new Map(nodes.map(n=>[n.id,n]));
        const ghost=[];
        const segment=(i,j)=>{
          const a=original.get(i),b=original.get(j);
          if(a&&b)ghost.push(a.x,a.y,a.z,b.x,b.y,b.z);
        };
        for(const f of this.results.frames)segment(f.i,f.j);
        for(const [i,j] of areaEdges(this.results.areas))segment(i,j);
        if(ghost.length){
          const g=new THREE.BufferGeometry();
          g.setAttribute('position',new THREE.Float32BufferAttribute(ghost,3));
          const m=new THREE.LineBasicMaterial({color:0xd8dee4,transparent:true,
            opacity:1-this.undeformedTransparency,depthWrite:false,toneMapped:false});
          const lines=new THREE.LineSegments(g,m);
          lines.name='Modelo sin deformar';lines.renderOrder=-1;
          this.framesGroup.add(lines);
        }
      }
      for(const [i,j] of (this.forceLinesOnly?[]:areaEdges(this.results.areas))){
        const a=nodeMap.get(i),b=nodeMap.get(j);
        if(!a||!b)continue;
        points.push(...a.toArray(),...b.toArray());
        colors.push(...heat.get(i).toArray(),...heat.get(j).toArray());
      }
      if(points.length){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        this.framesGroup.add(new THREE.LineSegments(g,
          new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.9})));
      }
      // Plate meshes have hundreds of joints: their edges already show them,
      // and one sphere per joint would multiply the draw calls on Quest.
      const plateOnly=new Set((this.results.areas??[]).flatMap(a=>a.joints));
      for(const f of this.results.frames){plateOnly.delete(f.i);plateOnly.delete(f.j);}
      const joints=this.forceLinesOnly?[]:displayedNodes.filter(n=>!plateOnly.has(n.id));
      if(joints.length){
        // In bar models the dots also stay below 1/8 of the typical bar length: a
        // 290 m stadium roof would otherwise get 4.6 m spheres every 3-6 m. The
        // building and hall examples are below that limit and do not change.
        const dotRadius=this.results.areas?.length?this.maxSize*.008:
          Math.min(this.maxSize*.008,typicalFrameLength(this.results)*.125);
        const dots=new THREE.InstancedMesh(new THREE.SphereGeometry(this.showSAPOnly?glyphScale.jointRadius:dotRadius,7,5),
          new THREE.MeshBasicMaterial({color:0xffffff}),joints.length);
        const transform=new THREE.Matrix4();
        joints.forEach((n,i)=>{
          transform.makeTranslation(n.x,n.y,n.z);
          dots.setMatrixAt(i,transform);dots.setColorAt(i,heat.get(n.id));
        });
        dots.instanceMatrix.needsUpdate=true;
        dots.instanceColor.needsUpdate=true;dots.computeBoundingSphere();
        dots.name='Nudos analíticos agrupados';
        this.framesGroup.add(dots);
      }
    }
    this.framesGroup.visible=(this.showFrames||this.forceLinesOnly)&&!['modes','buckling'].includes(this.sapVisuals?.view);
    // Do not generate any load glyphs when the full IFC is visible.
    // Avoiding this draw work also saves geometry and material allocations.
    if(!this.loadsGroup.visible)return;
    const glyphs=new LoadGlyphBatch();
    // In the buckling view, show the reference loads of the selected mode.
    const buckling=this.sapVisuals?.view==='buckling'?
      this.sapVisuals.activeModes(this.results)[this.sapVisuals.modeIndex]:null;
    const reference=buckling?new Set((this.results.bucklingReference?.[buckling.case]?.load_patterns??[])
      .map(p=>p.name)):null;
    const inPattern=l=>reference?reference.has(l.pattern):this.pattern==='all'||l.pattern===this.pattern;
    // Concentrated forces (joint and frame point loads): the arrow tip touches
    // the loaded point. Length is illustrative; colour follows the magnitude.
    const pointLoads=(this.results.pointLoads??[]).filter(inPattern);
    const maxP=pointLoads.reduce((max,p)=>Math.max(max,Math.hypot(...p.force_kN)),1e-9);
    for(const p of pointLoads){
      const magnitude=Math.hypot(...p.force_kN);if(magnitude<1e-9)continue;
      const dir=new THREE.Vector3(...p.force_kN).normalize();
      const tip=new THREE.Vector3(...p.xyz_m).add(new THREE.Vector3(...this.offset));
      const length=this.maxSize*(.08+.1*magnitude/maxP);
      const c=colorMap(magnitude/maxP,this.sapVisuals?.palette);
      const origin=tip.clone().addScaledVector(dir,-length);
      glyphs.addArrow(dir,origin,length,c,length*.28,length*.12);
    }
    const maxMoment=pointLoads.reduce((max,p)=>Math.max(max,Math.hypot(...(p.moment_kNm??[0,0,0]))),1e-9);
    for(const p of pointLoads){
      const v=new THREE.Vector3(...(p.moment_kNm??[0,0,0])),m=v.length();if(m<1e-9)continue;
      v.normalize();
      const center=new THREE.Vector3(...p.xyz_m).add(new THREE.Vector3(...this.offset));
      const basis=(Math.abs(v.x)>.8?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0));
      basis.addScaledVector(v,-basis.dot(v)).normalize();
      const tangent=v.clone().cross(basis).normalize(),radius=this.maxSize*(.045+.035*m/maxMoment);
      const points=[],colors=[],color=colorMap(m/maxMoment,this.sapVisuals?.palette);
      let prev=null,tip=null;
      for(let j=0;j<=32;j++){
        const angle=.1+Math.PI*1.65*j/32;
        tip=center.clone().addScaledVector(basis,radius*Math.cos(angle)).addScaledVector(tangent,radius*Math.sin(angle));
        if(prev){points.push(...prev.toArray(),...tip.toArray());colors.push(...color.toArray(),...color.toArray());}
        prev=tip;
      }
      glyphs.addLineSegments(points,colors);
      const angle=.1+Math.PI*1.65,heading=basis.clone().multiplyScalar(-Math.sin(angle)).addScaledVector(tangent,Math.cos(angle)).normalize();
      const len=radius*.42;
      glyphs.addArrow(heading,tip.clone().addScaledVector(heading,-len*.25),len,color,len*.75,len*.28);
    }
    const loads=(reference?this.results.loads.filter(inPattern):selectedLoads(this.results,this.pattern))
      .filter(l=>l.type==='force_per_length');
    const maxW=loads.reduce((max,load)=>Math.max(max,loadMagnitude(load)),1);
    let arrowCount=0;
    for(const l of loads){
      const f=frameMap.get(l.frame);if(!f)continue;
      const start=nodeMap.get(f.i),end=nodeMap.get(f.j);if(!start||!end)continue;
      const nSegments=8;
      const pts=[];const colors=[];
      for(let i=0;i<=nSegments;i++){
        const t=l.start+(l.end-l.start)*i/nSegments;
        const intensity=l.w1+(l.w2-l.w1)*i/nSegments;
        const base=lerp(start,end,t);
        const c=colorMap(Math.abs(intensity)/maxW,this.sapVisuals?.palette);
        if(i){pts.push(...this._prevLoadPt.toArray(),...base.toArray());colors.push(...this._prevLoadColor.toArray(),...c.toArray());}
        this._prevLoadPt=base;this._prevLoadColor=c;
        if(i%2===0&&arrowCount<550){
          const positiveAxis=l.direction_global || (String(l.csys).toLowerCase()==='global' && [4,5,6].includes(l.dir));
          if(positiveAxis&&Math.abs(intensity)>1e-7){
            const axis=l.direction_global?new THREE.Vector3(...l.direction_global).normalize():l.dir===4?new THREE.Vector3(1,0,0):l.dir===5?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1);
            axis.multiplyScalar(Math.sign(intensity));
            const length=this.maxSize*(.035+.15*Math.abs(intensity)/maxW);
            glyphs.addArrow(axis,base,length,c,length*.28,length*.12);
            arrowCount++;
          }
        }
      }
      if(pts.length)glyphs.addLineSegments(pts,colors);
    }
    this.loadBatchStats=glyphs.build(this.loadsGroup);
  }
  pickElement(evt){
    if(this.vrSpectator?.watching)return;
    if(this.isXR||!this.pickStart||Math.hypot(this.pickStart.x-evt.clientX,this.pickStart.y-evt.clientY)>4)return;
    const r=this.renderer.domElement.getBoundingClientRect();this.mouse.set((evt.clientX-r.left)/r.width*2-1,-(evt.clientY-r.top)/r.height*2+1);
    this.pickRaycaster.setFromCamera(this.mouse,this.camera);
    if(this.bridgeCompetition?.active){
      // main.js is the single desktop pointer handler for the bridge editor.
      // Handling it here too would call chooseNode twice for each click,
      // immediately clearing the first endpoint or creating a wrong bar.
      return;
    }
    if(this.trussExperience?.active){
      if((this.desktopQuestPreview||this.practiceBrowserUI?.active)&&this.xrControls?.page==='ptv')return;
      const selected=this.trussExperience.pick(this.pickRaycaster);
      if(selected?.kind==='node')this.trussExperience.selectNode(selected.id);
      else if(selected?.kind==='bar')this.trussExperience.selectBar(selected.id);
      return;
    }
    // Question mode: the click answers "where does it buckle?".
    if(this.bucklingTeaching?.pickWhere(this.pickRaycaster))return;
    if(this.showResultInspection&&this.sapVisuals?.view==='forces'&&this.sapVisuals.pickForce(this.pickRaycaster))return;
    if(this.showResultInspection&&this.sapVisuals?.view==='deformation'&&this.nodeProbe?.pick(this.pickRaycaster))return;
    // Support symbols carry their teaching description as name.
    const support=this.supportGroup.visible&&
      this.pickRaycaster.intersectObjects(this.supportGroup.children,true)[0];
    if(support?.object?.userData?.support){this.onSelection?.(support.object.name);return;}
    const hit=this.pickRaycaster.intersectObjects([
      ...(this.originalGroup.visible?this.originalGroup.children:[]),
      ...(this.deformedGroup.visible?this.deformedGroup.children:[])],false)[0];
    if(hit){const u=hit.object.userData;const id=u.guid?` · GUID ${u.guid}`:'';
      // Merged plate meshes name each triangle after its SAP area.
      this.onSelection?.(`${u.faceNames?.[hit.faceIndex]??u.name}${id}`);}
  }
  updateMobileSAPShadowCasters(){
    // SAP analytical elements are Three.js lines (which cannot cast mesh
    // shadows). Add invisible cylinder surrogates only to the shadow pass.
    const group=this.mobileSAPShadowGroup;
    this.clearGroup(group);
    group.visible=Boolean(this.mobileAR&&this.showSAPOnly&&!this.forceLinesOnly&&this.showFrames&&this.results?.frames?.length);
    if(!group.visible)return;
    const original=caseNodes(this.results,this.caseName,this.offset);
    const nodes=analyticalNodePositions(original,this.amp,
      this.showDeformed&&Boolean(this.results.cases?.some(c=>c.name===this.caseName)));
    const pointMap=new Map(nodes.map(n=>[n.id,new THREE.Vector3(n.x,n.y,n.z)]));
    const material=new THREE.MeshBasicMaterial({color:0xffffff,colorWrite:false,depthWrite:false});
    const geometry=new THREE.CylinderGeometry(Math.max(.005,(this.maxSize||8)*.004),
      Math.max(.005,(this.maxSize||8)*.004),1,8);
    const axis=new THREE.Vector3(0,1,0);
    for(const bar of this.results.frames){
      const a=pointMap.get(bar.i),b=pointMap.get(bar.j);
      if(!a||!b)continue;
      const displacement=b.clone().sub(a);
      const length=displacement.length();
      if(length<.00001)continue;
      const mesh=new THREE.Mesh(geometry,material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(axis,displacement.normalize());
      mesh.scale.y=length;
      mesh.castShadow=true;
      group.add(mesh);
    }
    // Geometries and materials are shared by these shadow surrogates.
  }
  enableMobileCastShadows(){
    // Only stable IFC parts belong in the persistent map. Transient SAP
    // overlays are rebuilt when changing load cases or amplification.
    for(const group of [this.originalGroup,this.deformedGroup]){
      group.traverse(obj=>{
        if(!obj.isMesh)return;
        if(!this.mobileCastShadowState.has(obj))
          this.mobileCastShadowState.set(obj,obj.castShadow);
        obj.castShadow=true;
      });
    }
    this.framesGroup.traverse(obj=>{if(obj.isMesh&&!obj.isLineSegments2)obj.castShadow=true;});
  }
  disableMobileCastShadows(){
    for(const [obj,original] of this.mobileCastShadowState)obj.castShadow=original;
    this.mobileCastShadowState.clear();
    this.framesGroup.traverse(obj=>{if(obj.isMesh)obj.castShadow=false;});
  }
  positionMobileShadow(point,normal=[0,1,0]){
    if(!point)return;
    this.mobileShadowPlane.position.copy(point).addScaledVector(new THREE.Vector3(...normal),.004);
    const n=new THREE.Vector3(...normal).normalize();
    this.mobileShadowPlane.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),n);
    // PlaneGeometry is XY with +Z normal; align it to the surface normal.
    this.mobileShadowLight.target.position.copy(point);
    this.mobileShadowLight.position.copy(point).add(new THREE.Vector3(3.5,7,4));
    this.mobileShadowLight.target.updateMatrixWorld();
    this.mobileShadowPlane.visible=true;
  }
  async startMobileAR(session){
    const st={session,source:null,preview:null,previewPlane:null,
      lastCandidate:null,stableFrames:0,scanning:true,placeRequested:false,
      placed:false,bridgeScan:false,bridgeScanFrames:0,bridgeStable:0,
      bridgeLast:null,bridgeGuide:null,hitTestError:null,
      planeDetection:Boolean(session.enabledFeatures?.includes('plane-detection'))};
    this.mobileARState=st;
    this.xrControls.reticle.visible=false;
    this.xrControls.contact.visible=false;
    this.mobileOriginalShadowMap=this.renderer.shadowMap.enabled;
    // Do not inject virtual contact shadows into immersive AR.
    this.renderer.shadowMap.enabled=false;
    this.mobileShadowLight.visible=false;
    this.mobileShadowPlane.visible=false;
    this.webSun.update();
    const status=document.getElementById('mobile-ar-status');
    if(status)status.textContent='Apunta hacia una mesa o al suelo.';
    const scanButton=$('mobile-ar-bridge-scan');
    if(scanButton)scanButton.hidden=!this.bridgeCompetition?.active;
    const bridgeLegend=$('mobile-ar-bridge-legend');
    if(bridgeLegend)bridgeLegend.hidden=!this.bridgeCompetition?.active;
    const capability=typeof session.requestHitTestSource==='function'&&
      (!session.enabledFeatures||session.enabledFeatures.includes('hit-test'));
    if(!capability){
      st.hitTestError='El navegador no permite hit-test en esta sesión.';
      if(status)status.textContent=st.hitTestError+
        ' Para el concurso, se requiere seleccionar dos apoyos; puedes practicar fuera de AR.';
      return;
    }
    try{
      const viewer=await session.requestReferenceSpace('viewer');
      const source=await session.requestHitTestSource({space:viewer});
      if(this.mobileARState!==st){source.cancel();return;}
      st.source=source;
    }catch(e){
      st.hitTestError='No se pudo iniciar hit-test: '+e.message;
      if(status)status.textContent=st.hitTestError+
        '. Comprueba los permisos de AR para seleccionar los apoyos.';
    }
  }
  setMobileBridgeStatus(message){
    for(const id of ['mobile-ar-status','bridge-detection-status']){
      const el=$(id);if(el)el.textContent=message;
    }
  }
  mobileBridgeButton(){
    const button=$('mobile-ar-bridge-scan');
    if(!button)return;
    const st=this.mobileARState;
    button.hidden=!this.bridgeCompetition?.active;
    if(st?.bridgeGuide){
      button.textContent=st.bridgeGuide.points.length?
        'Marcar borde de mesa B':'Marcar borde de mesa A';
    }else button.textContent='Seleccionar dos apoyos';
  }
  startMobileBridgeScan({guided=false}={}){
    const st=this.mobileARState;
    if(!st||!this.mobileAR||!this.bridgeCompetition?.active)return false;
    st.scanning=true;st.placeRequested=false;
    st.bridgeStable=0;st.bridgeLast=null;st.bridgeScanFrames=0;
    st.bridgeScan=false;
    st.bridgeGuide={points:[]};st.placed=false;
    this.mobileBridgeButton();
    if(!st.source){
      this.setMobileBridgeStatus(st.hitTestError||
        'La detección por cámara aún no está disponible. '+
        'Prueba a mover el móvil lentamente y revisa los permisos de AR.');
      return false;
    }
    this.setMobileBridgeStatus('Medición guiada: apunta al borde interior de la primera mesa '+
      'hasta que aparezca el marcador y pulsa «Marcar borde de mesa A».');
    return true;
  }
  captureMobileBridgePoint(){
    const st=this.mobileARState;
    if(!st?.bridgeGuide||!this.mobileAR||!this.bridgeCompetition?.active)
      return false;
    if(!st.preview){
      this.setMobileBridgeStatus('Todavía no se detecta una superficie. '+
        'Apunta al borde de la mesa, mueve el móvil lentamente y espera '+
        'a que aparezca el marcador.');
      return false;
    }
    const candidate=st.preview.clone();
    if(st.bridgeGuide.points.length===0){
      st.bridgeGuide.points.push(candidate);
      this.mobileBridgeButton();
      this.setMobileBridgeStatus('Mesa A marcada. Apunta al borde interior '+
        'de la segunda mesa y pulsa «Marcar borde de mesa B».');
      return true;
    }
    try{
      const gap=bridgeGapFromHitPoints(st.bridgeGuide.points[0],candidate,{maxGap:3});
      const span=applyBridgeGapPlacement(this,gap,this.bridgeCompetition);
      st.bridgeGuide=null;st.bridgeScan=false;st.scanning=false;st.placed=true;
      this.xrControls.reticle.visible=false;
      const input=$('bridge-span');if(input)input.value='1.2';
      this.mobileBridgeButton();
      this.onMobileARPlacementChange?.();
      this.setMobileBridgeStatus('Distancia física: '+span.toFixed(2)+' m. Luz de cálculo fija: 1,20 m.');
      return true;
    }catch(e){
      this.setMobileBridgeStatus(e.message+
        ' Ajusta el segundo punto o vuelve a iniciar la medición.');
      return false;
    }
  }
  updateMobileAR(frame){
    const st=this.mobileARState;
    if(!frame||!st||!this.xrSession)return;
    const ref=this.renderer.xr.getReferenceSpace();
    if(st.scanning&&st.source&&ref){
      try{
        let candidate=null,normal=null;
        for(const hit of frame.getHitTestResults(st.source)){
          const pose=hit.getPose(ref);
          if(!pose)continue;
          const m=pose.transform.matrix;
          const axis=[m[4],m[5],m[6]];
          if(axis[1]/(Math.hypot(...axis)||1)<.85)continue;
          candidate=new THREE.Vector3(m[12],m[13],m[14]);normal=axis;
          break;
        }
        if(candidate){
          st.stableFrames=st.lastCandidate&&st.lastCandidate.distanceTo(candidate)<.065?
            st.stableFrames+1:1;
          st.lastCandidate=candidate.clone();
        }else{st.stableFrames=0;st.lastCandidate=null;}
        st.preview=st.stableFrames>=3?candidate:null;
        st.previewNormal=st.preview?normal:null;
        st.previewPlane=st.preview?matchingTablePlane(frame,ref,st.preview):null;
      }catch{st.preview=null;st.previewPlane=null;st.stableFrames=0;st.lastCandidate=null;}
      this.xrControls.reticle.visible=Boolean(st.preview);
      if(st.preview)this.xrControls.reticle.position.copy(st.preview).add(new THREE.Vector3(0,.012,0));
      const field=document.getElementById('mobile-ar-status');
      const message=st.previewPlane?'Mesa detectada. Se ajustará el tamaño automáticamente.':
        st.preview?'Superficie detectada. Pulsa «Colocar aquí».':'Apunta a una mesa o al suelo.';
      if(field&&!st.bridgeScan&&!st.bridgeGuide&&field.textContent!==message)
        field.textContent=message;
    }
    this.mobileBridgeButton();
    const place=document.getElementById('mobile-ar-place');
    if(place)place.disabled=Boolean(this.bridgeCompetition?.active)||st.placed||!st.preview||
      Boolean(st.bridgeGuide||st.bridgeScan);
    if(st.placeRequested){
      st.placeRequested=false;
      if(st.preview&&!this.bridgeCompetition?.active){
        this.worldRoot.quaternion.copy(this.xrControls.baseQuat);
        if(st.previewPlane){
          const fitted=tableFitSize(this,st.previewPlane);
          if(fitted){
            this.targetMeters=fitted;this.updateScale();

          }
        }
        this.arAnchorPoint=st.preview.clone();
        placeModelOnSurface(this,st.preview);
        this.xrControls.reticle.visible=false;
        this.xrControls.contact.visible=false;
        st.scanning=false;st.placed=true;
        this.onMobileARPlacementChange?.();
        const field=document.getElementById('mobile-ar-status');
        if(field)field.textContent=st.previewPlane?'Modelo apoyado y ajustado a la mesa.':'Modelo apoyado. Puedes modificar el tamaño.';
      }
    }
  }
  resetMobilePlacement(){
    const st=this.mobileARState;
    if(st){
      st.scanning=true;st.placed=false;st.preview=null;
      st.previewPlane=null;st.stableFrames=0;st.lastCandidate=null;
      st.bridgeScan=false;st.bridgeGuide=null;st.bridgeScanFrames=0;
      this.mobileBridgeButton();
      this.onMobileARPlacementChange?.();
    }
    this.arAnchorPoint=null;
    this.xrControls.contact.visible=false;
    this.mobileShadowPlane.visible=false;
  }
  stopMobileAR(){
    this.mobileARState?.source?.cancel();
    this.mobileARState=null;this.mobileAR=false;
    this.onMobileARPlacementChange?.();
    const mobileScan=$('mobile-ar-bridge-scan');if(mobileScan)mobileScan.hidden=true;
    const mobileLegend=$('mobile-ar-bridge-legend');if(mobileLegend)mobileLegend.hidden=true;
    this.mobileShadowPlane.visible=false;
    this.mobileShadowLight.visible=false;
    this.disableMobileCastShadows();
    this.clearGroup(this.mobileSAPShadowGroup);
    this.mobileSAPShadowGroup.visible=false;
    this.renderer.shadowMap.enabled=this.mobileOriginalShadowMap;
    document.getElementById('mobile-ar-overlay').hidden=true;
    this.xrControls.reticle.visible=false;this.xrControls.contact.visible=false;
  }
  async enterXR({mobile=false,mode='ar'}={}){
    // Avoid two independent GUI modes controlling the same scene.
    this.practiceBrowserUI?.close();
    this.questDesktopPreviewUI?.close();
    if(!navigator.xr)throw new Error(
      'Este navegador no dispone de WebXR. Para la realidad virtual abre HTTPS con Quest Browser.');
    if(this.xrSession){await this.xrSession.end();return;}
    const config=sessionOptions({mobile,mode});
    const supported=await navigator.xr.isSessionSupported(config.sessionType);
    if(!supported)throw new Error(mode==='vr'?
      'Este dispositivo no admite immersive-vr. Abre la aplicación en el navegador de Meta Quest.':
      'Este dispositivo/navegador no admite immersive-ar. Prueba Quest Browser en Quest.');
    this.renderer.xr.setReferenceSpaceType(config.referenceSpace);
    const overlay=document.getElementById('mobile-ar-overlay');
    if(mobile)overlay.hidden=false;
    let session;
    try{
      session=await navigator.xr.requestSession(config.sessionType,mobile?
        {...config.init,domOverlay:{root:overlay}}:config.init);
    }catch(e){
      if(mobile)overlay.hidden=true;
      throw e;
    }
    this.xrMode=mode;
    this.arAnchorPoint=null;
    this.mobileAR=mobile;
    this.xrSession=session;
    this.isXR=true;
    // Refresh force label density for headset rendering without changing the
    // force values or the ability to inspect every station with the ray.
    if(this.sapVisuals?.view==='forces')this.sapVisuals.refresh();
    if(this.teachingForceRenderer?.view==='forces')this.teachingForceRenderer.refresh();
    this.renderer.shadowMap.enabled=false;
    this.webSun.update();
    this.vrEnvironment.visible=mode==='vr';
    this.grid.visible=false;
    this.groundMarkers.visible=false;
    this.controls.enabled=false;
    session.addEventListener('end',()=>{
      this.benchmark?.cancel();
      this.xrStaticBatch.clear();
      this.xrSession=null;this.isXR=false;this.xrMode=null;this.arAnchorPoint=null;
      this.vrEnvironment.visible=false;
      this.stopMobileAR();
      this.xrControls.stop();
      if(this.sapVisuals?.view==='forces')this.sapVisuals.refresh();
      if(this.teachingForceRenderer?.view==='forces')this.teachingForceRenderer.refresh();
      this.grid.visible=this.showAxes&&!this.showSAPOnly&&!this.forceLinesOnly;
      this.groundMarkers.visible=this.grid.visible;
      this.controls.enabled=true;
      this.renderer.shadowMap.enabled=true;
      this.webSun.update();
      this.onXREnd?.();
    });
    try{
      await this.renderer.xr.setSession(session);
      session.updateRenderState({depthNear:0.025,depthFar:75});
      if(mobile){
        this.worldRoot.position.copy(this.xrControls.basePosition);
        this.worldRoot.quaternion.copy(this.xrControls.baseQuat);
        await this.startMobileAR(session);
      }else this.xrControls.start(session);
      // Built once on session entry, not every rendered frame.
      if(this.xrStaticBatchEnabled)this.xrStaticBatch.refresh();
    }catch(err){
      await session.end().catch(()=>{});
      throw err;
    }
  }
  async webXRSupported(mode='ar'){
    try{return Boolean(await navigator.xr?.isSessionSupported(
      mode==='vr'?'immersive-vr':'immersive-ar'
    ));}catch{return false;}
  }
}
