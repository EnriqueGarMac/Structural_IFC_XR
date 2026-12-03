import * as THREE from 'three';
import {ENERGETICS_SMALL,ENERGETICS_LARGE} from './energetics-practice.mjs';
import {FOOTBRIDGE} from './footbridge-energetics.mjs';
import {trussGeometry} from './truss-experience.js';

const MODELS=new Map([ENERGETICS_SMALL,ENERGETICS_LARGE,FOOTBRIDGE].map(m=>[m.id,m]));
const VIEWS=new Set(['forces','reactions','deformation','stress','strain','displacement']);
const MODES=new Set(['axial','stress','strain','displacement']);
const BOOL_VIS=['originalLoads','guided','guidedAxes','guidedDiagram','guidedDeformed','guidedLoadLabels','loads','bars','nodes','supports','labels','reference'];
const finite=(n,limit=1e7)=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=limit;
const vec=(a,n,limit)=>Array.isArray(a)&&a.length===n&&a.every(v=>finite(v,limit));
const codePattern=/^SV-[A-F0-9]{16}$/;
const $=id=>document.getElementById(id);
export const SPECTATOR_INTERVAL_MS=1000/15;

export function makeRoomCode(bytes){
  if(bytes.length!==8)throw Error('Se requieren 8 bytes aleatorios.');
  return 'SV-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function normalizeRoomCode(value){
  const code=String(value??'').trim().toUpperCase();
  return codePattern.test(code)?code:null;
}
export function cleanSceneState(raw){
  const model=MODELS.get(raw?.model);
  if(!model||!Array.isArray(raw.loads)||raw.loads.length>model.nodes.length||
      !MODES.has(raw.mode)||!finite(raw.amp,100)||raw.amp<0)return null;
  const nodes=new Set(model.nodes.map(n=>n.id)),bars=new Set(model.bars.map(b=>b.id));
  const seen=new Set(),loads=[];
  for(const l of raw.loads){
    if(!nodes.has(l?.nodeId)||seen.has(l.nodeId)||!finite(l.fx_kN)||!finite(l.fz_kN))return null;
    seen.add(l.nodeId);loads.push({nodeId:l.nodeId,fx_kN:l.fx_kN,fz_kN:l.fz_kN});
  }
  const ev={};
  for(const k of BOOL_VIS)if(typeof raw.visual?.[k]==='boolean')ev[k]=raw.visual[k];
  if(finite(raw.visual?.thickness,10)&&raw.visual.thickness>0)ev.thickness=raw.visual.thickness;
  if(nodes.has(raw.visual?.guidedSelectedNode))ev.guidedSelectedNode=raw.visual.guidedSelectedNode;
  const p=raw.visual?.guidedParameter;
  if(p&&nodes.has(p.nodeId)&&['x','z'].includes(p.axis)&&[-1,1].includes(p.sign)&&finite(p.original))
    ev.guidedParameter={nodeId:p.nodeId,axis:p.axis,sign:p.sign,original:p.original};
  return {model:model.id,loads,visual:ev,mode:raw.mode,amp:raw.amp,
    preview:raw.preview!==false,axialLabels:raw.axialLabels===true,
    palette:['classic','contrast','nature','violet'].includes(raw.palette)?raw.palette:'classic',
    node:nodes.has(raw.node)?raw.node:null,bar:bars.has(raw.bar)?raw.bar:null,
    view:VIEWS.has(raw.view)?raw.view:null,reactionValues:raw.reactionValues===true};
}
export function cleanPose(raw){
  if(!vec(raw?.p,3,1e5)||!vec(raw.q,4,1.001)||!finite(raw.fov,150)||raw.fov<10)return null;
  const length=Math.hypot(...raw.q);
  if(length<.99||length>1.01)return null;
  return {p:raw.p.slice(),q:raw.q.map(x=>x/length),fov:raw.fov};
}
export function captureScene(app){
  const t=app.trussExperience;
  if(!t?.active||!t.energeticsVisual||!MODELS.has(t.model.id))return null;
  // Explicit whitelist: no group names, email, calculator input, report or answers.
  return cleanSceneState({model:t.model.id,loads:t.loads,visual:t.energeticsVisual,mode:t.mode,
    amp:t.ampFactor,preview:t.previewOnly,axialLabels:t.showAxialLabels,palette:t.palette,
    node:t.selectedNode,bar:t.selectedBarId,
    view:app.teachingAnalysis?.active?$('analysis-view')?.value:null,
    reactionValues:app.teachingReactionRenderer?.showValues});
}
const pos=new THREE.Vector3(),eyePos=new THREE.Vector3(),orientation=new THREE.Quaternion(),rootQ=new THREE.Quaternion(),eyeScale=new THREE.Vector3();
export function capturePose(app){
  const camera=app.isXR?app.renderer.xr.getCamera():app.camera;
  const eyes=app.isXR?camera.cameras:null;
  if(app.isXR&&!eyes?.length)return null;
  if(eyes?.length){
    pos.set(0,0,0);
    // WebXR writes eye matrixWorld using the base camera's parent. Calling
    // getWorldPosition() on these unparented eyes could overwrite that matrix.
    for(const eye of eyes)pos.add(eyePos.setFromMatrixPosition(eye.matrixWorld));
    pos.multiplyScalar(1/eyes.length);
    eyes[0].matrixWorld.decompose(eyePos,orientation,eyeScale);
  }else{
    camera.getWorldPosition(pos);camera.getWorldQuaternion(orientation);
  }
  // Coordinates are relative to the analytical model, not to the room.
  // This also compensates for different model scales between Quest and phones.
  app.contentRoot.updateWorldMatrix(true,false);
  app.contentRoot.worldToLocal(pos);
  app.contentRoot.getWorldQuaternion(rootQ);
  orientation.premultiply(rootQ.invert()).normalize();
  const projection=(eyes?.[0]??camera).projectionMatrix.elements[5];
  const fov=THREE.MathUtils.radToDeg(2*Math.atan(1/Math.abs(projection)));
  return cleanPose({p:pos.toArray(),q:orientation.toArray(),fov:Math.max(20,Math.min(115,fov))});
}
function applyScene(app,s,previous){
  const lesson=app.trussExperience;
  if(!lesson.active||lesson.model.id!==s.model||previous?.model!==s.model){
    app.startTrussLesson();
    const model=MODELS.get(s.model);
    app.showOriginal=false;app.showDeformed=false;app.showFrames=false;
    app.showLoads=false;app.showSupports=false;app.showAxes=false;app.showSAPOnly=false;
    app.setResults(null);app.setModel(trussGeometry(model));
    lesson.previewOnly=true;
    lesson.setModel(model,{loads:s.loads,energeticsVisual:s.visual});
    app.targetMeters=1;app.updateScale();app.updateVisualization();
    app.originalGroup.visible=false;app.recenterCamera();
  }
  lesson.energeticsVisual={...s.visual};
  lesson.previewOnly=s.preview;lesson.ampFactor=s.amp;
  lesson.mode=s.mode;lesson.palette=s.palette;lesson.showAxialLabels=s.axialLabels;
  lesson.selectedNode=s.node;lesson.selectedBarId=s.bar;
  lesson.loads=s.loads.map(l=>({...l}));lesson.calculate();
  if(!s.preview&&s.view){
    if(app.teachingReactionRenderer)app.teachingReactionRenderer.setValues(s.reactionValues);
    app.teachingAnalysis?.selectView(s.view);
  }
}
function peerConstructor(){
  // Load only when explicitly creating or joining a room, not on normal app startup.
  const url='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/+esm';
  return import(/* @vite-ignore */ url).then(module=>{
    const Peer=module.Peer??module.default;
    if(typeof Peer!=='function')throw Error('No se pudo cargar WebRTC.');
    return Peer;
  });
}
export function setupVRSpectator(app){
  const button=document.createElement('button');
  button.type='button';button.className='teacher-mode-button';
  button.id='vr-spectator-open';button.textContent='Compartir VR';
  button.setAttribute('aria-expanded','false');
  $('language-toggle')?.before(button);
  const panel=document.createElement('section');
  panel.className='vr-spectator-panel';panel.hidden=true;
  panel.setAttribute('aria-label','Compartir vista de realidad virtual');
  panel.innerHTML='<strong>Vista compartida · Métodos energéticos</strong>'+
    '<p>En las gafas, crea una sala antes de entrar en VR. Los móviles se conectan con el enlace o código. Solo se comparte la escena estructural y la cámara.</p>'+
    '<button type="button" data-action="host">Crear sala</button>'+
    '<label>Código de sala <input data-room autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="SV-…"></label>'+
    '<button type="button" data-action="join">Unirme como espectador</button>'+
    '<label data-invite-row hidden>Enlace para el grupo <input data-invite readonly></label>'+
    '<button type="button" data-action="copy" hidden>Copiar enlace</button>'+
    '<button type="button" data-action="stop" hidden>Cerrar sala</button>'+
    '<button type="button" data-action="hide">Ocultar</button>'+
    '<p data-status role="status" aria-live="polite"></p>';
  document.body.append(panel);
  const overlay=document.createElement('div');
  overlay.className='vr-spectator-overlay';overlay.hidden=true;
  overlay.innerHTML='<strong>Vista del compañero · En directo</strong>'+
    '<span data-watch-status role="status" aria-live="polite">Conectando…</span>'+
    '<div><button type="button" data-follow aria-pressed="true">Seguir vista VR</button>'+
    '<button type="button" data-free aria-pressed="false">Exploración libre</button>'+
    '<button type="button" data-exit>Salir</button></div>';
  $('stage').append(overlay);
  const find=s=>panel.querySelector(s),action=a=>find('[data-action="'+a+'"]');
  const status=msg=>find('[data-status]').textContent=msg;
  const watchStatus=msg=>{const el=overlay.querySelector('[data-watch-status]');if(el.textContent!==msg)el.textContent=msg;};
  let peer=null,role=null,room=null,generation=0,connection=null,joining=false;
  let peers=new Set(),lastSend=-Infinity,lastState='',lastFull=-Infinity,sequence=0;
  let incomingState=null,incomingPose=null,lastIncoming=0,lastSeq=-1,follow=true,hasPose=false;
  let originalFov=app.camera.fov,lastFrame=0;
  const targetPos=new THREE.Vector3(),targetQ=new THREE.Quaternion(),worldQ=new THREE.Quaternion();
  const showPanel=show=>{panel.hidden=!show;button.setAttribute('aria-expanded',String(show));};
  function showHost(){
    const url=new URL(location.href);url.hash='spectator='+room;
    find('[data-invite]').value=url.href;find('[data-room]').value=room;
    find('[data-invite-row]').hidden=false;action('copy').hidden=false;action('stop').hidden=false;
    status('Sala '+room+' · '+[...peers].filter(c=>c.open).length+' / 3 espectadores. Entra en la práctica y activa VR.');
  }
  function reset(){
    generation++;joining=false;
    for(const c of peers)c.close();peers.clear();
    connection?.close();connection=null;peer?.destroy();peer=null;
    role=null;room=null;lastState='';lastSend=-Infinity;lastFull=-Infinity;sequence=0;
    incomingState=null;incomingPose=null;lastIncoming=0;lastSeq=-1;hasPose=false;
    action('host').disabled=false;action('join').disabled=false;
    find('[data-invite-row]').hidden=true;action('copy').hidden=true;action('stop').hidden=true;
  }
  function leaveViewer(){
    reset();
    // Reload to restore the normal workspace without changing the saved practice.
    const url=new URL(location.href);url.hash='';history.replaceState(null,'',url.href);location.reload();
  }
  function setFollow(value){
    follow=value;hasPose=false;
    app.controls.enabled=!follow;
    overlay.querySelector('[data-follow]').setAttribute('aria-pressed',String(follow));
    overlay.querySelector('[data-free]').setAttribute('aria-pressed',String(!follow));
    if(!follow){
      app.camera.fov=originalFov;app.camera.updateProjectionMatrix();
      const direction=new THREE.Vector3(0,0,-1).applyQuaternion(app.camera.quaternion);
      const center=app.contentRoot.getWorldPosition(new THREE.Vector3());
      app.controls.target.copy(app.camera.position).addScaledVector(direction,
        Math.max(.15,app.camera.position.distanceTo(center)));
      app.controls.update();
    }
  }
  function enterViewer(){
    showPanel(false);overlay.hidden=false;
    document.body.classList.add('vr-spectator-watching');
    originalFov=app.camera.fov;setFollow(true);app.resize();
  }
  function fail(msg){
    if(role==='viewer')watchStatus(msg+' · Sal y vuelve a entrar.');
    else status(msg);
  }
  async function start(kind,code){
    if(joining||role)return;
    joining=true;const epoch=++generation;
    action('host').disabled=true;action('join').disabled=true;status('Conectando…');
    if(kind==='viewer'){role='viewer';enterViewer();}
    try{
      const Peer=await peerConstructor();
      if(epoch!==generation)return;
      role=kind;room=code;
      peer=kind==='host'?new Peer(code,{secure:true}):new Peer({secure:true});
      const deadline=setTimeout(()=>{
        if(epoch===generation&&joining){
          if(kind==='host'){reset();status('No se pudo abrir la sala. Comprueba la red y vuelve a intentarlo.');}
          else{joining=false;fail('No se pudo conectar');}
        }
      },20000);
      peer.on('error',err=>{
        if(epoch!==generation)return;
        clearTimeout(deadline);
        if(kind==='host'){reset();status('Error de conexión: '+(err.type??'WebRTC'));}
        else{joining=false;fail('Error de conexión: '+(err.type??'WebRTC'));}
      });
      peer.on('disconnected',()=>{
        if(epoch===generation&&!peer.destroyed)peer.reconnect();
      });
      if(kind==='host'){
        peer.on('open',()=>{
          if(epoch!==generation)return;
          clearTimeout(deadline);joining=false;showHost();
        });
        peer.on('connection',c=>{
          if(epoch!==generation||peers.size>=3||c.label!=='strucverse-spectator-v1'){c.close();return;}
          peers.add(c);c.needsScene=true;
          const remove=()=>{peers.delete(c);if(epoch===generation&&role==='host')showHost();};
          c.on('open',()=>{if(epoch===generation)showHost();});
          c.on('close',remove);c.on('error',remove);
          // No data messages from spectators are consumed by the host.
          setTimeout(()=>{if(!c.open){c.close();remove();}},20000);
        });
      }else{
        peer.on('open',()=>{
          if(epoch!==generation)return;
          connection=peer.connect(code,{label:'strucverse-spectator-v1',serialization:'json',reliable:true});
          connection.on('open',()=>{
            if(epoch!==generation)return;
            clearTimeout(deadline);joining=false;watchStatus('Conectado · esperando la práctica de las gafas');
          });
          connection.on('data',packet=>{
            if(epoch!==generation||packet?.v!==1||!Number.isSafeInteger(packet.seq)||packet.seq<=lastSeq)return;
            if(packet.wait===true){lastSeq=packet.seq;lastIncoming=0;incomingPose=null;hasPose=false;watchStatus('Esperando que el compañero abra la práctica');return;}
            const pose=cleanPose(packet.pose);
            if(!pose)return;
            const state=packet.state===undefined?incomingState:cleanSceneState(packet.state);
            if(!state)return;
            if(packet.state!==undefined){
              const changed=JSON.stringify(state)!==JSON.stringify(incomingState);
              if(changed){
                try{applyScene(app,state,incomingState);}catch{fail('No se pudo reproducir el modelo');return;}
                incomingState=state;
              }
            }
            lastSeq=packet.seq;lastIncoming=performance.now();incomingPose=pose;
          });
          connection.on('close',()=>{if(epoch===generation){incomingPose=null;lastIncoming=0;fail('Sala cerrada o conexión perdida');}});
          connection.on('error',()=>{if(epoch===generation)fail('Conexión interrumpida');});
        });
      }
    }catch(error){
      if(epoch!==generation)return;
      if(kind==='host'){reset();status('No se pudo cargar la conexión WebRTC.');}
      else{joining=false;fail('No se pudo cargar WebRTC');}
    }
  }
  function hostFrame(time){
    if(role!=='host'||!peers.size)return;
    if(time<lastSend){lastSend=-Infinity;lastFull=-Infinity;}
    if(time-lastSend<SPECTATOR_INTERVAL_MS)return;
    lastSend=time;
    const state=captureScene(app),pose=state&&capturePose(app);
    if(!state||!pose){
      if(time-lastFull>1000){
        lastFull=time;lastState='';
        for(const c of peers)if(c.open&&c.bufferSize<2){
          c.needsScene=true;try{c.send({v:1,seq:++sequence,wait:true});}catch{}
        }
      }
      return;
    }
    const key=JSON.stringify(state),full=key!==lastState||time-lastFull>2000;
    if(full){lastState=key;lastFull=time;}
    const seq=++sequence;
    for(const c of peers){
      if(!c.open)continue;
      if(c.bufferSize>=2){c.needsScene=true;continue;}
      const packet={v:1,seq,pose};
      if(full||c.needsScene)packet.state=state;
      try{c.send(packet);c.needsScene=false;}catch{c.needsScene=true;}
    }
  }
  function viewerFrame(time){
    if(role!=='viewer')return;
    if(lastIncoming&&performance.now()-lastIncoming>3000){
      watchStatus('Señal interrumpida · esperando reconexión');incomingPose=null;hasPose=false;lastIncoming=0;
    }
    if(!incomingPose)return;
    watchStatus(follow?'En directo · siguiendo las gafas':'En directo · exploración libre');
    if(!follow)return;
    const dt=Math.max(0,Math.min(100,time-lastFrame||16));lastFrame=time;
    app.contentRoot.updateWorldMatrix(true,false);
    app.contentRoot.localToWorld(targetPos.fromArray(incomingPose.p));
    app.contentRoot.getWorldQuaternion(worldQ);
    targetQ.fromArray(incomingPose.q).premultiply(worldQ).normalize();
    const a=hasPose?1-Math.exp(-dt/65):1;
    app.camera.position.lerp(targetPos,a);
    app.camera.quaternion.slerp(targetQ,a);
    if(Math.abs(app.camera.fov-incomingPose.fov)>.1){
      app.camera.fov=incomingPose.fov;app.camera.updateProjectionMatrix();
    }
    hasPose=true;
  }
  button.addEventListener('click',()=>showPanel(panel.hidden));
  action('hide').addEventListener('click',()=>showPanel(false));
  action('host').addEventListener('click',()=>start('host',makeRoomCode(crypto.getRandomValues(new Uint8Array(8)))));
  action('join').addEventListener('click',()=>{
    const code=normalizeRoomCode(find('[data-room]').value);
    if(!code){status('Introduce el código completo de las gafas.');return;}
    start('viewer',code);
  });
  action('copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(find('[data-invite]').value);status('Enlace copiado. Compártelo con tu grupo.');}
    catch{find('[data-invite]').select();status('Selecciona y copia el enlace manualmente.');}
  });
  action('stop').addEventListener('click',()=>{reset();status('Sala cerrada.');});
  overlay.querySelector('[data-follow]').addEventListener('click',()=>setFollow(true));
  overlay.querySelector('[data-free]').addEventListener('click',()=>setFollow(false));
  overlay.querySelector('[data-exit]').addEventListener('click',leaveViewer);
  window.addEventListener('pagehide',reset);
  app.vrSpectator={get watching(){return role==='viewer';},get following(){return role==='viewer'&&follow;},
    beforeFrame:viewerFrame,afterFrame:hostFrame};
  const invite=normalizeRoomCode(new URLSearchParams(location.hash.slice(1)).get('spectator'));
  if(invite){find('[data-room]').value=invite;start('viewer',invite);}
  return app.vrSpectator;
}
