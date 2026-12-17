import {translate,getLanguage,toggleLanguage} from './i18n.mjs';
import {PTVXRQuiz,PTV_XR_TOTAL} from './ptv-xr-quiz.mjs';
import {nextXRTestMode} from './xr-ab-diagnostics.mjs';
import {xrPickableMeshes} from './xr-pickables.mjs';
import {XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT,XR_MENU_HEAD_OFFSET,
  nextXRMenuHit,xrMenuHitAtUV} from './xr-menu-layout.mjs';
import * as THREE from 'three';
import {XRControllerModelFactory} from 'three/addons/webxr/XRControllerModelFactory.js';
import {PERFORMANCE_DIAGNOSTICS} from './feature-flags.mjs';
import {beginPanelGrab,updatePanelGrab,panelScaleAfterStick} from './xr-panel-grab.mjs';
import {clamp,rotateIndex,snapModelSize,isValidHorizontalHit,
  amplificationFromSliderX,sliderXFromAmplification,vrModelYawDelta} from './xr-logic.mjs';
import {nextXRIFCOpacity} from './ifc-opacity.mjs';
import {formatAmplification} from './deformation-scale.mjs';
import {bucklingSummary} from './results.mjs';
import {loadChoices,loadSelectionLabel} from './load-selection.mjs';
import {shouldRenderLoadArrows} from './view-filters.mjs';
import {FORCE_PALETTES,nextPalette} from './visual-palettes.mjs';
import {placeModelOnSurface,matchingTablePlane,tableFitSize} from './ar-placement.mjs';
import {ENERGY_INITIAL_SIZE,energySize,energyStickSize,paintEnergyDiagram} from './energetics-xr-view.mjs';
import {ENERGETICS_SMALL,ENERGETICS_LARGE} from './energetics-practice.mjs';
import {EnergeticsGuided,energyDisplayNumber,energyFeedbackPresentation} from './energetics-guided.mjs';
import {FOOTBRIDGE,FootbridgePractice,groupValidationError,MAX_PRACTICE_STUDENTS} from './footbridge-energetics.mjs';
import {paintFootbridgeContext,CONTEXT_TEXT} from './footbridge-context.js';
import {newPracticeRecord,recordPart1,capturePracticeEvidence,captureStudentView,sendEnergeticsMail} from './energetics-report.js';
import {registeredMail,mailAlreadySent,markMailSent,tablesGate,practiceDownloadAccess} from './practice-mail-flow.mjs';
import {sendPracticeTestMail} from './practice-mail.mjs';
import {EnergeticsNodeProbe} from './energetics-node-probe.js';
import {bridgeResultPage} from './bridge-result-table.mjs';
import {BridgeRoomScan,applyBridgeGapPlacement,bridgeGapFromHitPoints} from './bridge-table-detection.mjs';
import {BRIDGE_SECTIONS} from './bridge-competition-solver.mjs';

// A real 3D UI: HTML overlays do not reliably appear in immersive WebXR.
// All model/result operations are routed to the same StructuralScene used on PC.
const W=768,H=1100;
const uiColour={bg:'#0a1c29',surface:'#163345',edge:'#467083',text:'#e8fbfc',muted:'#9fc7d4',accent:'#71f3dc',
  dim:'#55707c'};
function rounded(ctx,x,y,w,h,r,fill,stroke){
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
}
const textFit=(value,max=52)=>{const s=translate(String(value??''));return s.length>max?s.slice(0,max-1)+'…':s;};

export class StructuralXRControls {
  constructor(app){
    this.app=app;this.ptvQuiz=new PTVXRQuiz();this.energyGuide=new EnergeticsGuided();this.page='main';this.hits=[];this.hoverId=null;this.selected='—';this.notice='';
    this.dirty=true;this.roomScan=new BridgeRoomScan();this.bridgeScan=false;this.bridgeScanStable=0;this.bridgeLastGap=null;this.bridgeOptionIndex=0;this.bridgeOptionIndex=0;this.bridgeOptionKey='';this.manualBridge=true;this.manualBridgePoints=[];this.manualBridgeGap=null;this.drag=null;this.placeMode=false;this.moveMenu=false;this.shadow=false;this.hasPlacedSurface=false;this.hitAvailable=false;this.latestHit=null;this.hitObservation=null;
    this.hitSources=new Map();this.hitByInput=new Map();this.currentSource=null;
    this.session=null;this.initializedPose=false;this.buttonLatches=new Map();
    this.canvas=document.createElement('canvas');this.canvas.width=W;this.canvas.height=H;
    this.ctx=this.canvas.getContext('2d');
    this.texture=new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace=THREE.SRGBColorSpace;
    this.texture.anisotropy=2;
    const material=new THREE.MeshBasicMaterial({
      map:this.texture,transparent:true,side:THREE.DoubleSide,
      depthTest:false,depthWrite:false,toneMapped:false
    });
    this.panel=new THREE.Mesh(new THREE.PlaneGeometry(
      XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT),material);
    this.panel.renderOrder=20000;
    this.panel.scale.setScalar(.72);
    this.panel.visible=false;
    app.scene.add(this.panel);
    // Secondary panel inherits movement and scaling from the question panel.
    this.practiceCanvas=document.createElement('canvas');
    this.practiceCanvas.width=W;this.practiceCanvas.height=H;
    this.practiceCtx=this.practiceCanvas.getContext('2d');
    this.practiceTexture=new THREE.CanvasTexture(this.practiceCanvas);
    this.practiceTexture.colorSpace=THREE.SRGBColorSpace;
    this.practicePanel=new THREE.Mesh(new THREE.PlaneGeometry(XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT),
      new THREE.MeshBasicMaterial({map:this.practiceTexture,transparent:true,side:THREE.DoubleSide,
        depthTest:false,depthWrite:false,toneMapped:false}));
    this.practicePanel.position.x=XR_MENU_PHYSICAL_WIDTH*1.04;
    this.practicePanel.renderOrder=20000;this.practicePanel.visible=false;
    this.panel.add(this.practicePanel);
    this.practiceHits=[];this.ptvIntro=true;
    // Diagnostic overlay: triangulated polygons supplied by WebXR plane detection.
    // This is NOT a full room mesh; no geometry is invented for unseen areas.
    this.scanGapMarkers=new THREE.Group();app.scene.add(this.scanGapMarkers);
    this.manualCursor=new THREE.Mesh(new THREE.RingGeometry(.035,.049,48),new THREE.MeshBasicMaterial({color:0xffff55,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
    this.manualCursor.renderOrder=18020;this.manualCursor.visible=false;app.scene.add(this.manualCursor);
    this.scanOverlay=new THREE.Group();
    this.scanOverlay.visible=false;
    app.scene.add(this.scanOverlay);
    this.scanOverlayTick=0;this.scanPlaneMeshes=new Map();this.rawPlaneCount=0;this.scanFrameCount=0;this.xrFrameCount=0;this.lastRawPlaneCount=0;this.planeApiAvailable=false;this.planeDiagnostics={polygon:0,pose:0,horizontal:0};
    this.raycaster=new THREE.Raycaster();
    this.raycaster.far=12;
    this.controllers=[];
    // Shared cache, with animated WebXR profile assets matched to each input source.
    this.controllerModelFactory=new XRControllerModelFactory();
    for(let i=0;i<2;i++){
      const controller=app.renderer.xr.getController(i);
      const grip=app.renderer.xr.getControllerGrip(i);
      const model=this.controllerModelFactory.createControllerModel(grip);
      model.name='XR controller '+i;
      model.visible=false;
      grip.add(model);
      const geometry=new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,-1)
      ]);
      const rayLine=new THREE.Line(geometry,
        new THREE.LineBasicMaterial({color:0x6beadd,depthTest:false,depthWrite:false,transparent:true,opacity:1}));
      rayLine.scale.z=2.6;rayLine.renderOrder=21000;
      controller.add(rayLine);
      const rayTip=new THREE.Mesh(new THREE.SphereGeometry(.006,8,6),
        new THREE.MeshBasicMaterial({color:0xe6ffff,transparent:true,depthTest:false,depthWrite:false}));
      rayTip.renderOrder=21001;rayTip.visible=false;controller.add(rayTip);
      controller.addEventListener('connected',e=>{controller.userData.xrInput=e.data;});
      controller.addEventListener('disconnected',()=>{
        if(this.drag?.controller===controller){this.drag=null;this.dirty=true;}
        controller.userData.xrInput=null;
      });
      controller.addEventListener('selectstart',()=>this.onSelectStart(controller));
      controller.addEventListener('selectend',()=>this.onRelease(controller,'select'));
      controller.addEventListener('squeezestart',()=>this.onSqueezeStart(controller,grip));
      controller.addEventListener('squeezeend',()=>this.onRelease(controller,'squeeze'));
      app.scene.add(controller);app.scene.add(grip);
      this.controllers.push({controller,grip,rayLine,rayTip,model});
    }
    this.reticle=new THREE.Mesh(new THREE.RingGeometry(.07,.095,32),
      new THREE.MeshBasicMaterial({color:0x60ffbd,side:THREE.DoubleSide,depthTest:false,transparent:true,opacity:.85}));
    this.reticle.rotation.x=-Math.PI/2;
    this.reticle.visible=false;this.reticle.renderOrder=15000;app.scene.add(this.reticle);
    this.contact=new THREE.Mesh(new THREE.CircleGeometry(.55,40),
      new THREE.MeshBasicMaterial({color:0x02070b,transparent:true,opacity:.14,
        depthTest:false,depthWrite:false,side:THREE.DoubleSide}));
    this.contact.rotation.x=-Math.PI/2;this.contact.visible=false;
    this.contact.renderOrder=-1;app.scene.add(this.contact);
    this.baseQuat=app.worldRoot.quaternion.clone();
    this.basePosition=new THREE.Vector3(0,-.85,-1.55);
    this.vrPosition=new THREE.Vector3(0,.72,-2.4);
    this.lastFrameTime=0;
    // Desktop-only emulator interaction: native WebXR controllers still work.
    this.keyboardHover=null;
    this._keyboardMenuHandler=event=>this.onKeyboardMenu(event);
    this._pointerMenuHandler=event=>this.onDesktopPointer(event);
    this._pointerHoverHandler=event=>this.onDesktopPointerMove(event);
    if(typeof document!=='undefined'&&typeof document.addEventListener==='function')
      document.addEventListener('keydown',this._keyboardMenuHandler);
    app.renderer.domElement?.addEventListener?.('pointerup',this._pointerMenuHandler,true);
    app.renderer.domElement?.addEventListener?.('pointermove',this._pointerHoverHandler,true);
  }
  start(session){
    this.session=session;
    this.initializedPose=false;this.panel.visible=true;
    for(const {model} of this.controllers)model.visible=this.app.xrMode==='vr';
    this.panel.scale.setScalar(.72);this.drag=null;this.lastFrameTime=0;
    this.page='main';this.keyboardHover=null;this.dirty=true;this.roomScan.reset();this.bridgeScan=false;this.clearScanOverlay();this.placeMode=false;this.moveMenu=false;
    this.hitAvailable=this.app.xrMode!=='vr' &&
      typeof session.requestHitTestSource==='function' &&
      (!session.enabledFeatures||session.enabledFeatures.includes('hit-test'));
    this.app.worldRoot.quaternion.copy(this.baseQuat);
    this.app.worldRoot.position.copy(this.app.xrMode==='vr'?
      this.vrPosition:this.basePosition);
    this.contact.visible=false;this.hasPlacedSurface=false;
  }
  stop(){
    for(const {model,rayTip} of this.controllers){model.visible=false;rayTip.visible=false;}
    this.teacherPassword='';this.teacherError='';
    this.session=null;this.spectatorPaintedPage=null;this.keyboardHover=null;this.roomScan.reset();this.bridgeScan=false;this.clearScanOverlay();this.panel.visible=false;this.reticle.visible=false;
    this.app.sapVisuals?.clearPinnedSection?.();
    this.app.teachingForceRenderer?.clearPinnedSection?.();
    this.app.reactionVisuals?.hideXRHover();
    this.energyNodeProbe?.clear();
    this.contact.visible=false;this.hasPlacedSurface=false;this.placeMode=false;this.moveMenu=false;this.drag=null;this.latestHit=null;
    for(const h of this.hitSources.values())h.source?.cancel();
    this.hitSources.clear();this.hitByInput.clear();this.buttonLatches.clear();
    this.app.worldRoot.position.set(0,0,0);
    this.app.worldRoot.quaternion.copy(this.baseQuat);
  }
  dispose(){
    if(typeof document!=='undefined'&&typeof document.removeEventListener==='function')
      document.removeEventListener('keydown',this._keyboardMenuHandler);
    this.app.renderer.domElement?.removeEventListener?.('pointerup',this._pointerMenuHandler,true);
    this.app.renderer.domElement?.removeEventListener?.('pointermove',this._pointerHoverHandler,true);
    this.stop();
    this.energyNodeProbe?.dispose();this.energyNodeProbe=null;
    for(const item of this.controllers){
      item.controller.remove(item.rayLine,item.rayTip);
      item.rayTip.geometry.dispose();item.rayTip.material.dispose();
      item.grip.remove(item.model);
      item.rayLine.geometry.dispose();item.rayLine.material.dispose();
      this.app.scene.remove(item.controller,item.grip);
    }
    this.clearScanOverlay();this.app.scene.remove(this.scanOverlay);
    this.app.scene.remove(this.panel,this.reticle,this.contact);
    this.practicePanel.geometry.dispose();this.practicePanel.material.dispose();this.practiceTexture.dispose();
    this.panel.geometry.dispose();this.panel.material.dispose();this.texture.dispose();
    this.reticle.geometry.dispose();this.reticle.material.dispose();
    this.contact.geometry.dispose();this.contact.material.dispose();
  }
  locatePanel(){
    if(this.initializedPose||!this.session)return;
    const camera=this.app.renderer.xr.getCamera();
    camera.updateMatrixWorld();
    const pos=new THREE.Vector3(),q=new THREE.Quaternion();
    camera.getWorldPosition(pos);camera.getWorldQuaternion(q);
    this.panel.position.copy(pos).add(new THREE.Vector3(
      XR_MENU_HEAD_OFFSET.x-(this.page==='ptv'?XR_MENU_PHYSICAL_WIDTH*.27:0),XR_MENU_HEAD_OFFSET.y,XR_MENU_HEAD_OFFSET.z
    ).applyQuaternion(q));
    this.panel.quaternion.copy(q);
    this.facePanelToUser();
    this.initializedPose=true;
  }
  resetPanel(){
    this.drag=null;this.moveMenu=false;
    this.panel.scale.setScalar(this.page==='ptv'?.52:.72);
    this.initializedPose=false;this.locatePanel();this.dirty=true;
  }
  _ray(controller){
    this.raycaster.setFromXRController(controller);
    return this.raycaster;
  }
  allMenuHits(){return this.practicePanel?.visible?[...this.hits,...this.practiceHits]:this.hits;}
  intersectMenu(ray){
    const objects=[this.panel];
    if(this.practicePanel?.visible)objects.push(this.practicePanel);
    this.panel.updateMatrixWorld(true);
    const hit=ray.intersectObjects(objects,false)[0];
    if(!hit?.uv)return null;
    const targets=hit.object===this.practicePanel?this.practiceHits:this.hits;
    return {item:xrMenuHitAtUV(targets,hit.uv),intersection:hit};
  }
  _menuHit(controller){return this.intersectMenu(this._ray(controller));}
  // Immersive Web Emulator can accept keyboard events even when its
  // simulated controllers are difficult to orient. [ and ] move between
  // active menu buttons, Enter activates, and Backspace returns.
  onKeyboardMenu(event){
    if(!this.session||event.ctrlKey||event.metaKey||event.altKey||
      /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName??''))return false;
    const key=event.key;
    if(key==='['||key===']'||key.toLowerCase()==='n'||key.toLowerCase()==='p'){
      const previous=key==='['||key.toLowerCase()==='p';
      this.keyboardHover=nextXRMenuHit(this.allMenuHits(),this.keyboardHover,previous?-1:1);
      if(!this.keyboardHover)return false;
      this.hoverId=this.keyboardHover;this.dirty=true;this.repaint();
    }else if(key==='Enter'||key==='NumpadEnter'){
      if(!this.keyboardHover)return false;
      this.command(this.keyboardHover);
      // The command can change the active page and its available buttons.
      this.keyboardHover=null;
      this.hoverId=null;this.dirty=true;this.repaint();
    }else if(key==='Backspace'){
      if(!this.hits.some(h=>h.id==='back'))return false;
      this.command('back');this.keyboardHover=null;this.hoverId=null;
      this.dirty=true;this.repaint();
    }else if(key.toLowerCase()==='r'&&!event.repeat){
      this.resetPanel();
    }else return false;
    event.preventDefault?.();event.stopPropagation?.();
    return true;
  }
  // Mouse support for the desktop immersive emulator. This raycast uses
  // the XR cameras, never the ordinary desktop OrbitControls camera.
  desktopMenuHit(event){
    if(!this.session||this.app.mobileAR||!this.panel.visible)return null;
    const canvas=this.app.renderer.domElement;
    const rect=canvas?.getBoundingClientRect?.();
    if(!rect?.width||!rect?.height)return null;
    const ndc=new THREE.Vector2(
      2*(event.clientX-rect.left)/rect.width-1,
      1-2*(event.clientY-rect.top)/rect.height
    );
    const xrCamera=this.app.renderer.xr.getCamera();
    const cameras=[xrCamera,...(xrCamera.cameras||[])];
    this.panel.updateMatrixWorld(true);
    for(const camera of cameras){
      if(!camera?.isPerspectiveCamera)continue;
      camera.updateMatrixWorld(true);
      this.raycaster.setFromCamera(ndc,camera);
      const hit=this.intersectMenu(this.raycaster);
      if(hit)return hit;
    }
    return null;
  }
  onDesktopPointerMove(event){
    if(!this.session||event.pointerType&&event.pointerType!=='mouse')return;
    const hit=this.desktopMenuHit(event);
    if(hit?.item?.id&&hit.item.id!=='menu-handle'){
      this.keyboardHover=hit.item.id;
      if(this.hoverId!==hit.item.id){
        this.hoverId=hit.item.id;this.dirty=true;
      }
    }
  }
  onDesktopPointer(event){
    if(!this.session||event.pointerType&&event.pointerType!=='mouse')return;
    const hit=this.desktopMenuHit(event);
    const id=hit?.item?.id;
    if(!id||id==='menu-handle')return;
    // Keep clicking on the XR canvas from also picking/rotating the IFC.
    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
    if(id==='amp-slider'){
      this.setAmplificationFromX(hit.intersection.uv.x*W);
    }else{
      this.command(id);
    }
    this.dirty=true;
  }
  onSelectStart(controller){
    if(!this.session)return;
    // Left trigger always grabs the menu, on every page and experience.
    // The right trigger is reserved for UI buttons and structure interaction.
    if(controller.userData.xrInput?.handedness==='left'){
      if(!this.drag){
        this.locatePanel();
        this.beginDrag('menu',controller,controller,this.panel);
        this.dirty=true;
      }
      return;
    }
    if(this.drag?.kind==='menu')return;
    if(this.placeMode){
      // Buttons remain usable while scanning, but other clicks place the model.
      const menuHit=this._menuHit(controller);
      if(menuHit?.item&&menuHit.item.id!=='menu-handle'){
        this.command(menuHit.item.id);return;
      }
      const input=controller.userData.xrInput;
      if(menuHit)return;
      const energy=Boolean(this.app.trussExperience?.active&&this.app.trussExperience.energeticsVisual);
      const plane=(input&&this.hitByInput.get(input))||(energy?null:this.latestHit);
      if(plane){
        this.app.worldRoot.quaternion.copy(this.baseQuat);
        const table=plane.table??null;
        if(table){
          const fitted=tableFitSize(this.app,table);
          if(fitted){
            this.app.targetMeters=energy?energySize(Math.min(this.app.targetMeters,fitted),this.app.trussExperience.model):fitted;this.app.updateScale();

          }
        }
        this.app.arAnchorPoint=plane.point.clone();
        placeModelOnSurface(this.app,plane.point);
        this.placeMode=false;this.reticle.visible=false;
        this.hasPlacedSurface=true;this.contact.visible=false;
        this.dirty=true;
        this.app.onXRMessage?.(table?
          'Modelo apoyado y ajustado al tamaño de la mesa.':
          'Modelo apoyado sobre la superficie detectada.');
      }
      return;
    }
    if(this.page==='placement'&&this.bridgeScan&&this.manualBridge&&
       controller.userData.xrInput?.handedness==='right'){
      const menuHit=this._menuHit(controller);
      if(menuHit){if(menuHit.item)this.command(menuHit.item.id);return;}
      this.manualBridgePick(controller);return;
    }
    const menuHit=this._menuHit(controller);
    if(menuHit){
      if(menuHit.item?.id==='menu-handle')return;
      if(menuHit.item?.id==='amp-slider'){
        this.drag={kind:'amp-slider',controller};
        this.setAmplificationFromX(menuHit.intersection.uv.x*W);
        return;
      }
      if(menuHit.item)this.command(menuHit.item.id);
      return;
    }
    if(this.app.bucklingTeaching?.awaitingWhere){
      // Question mode: the trigger answers "where does it buckle?".
      this.app.bucklingTeaching.pickWhere(this._ray(controller));
      this.dirty=true;return;
    }
    if(this.guidedNodeInspectionActive()){
      const probe=this.getEnergyNodeProbe(),data=probe.inspectXRRay(this._ray(controller));
      if(data){probe.pin(data);this.dirty=true;}
      return;
    }
    if(this.app.teachingAnalysis?.active&&!this.app.bridgeCompetition?.addMode){
      const ray=this._ray(controller);
      const section=this.app.showResultInspection?this.app.teachingAnalysis.inspectForceXR(ray):null;
      if(section){
        this.app.teachingAnalysis.pinForce(section);
        this.selected='Barra '+section.frameId+' · '+section.component+
          ' '+section.value.toFixed(2)+' '+section.unit;
        this.dirty=true;return;
      }
      const reaction=this.app.teachingAnalysis.inspectReactionXR(ray);
      if(reaction){
        this.selected='Reacción '+reaction.node;
        this.dirty=true;return;
      }
    }
    if(this.app.bridgeCompetition?.active){
      if(this.app.xrMode==='ar'&&!this.app.bridgeCompetition.detectedGap){this.command('bridge-scan');return;}
      const hit=this.app.bridgeCompetition.pick(this._ray(controller));
      if(hit){
        try{
          if(hit.kind==='node')this.app.bridgeCompetition.chooseNode(hit.id);
          else this.app.bridgeCompetition.chooseMember(hit.id);
          if(!['bridge-report','results'].includes(this.page))this.page='bridge';
          this.selected=(hit.kind==='node'?'Nodo ':'Elemento ')+hit.id;
        }catch(error){
          this.selected=error.message;
        }
        this.dirty=true;return;
      }
      // Do not rotate the bridge by grabbing a design member; the trigger
      // is reserved for placing rods/cables between grid nodes.
      return;
    }
    // In the teaching experience the controller selects nodes or members,
    // rather than grabbing the entire model. Loads are entered in the XR menu.
    if(this.app.trussExperience?.active){
      const hit=this.app.trussExperience.pick(this._ray(controller));
      if(this.page==='ptv'&&((this.ptvQuiz.part===1&&this.energyGuide?.loading&&!this.ptvIntro)||(this.ptvQuiz.part===2&&this.largePractice?.choosing&&!this.ptvIntro))){
        if(hit?.kind==='node')this.selectPracticeNode(hit.id);
        return;
      }
      if(hit){
        if(hit.kind==='node')this.app.trussExperience.selectNode(hit.id);
        else this.app.trussExperience.selectBar(hit.id);
        if(this.page!=='ptv')this.page='truss';
        this.selected=(hit.kind==='node'?'Nodo ':'Barra ')+hit.id;
        this.dirty=true;return;
      }
    }
    // A force-diagram click queries a section instead of rotating the structure.
    // The live hover also works without pressing the trigger.
    if(this.app.showResultInspection&&this.app.sapVisuals?.view==='forces'){
      const selected=this.app.sapVisuals.inspectXRRay(this._ray(controller));
      if(selected){
        this.app.sapVisuals.pinSection(selected);
        this.selected='Barra '+selected.frameId+' · '+selected.component+
          ' '+selected.value.toFixed(2)+' '+selected.unit;
        this.dirty=true;return;
      }
    }
    if(this.app.showResultInspection&&this.app.sapVisuals?.view==='deformation'){
      const node=this.app.nodeProbe?.inspectXRRay(this._ray(controller));
      if(node){
        this.app.nodeProbe.pin(node);
        this.selected='Nodo '+node.id+' · |u| '+(node.magnitude*1000).toFixed(3)+' mm';
        this.dirty=true;return;
      }
    }
    if(this.app.sapVisuals?.view==='reactions'){
      const reaction=this.app.reactionVisuals?.inspectXRRay(this._ray(controller));
      if(reaction){
        this.selected='Nudo '+reaction.node+' · '+reaction.caseName;
        this.dirty=true;return;
      }
    }
    // Trigger directly on structural geometry: select element and rotate
    // the entire IFC/SAP overlay according to the controller orientation.
    // The render batch hides individual meshes, but they must remain
    // available as precise raycast proxies for IFC GUID/expressID selection.
    const picks=this._ray(controller).intersectObjects(xrPickableMeshes(this.app),false);
    const hit=picks[0];
    if(hit){
      const item=hit.object.userData;
      this.selected=item?.name||'Elemento IFC';
      this.app.onSelection?.(item?.guid?this.selected+' · GUID '+item.guid:this.selected);
      this.beginDrag('rotate',controller,controller,this.app.worldRoot);
      this.dirty=true;
    }
  }
  onSqueezeStart(controller,grip){
    if(!this.session||this.drag||this._menuHit(controller))return;
    const bridge=this.app.bridgeCompetition;
    // Do not move a calibrated bridge into the table with the grip.
    if(bridge?.active&&bridge.detectedGap)return;
    this.beginDrag('move',controller,grip,this.app.worldRoot);
  }
  beginDrag(kind,controller,source,object){
    source.updateMatrixWorld();
    const point=new THREE.Vector3(),q=new THREE.Quaternion();
    source.getWorldPosition(point);source.getWorldQuaternion(q);
    this.drag={kind,controller,source,object,startPos:point,
      startQ:q,startObjectPos:object.position.clone(),startObjectQ:object.quaternion.clone()};
    if(kind==='menu')this.drag.panelGrab=beginPanelGrab(object,source);
  }
  onRelease(controller,button){
    const d=this.drag;
    if(!d||d.controller!==controller)return;
    if(d.kind==='menu'&&button==='select'){
      this.drag=null;this.facePanelToUser();this.panel.updateMatrixWorld(true);this.dirty=true;return;
    }
    if(d.kind==='rotate'&&button==='select'||
       d.kind==='move'&&button==='squeeze'||
       d.kind==='amp-slider'&&button==='select')this.drag=null;
  }
  setAmplification(value){
    const teaching=this.app.teachingAnalysis?.active;
    const max=teaching?150:(this.app.ampMax??150);
    const step=teaching?1:(this.app.ampStep??1);
    const next=Number((Math.round(clamp(value,0,max)/step)*step).toFixed(2));
    const exp=teaching?(this.app.bridgeCompetition?.active?
      this.app.bridgeCompetition:this.app.trussExperience):null;
    const current=teaching?Math.round((exp?.ampFactor??1)*15):this.app.amp;
    if(next===current)return false;
    const input=$('amp');
    input.value=String(next);
    input.dispatchEvent(new Event('input'));
    this.dirty=true;
    return true;
  }
  setAmplificationFromX(x){
    return this.setAmplification(amplificationFromSliderX(x,163,604,
      this.app.teachingAnalysis?.active?150:(this.app.ampMax??150)));
  }
  _buttons(c=this.ctx,targets=this.hits){
    // Optional native browser presentation: record the same text and buttons
    // without modifying the physical headset hit areas or rendering.
    const browserItems=c===this.ctx?this.browserCapture?.questions:this.browserCapture?.controls;
    // A disabled button is drawn dimmed and registers no hit area.
    const btn=(id,label,x,y,w,h,accent=false,enabled=true)=>{
      browserItems?.push({kind:'button',id,label:String(label),accent,x,y,w,h,enabled});
      if(enabled)targets.push({id,label:String(label),accent,x,y,w,h});
      const active=enabled&&id===this.hoverId;
      rounded(c,x,y,w,h,13,!enabled?'#112633':active?'#356c76':accent?'#1f6670':uiColour.surface,
        active?'#90ffdc':enabled?uiColour.edge:'#253c49');
      c.fillStyle=enabled?'#f0fcff':uiColour.dim;c.font=(accent?'bold 24px':'22px')+' system-ui';
      c.textAlign='center';c.textBaseline='middle';c.fillText(label,x+w/2,y+h/2,w-22);
    };
    const txt=(str,x,y,size=21,color=uiColour.muted,align='left')=>{
      browserItems?.push({kind:'text',text:String(str),x,y,size,color,align});
      c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';
      c.font=size+'px system-ui';c.fillText(String(str),x,y,W-70);
    };
    return {btn,txt};
  }
  repaint(){
    const c=this.ctx;c.clearRect(0,0,W,H);this.hits=[];
    rounded(c,0,0,W,H,22,'rgba(7,26,40,.97)','#4b8290');
    rounded(c,15,15,W-30,86,15,'#164450');
    const {btn,txt}=this._buttons();
    txt('StrucVerse',35,55,32,uiColour.accent);
    btn('language-toggle',getLanguage()==='es'?'EN':'ES',265,26,92,55,true);
    txt(this.drag?.kind==='menu'?'JOYSTICK ↑↓: ESCALA':'GATILLO IZQ.: MOVER',722,55,17,'#b0d3df','right');
    if(PERFORMANCE_DIAGNOSTICS&&(this.app?.isXR||this.app?.desktopQuestPreview)&&this.app.xrPerf){
      const p=this.app.xrPerf;
      txt('XR '+p.fps+' FPS · '+p.calls+' draw · '+p.triangles+' tri · '+p.geometries+' geom',38,112,16,
        p.fps&&p.fps<65?'#ffb79b':'#9ddbd5');
      const draw=this.app.xrDrawSampler?.last;
      if(draw){
        const d=draw.byLayer;
        txt('DIBUJOS: IFC '+(d.original||0)+' · def '+(d.deformed||0)+
          ' · barras '+(d.frames||0)+' · SAP '+(d.sap||0)+
          ' · otros '+(draw.total-(d.original||0)-(d.deformed||0)-(d.frames||0)-(d.sap||0))+
          ' · transp '+draw.transparent,38,82,14,'#a8d6e3');
      }
    }
    this.hits.push({id:'menu-handle',x:15,y:15,w:W-30,h:86});
    const app=this.app;
    const dataPresent=Boolean(app.results?.cases?.length);
    if(this.page==='main'){
      txt(textFit($('model-state').textContent,56),38,148,20,'#e5f9fb');
      txt('Seleccionado: '+textFit(this.selected,34),38,193,20,'#b5d8df');
      txt('EXPLORAR LA ESTRUCTURA',38,226,19,'#8ce9da');
      btn('results','RESULTADOS · ESFUERZOS Y DEFORMADAS',38,257,692,84,true);
      btn('layers','VISUALIZACIÓN · CAPAS Y ELEMENTOS',38,357,692,84);
      btn('placement',app.bridgeCompetition?.active&&app.xrMode==='ar'?
        'ESCANEO DE SALA · DOS MESAS':
        app.xrMode==='vr'?'MOVER MODELO EN VR':'COLOCACIÓN EN LA SALA',
        38,469,692,91);
      txt('ESCALA Y POSICIÓN',38,610,19,'#8ce9da');
      txt('Tamaño del modelo en '+(app.xrMode==='vr'?'VR':'realidad mixta'),38,638,19);
      btn('size:-','−',38,671,144,64);
      txt(app.targetMeters.toFixed(1)+' m',385,705,27,'#f3ffff','center');
      btn('size:+','+',586,671,144,64);
      btn('reset-model','RECENTRAR MODELO',38,769,335,70);
      btn('menu-move','RECENTRAR MENÚ',395,769,335,70);
      txt('ELEGIR MODELO',38,847,18,'#8ce9da');
      btn('demo-frame','EDIFICIO · 3 PLANTAS',38,867,220,60);
      btn('demo-roof','NAVE INDUSTRIAL',274,867,220,60);
      btn('demo-bernabeu','BERNABÉU',510,867,220,60);
      btn('teaching-menu','RECURSOS DOCENTES · ELEGIR EXPERIENCIA',38,941,692,61,true);
      btn('exit',app.xrMode==='vr'?'SALIR DE REALIDAD VIRTUAL':'SALIR DE REALIDAD MIXTA',38,1016,692,65);
    }else if(this.page==='teaching'){
      btn('back','‹ Volver',38,117,230,66);
      txt('RECURSOS DOCENTES',38,236,31,'#e4f8ff');
      txt('ELIGE UNA EXPERIENCIA',38,311,20,'#b6dbe2');
      btn('truss-open','01 · CÁLCULO DE CELOSÍAS',38,340,692,96,true);
      txt('Aplica cargas nodales y consulta los resultados matriciales.',
        38,470,19,'#a8d4d9');
      btn('bridge-open','02 · CONCURSO DE PASARELAS',38,500,692,96,true);
      txt('Diseña una estructura ligera que salve el hueco entre mesas.',
        38,630,19,'#a8d4d9');
      btn('ptv-open','03 · MÉTODOS ENERGÉTICOS',38,660,692,96,true);
      txt('Un alumno en Quest; tres calculan y debaten en móvil.',38,790,18,'#b0d5d8');
      btn('buckling-menu','04 · PANDEO DE ESTRUCTURAS',38,820,692,96,true);
      txt('Modos de pandeo, tensiones y preguntas en modelos de placas.',38,950,18,'#b0d5d8');
      btn('teacher-toggle',app.teacherMode?.enabled?'DESACTIVAR MODO PROFESOR':'MODO PROFESOR',38,995,692,63,Boolean(app.teacherMode?.enabled));
    }else if(this.page==='energy-group'){
      this.paintPracticeGroup(btn,txt);
    }else if(this.page==='energy-mail-sent'){
      const final=this.lastMailKind==='report';
      txt(final?'GUION FINAL ENVIADO':'RESULTADOS ENVIADOS AL CORREO',38,190,28,'#8ce9da');
      if(final){
        txt('El guion resuelto y las tablas se han enviado.',38,310,24);
        txt('Revisa la bandeja de entrada o el correo no deseado.',38,380,20);
        txt('Conserva los archivos para completar la práctica.',38,470,21);
      }else{
        txt('Te hemos enviado un correo con los resultados',38,300,23);
        txt('del estado real, virtual y de Castigliano.',38,345,23);
        txt('Abre Gmail en el ordenador del grupo.',38,425,22);
        txt('Revisa el correo no deseado si no lo encuentras.',38,465,19);
        txt('Abre las tablas CSV en Excel y calculad en el PC',38,550,22);
        txt('los desplazamientos mediante PTV y Castigliano.',38,595,22);
        const p=this.largePractice;
        if(p?.virtual&&p?.param){txt('Sentido PTV: '+(p.virtual.sign>0?'+Z':'−Z')+' · Castigliano: '+(p.param.sign>0?'+X':'−X'),38,657,22,'#f5d899');
        txt('Multiplicad cada sumatorio por su signo auxiliar.',38,700,20);}
        else txt('Expresad los resultados en mm y comprobad el signo.',38,660,20);
        txt('Cuando terminéis, continuad desde aquí.',38,760,25,'#f5d899');
      }
      btn('mail-sent-close',final?'VOLVER AL GUION':'CONTINUAR PRÁCTICA',38,960,692,85,true);
    }else if(this.page==='energy-mail-code'){
      const testing=this.pendingMailKind==='test';
      btn('mail-cancel',testing?'‹ Volver al registro':'‹ Volver a la práctica',38,117,330,66);
      txt(testing?'CORREO DE PRUEBA':this.pendingMailKind==='tables'?'PRIMER CORREO · TABLAS':'ENVÍO DEL GUION FINAL',38,230,30,'#8ce9da');
      txt(textFit(testing?this.groupFields?.[MAX_PRACTICE_STUDENTS]??'':this.practiceRecord?.email??'',52),38,292,21);
      txt('Introduce el código de clase (no la contraseña de Gmail).',38,345,19);
      txt('•'.repeat((this.mailCodeInput??'').length)||'—',385,405,34,'#f5d899','center');
      [...'1234567890'].forEach((key,i)=>btn('mail-key:'+key,key,38+(i%3)*232,460+Math.floor(i/3)*85,216,72));
      btn('mail-clear','BORRAR',270,715,216,72);btn('mail-backspace','⌫',502,715,216,72);
      txt(textFit(this.mailError??'',66),38,850,19,'#ffb79b');
      btn('mail-confirm','ENVIAR',38,900,692,80,true,Boolean(this.mailCodeInput)&&!this.mailBusy);
    }else if(this.page==='teacher-login'){
      btn('teacher-cancel','‹ Volver',38,117,230,66);
      txt('MODO PROFESOR',38,230,30,'#8ce9da');
      txt('Introduce la clave de acceso.',38,288,23);
      txt('•'.repeat((this.teacherPassword??'').length)||'—',385,350,34,'#f5d899','center');
      [...'abcdefghijklmnopqrstuvwxyz0123456789'].forEach((key,i)=>btn('teacher-key:'+key,key,38+(i%6)*116,405+Math.floor(i/6)*68,106,58));
      btn('teacher-clear','BORRAR',38,830,335,58);
      btn('teacher-backspace','⌫',395,830,335,58);
      txt(this.teacherError??'',38,925,22,'#ffb79b');
      btn('teacher-unlock','ACTIVAR MODO PROFESOR',38,980,692,72,true);
    }else if(this.page==='ptv'){
      const quiz=this.ptvQuiz,q=quiz.current,model=quiz.part===2?FOOTBRIDGE:ENERGETICS_SMALL;
      btn('back','‹ Recursos',38,117,190,64);
      btn('energy-previous','‹ ETAPA ANTERIOR',240,117,270,64,false,
        !this.mailBusy&&(quiz.part===2&&Boolean(this.largePractice)||!this.ptvIntro&&Boolean(this.energyGuide?.previousStage)));
      if(!this.ptvIntro&&!quiz.done)btn('ptv-statement','ENUNCIADO',522,117,208,64);
      txt('PARTE '+(quiz.part===2?'II · COMPUTACIONAL':'I · RESOLUCIÓN MANUAL'),38,213,24,'#8ce9da');
      const teacherReview=app.teacherMode?.enabled&&!this.ptvIntro&&this.teacherSolutionTable;
      if(!this.ptvIntro&&!quiz.done&&(!this.largePractice?.done||teacherReview)){
        btn(app.teacherMode?.enabled?'ptv-teacher-skip':'teacher-toggle',app.teacherMode?.enabled?(teacherReview?'PROF. · SEGUIR':'PROF. · PASAR'):'MODO PROFESOR',502,190,228,42,Boolean(app.teacherMode?.enabled));
      }
      const response=!this.ptvIntro?this.energyResponse:null;
      paintEnergyDiagram(c,model,{x:38,y:238,w:692,h:response?230:300});
      if(response)this.paintEnergyResponse(c,txt,response);
      if(teacherReview){
        this.paintTeacherSolution(btn,txt,teacherReview);
      }else if(quiz.part===2&&this.largePractice){
        this.paintLargeStage(btn,txt);
      }else if(this.ptvIntro){
        const lines=quiz.part===2?[
          'Celosía Pratt · 26 nudos, 49 barras. E = 210 GPa.',
          'Áreas (cm²): cordón inferior 40, superior 30,',
          'montantes 20 y diagonales 25.',
          'Fz en L02, L04, L06, L08, L10:',
          '−18, −25, −30, −25, −18 kN.',
          'Fx(U06) = 9 kN; Fx(U09) = 6 kN.',
          'Obtén u_z(L06) por PTV y Castigliano.',
          'Contrasta con el cálculo matricial.'
        ]:[
          'Celosía articulada · E = 21.000 kN/cm²; A = 10 cm².',
          'Carga distribuida horizontal en AC: 3 kN/m.',
          'En C: 10 kN vertical hacia abajo.',
          'En D: 10√2 kN a 45° hacia abajo e izquierda.',
          'Primero obtén las cargas equivalentes y resuelve los axiles.',
          'Calcula el desplazamiento horizontal de C por PTV',
          'y el desplazamiento vertical por Castigliano.'
        ];
        txt('ENUNCIADO',38,570,24,'#ffffff');
        lines.forEach((line,i)=>txt(line,38,609+i*36,22,'#d7e9ef'));
        btn('ptv-begin','COMENZAR / CONTINUAR PREGUNTAS',38,937,692,94,true);
      }else if(quiz.part===1){
        this.paintGuidedStage(btn,txt);
      }else if(quiz.done){
        txt('¡RETO COMPLETADO!',38,600,32,'#86f7d9');
        txt('Intentos totales: '+quiz.getSummary().totalAttempts,38,660,23,'#f5d899');
        btn('ptv-reset','Repetir reto XR',38,795,692,90);
      }else{
        txt('PREGUNTA '+Math.min(quiz.index+1,PTV_XR_TOTAL)+' / '+PTV_XR_TOTAL+' · '+q.stage,38,561,18,'#8ce9da');
        txt(q.title,38,598,26,'#ffffff');
        q.help.forEach((line,i)=>txt(line,38,634+i*29,18));
        if(q.kind==='choice'){
          q.options.forEach(([value,label],i)=>btn('ptv-choice:'+value,(quiz.value===value?'✓ ':'')+label,38,704+i*70,692,62,quiz.value===value));
        }else{
          txt('RESPUESTA: '+(quiz.value||'—'),384,701,27,'#f5d899','center');
          const keys=['1','2','3','4','5','6','7','8','9','-','0','.'];
          keys.forEach((key,i)=>btn('ptv-key:'+key,key,38+(i%4)*176,730+Math.floor(i/4)*63,164,56));
          btn('ptv-clear','BORRAR',38,925,335,48);
          btn('ptv-backspace','⌫',395,925,335,48);
        }
        btn('ptv-submit','VALIDAR RESPUESTA',38,985,692,65,true);
      }
      if(!response)txt(textFit(quiz.part===1?this.energyGuide?.feedback??'':this.largePractice?.feedback??quiz.feedback,79),38,1078,17,'#f4cda1');
    }else if(this.page==='bridge'){
      const bridge=app.bridgeCompetition;
      btn('back','‹ Volver',38,117,230,66);
      txt('CONCURSO DE PASARELAS',38,220,29,'#e4f8ff');
      if(!bridge?.active){
        btn('bridge-open','ABRIR CONCURSO',38,453,692,92,true);
      }else{
        const section=BRIDGE_SECTIONS[bridge.sectionId],hasBars=bridge.members.length>0;
        txt('LUZ DE CÁLCULO · FIJA',38,280,20);
        txt('1,20 m',385,340,29,'#ecfdff','center');
        if(bridge.detectedGap)txt('Distancia física: '+bridge.detectedGap.span_m.toFixed(2)+' m · escala visual',38,375,18,'#8ce9da');
        txt('ELEMENTO · '+section.label.toUpperCase()+' · '+(section.A_m2*1e6).toFixed(0)+' mm²',38,405,20);
        btn('bridge-section:-','‹',38,432,126,64);
        btn('bridge-edit',bridge.addMode?(bridge.startNode?'ELIGE 2.º NUDO':'ELIGE 1.er NUDO'):'AÑADIR',176,432,416,64,true);
        btn('bridge-section:+','›',606,432,124,64);
        if(hasBars){
          btn('bridge-remove-mode',bridge.removeMode?'BORRADO ACTIVO':'BORRAR ELEMENTO',38,515,220,64);
          btn('bridge-clear','VACIAR',270,515,220,64);
          btn('bridge-sample','EJEMPLO',502,515,228,64);
        }else btn('bridge-sample','CARGAR EJEMPLO EDITABLE',38,515,692,64);
        txt('CARGA CENTRAL',38,610,20);
        btn('bridge-load:-','−',38,636,126,64);
        txt(bridge.load_kN.toFixed(1)+' kN',385,668,26,'#edffff','center');
        btn('bridge-load:+','+',606,636,124,64);
        if(app.xrMode==='ar'){
          btn('bridge-scan',bridge.detectedGap?'RECOLOCAR SOBRE MESAS':'COLOCAR SOBRE MESAS',38,720,692,64);
          if(bridge.detectedGap){
            btn('bridge-height:-','− 5 mm',38,796,195,58);
            txt('Altura '+Math.round((bridge.heightAdjustment_m??0)*1000)+' mm',385,825,21,'#edffff','center');
            btn('bridge-height:+','+ 5 mm',535,796,195,58);
          }
        }
        btn('bridge-evaluate','APLICAR CARGA Y COMPROBAR',38,872,692,72,true,hasBars);
        if(bridge.result?.status==='stable')btn('bridge-report','VER RESULTADOS Y ANÁLISIS',38,956,692,60,true);
        else if(bridge.result)btn('bridge-reference',bridge.undeformedView?'VER DEFORMADA':'VER SIN DEFORMAR',38,956,692,60);
        const state=bridge.result;
        txt(state?'Peso '+state.totalMass_kg.toFixed(2)+' kg · Flecha '+(state.maxDeflection_mm?.toFixed(2)??'—')+' mm':
          bridge.members.length+' elementos · sin comprobar',38,1052,20,state?.status==='stable'?'#8fedc9':'#b1dfe0');
      }
    }else if(this.page==='bridge-report'){
      const r=app.bridgeCompetition?.result;
      btn('bridge-menu','‹ Volver al diseño',38,117,330,66);
      txt('RESULTADOS DEL CONCURSO',38,220,28,'#e4f8ff');
      if(r?.status!=='stable'){
        txt('Calcula un diseño que cumpla las comprobaciones.',38,330,21);
      }else{
        const fmt=(n,d=2)=>Number.isFinite(n)?Number(n).toFixed(d).replace('.',','):'—';
        txt('APTA · Masa '+fmt(r.totalMass_kg)+' kg',38,280,27,'#8fedc9');
        txt('Flecha '+fmt(r.maxDeflection_mm)+' mm · Uso máx. '+fmt(r.maxUtilization*100,1)+' %',38,320,22);
        const kind=this.bridgeReportKind??'members';
        const table=bridgeResultPage(r,kind,this.bridgeReportIndex??0);
        const tabs=[['members','BARRAS'],['reactions','APOYOS'],['displacements','NUDOS']];
        tabs.forEach(([key,label],i)=>btn('bridge-table:'+key,label,38+i*234,362,224,55,key===kind));
        const headings=kind==='members'?['Elemento','N (kN)','σ (MPa)','Uso (%)']:kind==='reactions'?['Apoyo','Rx (kN)','Rz (kN)']:['Nudo','Ux (mm)','Uz (mm)'];
        const columns=kind==='members'?[38,252,425,600]:[38,290,540];
        headings.forEach((s,i)=>txt(s,columns[i],450,19,'#9cc5d2'));
        table.rows.forEach((row,i)=>{
          const y=492+i*48;
          rounded(c,32,y-20,704,42,6,i%2?'#103643':'#12303c');
          const cells=kind==='members'?[row.id+' '+row.ends,fmt(row.axial),fmt(row.stress),fmt(row.utilization,1)]:
            kind==='reactions'?[row.id,fmt(row.rx),fmt(row.rz)]:[row.id,fmt(row.ux,3),fmt(row.uz,3)];
          cells.forEach((value,j)=>txt(value,columns[j],y,19,j===3&&row.utilization>=90?'#ffd18e':'#d7e9ef'));
        });
        btn('bridge-table-prev','‹',38,844,126,60,false,table.page>0);
        txt('Página '+(table.page+1)+' / '+table.pages,385,874,22,'#d7e9ef','center');
        btn('bridge-table-next','›',606,844,124,60,false,table.page+1<table.pages);
        txt(kind==='members'?'Tracción + · compresión − · uso incluye flexión si procede.':'Valores físicos, sin amplificación gráfica.',38,928,17);
        btn('bridge-analysis','VISUALIZAR ESFUERZOS / DEFORMADA',38,974,692,72,true);
      }
    }else if(this.page==='truss'){
      const lesson=app.trussExperience;
      btn('back','‹ Volver',38,117,230,66);
      txt('RECURSOS DOCENTES · CELOSÍAS',38,221,29,'#e4f8ff');
      if(!lesson?.active){
        txt('Abre primero la experiencia.',38,340,23);
        btn('truss-open','ABRIR CELOSÍA',38,440,692,94,true);
      }else{
        const node=lesson.selectedNode,load=lesson.getLoad();
        txt('SELECCIONA UN NODO (O APUNTA CON EL GATILLO)',38,294,18);
        btn('truss-node:-','‹',38,326,130,77);
        txt('NODO '+node,384,365,30,'#f5d899','center');
        btn('truss-node:+','›',600,326,130,77);
        txt('CARGA HORIZONTAL Fx (kN)',38,464,21);
        btn('truss-fx:-','− 5 kN',38,497,188,78);
        txt((load.fx_kN>0?'+':'')+load.fx_kN.toFixed(1),384,537,29,'#edffff','center');
        btn('truss-fx:+','+ 5 kN',542,497,188,78);
        txt('CARGA VERTICAL Fz (kN) · POSITIVO HACIA ARRIBA',38,621,18);
        btn('truss-fz:-','− 5 kN',38,660,188,78);
        txt((load.fz_kN>0?'+':'')+load.fz_kN.toFixed(1),384,699,29,'#edffff','center');
        btn('truss-fz:+','+ 5 kN',542,660,188,78);
        const modeName={axial:'ESFUERZO AXIAL',stress:'TENSIÓN NORMAL',
          strain:'DEFORMACIÓN UNITARIA',displacement:'DESPLAZAMIENTOS'};
        btn('truss-mode','REPRESENTAR: '+modeName[lesson.mode],38,778,692,74,true);
        const member=lesson.model.bars.find(b=>b.id===lesson.selectedBarId);
        txt(member?'ÁREA '+member.id+': '+((member.A_m2??lesson.model.A_m2)*1e6).toFixed(0)+' mm²':
          'SEÑALA UNA BARRA PARA EDITAR SU SECCIÓN',38,870,19,'#c6ebec');
        btn('truss-area:-','− ÁREA',38,890,210,58,false,Boolean(member));
        btn('truss-area:+','+ ÁREA',265,890,210,58,false,Boolean(member));
        btn('truss-labels',lesson.showAxialLabels?'AXILES: SÍ':'AXILES: NO',
          492,890,238,58);
        btn('truss-amp:-','− DEFORMADA',38,957,210,52);
        txt('×'+lesson.ampFactor.toFixed(1),385,985,23,'#e9ffff','center');
        btn('truss-amp:+','+ DEFORMADA',520,957,210,52);
        btn('truss-reset','RESTAURAR',38,1017,333,48);
        btn('truss-clear','QUITAR CARGAS',396,1017,334,48);
      }
    }else if(this.page==='results'){
      const teaching=Boolean(app.teachingAnalysis?.active);
      const view=teaching?($('analysis-view')?.value||'forces'):(app.sapVisuals?.view||'deformation');
      const modal=view==='modes'||view==='buckling';
      const viewLabel={deformation:'Desplazamientos',forces:'Esfuerzos internos',reactions:'Reacciones',modes:'Vibración',buckling:'Pandeo',stress:'Tensión normal',strain:'Deformación unitaria',utilization:'Aprovechamiento'};
      btn('back',app.bridgeCompetition?.active?'‹ Tabla de resultados':'‹ Volver',38,117,app.bridgeCompetition?.active?330:230,66);
      txt('RESULTADOS ESTRUCTURALES',38,225,28,'#e6f6fc');
      btn('view:next','VISTA: '+(viewLabel[view]??view),38,275,692,78,true);
      if(!teaching&&!modal){
        const choices=loadChoices(app.results,view);
        const selected=choices.find(o=>o.value===(app.loadSelection??app.caseName))??choices[0];
        txt(loadSelectionLabel(app.results),38,393,22,uiColour.muted);
        btn('case:-','‹',38,421,126,70,false,choices.length>1);
        txt(textFit(selected.label,32),385,456,23,'#edffff','center');
        btn('case:+','›',606,421,124,70,false,choices.length>1);
      }
      if(modal||view==='forces'){
        const buckled=(app.results?.bucklingModes||[])[app.sapVisuals?.modeIndex||0];
        const detail=view==='forces'?'Esfuerzo: '+(teaching?app.teachingForceRenderer?.component:app.sapVisuals?.component||'M3'):
          view==='buckling'?(app.bucklingTeaching?.hideLambda?'Pandeo · λ oculto (modo pregunta)':
            'Pandeo '+(buckled?.number??'—')+' · '+(bucklingSummary(buckled)?.label??'—')):
          'Modo '+((app.results?.modes||[])[app.sapVisuals?.modeIndex||0]?.number??'—');
        const y=modal?421:545;
        btn('detail:-','‹',38,y,126,70);
        txt(textFit(detail,35),385,y+34,23,'#edffff','center');
        btn('detail:+','›',606,y,124,70);
      }
      if(modal){
        txt(view==='buckling'?'AMPLITUD DE PANDEO':'AMPLITUD DE VIBRACIÓN',38,584,21);
        btn('shape-amp:-','−',38,622,126,75);
        txt(Number(app.sapVisuals?.modalAmplitude??0).toFixed(2)+' m',385,660,29,'#8bf6df','center');
        btn('shape-amp:+','+',606,622,126,75);
      }else if(view==='deformation'){
        const enabled=teaching||Boolean(app.caseName);
        txt('AMPLIFICACIÓN DE LA DEFORMADA',38,584,21,enabled?uiColour.muted:uiColour.dim);
        const ampDisplay=teaching?Math.round(((app.bridgeCompetition?.active?app.bridgeCompetition:app.trussExperience)?.ampFactor??1)*15):app.amp;
        txt(teaching?'×'+(ampDisplay/15).toFixed(1):formatAmplification(ampDisplay),712,584,29,enabled?'#8bf6df':uiColour.dim,'right');
        const left=163,right=604,y=660;
        rounded(c,left-7,y-8,right-left+14,16,8,'#254859');
        const x=sliderXFromAmplification(ampDisplay,left,right,teaching?150:(app.ampMax??150));
        rounded(c,left-7,y-8,Math.max(10,x-left+7),16,8,enabled?'#45c6ae':'#2b4651');
        c.beginPath();c.arc(x,y,21,0,Math.PI*2);c.fillStyle=enabled?'#e8ffff':'#4a626d';c.fill();
        if(enabled)this.hits.push({id:'amp-slider',x:153,y:619,w:461,h:82});
        btn('amp:-','−',38,622,102,75,false,enabled);
        btn('amp:+','+',629,622,102,75,false,enabled);
        txt('×0',157,713,18);txt(teaching?'×10':formatAmplification(app.ampMax??150),613,713,18,'#a2c6d1','right');
      }
      if(view==='forces'){
        btn('force-values','VALORES CARACTERÍSTICOS: '+((teaching?app.teachingForceRenderer:app.sapVisuals)?.showCharacteristics?'SÍ':'NO'),38,680,692,70);
      }
      if(view==='reactions'){
        const summary=teaching?app.teachingReactionRenderer?.lastSummary:app.reactionVisuals?.lastSummary;
        const z=summary?.force?.[2];
        txt('Reacción vertical total: '+(Number.isFinite(z)?z.toFixed(3)+' kN':'—'),385,574,23,'#a6eeea','center');
        btn('reaction-values','VALORES: '+((teaching?app.teachingReactionRenderer:app.reactionVisuals)?.showValues?'SÍ':'NO'),38,620,692,70);
      }
      if(view==='buckling'&&app.bucklingTeaching?.available){
        // Buckling teaching page (buckling-teaching-ui.js): plate display and questions.
        btn('bt:open','DOCENCIA: TENSIONES Y PREGUNTAS',38,790,692,72,true);
      }
      if(view==='forces'||view==='deformation'){
        btn('result-inspection','CONSULTA CON MANDO: '+(app.showResultInspection?'SÍ':'NO'),38,790,692,72,Boolean(app.showResultInspection));
        if(view==='forces'&&app.showResultInspection){
          txt('Gatillo derecho: fijar valor en la sección.',38,768,18,'#8ce9da');
          btn('force-clear-label','BORRAR ETIQUETA',38,870,692,58);
        }
      }
      if(app.bridgeCompetition?.active)btn('bridge-report','TABLA DE RESULTADOS',38,940,692,72);
      else btn('layers','VISUALIZACIÓN DEL MODELO',38,940,692,72);
    }else if(this.page==='buckling-pick'){
      this.paintBucklingPicker(btn,txt);
    }else if(this.page==='buckling'){
      app.bucklingTeaching?.xrPaint(btn,txt);
    }else if(this.page==='layers'){
      btn('back','‹ Volver',38,117,230,66);
      if(PERFORMANCE_DIAGNOSTICS)btn('xr-bim-batch','AGRUPACIÓN BIM: '+(app.xrStaticBatchEnabled?'ACTIVA':'DESACTIVADA'),280,117,450,66);
      txt('CAPAS / VISUALIZACIÓN',38,224,28,'#e1f7fc');
      if(PERFORMANCE_DIAGNOSTICS)btn('benchmark',app.benchmark?.active?'DETENER BENCHMARK':'BENCHMARK FPS',
        444,198,286,55,true);
      if(PERFORMANCE_DIAGNOSTICS&&app.benchmark?.active){
        const p=app.benchmark.status;
        txt('BENCH '+(p.completed+1)+'/'+p.total+' · '+p.label,38,260,14,'#a8e7dd');
      }else if(PERFORMANCE_DIAGNOSTICS&&app.benchmark?.report){
        txt('BENCHMARK LISTO · DESCARGAR AL SALIR DE XR',38,260,14,'#a8e7dd');
      }
      btn('display-mode',app.forceLinesOnly?'Solo ejes de barras':app.showSAPOnly?'Solo modelo de cálculo':app.showStructureOnly?'ESTRUCTURA RESISTENTE':'MODELO BIM COMPLETO',
        38,277,692,66,true,!app.forceLinesOnly);
      btn('terrain',app.forceLinesOnly?'Terreno: OCULTO':app.hideGround?'Terreno: OCULTO':'Terreno: VISIBLE',38,349,692,66,false,!app.forceLinesOnly);
      btn('original','IFC: '+(!app.forceLinesOnly&&app.showOriginal?'VISIBLE':'OCULTO'),38,421,692,66,false,!app.forceLinesOnly);
      btn('deformed','Deformada: '+(app.showDeformed?'visible':'oculta'),38,493,692,66);
      const structuralLoads=!app.forceLinesOnly&&(app.sapVisuals?.view==='buckling'||app.pattern!=null)&&shouldRenderLoadArrows({
        showLoads:true,showSAPOnly:app.showSAPOnly,showStructureOnly:app.showStructureOnly
      });
      btn('loads',structuralLoads?
        'CARGAS: '+(app.showLoads?'VISIBLES':'OCULTAS'):
        (app.pattern==null&&app.sapVisuals?.view!=='buckling'?'CARGAS: SELECCIONA UNA ACCIÓN':'CARGAS: SOLO ESTRUCTURA'),38,565,692,66,false,structuralLoads);
      btn('frames','Barras: '+(app.forceLinesOnly||app.showFrames?'visibles':'ocultas'),38,637,334,66,false,!app.forceLinesOnly);
      const canThicken=app.showSAPOnly&&app.showFrames&&Boolean(app.results?.frames?.length)&&!['forces','modes','buckling'].includes(app.sapVisuals?.view);
      btn('bar-thickness','GROSOR: ×'+(app.barThickness??1).toFixed(2),394,637,336,66,false,canThicken);
      btn('supports','Apoyos 3D: '+(!app.forceLinesOnly&&app.showSupports?'visibles':'ocultos'),38,709,692,66,false,!app.forceLinesOnly);
      btn('axes','Ejes: '+(!app.forceLinesOnly&&app.showAxes?'visibles':'ocultos'),38,781,692,66,false,!app.forceLinesOnly);
      btn('ifc-opacity-scope','Transparencia: '+
        (app.ifcOpacityScope==='all'?'TODO EL IFC':'ENVOLVENTE'),38,853,692,66);
      btn('ifc-opacity-step','Opacidad IFC: '+Math.round(app.ifcOpacity*100)+
        '%  ·  siguiente nivel',38,925,692,66,true);
      btn('palette:results','ESCALA DE RESULTADOS: '+
        (FORCE_PALETTES[app.sapVisuals?.palette]?.label??'Clásica'),38,1000,692,66);
      const batch=app.xrStaticBatch;
      if(PERFORMANCE_DIAGNOSTICS)txt('BIM GPU: '+(batch?.count??0)+' elementos / '+(batch?.meshes?.length??0)+' lotes',38,1090,15,'#a8d6e3');
    }else if(this.page==='placement' && app.xrMode==='vr'){
      btn('back','‹ Volver',38,117,230,66);
      txt('ESTUDIO VIRTUAL · VR',38,219,29,'#e4f8ff');
      txt('Gatillo sobre estructura: selecciona y gira',38,294,22,'#a0e1e9');
      txt('Grip: desplaza el modelo en el espacio',38,354,22,'#a0e1e9');
      txt(app.trussExperience?.active?'Joystick izquierdo: desplazarse':'Joystick izquierdo: rota la estructura',38,414,22,'#a0e1e9');
      txt('Joystick derecho: ajusta tamaño',38,474,22,'#a0e1e9');
      txt('Mantén A: gira el modelo horizontalmente',38,520,20,'#a0e1e9');
      btn('reset-model','Recentrar modelo enfrente de ti',38,575,692,90,true);
      btn('results','Consultar cargas, esfuerzos y modos',38,709,692,90);
      txt('Explora el modelo en una sala virtual inmersiva.',38,893,20);
      btn('exit','SALIR DE REALIDAD VIRTUAL',38,978,692,78);
    }else if(this.page==='placement'&&app.bridgeCompetition?.active&&app.xrMode==='ar'){
      const bridge=app.bridgeCompetition;
      if(bridge.detectedGap)btn('bridge-menu','‹ Volver al diseño',38,117,330,66);
      else btn('back','‹ Recursos docentes',38,117,330,66);
      txt('COLOCAR ENTRE DOS MESAS',38,220,27,'#e4f8ff');
      txt('Luz de diseño: '+bridge.span_m.toFixed(2)+' m',38,280,23,'#8ce9da');
      txt('1 · SEÑALA LOS DOS APOYOS',38,355,25,'#ffffff');
      txt('Apunta al borde interior de cada tablero.',38,408,20);
      txt('Confirma cada punto con el gatillo derecho.',38,453,20);
      const gap=this.manualBridgeGap;
      txt(gap?'Distancia física: '+gap.span_m.toFixed(2)+' m':
        'Apoyos marcados: '+this.manualBridgePoints.length+'/2',38,537,27,'#8ce9da');
      if(gap){
        txt('Solo se adapta la escala gráfica. Cálculo: 1,20 m.',38,588,19,'#8ce9da');
        btn('bridge-confirm','2 · CONFIRMAR COLOCACIÓN',38,640,692,85,true);
      }else if(!this.planeApiAvailable&&!this.hitAvailable){
        txt('Sin detección disponible. Revisa permisos de sala.',38,598,19,'#ffce9d');
      }
      btn('bridge-manual','MEDIR / REPETIR DOS PUNTOS',38,762,692,68);
      if(PERFORMANCE_DIAGNOSTICS)txt('Planos '+this.rawPlaneCount+' · frames '+this.scanFrameCount,38,975,17);
      txt('Gatillo izquierdo: mover menú.',38,1037,19);
    }else if(this.page==='placement'){
      btn('back','‹ Volver',38,117,230,66);
      txt('COLOCACIÓN EN EL ENTORNO',38,220,28,'#e4f8ff');
      btn('place',this.placeMode?'Cancelar detección':'Detectar mesa / suelo',
        38,306,692,92,true);
      txt(this.hitAvailable?'Detección de superficies disponible':
        'Detección de superficies no disponible',38,442,20,
        this.hitAvailable?'#86f7d9':'#ffb7a5');
      txt(this.latestHit&&this.placeMode?'Anillo verde visible: gatillo para colocar':
        'Apunta al plano y confirma con el gatillo.',38,497,20);
      btn('reset-model','Recentrar modelo',38,590,692,82);
      txt('La superficie detectada define la altura real del modelo.',38,738,19);
      txt('En mesas detectadas, el tamaño se ajusta automáticamente.',38,821,19);
      txt('Ajusta la posición y el tamaño con los mandos.',38,903,21);
      txt('Carga los modelos desde el navegador antes de entrar.',38,977,19);
    }
    if(this.practicePanel){
      this.practicePanel.visible=this.page==='ptv';
      if(this.practicePanel.visible)this.repaintPracticeControls();
      else this.practiceHits=[];
    }
    this.spectatorPaintedPage=this.page;
    this.texture.needsUpdate=true;this.dirty=false;
  }
  // Recursos docentes -> 04 · Pandeo: one button per published model
  // (public/pandeo/catalog.json, loaded by main.js into app.bucklingCatalog).
  paintBucklingPicker(btn,txt){
    btn('back','‹ Recursos docentes',38,117,330,66);
    txt('PANDEO DE ESTRUCTURAS',38,236,31,'#e4f8ff');
    txt('ELIGE UN MODELO',38,296,20,'#b6dbe2');
    const groups=this.app.bucklingCatalog?.groups??[];
    if(!groups.length){txt(this.bucklingLoading?'Cargando…':'No hay modelos de pandeo disponibles.',38,360,21);return;}
    let y=330;
    for(const group of groups){
      if(y>1000)break;
      // Compact rows so that three groups and nine models still fit above y = 1000.
      txt(group.title.toUpperCase(),38,y+22,18,'#8ce9da');y+=34;
      for(const model of group.models){
        if(y>1000)break;
        const current=this.app.bucklingModelId===model.id;
        btn('bk-open:'+model.id,(current?'✓ ':'')+textFit(model.title,40),38,y,692,62,current);y+=68;
      }
    }
    if(this.bucklingLoading)txt('Cargando '+this.bucklingLoading+'…',38,1062,20,'#f5d899');
  }
  async openBucklingModel(id){
    if(this.bucklingLoading)return;
    this.bucklingLoading=id;this.dirty=true;
    const ok=await this.app.openBucklingModel?.(id);
    this.bucklingLoading=null;
    if(ok){this.selected=id;this.page='buckling';}
    else this.notice='No se pudo abrir el modelo '+id+'.';
    this.dirty=true;
  }
  paintPracticeGroup(btn,txt){
    btn('group-cancel','‹ Recursos docentes',38,117,310,64,false,!this.groupTestBusy);
    btn('group-start','COMENZAR',380,117,350,64,true,!this.groupTestBusy);
    txt('IDENTIFICACIÓN · HASTA 7 ESTUDIANTES',38,204,27,'#8ce9da');
    const page=this.groupMemberPage??0,fields=this.groupFields??Array(MAX_PRACTICE_STUDENTS+1).fill('');
    btn('group-members:0','ESTUDIANTES 1–4',38,222,335,35,page===0);
    btn('group-members:1','ESTUDIANTES 5–7',395,222,335,35,page===1);
    for(let i=page*4;i<Math.min(page*4+4,MAX_PRACTICE_STUDENTS);i++){
      const label='Estudiante '+(i+1)+(i>0?' (opcional)':' · nombre y apellidos');
      btn('group-field:'+i,fields[i]?String(fields[i]).slice(0,49):textFit(label,49),38,262+(i%4)*51,692,46,this.groupField===i);
    }
    const email=fields[MAX_PRACTICE_STUDENTS];
    btn('group-field:'+MAX_PRACTICE_STUDENTS,email?String(email).slice(0,49):'Correo Gmail (opcional)',38,466,692,46,this.groupField===MAX_PRACTICE_STUDENTS);
    txt('Grupo:',38,551,21);
    ['A','B','C'].forEach((group,i)=>btn('group-course:'+group,group,180+i*185,530,170,45,this.courseGroup===group));
    const keys=[...'abcdefghijklmnopqrstuvwxyz0123456789','á','é','í','ó','ú','ü','ñ','@','.','-','_','+',' '];
    keys.forEach((key,i)=>btn('group-key:'+key,key===' '?'ESP':this.groupShift?key.toUpperCase():key,38+(i%9)*77,592+Math.floor(i/9)*48,70,42));
    btn('group-shift',this.groupShift?'ABC ✓':'ABC',38,890,164,45,this.groupShift);
    btn('group-clear','BORRAR',214,890,164,45);
    btn('group-backspace','⌫',390,890,164,45);
    if(this.app.teacherMode?.enabled)btn('group-test','SIN CORREO',566,890,164,45,false,!this.groupTestBusy);
    btn('group-mail-test',this.groupTestBusy?'ENVIANDO…':'ENVIAR CORREO DE PRUEBA',38,940,692,48,true,!this.groupTestBusy&&Boolean(fields[MAX_PRACTICE_STUDENTS]?.trim()));
    const message=this.groupError||this.groupTestStatus||'Sin correo: descarga local. Con Gmail: prueba opcional.';
    txt(textFit(message,88),38,1007,17,this.groupError?'#ff8a8a':this.groupTestOK?'#8ce9da':'#f4cda1');
    btn('group-skip','OMITIR',38,1026,210,60,false,!this.groupTestBusy);
    btn('group-start','COMENZAR PRÁCTICA',260,1026,470,60,true,!this.groupTestBusy);
  }
  beginPractice(names,email,group='',verifiedCode=''){
    const testCode=verifiedCode||(this.groupTestEmail===email.trim()?this.groupTestCode:'')||'';
    const previousRecord=this.practiceRecord,previousCode=this.mailCode;
    try{
      this.practiceRecord=newPracticeRecord(names,email,Boolean(this.app.teacherMode?.enabled),group);this.mailCode=testCode;this.mailCodeInput='';this.mailBusy=false;this.mailError='';this.lastMailKind=null;this.pendingMailKind=null;this.studentViewQueue=[];
      this.energyResponse=null;this.teacherSolutionTable=null;this.largePractice=null;this.freeEnergyCalculator=new EnergeticsGuided();this.energyNodeProbe?.clear();this.ptvQuiz.reset();this.energyGuide=new EnergeticsGuided();this.ptvIntro=true;this.placeMode=false;this.hasPlacedSurface=false;
      if(this.app.openEnergeticsPart?.(1,{guided:true})!==true)
        throw Error(this.app.energeticsLoadError||'No se pudo cargar la celosía.');
      this.page='ptv';this.syncGuidedVisual();this.selected='Métodos energéticos · Parte I';
      // Original loads are created by syncGuidedVisual after openEnergeticsPart.
      if(!this.session&&!this.app.isXR)this.app.recenterCamera?.();
      this.app.updatePracticeReportButton?.();
      if(this.session&&this.panel)this.resetPanel();
      this.groupTestEmail=null;this.groupTestCode='';this.groupTestOK=false;this.groupTestBusy=false;this.groupTestStatus='';this.groupError='';
      this.dirty=true;return true;
    }catch(error){
      this.practiceRecord=previousRecord;this.mailCode=previousCode;
      this.groupError='Inicio: '+String(error?.message??error);
      this.notice=this.groupError;
      this.groupFields=[...Array.from({length:MAX_PRACTICE_STUDENTS},(_,i)=>names[i]??''),email];
      this.courseGroup=group;this.groupField=0;this.groupMemberPage=0;
      if(testCode){this.groupTestEmail=email.trim();this.groupTestCode=testCode;this.groupTestOK=true;}
      this.groupTestBusy=false;this.page='energy-group';this.dirty=true;
      this.app.updatePracticeReportButton?.();return false;
    }
  }
  selectPracticeNode(id){
    if(this.page!=='ptv'||this.ptvIntro)return false;
    if(this.ptvQuiz.part===1&&this.energyGuide.loading&&this.energyGuide.selectNode(id)){this.syncGuidedVisual();return true;}
    if(this.ptvQuiz.part===2&&this.largePractice?.selectNode(id)){this.syncLargeVisual();return true;}
    return false;
  }
  startFootbridge(){
    if(this.app.openEnergeticsPart?.(2,{guided:true})!==true){this.notice='No se pudo cargar la pasarela.';return false;}
    this.ptvQuiz.startPart2();this.largePractice=new FootbridgePractice();this.freeEnergyCalculator=new EnergeticsGuided();this.ptvIntro=true;
    this.contextStep=0;this.contextPhase=1;this.contextStart=null;this.selected='Métodos energéticos · Parte II';
    this.syncLargeVisual();return true;
  }
  reopenPreviousEnergyStage(){
    if(this.mailBusy)return false;
    this.energyResponse=null;this.teacherSolutionTable=null;
    const r=this.practiceRecord;
    if(this.ptvQuiz.part===2&&this.largePractice){
      const p=this.largePractice;
      if(p.previous()){
        this.ptvIntro=false;
        const stages=['real','virtual','parameter','answerZ','answerX'],at=stages.indexOf(p.stage);
        if(r){
          r.evidence=(r.evidence??[]).filter(e=>e.part!=='II'||stages.indexOf(e.stage)<at);
          if(r.deformedViews)delete r.deformedViews.II;
          if(r.mailSent){delete r.mailSent.report;if(at<=2)delete r.mailSent.tables;}
        }
        this.syncLargeVisual();
      }else{
        if(this.app.openEnergeticsPart?.(1,{guided:true})!==true)return false;
        this.ptvQuiz.reset();this.largePractice=null;this.ptvIntro=false;
        this.energyGuide.previous();
        if(r){
          r.evidence=(r.evidence??[]).filter(e=>e.part!=='II');
          if(r.deformedViews)delete r.deformedViews.II;
          if(r.mailSent){delete r.mailSent.report;delete r.mailSent.tables;}
        }
        this.selected='Métodos energéticos · Parte I';
        this.invalidateGuidedEvidence();
        this.syncGuidedVisual();
      }
    }else{
      if(!this.energyGuide.previous())return false;
      this.ptvIntro=false;this.invalidateGuidedEvidence();this.syncGuidedVisual();
    }
    this.studentViewQueue=[];this.energyNodeProbe?.clear();this.dirty=true;
    return true;
  }
  invalidateGuidedEvidence(){
    const r=this.practiceRecord,g=this.energyGuide;if(!r)return;
    const stages=['loads','realAxials','virtualLoad','virtualAxials','ptvDisplacement','castLoad','castAxials','castDisplacement'];
    const key=(stage,cast)=>stage==='displacement'?(cast?'castDisplacement':'ptvDisplacement'):stage;
    const at=stages.indexOf(key(g.stage,g.isCastigliano));
    r.evidence=(r.evidence??[]).filter(e=>e.part!=='I'||stages.indexOf(key(e.stage,e.method==='Castigliano'))<at);
    if(r.deformedViews)delete r.deformedViews.I;
    if(r.mailSent)delete r.mailSent.report;
  }
  paintLargeStage(btn,txt){
    const p=this.largePractice,fmt=energyDisplayNumber;
    if(this.ptvIntro){
      txt('PASARELA PEATONAL · CONTEXTO',38,567,24,'#8ce9da');
      txt('30 m de luz · 3 m de ancho · 3 m de canto',38,615,22);
      txt('Dos cerchas Pratt iguales · 10 paneles de 3 m',38,650,21);
      txt('E = 210 GPa · A = 40 / 30 / 20 / 25 cm²',38,685,20);
      txt('IAP-11 §4.1.8 · 5 kN/m² + 10 % longitudinal',38,720,20);
      txt('PTV: u_z(L05) · Castigliano: u_x(U03)',38,766,23,'#f5d899');
      txt('Modelo elástico articulado. Solo sobrecarga de uso.',38,814,19);
      txt('Observa a la derecha la transformación de las cargas.',38,850,19);
      txt('Con 41 barras, StrucVerse calcula los axiles automáticamente.',38,880,19);
      txt('Tú eliges las cargas auxiliares y calculas u en Excel.',38,910,19);
      btn('large-begin','COMENZAR ANÁLISIS',38,960,692,78,true);
      return;
    }
    const headings={real:'1 · ESTADO REAL',realReview:'1 · AXILES REALES',virtual:'2 · PTV: CARGA VIRTUAL',virtualReview:'2 · AXILES VIRTUALES',parameter:'3 · CASTIGLIANO: CARGA P',parameterReview:'3 · AXILES N(P)',answerZ:'4 · DESPLAZAMIENTO PTV',answerX:'5 · DESPLAZAMIENTO CASTIGLIANO',complete:'PRÁCTICA COMPLETADA'};
    txt(headings[p.stage],38,563,24,'#8ce9da');
    if(p.stage==='real'){
      txt('Observa las cargas de uso del modelo: ya están aplicadas.',38,630,21);
      txt('Extremos: Fz −11,25 kN · Fx +1,125 kN',38,685,20);
      txt('Interiores: Fz −22,5 kN · Fx +2,25 kN',38,720,20);
      txt('Pulsa CALCULAR: StrucVerse resuelve los axiles N.',38,780,20);
      txt('Después revisa la tabla: tracción + y compresión −.',38,815,20);
      btn('large-calculate','CALCULAR AXILES REALES',38,930,692,88,true);
    }else if(p.choosing){
      const virtual=p.stage==='virtual';
      txt(virtual?'Objetivo: u_z(L05) mediante PTV':'Objetivo: u_x(U03) mediante Castigliano',38,608,22);
      txt('Selecciona el nudo y la dirección del desplazamiento objetivo.',38,638,19);
      txt(virtual?'El programa aplica 1 kN sin las cargas reales.':'P sustituye la componente elegida; las demás cargas se mantienen.',38,666,19);
      txt('Nudo: '+(p.node??'—'),38,700,25,'#f5d899');
      const ds=[['x:1','+X →'],['x:-1','−X ←'],['z:1','+Z ↑'],['z:-1','−Z ↓']];
      ds.forEach(([key,label],i)=>btn('large-direction:'+key,label,38+(i%2)*357,737+Math.floor(i/2)*68,335,58,p.direction&&key===p.direction.axis+':'+p.direction.sign,Boolean(p.node)));
      txt(virtual?'Pulsa calcular: StrucVerse obtiene los axiles virtuales n.':'Pulsa calcular: StrucVerse obtiene N(P) = a + bP.',38,900,19);
      btn('large-calculate',virtual?'CALCULAR AXILES VIRTUALES':'CALCULAR N(P)',38,973,692,72,true,Boolean(p.node&&p.direction));
    }else if(p.stage.endsWith('Review')){
      const real=p.stage==='realReview',virtual=p.stage==='virtualReview',rows=p.real.bars;
      const pages=Math.ceil(rows.length/7),at=Math.max(0,Math.min(pages-1,p.page));
      txt(real?'Revisa los axiles N del estado real: tracción +, compresión −.':virtual?'Revisa los axiles n del estado virtual y conserva sus signos.':'Nᵢ(P) = aᵢ + bᵢ P: revisa a (kN) y b = ∂N/∂P.',38,592,18,'#f5d899');
      txt('Barra · nudos',50,622,18);txt(real?'N (kN)':virtual?'n (kN)':'a (kN)',470,622,18,'#8ce9da','center');
      if(!real&&!virtual)txt('b (—)',645,622,18,'#8ce9da','center');
      rows.slice(at*7,(at+1)*7).forEach((b,i)=>{
        const idx=at*7+i,y=652+i*40,src=FOOTBRIDGE.bars[idx];
        txt(b.id+' · '+src.i+'–'+src.j,50,y,19);
        txt(fmt(real?b.axial_kN:virtual?p.virtual.result.bars[idx].axial_kN:p.coefficients[idx].a),470,y,20,'#e7f7fa','center');
        if(!real&&!virtual)txt(fmt(p.coefficients[idx].b),645,y,20,'#e7f7fa','center');
      });
      btn('large-prev','‹',38,935,126,48,false,at>0);txt('Página '+(at+1)+' / '+pages,385,959,20,'#d7e9ef','center');btn('large-next-page','›',606,935,124,48,false,at+1<pages);
      const correct=real||(virtual?p.virtual.correct:p.param.correct);
      if(!real&&!virtual&&correct&&p.tablesReady){
        txt('Obtén el CSV con los tres estados para calcular en Excel.',38,913,18,'#f5d899');
      }
      btn('large-continue',!correct?'REPETIR ELECCIÓN':real?'PREPARAR PTV':virtual?'PREPARAR CASTIGLIANO':this.mailBusy?'ENVIANDO TABLAS…':tablesGate(this.practiceRecord,p)?(this.session?'ENVIAR TABLAS Y CALCULAR EN EXCEL':'OBTENER TABLAS PARA EXCEL'):!registeredMail(this.practiceRecord)&&p.tablesReady?'DESCARGAR TABLAS Y CALCULAR':'CALCULAR EN EXCEL',38,990,692,60,true,!this.mailBusy);
    }else if(p.stage==='answerZ'||p.stage==='answerX'){
      const z=p.stage==='answerZ';
      txt(z?'Objetivo: u_z(L05) por PTV':'Objetivo: u_x(U03) por Castigliano',38,594,21);
      txt(z?'Calcula en Excel: Σ Nᵢ nᵢ Lᵢ / (Eᵢ Aᵢ).':'Calcula en Excel: Σ Nᵢ bᵢ Lᵢ / (Eᵢ Aᵢ).',38,618,20);
      txt(z?'Usa N real y N virtual de cada barra en el CSV.':'Usa N real y dN/dP del CSV (N evaluado en P real).',38,642,19);
      const s=z?p.virtual.sign:p.param.sign;
      txt('Convierte m a mm (×1000) y multiplica por '+(s===-1?'−1':'+1')+' para el eje global.',38,666,18);
      txt('RESPUESTA: '+(p.value||'—'),385,690,27,'#f5d899','center');
      const keys=['1','2','3','4','5','6','7','8','9','-','0','.'];keys.forEach((k,i)=>btn('large-key:'+k,k,38+(i%4)*176,716+Math.floor(i/4)*63,164,56));
      btn('large-key:E','E',38,908,164,48);btn('large-clear','BORRAR',214,908,252,48);btn('large-backspace','⌫',478,908,252,48);
      btn('large-submit','VALIDAR DESPLAZAMIENTO',38,975,692,72,true);
    }else if(p.done){
      txt('¡DESPLAZAMIENTOS VALIDADOS!',38,630,29,'#8ce9da');
      txt('u_z(L05) = '+fmt(p.answers.z)+' mm',38,690,24);
      txt('u_x(U03) = '+fmt(p.answers.x)+' mm',38,735,24);
      txt('Compara tus resultados con la deformada del modelo.',38,780,20);
      txt('Explora la deformada real, axiles y reacciones.',38,813,20);
      txt('Obtén el guion final y completa los ejercicios en casa.',38,845,20);
      if(this.guidedNodeInspectionActive()){const probe=this.energyNodeProbe,data=probe?.dataFor(probe.pinnedId);if(data)txt('Nodo '+data.id+' · Ux '+(data.ux*1000).toFixed(3)+' mm · Uz '+(data.uz*1000).toFixed(3)+' mm',38,889,20,'#8ce9da');}
      btn('large-export',registeredMail(this.practiceRecord)?(mailAlreadySent(this.practiceRecord,'report')?'GUION FINAL ENVIADO ✓':this.mailBusy?'COMPRIMIENDO / ENVIANDO…':'ENVIAR GUION FINAL PDF Y TABLAS'):'GUION PDF · DESCARGA LOCAL',38,947,692,90,true,!this.mailBusy&&!mailAlreadySent(this.practiceRecord,'report'));
    }
  }
  paintLargeControls(c,btn,txt){
    const p=this.largePractice;
    if(this.ptvIntro){
      const step=this.contextStep??0;
      // The permanent tabs occupy the panel header.
      paintFootbridgeContext(c,step,this.contextPhase??1);
      const info=CONTEXT_TEXT[step];txt((step+1)+' / 4 · '+info[0],38,510,25,'#f5d899');
      txt(info[1],38,575,21);txt(info[2],38,617,21);
      txt('Reparto idealizado entre las dos cerchas.',38,700,20);
      txt('No es una verificación completa de proyecto.',38,744,20);
      btn('context-prev','‹ ANTERIOR',38,835,335,65,false,step>0);
      btn('context-next','SIGUIENTE ›',395,835,335,65,true,step<3);
      btn('context-replay','REPETIR ANIMACIÓN',38,920,692,65);
      return;
    }
    if(!p.done&&practiceDownloadAccess(this.practiceRecord,p).tables){
      btn('large-mail-tables',registeredMail(this.practiceRecord)?(mailAlreadySent(this.practiceRecord,'tables')?'TABLAS ENVIADAS ✓':this.mailBusy?'ENVIANDO…':'ENVIAR CSV PARA EXCEL'):'TABLAS CSV · DESCARGA LOCAL',38,832,692,58,true,!this.mailBusy&&!mailAlreadySent(this.practiceRecord,'tables'));
      txt('Datos de barras, axiles y coeficientes sin respuestas.',38,925,18);
      txt('Calcula en Excel y valida los desplazamientos aquí.',38,966,18);
    }else if(!p.done){
      txt('Las tablas se enviarán al completar los tres estados.',38,856,18);
      txt('Real, virtual y paramétrico (Castigliano).',38,896,18);
    }else if(p.done){
      const current=$('analysis-view')?.value||'deformation';
      const names={forces:'Axiles',deformation:'Deformada',reactions:'Reacciones',stress:'Tensiones',strain:'Deformación unitaria'};
      btn('ptv-view','VISTA: '+(names[current]??current),38,832,692,58,true);
      btn('ptv-vis:reference','GEOMETRÍA ORIGINAL: '+(this.app.trussExperience?.energeticsVisual?.reference!==false?'SÍ':'NO'),38,900,692,58);
      btn('ptv-amp:-','−',38,968,126,58);
      txt('Amp. ×'+Number(this.app.trussExperience?.ampFactor??1).toFixed(1),385,997,24,'#edffff','center');
      btn('ptv-amp:+','+',606,968,124,58);
      if(current==='deformation')btn('large-inspect','CONSULTA NODAL: '+(p.inspect?'SÍ':'NO'),38,1034,692,48,p.inspect);
    }
  }
  syncLargeVisual(){
    const p=this.largePractice,lesson=this.app.trussExperience;if(!p||!lesson?.active||!lesson.energeticsVisual)return;
    const ev=lesson.energeticsVisual,diagram=['realReview','virtualReview'].includes(p.stage);
    Object.assign(ev,{guided:true,originalLoads:false,guidedAxes:true,guidedSelectedNode:p.choosing?p.node:null,guidedParameter:p.visualParameter(),guidedDiagram:diagram,guidedDeformed:false,loads:true,nodes:true});
    lesson.previewOnly=!p.done;lesson.selectedNode=p.node;lesson.selectedBarId=null;
    lesson.loads=p.visualLoads();lesson.ampFactor=p.done?1:0;lesson.mode=p.done?'displacement':'axial';lesson.calculate();
    if(p.done){this.app.teachingAnalysis?.selectView('deformation');}
    this.dirty=true;
  }
  captureEnergy(label){capturePracticeEvidence(this,label);}
  queueStudentView(item){(this.studentViewQueue??=[]).push(item);}
  captureQueuedStudentView(){
    const queue=this.studentViewQueue;if(!queue?.length)return;
    const item=queue.shift();if(this.practiceRecord!==item.record)return;
    // Avoid labelling a later state as the earlier validated step if several
    // commands were issued before a frame could be rendered.
    if(queue.some(next=>next.record===item.record))return;
    let url=null;try{url=captureStudentView(this.app);}catch{}
    if(item.entry&&url)item.entry.view=url;
  }
  completeTablesMail(){
    const p=this.largePractice;
    if(p?.stage==='parameterReview'&&p.tablesReady&&p.next())this.syncLargeVisual();
    this.app.updatePracticeReportButton?.();
    this.dirty=true;
  }
  requestGroupTestMail(){
    if(this.groupTestBusy)return;
    const email=(this.groupFields?.[MAX_PRACTICE_STUDENTS]??'').trim();
    if(!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email)){this.groupError='Introduce una dirección @gmail.com válida.';this.groupTestOK=false;return;}
    this.pendingMailKind='test';this.mailReturnPage='energy-group';this.mailError='';
    this.mailCodeInput='';this.page='energy-mail-code';this.dirty=true;
  }
  async sendGroupTestMail(code){
    if(this.groupTestBusy)return;
    const fields=this.groupFields,email=(fields?.[MAX_PRACTICE_STUDENTS]??'').trim();
    this.groupTestBusy=true;this.groupTestOK=false;this.groupError='';this.groupTestStatus='Enviando correo de prueba…';this.dirty=true;
    try{
      await sendPracticeTestMail({email,code});
      if(this.groupFields!==fields)return;
      this.groupTestEmail=email;this.groupTestCode=code;this.groupTestOK=true;
      this.groupTestStatus='Correo aceptado. Revisa Gmail y el correo no deseado.';
      this.groupError=groupValidationError(fields.slice(0,MAX_PRACTICE_STUDENTS),email,this.courseGroup);
    }catch(e){
      if(this.groupFields!==fields)return;
      this.groupTestEmail=null;this.groupTestCode='';
      this.groupTestStatus='';this.groupError='Error: '+e.message;
      if(e.status===401){this.mailError='Código incorrecto. Vuelve a introducirlo.';this.mailCodeInput='';this.page='energy-mail-code';}
    }finally{if(this.groupFields===fields){this.groupTestBusy=false;this.dirty=true;}}
  }
  requestEnergyMail(kind){
    if(this.mailBusy||!registeredMail(this.practiceRecord)||mailAlreadySent(this.practiceRecord,kind))return;
    if(kind==='tables'&&!this.largePractice?.tablesReady){this.largePractice.feedback='Completa los tres estados antes de enviar las tablas.';this.dirty=true;return;}
    this.pendingMailKind=kind;this.mailReturnPage=this.page;this.mailError='';
    if(!this.mailCode){this.mailCodeInput='';this.page='energy-mail-code';this.dirty=true;return;}
    this.sendEnergyMail();
  }
  async sendEnergyMail(){
    if(this.mailBusy)return;
    const record=this.practiceRecord,large=this.largePractice,guide=this.energyGuide,kind=this.pendingMailKind;
    if(!registeredMail(record)||mailAlreadySent(record,kind))return;
    const status=msg=>{if(this.practiceRecord!==record)return;const p=kind==='small'?guide:large;if(p)p.feedback=msg;this.dirty=true;};
    this.mailBusy=true;status(kind==='report'?'Comprimiendo y enviando el guion…':'Enviando tablas…');
    try{
      await sendEnergeticsMail(record,large,{code:this.mailCode,kind});
      if(this.practiceRecord!==record)return;
      markMailSent(record,kind);
      if(kind==='tables')this.completeTablesMail();
      status('Correo enviado. Revisa también el correo no deseado.');
      this.lastMailKind=kind;this.page='energy-mail-sent';this.dirty=true;
    }catch(e){
      if(this.practiceRecord!==record)return;
      this.spectatorPrivateFeedback=e.message;status(e.message);
      if(e.status===401){this.mailCode='';this.mailCodeInput='';this.mailError='Código incorrecto. Vuelve a introducirlo.';this.page='energy-mail-code';this.dirty=true;}
    }finally{if(this.practiceRecord===record){this.mailBusy=false;this.dirty=true;}}
  }
  setEnergyResponse(ok,detail,kind){
    this.energyResponse={ok:Boolean(ok),detail:String(detail??''),...(kind?{kind}:{})};
    this.dirty=true;
  }
  paintEnergyResponse(c,txt,response){
    const presentation=energyFeedbackPresentation(response);
    const fg=presentation.tone==='info'?'#b0e8ef':response.ok?'#9cf8df':'#ffc0b5';
    rounded(c,38,477,692,70,12,presentation.tone==='info'?'#164450':response.ok?'#13473e':'#542e37',fg);
    txt(presentation.heading,385,497,22,fg,'center');
    txt(response.detail,385,525,18,'#f0fcff','center');
  }
  paintTeacherSolution(btn,txt,table){
    txt('SOLUCIÓN CORRECTA · MODO PROFESOR',38,562,22,'#8ce9da');
    txt(table.title,38,602,23,'#f5d899');
    const xs=table.headers.length===3?[130,380,630]:[180,555];
    table.headers.forEach((v,i)=>txt(v,xs[i],650,20,'#8ce9da','center'));
    const fmt=v=>typeof v==='number'?energyDisplayNumber(v):String(v??'—');
    table.rows.forEach((row,i)=>row.forEach((value,j)=>txt(fmt(value),xs[j],690+i*43,22,'#e7f7fa','center')));
    btn('teacher-solution-continue','CONTINUAR',38,983,692,66,true);
  }
  paintGuidedStage(btn,txt){
    const g=this.energyGuide;if(!g)return;
    const headings={loads:'1 · CARGAS NODALES REALES',realAxials:'2 · AXILES REALES',realReview:'2 · ESTADO REAL VALIDADO',virtualLoad:'3 · CARGA VIRTUAL',virtualAxials:'4 · AXILES VIRTUALES',castLoad:'CASTIGLIANO · CARGA P',castAxials:'CASTIGLIANO · AXILES N(P)',displacement:'5 · DESPLAZAMIENTO',objectiveReview:'5 · DESPLAZAMIENTO VALIDADO',complete:'PARTE I COMPLETADA'};
    txt(headings[g.stage],38,563,23,'#8ce9da');
    if(g.stage==='castLoad'){
      txt(g.auxiliaryObjectiveText+' · Castigliano',38,603,20,'#ffb3b3');
      txt('Selecciona el nudo y la dirección de la componente P.',38,630,19);
      txt('Sustituye esa componente por P y conserva las demás cargas.',38,656,19);
      txt(g.node?'Nudo seleccionado: '+g.node:'Apunta a un nudo con el mando derecho.',38,688,24,'#f5d899');
      const directions=[['x:1','+X →'],['x:-1','−X ←'],['z:1','+Z ↑'],['z:-1','−Z ↓']];
      directions.forEach(([key,label],i)=>btn('guide-P:'+key,label,38+(i%2)*357,731+Math.floor(i/2)*67,335,58,
        g.parameter?.nodeId===g.node&&key===g.parameter.axis+':'+g.parameter.sign,Boolean(g.node)));
      txt(g.parameter?(g.parameter.original!==0?'Componente sustituida por P.':'Nueva fuerza P; las demás se mantienen.'):'Elige el sentido de P.',38,895,19,'#d7e9ef');
      btn('guide-verify','VERIFICAR CARGA P',38,983,692,66,true,Boolean(g.parameter));
    }else if(g.stage==='castAxials'){
      txt('Resuelve el equilibrio en función de P: Nᵢ(P) = aᵢ + bᵢ P.',38,591,20);
      txt('Para cada barra, introduce a = N(0) (kN) y b = ∂N/∂P (—).',38,617,19);
      txt('Pulsa cada casilla y guarda su valor; tracción +, compresión −.',38,641,18);
      txt('BARRA',55,663,17);txt('a (kN)',340,663,18,'#8ce9da','center');txt('b (—)',607,663,18,'#8ce9da','center');
      ENERGETICS_SMALL.bars.forEach((b,i)=>{
        const y=680+i*48;
        txt(b.id+' · '+b.i+'–'+b.j,55,y+20,20);
        for(const [key,xx] of [['a:',250],['b:',517]]){
          const id=key+b.id;btn('guide-field:'+id,g.castAxials[id]===undefined?'Introducir':energyDisplayNumber(g.castAxials[id]),xx,y,213,42,g.field===id);
        }
      });
      btn('guide-verify','ACEPTAR TABLA N(P)',38,983,692,66,true);
    }else if(g.loading){
      const virtual=g.stage==='virtualLoad';
      txt(virtual?g.auxiliaryObjectiveText+' · PTV':'Reparte la carga distribuida en fuerzas nodales equivalentes.',38,594,20,virtual?'#ffb3b3':'#d7e9ef');
      txt(virtual?'Retira las cargas reales y aplica una sola fuerza de ±1 kN.':'Descompón las fuerzas inclinadas en Fx y Fz, con su signo.',38,620,19);
      txt(virtual?'Elige el nudo y la componente según el desplazamiento objetivo.':'Selecciona cada nudo y guarda sus componentes en la calculadora.',38,646,18);
      txt('NUDO',80,675,18);txt('Fx (kN)',270,675,18);txt('Fz (kN)',530,675,18);
      const map=g.loadMap;
      ENERGETICS_SMALL.nodes.forEach((n,i)=>{
        const y=710+i*45,l=map[n.id];
        txt(n.id,95,y,22,g.node===n.id?'#ffd18e':'#d7e9ef','center');
        txt(l?energyDisplayNumber(l.fx??0):'—',310,y,22,'#d7e9ef','center');
        txt(l?energyDisplayNumber(l.fz??0):'—',570,y,22,'#d7e9ef','center');
      });
      if(!this.energyResponse)txt(textFit(g.feedback||(virtual?'Guarda la fuerza virtual; las demás componentes son cero.':'Guarda cada componente Fx y Fz en kN antes de verificar.'),76),38,950,19,'#f5d899');
      btn('guide-verify','VERIFICAR CARGAS',38,983,692,66,true);
    }else if(['realAxials','virtualAxials'].includes(g.stage)){
      const real=g.stage==='realAxials',values=real?g.realAxials:g.virtualAxials;
      txt(real?'Calcula las reacciones y los seis axiles reales por equilibrio.':'Resuelve el estado virtual por equilibrio y calcula los seis axiles n.',38,602,19);
      txt('Guarda cada axil (kN), incluso 0. Tracción +, compresión −.',38,633,18);
      ENERGETICS_SMALL.bars.forEach((b,i)=>{
        const y=655+i*51;
        txt(b.id+' · '+b.i+'–'+b.j,55,y+22,21,'#e7f7fa');
        btn('guide-field:'+b.id,values[b.id]===undefined?'Introducir':energyDisplayNumber(values[b.id]),365,y,365,45,g.field===b.id);
      });
      btn('guide-verify','ACEPTAR TABLA',38,983,692,66,true);
    }else if(g.stage==='displacement'){
      txt('Objetivo: u'+g.objective.axis+'(C) · '+g.objective.method,38,600,23);
      txt(g.isCastigliano?'Evalúa ∂U/∂P = Σ Nᵢ(P) bᵢ Lᵢ / (Eᵢ Aᵢ)':'Multiplica Nᵢ nᵢ Lᵢ / (Eᵢ Aᵢ) y suma las seis barras.',38,634,20);
      txt(g.isCastigliano?'Evalúa N(P) con P = '+g.parameter.P0+' kN (carga real).':'Usa los axiles reales N y los virtuales n ya validados.',38,667,20);
      txt('Usa unidades coherentes: si L está en cm, multiplica u por 10 para mm.',38,708,18);
      if(g.isCastigliano?g.parameter.sign===-1:g.virtualSign===-1)txt('Sentido auxiliar negativo: invierte el signo del sumatorio.',38,864,19,'#f5d899');
      btn('guide-field:delta',g.displacements[g.objective.axis]===undefined?'Introducir desplazamiento':energyDisplayNumber(g.displacements[g.objective.axis]),38,752,692,75,true);
      txt('Introduce el desplazamiento en mm con el signo del eje global.',38,930,19,'#d7e9ef');
    }else if(g.review){
      txt(g.stage==='realReview'?'Axiles reales correctos. Diagrama desbloqueado.':
        g.stage==='complete'?'Los dos desplazamientos están validados.':'Desplazamiento correcto. Resultados desbloqueados.',38,635,21,'#d7e9ef');
      txt(g.stage==='realReview'?'Revisa el diagrama de axiles desde el panel derecho.':g.stage==='complete'?'Compara la deformada matricial con tus cálculos y continúa.':'Compara tu valor con la deformada desde el panel derecho.',38,695,20);
      if(this.guidedNodeInspectionActive()){
        const probe=this.energyNodeProbe,data=probe?.dataFor(probe.pinnedId);
        const onlyX=g.displacementReadout==='horizontalC';
        txt(data?'Nodo '+data.id+' · Ux '+(data.ux*1000).toFixed(3)+' mm'+(onlyX?'':' · Uz '+(data.uz*1000).toFixed(3)+' mm'):onlyX?'Apunta a C para consultar su desplazamiento horizontal.':'Apunta a un nudo para consultar su desplazamiento.',38,755,20,'#8ce9da');
        if(onlyX)txt('El desplazamiento vertical se desbloquea tras Castigliano.',38,800,19,'#f5d899');

      }
      btn('guide-next',g.stage==='realReview'?'INICIAR ESTADO VIRTUAL':g.stage==='complete'?'CONTINUAR A LA PARTE II':g.objectiveIndex===0?'SIGUIENTE · CASTIGLIANO':'FINALIZAR PARTE I',38,925,692,90,true);
    }
  }
  guidedNodeInspectionActive(){
    return this.page==='ptv'&&!this.ptvIntro&&Boolean(this.app.trussExperience?.active)&&(this.ptvQuiz.part===1?Boolean(this.energyGuide?.canInspectNodes):Boolean(this.largePractice?.done&&this.largePractice.inspect&&$('analysis-view')?.value==='deformation'));
  }
  getEnergyNodeProbe(){
    return this.energyNodeProbe??=new EnergeticsNodeProbe(this.app,()=>this.guidedNodeInspectionActive(),()=>this.ptvQuiz.part===1?this.energyGuide.displacementReadout:'all');
  }
  pinPracticeDisplacement(id){
    if(!this.guidedNodeInspectionActive())return false;
    const probe=this.getEnergyNodeProbe(),data=probe.dataFor(id);
    if(!data)return false;
    probe.pin(data);this.dirty=true;return true;
  }
  syncGuidedVisual(){
    const g=this.energyGuide,lesson=this.app.trussExperience;
    if(!g||!lesson?.active||!lesson.energeticsVisual)return;
    const ev=lesson.energeticsVisual,visual=g.visualState();
    // Restore visibility on a new exercise stage, or when activating a
    // validated deformation. Preserve manual layer toggles otherwise.
    if(ev.guidedStage!==g.stage){ev.loads=true;ev.bars=true;}
    ev.nodes=true;
    if(visual.guidedDeformed&&!ev.guidedDeformed){ev.bars=true;ev.reference=true;ev.loads=true;}
    Object.assign(ev,visual,{guidedStage:g.stage});
    lesson.selectedNode=g.loading?g.node:null;lesson.selectedBarId=null;
    if(g.loading){ev.loads=true;ev.nodes=true;}
    lesson.previewOnly=true;lesson.mode=visual.guidedDeformed?'displacement':'axial';lesson.ampFactor=visual.guidedDeformed?g.amplification:0;
    lesson.loads=g.visualLoads();lesson.calculate();
    if(!g.canInspectNodes)this.energyNodeProbe?.clear();
    recordPart1(this.practiceRecord,g);
    this.dirty=true;
  }
  activePracticeCalculator(){
    return this.ptvQuiz.part===1&&!this.ptvIntro?this.energyGuide:(this.freeEnergyCalculator??=new EnergeticsGuided());
  }
  paintGuidedCalculator(btn,txt,g){
    const guided=g===this.energyGuide;
    txt('CALCULADORA · GRADOS (DEG)',38,145,26,uiColour.accent);
    if(guided&&g.loading&&g.stage!=='castLoad'&&g.node){
      txt('Nudo '+g.node+' · selecciona componente',38,216,23,'#d7e9ef');
      btn('guide-field:fx','Fx (kN)',38,245,335,65,g.field==='fx');
      btn('guide-field:fz','Fz (kN)',395,245,335,65,g.field==='fz');
    }else if(guided&&g.field){
      txt(g.stage==='displacement'?'Desplazamiento (mm)':g.stage==='castAxials'?'Barra '+g.field.slice(2)+' · coeficiente '+g.field[0]:'Axil barra '+g.field+' (kN)',38,243,24);
    }else{
      txt('CÁLCULO LIBRE',38,216,24,'#d7e9ef');
      if(guided&&!g.review)txt(g.loading&&g.stage!=='castLoad'?'Selecciona un nudo para guardar una carga.':'Selecciona un campo para guardar una respuesta.',38,265,20,'#d7e9ef');
    }
    txt(textFit(g.expressionPreview??(g.expression||'0'),34),385,373,32,'#ffdc9c','center');
    const keys=['7','8','9','/','4','5','6','*','1','2','3','-','0','.','(',')','sin(','cos(','sqrt(','+'];
    keys.forEach((key,i)=>btn('energy-key:'+key,({'*':'×','/':'÷','sqrt(':'√(', 'sin(':'sin(', 'cos(':'cos('})[key]??key,38+(i%4)*176,414+Math.floor(i/4)*75,164,64));
    btn('energy-key:E','E',38,806,164,64);
    btn('energy-key:clear','BORRAR',214,806,164,64);
    btn('energy-key:back','⌫',390,806,164,64);
    btn('energy-key:equals','=',566,806,164,64,true);
    btn('guide-save',guided&&g.stage==='displacement'?'VALIDAR DESPLAZAMIENTO':'GUARDAR VALOR',38,898,692,80,true,guided&&Boolean(g.field));
    const response=guided?this.energyResponse:null;
    txt(response?(response.ok?'¡ENHORABUENA! · ':'ERROR · ')+response.detail:g.calcError||'Operaciones, paréntesis, seno, coseno y raíz.',38,1027,18,response?.ok?'#9cf8df':'#ffce9d');
  }
  repaintPracticeControls(){
    const c=this.practiceCtx;c.clearRect(0,0,W,H);this.practiceHits=[];
    rounded(c,0,0,W,H,22,'rgba(7,26,40,.97)','#4b8290');
    rounded(c,15,15,W-30,86,15,'#164450');
    const {btn,txt}=this._buttons(c,this.practiceHits);
    const lesson=this.app.trussExperience,ev=lesson?.energeticsVisual;
    const guided=this.ptvQuiz.part===1&&!this.ptvIntro?this.energyGuide:null;
    const calculator=this.activePracticeCalculator();
    btn('energy-tab:visual','VISUALIZACIÓN',28,25,350,64,!calculator.calculator);
    btn('energy-tab:calculator','CALCULADORA',390,25,350,64,calculator.calculator);
    if(calculator.calculator){this.paintGuidedCalculator(btn,txt,calculator);this.practiceTexture.needsUpdate=true;return;}
    if(this.ptvQuiz.part===2&&this.largePractice&&this.ptvIntro){this.paintLargeControls(c,btn,txt);this.practiceTexture.needsUpdate=true;return;}
    txt('Controles del modelo · independientes de las preguntas',38,145,20);
    const toggle=(key,label,y)=>btn('ptv-vis:'+key,label+': '+(ev?.[key]!==false?'SÍ':'NO'),38,y,692,64,false,Boolean(ev));
    toggle('loads','CARGAS',202);toggle('supports','APOYOS',278);
    btn('ptv-vis:nodes','NUDOS: VISIBLES',38,354,692,64,false,false);
    toggle('labels','IDENTIFICADORES',430);
    btn('ptv-vis:bars','BARRAS: '+(ev?.bars!==false?'SÍ':'NO'),38,506,334,64,false,Boolean(ev));
    btn('ptv-thickness','GROSOR ×'+(ev?.thickness??1).toFixed(2),394,506,336,64,false,Boolean(ev));
    txt('Tamaño de la maqueta',38,610,21);
    btn('size:-','−',38,640,126,64);
    txt(Math.round(Number(this.app.targetMeters??ENERGY_INITIAL_SIZE)*100)+' cm',385,672,25,'#edffff','center');
    btn('size:+','+',606,640,124,64);
    if(this.app.xrMode==='ar'){
      btn('place',this.placeMode?'CANCELAR DETECCIÓN':'COLOCAR SOBRE MESA',38,722,692,64,true,this.hitAvailable);
      txt(this.placeMode?'Apunta a la mesa y pulsa el gatillo derecho.':this.hasPlacedSurface?'Maqueta apoyada sobre la superficie.':'Elige una superficie horizontal.',38,804,19,'#8ce9da');
    }else btn('reset-model','RECENTRAR MODELO',38,722,692,64);
    if(this.ptvQuiz.part===2&&this.largePractice){this.paintLargeControls(c,btn,txt);
    }else if(this.ptvQuiz.part===2){
      const views={forces:'Axiles',deformation:'Desplazamientos',reactions:'Reacciones',stress:'Tensiones',strain:'Deformación unitaria'};
      const current=$('analysis-view')?.value;
      btn('ptv-view','RESULTADO: '+(views[current]??'Axiles'),38,832,692,58,true,Boolean(this.app.teachingAnalysis?.active));
      btn('ptv-vis:reference','GEOMETRÍA ORIGINAL: '+(ev?.reference!==false?'SÍ':'NO'),38,900,692,58,false,Boolean(ev));
      btn('ptv-amp:-','−',38,968,126,58);
      txt('Amp. ×'+Number(lesson?.ampFactor??1).toFixed(1),385,997,24,'#edffff','center');
      btn('ptv-amp:+','+',606,968,124,58);
    }else if(guided?.review){
      if(guided.canVirtualDiagram)btn('guide-view',guided.view==='real'?'ESTADO REAL · VER VIRTUAL':'ESTADO VIRTUAL · VER REAL',38,832,692,58,true);
      if(guided.canDeform){
        btn('guide-deform','DEFORMADA REAL: '+(guided.deformed?'SÍ':'NO'),38,900,335,58,guided.deformed);
        btn('guide-diagram','DIAGRAMA: '+(guided.diagram?'SÍ':'NO'),395,900,335,58,guided.diagram);
        if(guided.deformed&&guided.view==='real'){
          btn('guide-amp','AMP. ×'+guided.amplification,38,968,335,58);
          btn('guide-inspect',(guided.isCastigliano?'CONSULTAR NUDOS: ':'CONSULTAR Ux(C): ')+(guided.inspectNodes?'SÍ':'NO'),395,968,335,58,guided.inspectNodes);
        }
      }else btn('guide-diagram','DIAGRAMA DE AXILES: '+(guided.diagram?'SÍ':'NO'),38,900,692,58);
    }else{
      txt('Resultados ocultos hasta validar la etapa.',38,928,20,'#8ce9da');
    }
    this.practiceTexture.needsUpdate=true;
  }
  syncControl(id,checked){
    const el=document.getElementById(id);
    if(el){el.checked=checked;el.dispatchEvent(new Event('change'));}
  }
  command(id){
    const app=this.app;
    if(this.page==='ptv'&&(/^(guide-field:|energy-key:|guide-key:|large-key:|large-direction:|guide-P:|ptv-key:|ptv-choice:)/.test(id)||['large-clear','large-backspace','large-continue','guide-next','ptv-statement','ptv-begin','large-begin','ptv-teacher-skip','teacher-solution-continue'].includes(id)))this.energyResponse=null;
    if(id==='language-toggle'){toggleLanguage();this.dirty=true;return;}
    if(id!=='bridge-sample')this.bridgeExampleArmed=false;
    if(id==='back'&&this.page==='buckling'){this.page='results';this.dirty=true;return;}
    if(id==='back'&&this.page==='buckling-pick'){this.page='teaching';this.dirty=true;return;}
    if(id==='buckling-menu'){this.page='buckling-pick';this.dirty=true;return;}
    if(id.startsWith('bk-open:')){this.openBucklingModel(id.slice(8));return;}
    if(id==='back'){
      if(this.page==='energy-mail-sent'){this.command('mail-sent-close');return;}
      if(this.page==='energy-mail-code'){this.command('mail-cancel');return;}
      if(this.page==='teacher-login'){this.command('teacher-cancel');return;}
      if(this.page==='energy-group'){this.command('group-cancel');return;}
      if(this.page==='results'&&app.bridgeCompetition?.active){this.page='bridge-report';this.dirty=true;return;}
      if(this.page==='bridge-report'){this.page='bridge';this.dirty=true;return;}
      if(this.page==='placement'&&app.bridgeCompetition?.active){this.page='teaching';this.bridgeScan=false;this.clearScanOverlay();this.dirty=true;return;}
      if(this.page==='ptv'){this.placeMode=false;if(this.reticle)this.reticle.visible=false;}
      this.page=['bridge','truss','ptv'].includes(this.page)?'teaching':'main';
    }
    else if(id==='bt:open')this.page='buckling';
    else if(id.startsWith('bt:'))app.bucklingTeaching?.xrCommand(id);
    else if(['results','layers','placement'].includes(id))this.page=id;
    else if(id==='teaching-menu')this.page='teaching';
    else if(id==='bridge-menu'){
      if(app.xrMode==='ar'&&app.bridgeCompetition?.active&&!app.bridgeCompetition.detectedGap)this.command('bridge-scan');
      else this.page='bridge';
    }
    else if(id==='exit'){this.session?.end();return;}
    else if(id==='ptv-open'||id==='ptv-reset'){
      if(id==='ptv-open'&&this.practiceRecord){
        const part=this.ptvQuiz.part;
        const expected=part===2?FOOTBRIDGE.id:ENERGETICS_SMALL.id;
        if(!app.trussExperience?.active||app.trussExperience.model?.id!==expected){
          if(app.openEnergeticsPart?.(part,{guided:true})!==true)return;
          if(part===2)this.syncLargeVisual();else this.syncGuidedVisual();
        }
        this.page='ptv';if(this.session&&this.panel)this.resetPanel();
      }else if(!this.session&&app.requestPracticeGroup){app.requestPracticeGroup((names,email,group,code)=>this.beginPractice(names,email,group,code));}
      else {this.groupFields=Array(MAX_PRACTICE_STUDENTS+1).fill('');this.courseGroup='';this.groupField=0;this.groupMemberPage=0;this.groupError='';this.groupShift=false;this.groupTestBusy=false;this.groupTestOK=false;this.groupTestEmail=null;this.groupTestCode='';this.groupTestStatus='';this.page='energy-group';}
    }
    else if(this.page==='energy-group'&&id.startsWith('group-')){
      if(this.groupTestBusy)return;
      if(id==='group-mail-test')this.requestGroupTestMail();
      else if(id==='group-cancel'){this.page='teaching';this.groupFields=null;}
      else if(id==='group-skip')this.beginPractice([], '');
      else if(id==='group-test'&&app.teacherMode?.enabled)this.beginPractice(['Grupo de prueba'],'prueba@example.invalid');
      else if(id==='group-start'){
        const fields=this.groupFields??[];
        const validation=groupValidationError(fields.slice(0,MAX_PRACTICE_STUDENTS),fields[MAX_PRACTICE_STUDENTS]??'',this.courseGroup);
        if(!validation)this.beginPractice(fields.slice(0,MAX_PRACTICE_STUDENTS),fields[MAX_PRACTICE_STUDENTS],this.courseGroup);
        else{this.groupError=validation;this.dirty=true;}
      }else if(/^group-course:[ABC]$/.test(id)){this.courseGroup=id.slice(-1);this.groupError='';}
      else if(/^group-members:[01]$/.test(id)){
        this.groupMemberPage=Number(id.slice(-1));
        if(this.groupField!==MAX_PRACTICE_STUDENTS)this.groupField=this.groupMemberPage*4;
      }else if(id.startsWith('group-field:')){
        const field=Number(id.slice(12));
        if(Number.isInteger(field)&&field>=0&&field<=MAX_PRACTICE_STUDENTS)this.groupField=field;
      }
      else if(id==='group-shift')this.groupShift=!this.groupShift;
      else if(id==='group-clear'){this.groupFields[this.groupField]='';if(this.groupField===MAX_PRACTICE_STUDENTS){this.groupTestOK=false;this.groupTestCode='';this.groupTestEmail=null;this.groupTestStatus='';this.groupError='';}}
      else if(id==='group-backspace'){this.groupFields[this.groupField]=this.groupFields[this.groupField].slice(0,-1);if(this.groupField===MAX_PRACTICE_STUDENTS){this.groupTestOK=false;this.groupTestCode='';this.groupTestEmail=null;this.groupTestStatus='';this.groupError='';}}
      else if(id.startsWith('group-key:')){
        const key=id.slice(10);if(this.groupFields[this.groupField].length<100)this.groupFields[this.groupField]+=this.groupShift?key.toUpperCase():key;this.groupShift=false;this.groupError='';if(this.groupField===MAX_PRACTICE_STUDENTS){this.groupTestOK=false;this.groupTestCode='';this.groupTestEmail=null;this.groupTestStatus='';}
      }
    }
    else if(id==='teacher-toggle'){
      if(app.teacherMode?.enabled){this.teacherSolutionTable=null;app.teacherMode.lock();}
      else if(app.teacherMode){
        this.teacherReturnPage=this.page;this.teacherPassword='';this.teacherError='';
        this.page='teacher-login';
      }
    }
    else if(this.page==='energy-mail-sent'&&id==='mail-sent-close'){this.page='ptv';this.dirty=true;}
    else if(this.page==='energy-mail-code'&&id.startsWith('mail-')){
      if(id==='mail-cancel'){this.mailCodeInput='';this.page=this.mailReturnPage??'ptv';}
      else if(id==='mail-confirm'&&this.mailCodeInput){const code=this.mailCodeInput;this.mailCodeInput='';this.page=this.mailReturnPage??'ptv';if(this.pendingMailKind==='test')this.sendGroupTestMail(code);else{this.mailCode=code;this.sendEnergyMail();}}
      else if(id==='mail-clear')this.mailCodeInput='';
      else if(id==='mail-backspace')this.mailCodeInput=(this.mailCodeInput??'').slice(0,-1);
      else if(/^mail-key:[0-9]$/.test(id)&&(this.mailCodeInput??'').length<32)this.mailCodeInput=(this.mailCodeInput??'')+id.slice(9);
    }
    else if(this.page==='teacher-login'&&id.startsWith('teacher-')){
      if(id==='teacher-cancel'){
        this.teacherPassword='';this.teacherError='';this.page=this.teacherReturnPage??'teaching';
      }else if(id==='teacher-unlock'){
        if(app.teacherMode?.unlock(this.teacherPassword)){
          this.teacherPassword='';this.teacherError='';this.page=this.teacherReturnPage??'teaching';
        }else{this.teacherPassword='';this.teacherError='Clave incorrecta.';}
      }else if(id==='teacher-clear'){this.teacherPassword='';this.teacherError='';}
      else if(id==='teacher-backspace')this.teacherPassword=(this.teacherPassword??'').slice(0,-1);
      else if(/^teacher-key:[a-z0-9]$/.test(id)&&(this.teacherPassword??'').length<40){
        this.teacherPassword=(this.teacherPassword??'')+id.slice(12);this.teacherError='';
      }
    }
    else if(id==='teacher-solution-continue'){
      if(this.page==='ptv'&&app.teacherMode?.enabled)this.teacherSolutionTable=null;
    }
    else if(id==='ptv-teacher-skip'){
      if(!app.teacherMode?.enabled||this.page!=='ptv'||this.ptvIntro||this.ptvQuiz.done)return;
      if(this.teacherSolutionTable){this.teacherSolutionTable=null;this.dirty=true;return;}
      if(this.practiceRecord)this.practiceRecord.teacher=true;
      if(this.ptvQuiz.part===1){
        if(this.energyGuide.review)this.command('guide-next');
        else {const stage=this.energyGuide.stage;if(this.energyGuide.completeCurrentStage()){this.teacherSolutionTable=this.energyGuide.teacherSolution(stage);this.syncGuidedVisual();this.captureEnergy('I · '+stage);}}
      }else if(this.largePractice){
        const p=this.largePractice,stage=p.stage;
        if(this.mailBusy)return;
        // Teacher mode must use the exact same mail gate as the normal
        // continuation button, otherwise the first email can be skipped.
        if(stage==='parameterReview'){this.command('large-continue');return;}
        if(p.teacherPass()){
          if(stage==='answerZ'||stage==='answerX'){
            const axis=stage==='answerZ'?'z':'x',o=FOOTBRIDGE.objectives.find(o=>o.axis===axis);
            this.teacherSolutionTable={title:'DESPLAZAMIENTO · '+o.method.toUpperCase(),headers:['Nudo','Componente','u (mm)'],rows:[[o.node,axis.toUpperCase(),p.answers[axis]]]};
          }
          this.syncLargeVisual();if(!stage.endsWith('Review'))this.captureEnergy('II · '+stage);
        }
      }
    }
    else if(this.page==='ptv'&&id==='energy-previous'){this.reopenPreviousEnergyStage();}
    else if(this.page==='ptv'&&id.startsWith('energy-tab:')){
      this.activePracticeCalculator().calculator=id==='energy-tab:calculator';
    }
    else if(this.page==='ptv'&&id.startsWith('energy-key:')){
      this.activePracticeCalculator().key(id.slice(11));
    }
    else if(id==='ptv-begin'){this.ptvIntro=false;}
    else if(id==='ptv-statement'){this.teacherSolutionTable=null;this.ptvIntro=true;if(this.energyGuide)this.energyGuide.calculator=false;}
    else if(this.page==='ptv'&&this.ptvQuiz.part===2&&this.largePractice&&(id.startsWith('large-')||id.startsWith('context-'))){
      const p=this.largePractice;
      if(id==='large-begin'){this.contextStep=3;this.contextPhase=1;this.captureEnergy('II · Contexto de cargas');this.ptvIntro=false;}
      else if(id==='context-next'||id==='context-prev'){this.contextStep=clamp((this.contextStep??0)+(id==='context-next'?1:-1),0,3);this.contextStart=null;this.contextManual=true;}
      else if(id==='context-replay'){this.contextStep=0;this.contextStart=null;this.contextManual=false;}
      else if(id==='large-calculate'){
        const stage=p.stage,calculated=p.calculate();
        const correct=calculated&&(stage==='real'||(stage==='virtual'&&p.virtual?.correct)||(stage==='parameter'&&p.param?.correct));
        const detail=correct?(stage==='real'?'StrucVerse ha calculado los axiles reales N.':stage==='virtual'?'StrucVerse ha calculado los axiles virtuales n.':'StrucVerse ha calculado los coeficientes a y b de N(P).'):
          calculated?'La selección no corresponde al desplazamiento pedido. Revisa nudo y dirección.':'Selecciona el nudo y la dirección de la carga.';
        this.setEnergyResponse(correct,detail,'automatic');
        if(calculated){this.syncLargeVisual();if(correct)this.captureEnergy('II · '+stage);}
      }
      else if(id.startsWith('large-direction:')){const [axis,sign]=id.slice(16).split(':');if(p.choose(axis,Number(sign)))this.syncLargeVisual();}
      else if(id==='large-continue'){
        if(this.mailBusy)return;
        if(tablesGate(this.practiceRecord,p)){if(this.session||!app.openEnergeticsReport)this.requestEnergyMail('tables');else app.openEnergeticsReport();}
        else if(p.next()){
          this.syncLargeVisual();
          if(p.stage==='answerZ'&&!registeredMail(this.practiceRecord)){
            p.feedback=this.session?'Descarga las tablas CSV en el navegador al salir temporalmente de VR.':'Descarga las tablas CSV y calcula los desplazamientos.';
            if(!this.session)app.openEnergeticsReport?.();
          }
        }
      }
      else if(id==='large-prev')p.page=Math.max(0,p.page-1);
      else if(id==='large-next-page')p.page=Math.min(Math.ceil(FOOTBRIDGE.bars.length/7)-1,p.page+1);
      else if(id.startsWith('large-key:')&&p.value.length<14)p.value+=id.slice(10);
      else if(id==='large-clear')p.value='';
      else if(id==='large-backspace')p.value=p.value.slice(0,-1);
      else if(id==='large-submit'){
        if(this.mailBusy)return;const stage=p.stage,ok=p.submit();
        this.setEnergyResponse(ok,ok?'Desplazamiento validado.':p.feedback||'Introduce un valor válido.');
        if(ok){this.syncLargeVisual();this.captureEnergy('II · '+stage);}
      }
      else if(id==='large-inspect'){p.inspect=!p.inspect;if(!p.inspect)this.energyNodeProbe?.clear();}
      else if(id==='large-export'||id==='large-mail-tables'){
        const access=practiceDownloadAccess(this.practiceRecord,p);
        if(id==='large-export'?!access.final:!access.tables)return;
        if(!this.session)app.openEnergeticsReport?.();
        else if(registeredMail(this.practiceRecord))this.requestEnergyMail(id==='large-export'?'report':'tables');
        else {p.feedback=id==='large-export'?'Abre el guion en el navegador al salir de VR.':'Abre las tablas CSV en el navegador al salir temporalmente de VR.';}
      }
    }
    else if(id.startsWith('guide-')&&this.ptvQuiz.part===1&&!this.ptvIntro){
      const g=this.energyGuide;if(!g)return;
      if(id.startsWith('guide-P:')){const [axis,sign]=id.slice(8).split(':');if(g.chooseParameter(axis,Number(sign)))this.syncGuidedVisual();}
      else if(id.startsWith('guide-field:'))g.edit(id.slice(12));
      else if(id.startsWith('guide-key:'))g.key(id.slice(10));
      else if(id==='guide-calc-close')g.calculator=false;
      else if(id==='guide-calc-open')g.calculator=true;
      else if(id==='guide-save'){
        const stage=g.stage,saved=g.save(),result=g.lastAnswer;
        // A displacement is the only answer in this stage. Reuse its
        // normal verification and evidence path immediately on success.
        if(stage==='displacement'&&saved&&result?.ok){this.command('guide-verify');return;}
        this.setEnergyResponse(result?.ok??false,result?.detail||'Selecciona un campo e introduce un valor.');
        if(saved)this.syncGuidedVisual();
      }
      else if(id==='guide-mail-tables'){g.feedback='Las tablas se enviarán con los resultados de la Parte II.';}
      else if(id==='guide-verify'){
        const stage=g.stage,method=g.objective.method,ok=g.verify();
        this.setEnergyResponse(ok,ok?'Etapa validada. Puedes continuar.':g.feedback);
        if(ok){this.syncGuidedVisual();this.captureEnergy('I · '+method+' · '+stage);}
      }
      else if(id==='guide-next'){
        if(g.stage==='complete'){
          if(this.startFootbridge()){this.contextManual=false;}
          else g.feedback='No se pudo cargar la Parte II.';
        }else if(g.next())this.syncGuidedVisual();
      }else if(id==='guide-view'&&g.canVirtualDiagram){g.view=g.view==='real'?'virtual':'real';g.deformed=false;this.syncGuidedVisual();}
      else if(id==='guide-diagram'&&g.review){g.diagram=!g.diagram;if(g.diagram)g.deformed=false;this.syncGuidedVisual();}
      else if(id==='guide-deform'&&g.canDeform){g.view='real';g.deformed=!g.deformed;if(g.deformed)g.diagram=false;this.syncGuidedVisual();}
      else if(id==='guide-amp'&&g.canDeform&&g.deformed){g.amplification=g.amplification>=10?1:g.amplification+1;this.syncGuidedVisual();}
      else if(id==='guide-inspect'&&g.canDeform&&g.view==='real'&&g.deformed){g.inspectNodes=!g.inspectNodes;this.syncGuidedVisual();}
    }
    else if(id.startsWith('ptv-vis:')){
      const lesson=app.trussExperience,ev=lesson?.energeticsVisual,key=id.slice(8);
      if(ev&&['loads','supports','labels','bars','reference'].includes(key)){ev[key]=!ev[key];lesson.draw();}
    }
    else if(id==='ptv-thickness'){
      const lesson=app.trussExperience,ev=lesson?.energeticsVisual;
      if(ev){ev.thickness=ev.thickness>=2?.5:ev.thickness+.25;lesson.draw();}
    }
    else if(id==='ptv-view'&&this.ptvQuiz.part===2){
      const options=[...($('analysis-view')?.options??[])].filter(o=>!o.disabled).map(o=>o.value);
      if(options.length)app.teachingAnalysis?.selectView(options[(options.indexOf($('analysis-view').value)+1)%options.length]);
    }
    else if((id==='ptv-amp:+'||id==='ptv-amp:-')&&this.ptvQuiz.part===2){
      const lesson=app.trussExperience;
      if(lesson)lesson.setAmplification(clamp(lesson.ampFactor+(id.endsWith(':+')?.25:-.25),0,10));
    }
    else if(id.startsWith('ptv-choice:')){this.ptvQuiz.value=id.slice(11);this.ptvQuiz.feedback='';}
    else if(id.startsWith('ptv-key:')){this.ptvQuiz.input(id.slice(8));this.ptvQuiz.feedback='';}
    else if(id==='ptv-clear'){this.ptvQuiz.input('clear');}
    else if(id==='ptv-backspace'){this.ptvQuiz.input('backspace');}
    else if(id==='ptv-submit'&&this.ptvQuiz.part===2){
      const before=this.ptvQuiz.part;
      const accepted=this.ptvQuiz.submit();
      this.setEnergyResponse(accepted,accepted?'Respuesta validada.':this.ptvQuiz.feedback||'Revisa la respuesta.');
      if(accepted&&before!==this.ptvQuiz.part){
        if(app.openEnergeticsPart?.(this.ptvQuiz.part)!==true)this.notice='No se pudo cargar la Parte II.';
        else {this.selected='Métodos energéticos · Parte II';this.ptvIntro=true;}
      }
    }
    else if(id==='bridge-open'){
      document.getElementById('bridge-start')?.click();
      this.page=app.xrMode==='ar'?'placement':'bridge';
      this.selected='Concurso de pasarelas';
      // Mixed reality requires the student to mark both support points.
      if(app.xrMode==='ar'){
        this.roomScan.reset();this.clearScanOverlay();this.scanError='';this.bridgeScan=true;
        this.bridgeScanStable=0;
        this.bridgeLastGap=null;this.manualBridge=true;
        this.placeMode=false;
        this.notice='Señala el primer borde interior de mesa.';
      }
    }
    else if(id.startsWith('bridge-')){
      const bridge=app.bridgeCompetition;
      if(app.xrMode==='ar'&&bridge?.active&&!bridge.detectedGap&&!['bridge-scan','bridge-manual','bridge-confirm'].includes(id)){this.command('bridge-scan');return;}
      if(!bridge?.active){this.notice='Abre primero el concurso.';}
      else if(id==='bridge-section:+'||id==='bridge-section:-'){
        const keys=Object.keys(BRIDGE_SECTIONS);
        const i=keys.indexOf(bridge.sectionId);
        bridge.setSection(keys[(i+(id.endsWith(':+')?1:-1)+keys.length)%keys.length]);
        const el=$('bridge-section');
        if(el)el.value=bridge.sectionId;
      }else if(id==='bridge-height:+'||id==='bridge-height:-'){
        bridge.adjustPlacementHeight(id.endsWith(':+')?.005:-.005);
      }else if(id==='bridge-load:+'||id==='bridge-load:-'){
        bridge.setLoad(Math.max(0,Math.min(50,bridge.load_kN+(id.endsWith(':+')?.5:-.5))));
      }else if(id==='bridge-edit'){
        if(bridge.addMode)bridge.cancelAdd();
        else bridge.beginAdd();
      }else if(id==='bridge-remove-mode'){
        bridge.removeMode=!bridge.removeMode;
        if(bridge.removeMode)bridge.editMode=false;
        bridge.startNode=null;bridge.addMode=false;bridge.draw();
      }else if(id==='bridge-confirm'){
        const gap=this.manualBridgePoints.length===2?this.manualBridgeGap:null;
        if(gap){
          try{
            const measured=applyBridgeGapPlacement(app,gap,bridge);
            this.bridgeScan=false;this.clearScanOverlay();
            this.bridgeLastGap=null;
            this.notice='Colocada · distancia física '+measured.toFixed(2)+' m · cálculo 1,20 m';
            this.page='bridge';
          }catch(error){this.notice='No se pudo colocar: '+String(error?.message??error);}
        }
      }else if(id==='bridge-manual'){
        this.manualBridge=true;
        this.manualBridgePoints=[];this.manualBridgeGap=null;
        this.clearGapMarkers();this.bridgeLastGap=null;
        this.notice='Señala el primer apoyo con el mando derecho.';
      }else if(id==='bridge-scan'){
        if(app.xrMode!=='ar')this.notice='La detección de mesas requiere Quest RM.';
        else {
          this.roomScan.reset();this.clearScanOverlay();this.bridgeScan=true;this.bridgeScanStable=0;this.bridgeLastGap=null;
          this.bridgeOptionIndex=0;this.manualBridge=true;this.placeMode=false;this.scanError='';this.page='placement';
          this.notice='Señala el primer apoyo con el mando derecho.';
        }
      }else if(id==='bridge-evaluate'){
        const r=bridge.evaluate();
        this.selected=r.status==='stable'?'APTA · Peso '+r.totalMass_kg.toFixed(2)+' kg':
          'NO RESISTE · '+r.reason;
        if(r.status==='stable'){this.bridgeReportKind='members';this.bridgeReportIndex=0;this.page='bridge-report';}
      }else if(id==='bridge-report'&&bridge.result?.status==='stable'){
        this.page='bridge-report';
      }else if(id==='bridge-analysis'&&bridge.result?.status==='stable'){
        bridge.removeMode=false;bridge.cancelAdd();
        app.teachingAnalysis?.selectView('forces');this.page='results';
      }else if(id.startsWith('bridge-table:')&&bridge.result?.status==='stable'){
        const kind=id.slice('bridge-table:'.length);if(['members','reactions','displacements'].includes(kind)){this.bridgeReportKind=kind;this.bridgeReportIndex=0;}
      }else if(['bridge-table-prev','bridge-table-next'].includes(id)&&bridge.result?.status==='stable'){
        this.bridgeReportIndex=bridgeResultPage(bridge.result,this.bridgeReportKind,(this.bridgeReportIndex??0)+(id==='bridge-table-next'?1:-1)).page;
      }else if(id==='bridge-reference'){
        if(bridge.result){
          bridge.setUndeformedView(!bridge.undeformedView);
          this.selected=bridge.undeformedView?'Geometría sin deformar':
            'Deformada calculada';
        }
      }else if(id==='bridge-sample'){
        if(bridge.members.length&&this.bridgeExampleArmed!==true){this.bridgeExampleArmed=true;this.notice='Pulsa EJEMPLO otra vez para sustituir el diseño actual.';}
        else {bridge.sample();this.bridgeExampleArmed=false;this.notice='Ejemplo editable cargado. Modifica sus barras o calcula.';}
      }
      else if(id==='bridge-clear')bridge.reset();
    }
    else if(id==='truss-open'){
      document.getElementById('truss-start')?.click();
      this.page='truss';
      this.selected='Celosía interactiva';
    }
    else if(id.startsWith('truss-')){
      const lesson=app.trussExperience;
      if(!lesson?.active){this.notice='Abre la experiencia de celosías.';}
      else if(id==='truss-node:-'||id==='truss-node:+'){
        lesson.changeNode(id.endsWith(':+')?1:-1);
        this.selected='Nodo '+lesson.selectedNode;
      }else if(id==='truss-fx:-'||id==='truss-fx:+'){
        lesson.adjustSelected('x',id.endsWith(':+')?5:-5);
        this.selected='Carga horizontal actualizada';
      }else if(id==='truss-fz:-'||id==='truss-fz:+'){
        lesson.adjustSelected('z',id.endsWith(':+')?5:-5);
        this.selected='Carga vertical actualizada';
      }else if(id==='truss-area:+'||id==='truss-area:-'){
        try{
          lesson.adjustMemberArea(lesson.selectedBarId,id.endsWith(':+')?250:-250);
          this.selected='Área de '+lesson.selectedBarId+' modificada';
        }catch(error){this.notice=error.message;}
      }else if(id==='truss-amp:+'||id==='truss-amp:-'){
        lesson.setAmplification(clamp(lesson.ampFactor+(id.endsWith(':+')?.25:-.25),0,10));
      }else if(id==='truss-labels'){
        lesson.setAxialLabels(!lesson.showAxialLabels);
      }else if(id==='truss-reset'){lesson.reset();this.selected='Cargas iniciales';}
      else if(id==='truss-clear'){lesson.clearLoads();this.selected='Sin cargas';}
      else if(id==='truss-mode'){
        const modes=['axial','stress','strain','displacement'];
        const next=modes[(modes.indexOf(lesson.mode)+1)%modes.length];
        lesson.setMode(next);
      }
    }
    else if(id==='demo-bernabeu'){
      this.notice='Cargando la cubierta del Bernabéu…';this.dirty=true;
      app.openSapExample?.('bernabeu').then(ok=>{
        this.selected='—';
        this.notice=ok?'Cubierta del Bernabéu cargada (SAP2000).':'No se pudo cargar el ejemplo.';
        this.dirty=true;
      });
    }
    else if(id==='demo-frame'||id==='demo-roof'){
      const button=$((id==='demo-roof')?'roof-demo-btn':'demo-btn');
      button?.click();
      this.selected='—';
      this.notice='Modelo docente y resultados matriciales cargados.';
      this.dirty=true;
    }
    else if(id==='menu-move'){
      this.resetPanel();
      this.notice='Gatillo izquierdo: mover menú. Mantenlo pulsado y usa joystick arriba/abajo para escalar.';
    }
    else if(id==='reset-model'){
      app.worldRoot.position.copy(app.xrMode==='vr'?this.vrPosition:this.basePosition);
      app.worldRoot.quaternion.copy(this.baseQuat);
      this.contact.visible=false;this.hasPlacedSurface=false;app.arAnchorPoint=null;
    }
    else if(id==='display-mode'){
      const input=$('display-mode');
      if(input&&!input.disabled){
        const modes=['bim','resistant','analytical'];
        input.value=modes[(modes.indexOf(input.value)+1)%modes.length];
        input.dispatchEvent(new Event('change'));
      }
    }
    else if(id==='sap-only'){
      const desired=!app.showSAPOnly;
      this.syncControl('show-sap-only',desired);
      this.notice=app.showSAPOnly===desired?
        (desired?'Solo estructura visible.':'Modelo BIM visible.') :
        'Carga un modelo con sus resultados antes de activar esta vista.';
    }
    else if(id==='palette:results'){
      if(app.sapVisuals?.view==='reactions'){
        this.notice='Las reacciones se distinguen por eje XYZ.';
      }else{
        const select=$('result-palette');
        if(select){
          select.value=nextPalette(FORCE_PALETTES,select.value);
          select.dispatchEvent(new Event('change'));
        }
      }
    }
    else if(id==='ifc-opacity-scope'){
      const next=app.ifcOpacityScope==='envelope'?'all':'envelope';
      const select=$('ifc-opacity-scope');
      if(select){select.value=next;select.dispatchEvent(new Event('change'));}
    }
    else if(id==='ifc-opacity-step'){
      const next=nextXRIFCOpacity(app.ifcOpacity);
      const slider=$('ifc-transparency');
      if(slider){
        slider.value=String(Math.round((1-next)*100));
        slider.dispatchEvent(new Event('input'));
      }
    }
    else if(id==='benchmark'){
      if(!PERFORMANCE_DIAGNOSTICS)return;
      if(app.benchmark?.active){
        app.benchmark.cancel();
        this.notice='Benchmark cancelado. Se ha restaurado la maqueta.';
      }else{
        this.notice=app.benchmark?.start()?
          'Benchmark iniciado. Mantén la cabeza y los mandos quietos.':
          'Carga un modelo para iniciar la prueba.';
      }
      this.dirty=true;
    }
    else if(id==='xr-bim-batch'){
      app.xrStaticBatchEnabled=!app.xrStaticBatchEnabled;
      if(app.xrStaticBatchEnabled)app.xrStaticBatch?.refresh();
      else app.xrStaticBatch?.clear();
      this.notice='Agrupación BIM '+(app.xrStaticBatchEnabled?'activada':'desactivada')+'. Compara FPS y draw calls.';
    }
    else if(id==='xr-test'){
      if(!PERFORMANCE_DIAGNOSTICS)return;
      app.xrTestMode=nextXRTestMode(app.xrTestMode);
      this.notice='Diagnóstico XR: '+app.xrTestMode+'. Espera 5 s para medir.';
    }
    else if(id==='terrain'){
      this.syncControl('hide-ground',!app.hideGround);
      this.notice=app.hideGround?'Terreno oculto; forjados visibles.':'Terreno visible.';
    }
    else if(id==='bar-thickness'){
      const input=$('bar-thickness');
      if(input&&!input.disabled){
        const current=Number(input.value)||1;
        input.value=String(current>=3?.25:current+.25);
        input.dispatchEvent(new Event('input'));
        this.notice='Grosor gráfico de barras: ×'+(app.barThickness??1).toFixed(2);
      }
    }
    else if(id==='size:+'||id==='size:-'){
      app.targetMeters=app.trussExperience?.active&&app.trussExperience.energeticsVisual?
        energySize(Math.round((app.targetMeters+(id==='size:+'?.025:-.025))*1000)/1000,app.trussExperience.model):
        snapModelSize(app.targetMeters,id==='size:+'?.2:-.2);
      app.updateScale();

    }
    else if(id==='case:+'||id==='case:-'){
      const cases=loadChoices(app.results,app.sapVisuals?.view);
      if(cases.length>1){
        const i=cases.findIndex(c=>c.value===(app.loadSelection??app.caseName));
        const next=cases[rotateIndex(Math.max(0,i),id==='case:+'?1:-1,cases.length)].value;
        $('case-select').value=next;$('case-select').dispatchEvent(new Event('change'));
      }
    }
    else if(id==='view:next'){
      const teaching=Boolean(app.teachingAnalysis?.active);
      const choices=[...($('analysis-view')?.options??[])].filter(o=>!o.disabled).map(o=>o.value);
      if(!choices.length)return;
      const active=teaching?$('analysis-view').value:
        (app.sapVisuals?.view||'deformation');
      const next=choices[(choices.indexOf(active)+1)%choices.length];
      const el=$('analysis-view');if(el){el.value=next;el.dispatchEvent(new Event('change'));}
    }
    else if(id==='detail:+'||id==='detail:-'){
      const step=id==='detail:+'?1:-1;
      const teaching=Boolean(app.teachingAnalysis?.active);
      const kind=teaching?$('analysis-view').value:(app.sapVisuals?.view||'deformation');
      if(kind==='forces'){
        const options=teaching?[...$('force-component').options]
          .filter(o=>!o.disabled).map(o=>o.value):['P','V2','V3','T','M2','M3'];
        const i=options.indexOf(teaching?app.teachingForceRenderer?.component:
          app.sapVisuals.component);
        const selected=options[rotateIndex(Math.max(0,i),step,options.length)];
        $('force-component').value=selected;$('force-component').dispatchEvent(new Event('change'));
      }else if(kind==='modes'||kind==='buckling'){
        const n=app.sapVisuals.activeModes().length;
        if(n){
          const selected=rotateIndex(app.sapVisuals.modeIndex,step,n);
          $('mode-select').value=String(selected);$('mode-select').dispatchEvent(new Event('change'));
        }
      }
    }
    else if(id==='reaction-values'){
      $('toggle-reaction-values')?.click();
    }
    else if(id==='result-inspection'){
      $('toggle-result-inspection')?.click();
      this.notice=app.showResultInspection?'Consulta de resultados activada.':'Consulta de resultados desactivada.';
    }
    else if(id==='force-clear-label'){
      app.sapVisuals?.clearPinnedSection?.();app.teachingForceRenderer?.clearPinnedSection?.();
      this.selected='—';this.notice='Etiqueta borrada.';
    }
    else if(id==='force-values'){
      $('toggle-force-values')?.click();
      this.notice=app.sapVisuals?.showCharacteristics?
        'Valores característicos activados.':
        'Valores característicos ocultos.';
    }
    else if(id==='shape-amp:+'||id==='shape-amp:-'){
      // Same slider as the desktop panel; 0.1 m steps stay on its 0.02 m grid.
      const input=$('modal-amplitude');
      if(input){
        const next=clamp(Number(input.value)+(id==='shape-amp:+'?.1:-.1),Number(input.min)||0,Number(input.max)||1);
        input.value=String(Math.round(next*100)/100);
        input.dispatchEvent(new Event('input'));
      }
    }
    else if(id==='amp:+'||id==='amp:-'){
      const teaching=Boolean(app.teachingAnalysis?.active);
      const activeExperience=app.bridgeCompetition?.active?
        app.bridgeCompetition:app.trussExperience;
      const current=teaching?Math.round((activeExperience?.ampFactor??1)*15):app.amp;
      const delta=teaching?3:Math.max(this.app.ampStep??1,
        (this.app.ampMax??150)/80);
      this.setAmplification(current+(id==='amp:+'?delta:-delta));
    }
    else if(['loads','deformed','original','frames','supports','axes'].includes(id)){
      const dict={loads:['showLoads','show-loads'],deformed:['showDeformed','show-displaced'],
        original:['showOriginal','show-original'],frames:['showFrames','show-frames'],supports:['showSupports','show-supports'],axes:['showAxes','show-axes']};
      const [prop,domId]=dict[id];
      if(id==='loads'&&!shouldRenderLoadArrows({showLoads:true,
        showSAPOnly:app.showSAPOnly,showStructureOnly:app.showStructureOnly})){
        this.notice='Activa Solo estructura para mostrar las cargas.';
        this.dirty=true;return;
      }
      this.syncControl(domId,!app[prop]);
    }
    else if(id==='place'){
      if(!this.hitAvailable){this.app.onXRMessage?.('WebXR hit-test no disponible.');return;}
      this.placeMode=!this.placeMode;
      this.latestHit=null;this.hitObservation=null;this.hitByInput.clear();this.reticle.visible=false;
    }
    this.app.updatePracticeReportButton?.();
    this.dirty=true;
  }
  updateHitTesting(frame){
    if(!frame||(!this.placeMode&&!this.bridgeScan)||!this.hitAvailable||!this.session)return;
    const ref=this.app.renderer.xr.getReferenceSpace();
    if(!ref)return;
    for(const input of this.session.inputSources){
      if(!input.targetRaySpace||this.hitSources.has(input))continue;
      this.hitSources.set(input,{pending:true});
      this.session.requestHitTestSource({space:input.targetRaySpace}).then(source=>{
        if(this.session&&this.hitSources.has(input))this.hitSources.set(input,{source});
        else source.cancel();
      }).catch(()=>this.hitSources.set(input,{error:true}));
    }
    this.hitByInput.clear();
    let chosen=null;
    for(const input of this.session.inputSources){
      const src=this.hitSources.get(input)?.source;if(!src)continue;
      try{
        for(const hit of frame.getHitTestResults(src)){
          const pose=hit.getPose(ref);if(!pose)continue;
          const m=pose.transform.matrix;
          const normal=[m[4],m[5],m[6]];
          if(!isValidHorizontalHit(normal))continue;
          const point=new THREE.Vector3(m[12],m[13],m[14]);
          const item={point,normal,table:matchingTablePlane(frame,ref,point)};
          this.hitByInput.set(input,item);chosen??=item;break;
        }
      }catch{/* Spatial sensing is best-effort. */}
    }
    if(this.page==='ptv'&&this.placeMode){
      const right=[...this.session.inputSources].find(i=>i.handedness==='right');
      chosen=right?this.hitByInput.get(right):null;
    }
    if(chosen){
      const previous=this.hitObservation;
      const close=previous&&previous.point.distanceTo(chosen.point)<.07;
      this.hitObservation={point:chosen.point.clone(),count:close?previous.count+1:1};
    }else this.hitObservation=null;
    const stable=Boolean(chosen&&this.hitObservation?.count>=3);
    this.latestHit=stable?chosen:null;
    if(!stable&&!this.bridgeScan)this.hitByInput.clear();
    this.reticle.visible=stable&&this.placeMode&&!this.bridgeScan;
    if(stable)this.reticle.position.copy(chosen.point).add(new THREE.Vector3(0,.012,0));
  }
  clearScanOverlay(){
    this.clearGapMarkers();this.manualCursor.visible=false;
    this.manualBridgePoints=[];this.manualBridgeGap=null;
    for(const obj of this.scanOverlay.children.slice()){
      this.scanOverlay.remove(obj);
      obj.geometry?.dispose();
      obj.material?.dispose();
    }
    this.scanPlaneMeshes.clear();
    this.scanOverlay.visible=false;
    this.scanOverlayTick=0;
    this.rawPlaneCount=0;
    this.scanFrameCount=0;
    this.lastRawPlaneCount=0;
    this.planeDiagnostics={polygon:0,pose:0,horizontal:0};
  }
  clearGapMarkers(){
    for(const mesh of this.scanGapMarkers.children.slice()){
      this.scanGapMarkers.remove(mesh);
      mesh.geometry.dispose();mesh.material.dispose();
    }
  }
  paintGapMarkers(options){
    this.clearGapMarkers();
    options.forEach((gap,i)=>{
      const mesh=new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(.03,gap.span_m),.014,.30),
        new THREE.MeshBasicMaterial({
          color:i===this.bridgeOptionIndex?0x35ff9e:0x35aaff,
          transparent:true,opacity:i===this.bridgeOptionIndex?.62:.34,
          depthTest:false,depthWrite:false
        }));
      mesh.position.copy(gap.start).add(gap.end).multiplyScalar(.5);
      mesh.position.y+=.025;
      mesh.rotation.y=-Math.atan2(gap.direction.z,gap.direction.x);
      mesh.userData.gapIndex=i;
      mesh.renderOrder=18010;
      this.scanGapMarkers.add(mesh);
    });
  }
  manualBridgeRayPoint(controller){
    const ray=this._ray(controller);
    // Detected planes are drawn as local polygon meshes with world transforms.
    this.scanOverlay.updateMatrixWorld(true);
    const hits=ray.intersectObjects([...this.scanPlaneMeshes.values()],false);
    const hit=hits.find(h=>h.object.userData.scanHorizontal);
    if(hit){
      const normal=new THREE.Vector3(0,1,0).transformDirection(hit.object.matrixWorld).normalize();
      return {point:hit.point.clone(),normal,source:'plane-detection'};
    }
    const sample=this.hitByInput.get(controller.userData.xrInput);
    return sample?{point:sample.point.clone(),normal:new THREE.Vector3(...sample.normal),source:'hit-test'}:null;
  }
  manualBridgePick(controller){
    if(this.manualBridgeGap&&this.manualBridgePoints.length===2){
      try{
        const span=applyBridgeGapPlacement(this.app,this.manualBridgeGap,this.app.bridgeCompetition);
        this.bridgeScan=false;this.clearScanOverlay();this.manualBridge=false;
        this.page='bridge';this.notice='Colocada · distancia física '+span.toFixed(2)+' m · cálculo 1,20 m';
      }catch(e){this.notice=String(e.message??e);}
      this.dirty=true;return;
    }
    const target=this.manualBridgeRayPoint(controller);
    if(!target){
      this.notice='Apunta a una superficie horizontal con el mando derecho. Espera al cursor.';
      this.dirty=true;return;
    }
    const point=target.point;
    if(this.manualBridgePoints.length===0){
      this.manualBridgePoints=[point];
      this.notice='Primer punto fijado. Apunta al segundo apoyo.';
    }else{
      const first=this.manualBridgePoints[0];
      const span=Math.hypot(point.x-first.x,point.z-first.z);
      if(span<.3||span>3||Math.abs(point.y-first.y)>.22){
        this.notice='Elige otro segundo punto: vano 0,30–3 m y altura similar.';
      }else{
        this.manualBridgePoints.push(point);
        this.manualBridgeGap=bridgeGapFromHitPoints(first,point,{maxGap:3,heightTolerance:.22});
        this.paintGapMarkers([this.manualBridgeGap]);
        this.notice='Vista previa '+span.toFixed(2)+' m. Gatillo para confirmar.';
      }
    }
    this.dirty=true;
  }
  facePanelToUser(){
    // Use headset yaw, not a look-at vector that can flip by 180 degrees
    // when the panel crosses the headset during a controller drag.
    const camera=this.app.renderer.xr.getCamera();
    const q=new THREE.Quaternion();
    camera.getWorldQuaternion(q);
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(q);
    forward.y=0;
    if(forward.lengthSq()>.0001){
      forward.normalize();
      this.panel.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),forward);
    }
  }
  paintScanPlanes(frame,ref){
    if(!this.bridgeScan||!this.app.bridgeCompetition?.active||
       this.page!=='placement'||!frame?.detectedPlanes||!ref)return;
    if(++this.scanOverlayTick%6!==0)return;
    const diagnostics={...this.planeDiagnostics};
    for(const plane of frame.detectedPlanes){
      if(!plane.polygon||plane.polygon.length<3||!plane.planeSpace)continue;
      let pose;
      try{pose=frame.getPose(plane.planeSpace,ref);}catch{continue;}
      if(!pose?.transform?.matrix)continue;
      const transform=new THREE.Matrix4().fromArray(pose.transform.matrix);
      const normal=new THREE.Vector3(0,1,0).transformDirection(transform);
      const horizontal=Math.abs(normal.y)>.88;
      let mesh=this.scanPlaneMeshes.get(plane);
      if(!mesh){
        const vertices=Array.from(plane.polygon,p=>new THREE.Vector3(p.x,p.y,p.z));
        const indices=[];
        for(let i=1;i<vertices.length-1;i++)indices.push(0,i,i+1);
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(
          vertices.flatMap(v=>v.toArray()),3));
        geometry.setIndex(indices);
        const material=new THREE.MeshBasicMaterial({
          color:horizontal?0x46eac4:0x6ca6e8,
          transparent:true,opacity:.22,wireframe:false,
          side:THREE.DoubleSide,depthTest:false,depthWrite:false
        });
        mesh=new THREE.Mesh(geometry,material);
        mesh.matrixAutoUpdate=false;
        mesh.renderOrder=18000;
        this.scanOverlay.add(mesh);
        this.scanPlaneMeshes.set(plane,mesh);
      }
      mesh.userData.scanHorizontal=horizontal;
      mesh.material.color.setHex(horizontal?0x46eac4:0x6ca6e8);
      mesh.matrix.copy(transform);
      mesh.matrixWorldNeedsUpdate=true;
    }
    diagnostics.polygon=this.scanPlaneMeshes.size;
    diagnostics.pose=this.scanPlaneMeshes.size;
    diagnostics.horizontal=[...this.scanPlaneMeshes.values()]
      .filter(mesh=>mesh.material.color.getHex()===0x46eac4).length;
    this.planeDiagnostics=diagnostics;
    this.scanOverlay.visible=true;
    this.dirty=true;
  }
  updateBridgeScan(frame){
    // The scan page itself is authoritative. Do not gate XR updates on
    // selected text, DOM click side effects, or bridge active state.
    const onBridgeScanPage=this.page==='placement'&&this.app.xrMode==='ar'&&
      this.app.bridgeCompetition?.active;
    if(this.app.xrMode!=='ar'||!frame||!onBridgeScanPage){
      if(this.bridgeScan||this.scanOverlay.visible||this.scanGapMarkers.children.length){
        this.bridgeScan=false;this.bridgeLastGap=null;this.clearScanOverlay();
      }
      return;
    }
    if(onBridgeScanPage&&!this.bridgeScan)this.bridgeScan=true;
    const ref=this.app.renderer.xr.getReferenceSpace();
    this.scanFrameCount++;
    this.planeApiAvailable=frame.detectedPlanes!=null;
    this.lastRawPlaneCount=frame.detectedPlanes?.size??0;
    this.rawPlaneCount=Math.max(this.rawPlaneCount,this.lastRawPlaneCount);
    if(this.scanFrameCount%10===0)this.dirty=true;
    this.paintScanPlanes(frame,ref);
    // Surface polygons are used only for the student's manual ray intersection.
    this.manualBridge=true;
  }
  update(time,frame){
    if(!this.session)return;
    if(!this.app.bridgeCompetition?.active||this.page!=='placement'){
      if(this.bridgeScan||this.scanOverlay.visible||this.scanGapMarkers.children.length){
        this.bridgeScan=false;this.bridgeLastGap=null;this.clearScanOverlay();
      }
    }
    this.xrFrameCount++;
    if(this.page==='ptv'&&this.ptvIntro&&this.ptvQuiz.part===2&&this.largePractice){
      if(this.contextStart==null)this.contextStart=time;
      const elapsed=Math.max(0,time-this.contextStart);
      if(!this.contextManual)this.contextStep=Math.min(3,Math.floor(elapsed/4200));
      this.contextPhase=.7+.3*Math.sin(elapsed*.005)**2;
    }
    if(this.xrFrameCount%10===0)this.dirty=true;
    this.locatePanel();
    this.updateHitTesting(frame);
    try{this.updateBridgeScan(frame);}
    catch(error){
      this.bridgeScan=false;
      this.notice='Error de escaneo: '+String(error?.message??error).slice(0,110);
      this.scanError=this.notice;
      this.dirty=true;
    }
    // Update the bridge's collision plane from actual detected floor
    // surfaces on every Quest AR frame, not only during initial table scan.
    if(this.app.xrMode==='ar'&&this.app.bridgeCompetition?.active&&frame){
      const ref=this.app.renderer.xr.getReferenceSpace();
      this.app.bridgeCompetition.observeFloor(frame,ref);
    }
    const dt=Math.min(.05,Math.max(0,(time-(this.lastFrameTime||time))/1000));
    this.lastFrameTime=time;
    if(this.drag){
      const d=this.drag;
      if(d.kind==='amp-slider'){
        const hit=this._menuHit(d.controller);
        if(hit?.intersection)this.setAmplificationFromX(hit.intersection.uv.x*W);
      }else if(d.kind==='menu'){
        const head=new THREE.Vector3();
        this.app.renderer.xr.getCamera().getWorldPosition(head);
        updatePanelGrab(this.panel,d.source,head,d.panelGrab);
        const axes=d.controller.userData.xrInput?.gamepad?.axes;
        if(axes?.length>=2){
          const y=axes.length>3?axes[3]:axes[1];
          this.panel.scale.setScalar(panelScaleAfterStick(this.panel.scale.x,y,dt));
        }
        this.panel.updateMatrixWorld(true);
      }else{
        d.source.updateMatrixWorld();
        const p=new THREE.Vector3(),q=new THREE.Quaternion();
        d.source.getWorldPosition(p);d.source.getWorldQuaternion(q);
        if(d.kind==='rotate'){
          const relative=q.clone().multiply(d.startQ.clone().invert());
          d.object.quaternion.copy(relative.multiply(d.startObjectQ));
        } else {
          const target=d.startObjectPos.clone().add(p.sub(d.startPos));
          // Direct 1:1 controller tracking: no cumulative lerp lag.
          d.object.position.copy(target);
          if(d.kind==='move'&&this.app.bridgeCompetition?.active){
            const rotation=q.clone().multiply(d.startQ.clone().invert());
            d.object.quaternion.copy(rotation.multiply(d.startObjectQ));
          }
          // Preserve the menu orientation while dragging. Following head yaw
          // each frame made the panel wobble against the controller movement.
          if(d.kind==='move'&&this.contact.visible)this.contact.visible=false;
        }
      }
    }
    let hovered=null;
    let forceHovered=false;
    let energyNodeHovered=false;
    if(!this.guidedNodeInspectionActive())this.energyNodeProbe?.clear();
    const pollForceHover=time-(this.lastForceHoverPoll||0)>=350;
    if(pollForceHover)this.lastForceHoverPoll=time;
    if(this.bridgeScan&&this.page==='placement'&&this.manualBridge){
      const right=this.controllers.find(c=>c.controller.userData.xrInput?.handedness==='right');
      const target=right&&!this._menuHit(right.controller)?this.manualBridgeRayPoint(right.controller):null;
      const point=target?.point;
      this.manualCursor.visible=!!point&&!this.manualBridgeGap;
      if(point){
        this.manualCursor.position.copy(point).addScaledVector(target.normal,.008);
        this.manualCursor.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),target.normal);
      }
      if(this.manualBridgePoints.length===1&&point&&!this.manualBridgeGap){
        const first=this.manualBridgePoints[0],span=Math.hypot(point.x-first.x,point.z-first.z);
        if(span>=.3&&span<=3&&Math.abs(point.y-first.y)<=.22){
          const start=first.clone(),end=point.clone();start.y=end.y=(first.y+point.y)/2;
          this.paintGapMarkers([{start,end,span_m:span,direction:end.clone().sub(start).normalize()}]);
        }
      }
    }
    for(const {controller,rayLine,rayTip} of this.controllers){
      if(!controller.userData.xrInput){rayTip.visible=false;continue;}
      const hit=this._menuHit(controller);
      hovered??=hit?.item?.id??null;
      if(!hit&&!this.drag&&!this.placeMode&&!forceHovered){
        if(this.app.teachingAnalysis?.active&&!this.app.bridgeCompetition?.addMode){
          const ray=this._ray(controller);
          const section=this.app.showResultInspection?this.app.teachingAnalysis.inspectForceXR(ray):null;
          const reaction=section?null:this.app.teachingAnalysis.inspectReactionXR(ray);
          if(section||reaction){
            forceHovered=true;
            const label=section?
              'Barra '+section.frameId+' · '+section.component+
                ' '+section.value.toFixed(2)+' '+section.unit:
              'Reacción '+reaction.node;
            if(this.selected!==label){this.selected=label;this.dirty=true;}
          }
        }
        if(!forceHovered&&this.app.bridgeCompetition?.active){
          this.app.bridgeCompetition.updatePreviewRay(this._ray(controller));
          const picked=this.app.bridgeCompetition.pick(this._ray(controller));
          if(picked){
            forceHovered=true;
            const label=(picked.kind==='node'?'Nodo ':'Barra ')+picked.id;
            if(this.selected!==label){this.selected=label;this.dirty=true;}
          }
        }else if(!forceHovered&&this.guidedNodeInspectionActive()){
          if(controller.userData.xrInput?.handedness==='right'){
            const data=this.getEnergyNodeProbe().inspectXRRay(this._ray(controller));
            energyNodeHovered=Boolean(data);forceHovered=energyNodeHovered;
          }
        }else if(!forceHovered&&this.app.trussExperience?.active){
          const selected=this.app.trussExperience.pick(this._ray(controller));
          if(selected){
            forceHovered=true;
            const label=(selected.kind==='node'?'Nodo ':'Barra ')+selected.id;
            if(this.selected!==label){this.selected=label;this.dirty=true;}
          }
        }else if(this.app.showResultInspection&&this.app.sapVisuals?.view==='forces'){
          // Only the right controller drives the force readout. The other
          // controller must not clear the tooltip on a missed intersection.
          if(pollForceHover&&controller.userData.xrInput?.handedness==='right'){
            const selected=this.app.sapVisuals.inspectXRRay(this._ray(controller));
            if(selected)forceHovered=true;
          }
        }else if(this.app.showResultInspection&&this.app.sapVisuals?.view==='deformation'){
          const selected=this.app.nodeProbe?.inspectXRRay(this._ray(controller));
          if(selected)forceHovered=true;
        }else if(this.app.sapVisuals?.view==='reactions'){
          const selected=this.app.reactionVisuals?.inspectXRRay(this._ray(controller));
          if(selected)forceHovered=true;
        }
      }
      rayLine.scale.z=hit?.intersection?.distance||2.8;
      rayTip.visible=Boolean(hit?.intersection);
      rayTip.position.z=-rayLine.scale.z;
      const source=controller.userData.xrInput;
      const resetPressed=!!source.gamepad?.buttons?.[4]?.pressed;
      if(resetPressed&&!this.buttonLatches.get(source)&&source.handedness==='left')this.resetPanel();
      this.buttonLatches.set(source,resetPressed);
      const yaw=vrModelYawDelta(source,this.app.xrMode,dt,{dragging:Boolean(this.drag),competition:Boolean(this.app.bridgeCompetition?.active)});
      if(yaw){
        const root=this.app.worldRoot,lesson=this.app.trussExperience;
        const pivot=new THREE.Vector3();
        if(lesson?.active&&lesson.model?.nodes?.length){
          // Rotate about the centre of the structure, not the first support.
          const xs=lesson.model.nodes.map(n=>n.x),zs=lesson.model.nodes.map(n=>n.z);
          pivot.set((Math.min(...xs)+Math.max(...xs))/2,0,(Math.min(...zs)+Math.max(...zs))/2);
          lesson.root.localToWorld(pivot);root.worldToLocal(pivot);
        }
        const offset=pivot.clone().multiply(root.scale).applyQuaternion(root.quaternion);
        const turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
        root.quaternion.premultiply(turn);
        root.position.add(offset).sub(offset.clone().applyQuaternion(turn));
        this.dirty=true;
      }
      const axes=source.gamepad?.axes;
      if(!axes||axes.length<2||this.drag)continue;
      const x=axes.length>3?axes[2]:axes[0],y=axes.length>3?axes[3]:axes[1];
      if(source.handedness==='left'){
        if(this.app.trussExperience?.active && this.app.xrMode==='vr'){
          // Locomotion is camera-relative and horizontal: move the scene
          // opposite to the desired walking direction, without rotating it.
          const camera=this.app.renderer.xr.getCamera();
          const heading=new THREE.Vector3();
          camera.getWorldDirection(heading);
          heading.y=0;
          if(heading.lengthSq()<1e-8)heading.set(0,0,-1);
          heading.normalize();
          const right=new THREE.Vector3().crossVectors(heading,new THREE.Vector3(0,1,0)).normalize();
          const deadzone=.16,speed=1.8;
          const strafe=Math.abs(x)>deadzone?x:0;
          const forward=Math.abs(y)>deadzone?-y:0;
          if(strafe||forward){
            const delta=right.multiplyScalar(strafe).addScaledVector(heading,forward);
            if(delta.lengthSq()>1)delta.normalize();
            // Convert the world-space motion into the parent frame.
            delta.multiplyScalar(-speed*dt);
            const parent=this.app.worldRoot.parent;
            if(parent)delta.applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()).invert());
            this.app.worldRoot.position.add(delta);
          }
        }else if(!this.app.bridgeCompetition?.active){
          const q=new THREE.Quaternion();
          if(Math.abs(x)>.16){
            q.setFromAxisAngle(new THREE.Vector3(0,1,0),-x*dt*1.6);
            this.app.worldRoot.quaternion.premultiply(q);
          }
          // Keep pitch/roll unchanged: only yaw about the world vertical.
          // Do not alter position.y, so the model stays on its support plane.
        }
      }else if(source.handedness==='right'&&!this.app.bridgeCompetition?.active&&Math.abs(y)>.16){
        // Continuous scaling: rounding on every frame would swallow small
        // joystick increments, so quantize the label, not the actual size.
        const newSize=this.app.trussExperience?.active&&this.app.trussExperience.energeticsVisual?
          energyStickSize(this.app.targetMeters,y,dt,this.app.trussExperience.model):clamp(this.app.targetMeters-y*dt*1.3,0.12,5);
        if(Math.abs(newSize-this.app.targetMeters)>1e-6){
          this.app.targetMeters=newSize;this.app.updateScale();this.dirty=true;

        }
      }
    }
    if(!energyNodeHovered)this.energyNodeProbe?.hideXRHover();
    // Force readouts stay visible between polls and on ray misses. Update
    // their position independently of hover so a pinned label follows the model.
    if(this.app.showResultInspection){
      this.app.sapVisuals?.updateXRReadoutPosition?.();
      this.app.teachingForceRenderer?.updateXRReadoutPosition?.();
    }
    if(!forceHovered){this.app.sapVisuals?.endXRHover?.();this.app.teachingForceRenderer?.endXRHover?.();this.app.teachingReactionRenderer?.hideXRHover();this.app.reactionVisuals?.hideXRHover();this.app.nodeProbe?.hideXRHover();}
    // Keyboard selection stays highlighted when emulator controllers do not
    // aim at the panel. Controller hits take priority when they are present.
    hovered??=this.keyboardHover;
    if(hovered!==this.hoverId){this.hoverId=hovered;this.dirty=true;}
    if(this.dirty)this.repaint();
  }
}
function $(id){return document.getElementById(id);}
