import * as THREE from 'three';
import {SOURCE_LABEL,VIEWER_LABEL,makePresenterKey,roomLinks,parseRoomInvite,canAcceptPresenter,renderRoomQR} from './vr-room-qr.mjs';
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
    '<p>Crea una sala desde el PC y escanea los QR con las gafas y los móviles. Solo se comparte la escena estructural y la cámara.</p>'+
    '<button type="button" data-action="host">Crear sala desde PC</button>'+
    '<button type="button" data-action="direct">Crear sala desde gafas (sin PC)</button>'+
    '<div data-qr-group hidden class="vr-room-qr-grid"><div><strong>QR 1 · SOLO GAFAS VR</strong><button type="button" data-action="large-source" class="vr-qr-expand">Ampliar QR de gafas</button><canvas data-qr-source aria-label="QR de vinculación de las gafas"></canvas><button type="button" data-action="copy-source">Copiar enlace VR</button></div><div><strong>QR 2 · SOLO MÓVILES</strong><button type="button" data-action="large-viewer" class="vr-qr-expand">Ampliar QR de espectadores</button><canvas data-qr-viewer aria-label="QR para espectadores"></canvas><button type="button" data-action="copy-viewer">Copiar enlace móvil</button></div></div>'+
    '<label data-source-row hidden>Enlace privado de las gafas <input data-source readonly></label>'+
    '<button type="button" data-action="preview" hidden>Ver desde este PC</button>'+
    '<label data-room-label>Código de sala <input data-room autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="SV-…"></label>'+
    '<button type="button" data-action="join">Unirme como espectador</button>'+
    '<label data-manual-label>Vinculación manual de gafas <input data-manual-source autocomplete="off" placeholder="Enlace VR completo"></label>'+
    '<button type="button" data-action="present">Compartir mi vista VR</button>'+
    '<label data-invite-row hidden>Enlace para el grupo <input data-invite readonly></label>'+
    '<button type="button" data-action="copy" hidden>Copiar enlace</button>'+
    '<button type="button" data-action="stop" hidden>Cerrar sala</button>'+
    '<button type="button" data-action="hide">Ocultar</button>'+
    '<p data-status role="status" aria-live="polite"></p>';
  document.body.append(panel);
  // A modal with an opaque backdrop hides every other QR from the scanner.
  const qrDialog=document.createElement('dialog');
  qrDialog.className='vr-qr-dialog';
  qrDialog.setAttribute('aria-labelledby','vr-qr-title');
  qrDialog.innerHTML='<header><h2 id="vr-qr-title"></h2><button type="button" data-qr-close autofocus>Volver a la sala · Esc</button></header>'+
    '<canvas aria-label="Código QR de invitación ampliado"></canvas><p data-qr-hint></p>';
  document.body.append(qrDialog);
  qrDialog.querySelector('[data-qr-close]').addEventListener('click',()=>qrDialog.close());
  function closeQR(){
    if(qrDialog.open)qrDialog.close();
  }
  qrDialog.addEventListener('close',()=>{
    const canvas=qrDialog.querySelector('canvas');canvas.width=canvas.height=1;
  });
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
  function setRoomControls(active){
    panel.classList.toggle('has-room',active);
    for(const a of ['host','direct','join','present'])action(a).disabled=active;
  }
  const watchStatus=msg=>{const el=overlay.querySelector('[data-watch-status]');if(el.textContent!==msg)el.textContent=msg;};
  let peer=null,role=null,room=null,generation=0,connection=null,joining=false;
  let source=null,sourceKey=null,sourceSeq=-1,relayState=null,relayPose=null,relaySeq=0,localPreview=false,qrRoom=null;
  let qrReady=false;
  let peers=new Set(),lastSend=-Infinity,lastState='',lastFull=-Infinity,sequence=0;
  let incomingState=null,incomingPose=null,lastIncoming=0,lastSeq=-1,follow=true,hasPose=false;
  let originalFov=app.camera.fov,lastFrame=0;
  const targetPos=new THREE.Vector3(),targetQ=new THREE.Quaternion(),worldQ=new THREE.Quaternion();
  const showPanel=show=>{panel.hidden=!show;button.setAttribute('aria-expanded',String(show));};
  function showHost(){
    const url=new URL(location.href);url.hash='spectator='+room;
    find('[data-invite]').value=url.href;find('[data-room]').value=room;
    find('[data-invite-row]').hidden=false;action('copy').hidden=false;action('stop').hidden=false;
    status('Sala '+room+' · '+[...peers].filter(c=>c.open).length+' / 3 espectadores. '+(role==='coordinator'?(source?.open?'Gafas conectadas':'Esperando gafas'):'Entra en la práctica y activa VR.'));
    if(role==='coordinator'){
      const links=roomLinks(location.href,room,sourceKey);
      find('[data-source]').value=links.presenter;find('[data-source-row]').hidden=false;
      find('[data-qr-group]').hidden=!qrReady;action('preview').hidden=false;
      if(qrRoom!==room){qrRoom=room;qrReady=false;const current=generation;
        const canvases=[document.createElement('canvas'),document.createElement('canvas')];
        Promise.all([renderRoomQR(canvases[0],links.presenter),renderRoomQR(canvases[1],links.viewer)])
          .then(()=>{
            if(current!==generation)return;
            for(const [i,name] of ['source','viewer'].entries()){
              const dest=find('[data-qr-'+name+']'),src=canvases[i];
              dest.width=src.width;dest.height=src.height;
              dest.getContext('2d').drawImage(src,0,0);
            }
            qrReady=true;find('[data-qr-group]').hidden=false;
          })
          .catch(()=>{if(current===generation){find('[data-qr-group]').hidden=true;qrRoom=null;qrReady=false;status('No se pudieron generar los QR. Usa los enlaces de invitación.');}});
      }
    }
  }
  function reset(){
    generation++;joining=false;closeQR();qrReady=false;
    source?.close();source=null;sourceKey=null;sourceSeq=-1;relayState=null;relayPose=null;relaySeq=0;qrRoom=null;
    if(localPreview){overlay.hidden=true;document.body.classList.remove('vr-spectator-watching');app.controls.enabled=true;app.camera.fov=originalFov;app.camera.updateProjectionMatrix();app.resize();}
    localPreview=false;
    for(const c of peers)c.close();peers.clear();
    connection?.close();connection=null;peer?.destroy();peer=null;
    role=null;room=null;lastState='';lastSend=-Infinity;lastFull=-Infinity;sequence=0;
    incomingState=null;incomingPose=null;lastIncoming=0;lastSeq=-1;hasPose=false;
    setRoomControls(false);
    find('[data-qr-group]').hidden=true;find('[data-source-row]').hidden=true;action('preview').hidden=true;
    find('[data-invite-row]').hidden=true;action('copy').hidden=true;action('stop').hidden=true;
  }
  function leaveViewer(){
    if(role==='coordinator'&&localPreview){
      localPreview=false;overlay.hidden=true;document.body.classList.remove('vr-spectator-watching');
      app.controls.enabled=true;app.camera.fov=originalFov;app.camera.updateProjectionMatrix();
      app.recenterCamera();app.resize();showPanel(true);return;
    }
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
    originalFov=app.camera.fov;setFollow(true);watchStatus('Conectado · esperando la práctica de las gafas');app.resize();
  }
  function fail(msg){
    if(role==='viewer'||localPreview)watchStatus(msg+' · Sal y vuelve a entrar.');
    else status(msg);
  }
  async function start(kind,code,key=null){
    if(joining||role)return;
    joining=true;const epoch=++generation;
    setRoomControls(true);
    status('Conectando…');
    if(kind==='viewer'){role='viewer';enterViewer();}
    try{
      const Peer=await peerConstructor();
      if(epoch!==generation)return;
      role=kind;room=code;
      const ownsRoom=kind==='host'||kind==='coordinator';
      if(kind==='coordinator')sourceKey=makePresenterKey(crypto.getRandomValues(new Uint8Array(16)));
      peer=ownsRoom?new Peer(code,{secure:true}):new Peer({secure:true});
      const deadline=setTimeout(()=>{
        if(epoch===generation&&joining){
          if(kind!=='viewer'){reset();status('No se pudo abrir la conexión. Comprueba la red y vuelve a intentarlo.');}
          else{joining=false;fail('No se pudo conectar');}
        }
      },20000);
      peer.on('error',err=>{
        if(epoch!==generation)return;
        clearTimeout(deadline);
        if(kind!=='viewer'){reset();status('Error de conexión: '+(err.type??'WebRTC'));}
        else{joining=false;fail('Error de conexión: '+(err.type??'WebRTC'));}
      });
      peer.on('disconnected',()=>{
        if(epoch===generation&&!peer.destroyed)peer.reconnect();
      });
      if(ownsRoom){
        peer.on('open',()=>{
          if(epoch!==generation)return;
          clearTimeout(deadline);joining=false;showHost();
        });
        peer.on('connection',c=>{
          if(epoch!==generation){c.close();return;}
          if(kind==='coordinator'&&c.label===SOURCE_LABEL){
            if(!canAcceptPresenter(c,sourceKey,source)){c.close();return;}
            attachSource(c,epoch);return;
          }
          if(peers.size>=3||c.label!==VIEWER_LABEL){c.close();return;}
          peers.add(c);c.needsScene=true;
          const remove=()=>{peers.delete(c);if(epoch===generation&&(role==='host'||role==='coordinator'))showHost();};
          c.on('open',()=>{if(epoch===generation){showHost();if(role==='coordinator')sendRelay(c,true);}});
          c.on('close',remove);c.on('error',remove);
          // No data messages from spectators are consumed by the host.
          setTimeout(()=>{if(!c.open){c.close();remove();}},20000);
        });
      }else if(kind==='presenter'){
        showPanel(true);
        peer.on('open',()=>{
          if(epoch!==generation)return;
          connection=peer.connect(code,{label:SOURCE_LABEL,metadata:{key},serialization:'json',reliable:true});
          connection.on('open',()=>{
            if(epoch!==generation)return;
            clearTimeout(deadline);joining=false;peers.add(connection);connection.needsScene=true;
            action('stop').hidden=false;status('Conectado al PC. Pulsa Ocultar, abre la práctica y entra en VR.');
          });
          const lost=()=>{if(epoch===generation){clearTimeout(deadline);reset();status('Vinculación cerrada o rechazada. Escanea el QR de nuevo.');}};
          connection.on('close',lost);connection.on('error',lost);
        });
      }else{
        peer.on('open',()=>{
          if(epoch!==generation)return;
          connection=peer.connect(code,{label:VIEWER_LABEL,serialization:'json',reliable:true});
          connection.on('open',()=>{
            if(epoch!==generation)return;
            clearTimeout(deadline);joining=false;watchStatus('Conectado · esperando la práctica de las gafas');
          });
          connection.on('data',packet=>{
            if(epoch===generation)receiveView(packet);
          });
          connection.on('close',()=>{if(epoch===generation){incomingPose=null;lastIncoming=0;fail('Sala cerrada o conexión perdida');}});
          connection.on('error',()=>{if(epoch===generation)fail('Conexión interrumpida');});
        });
      }
    }catch(error){
      if(epoch!==generation)return;
      if(kind!=='viewer'){reset();status('No se pudo cargar la conexión WebRTC.');}
      else{joining=false;fail('No se pudo cargar WebRTC');}
    }
  }
  function receiveView(packet){
            if(packet?.v!==1||!Number.isSafeInteger(packet.seq)||packet.seq<=lastSeq)return;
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
  }
  function sendRelay(c,force=false){
    if(!c.open)return;
    if(c.bufferSize>=2){c.needsScene=true;return;}
    const packet=relayPose&&relayState?{v:1,seq:++relaySeq,pose:relayPose}:{v:1,seq:++relaySeq,wait:true};
    if(!packet.wait&&(force||c.needsScene))packet.state=relayState;
    try{c.send(packet);c.needsScene=false;}catch{c.needsScene=true;}
  }
  function relayToAll(full){
    for(const c of peers)sendRelay(c,full);
    if(localPreview){
      const packet=relayPose&&relayState?{v:1,seq:++relaySeq,pose:relayPose,state:relayState}:{v:1,seq:++relaySeq,wait:true};
      receiveView(packet);
    }
  }
  function attachSource(c,epoch){
    source=c;sourceSeq=-1;relayState=null;relayPose=null;
    const remove=()=>{
      if(epoch!==generation||source!==c)return;
      source=null;sourceSeq=-1;relayState=null;relayPose=null;relayToAll(true);showHost();
    };
    c.on('open',()=>{if(epoch===generation)showHost();});
    c.on('data',packet=>{
      if(epoch!==generation||source!==c||packet?.v!==1||!Number.isSafeInteger(packet.seq)||packet.seq<=sourceSeq)return;
      if(packet.wait===true){sourceSeq=packet.seq;relayPose=null;relayState=null;relayToAll(true);return;}
      const pose=cleanPose(packet.pose),state=packet.state===undefined?relayState:cleanSceneState(packet.state);
      if(!pose||!state)return;
      sourceSeq=packet.seq;relayPose=pose;relayState=state;
      relayToAll(packet.state!==undefined);
    });
    c.on('close',remove);c.on('error',()=>{c.close();remove();});
    setTimeout(()=>{if(!c.open){c.close();remove();}},20000);
  }
  function hostFrame(time){
    if(!['host','presenter'].includes(role)||!peers.size)return;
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
    if(role!=='viewer'&&!localPreview)return;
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
  function enlargeQR(kind){
    if(role!=='coordinator'||!qrReady||qrDialog.open)return;
    const sourceCanvas=find('[data-qr-'+kind+']');
    const canvas=qrDialog.querySelector('canvas');
    canvas.width=sourceCanvas.width;canvas.height=sourceCanvas.height;
    canvas.getContext('2d').drawImage(sourceCanvas,0,0);
    const isVR=kind==='source';
    qrDialog.querySelector('h2').textContent=isVR?'QR 1 · SOLO GAFAS VR':'QR 2 · SOLO MÓVILES';
    qrDialog.querySelector('[data-qr-hint]').textContent=isVR?
      'Escanea este código desde las Meta Quest y abre el enlace.':
      'Escanea este código con la cámara del móvil.';
    qrDialog.showModal();
  }
  for(const kind of ['source','viewer']){
    action('large-'+kind).addEventListener('click',()=>enlargeQR(kind));
    const canvas=find('[data-qr-'+kind+']');
    canvas.addEventListener('click',()=>enlargeQR(kind));
  }
  button.addEventListener('click',()=>showPanel(panel.hidden));
  action('hide').addEventListener('click',()=>showPanel(false));
  action('host').addEventListener('click',()=>start('coordinator',makeRoomCode(crypto.getRandomValues(new Uint8Array(8)))));
  action('direct').addEventListener('click',()=>start('host',makeRoomCode(crypto.getRandomValues(new Uint8Array(8)))));
  action('present').addEventListener('click',()=>{
    try{const invite=parseRoomInvite(new URL(find('[data-manual-source]').value.trim()).hash);
      if(invite?.role!=='presenter')throw Error('invalid');start('presenter',invite.room,invite.key);
    }catch{status('Pega el enlace privado completo de las gafas.');}
  });
  action('preview').addEventListener('click',()=>{
    if(role!=='coordinator')return;
    localPreview=true;incomingState=null;incomingPose=null;lastSeq=-1;lastIncoming=0;enterViewer();relayToAll(true);
  });
  for(const [a,field] of [['copy-source','[data-source]'],['copy-viewer','[data-invite]']])action(a).addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(find(field).value);status('Enlace copiado.');}catch{find(field).select();status('Selecciona y copia el enlace manualmente.');}
  });
  action('join').addEventListener('click',()=>{
    const code=normalizeRoomCode(find('[data-room]').value);
    if(!code){status('Introduce el código completo de las gafas.');return;}
    start('viewer',code);
  });
  action('copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(find('[data-invite]').value);status('Enlace copiado. Compártelo con tu grupo.');}
    catch{find('[data-invite]').select();status('Selecciona y copia el enlace manualmente.');}
  });
  action('stop').addEventListener('click',()=>{reset();const url=new URL(location.href);if(parseRoomInvite(url.hash)?.role==='presenter'){url.hash='';history.replaceState(null,'',url.href);}status('Sala cerrada.');});
  overlay.querySelector('[data-follow]').addEventListener('click',()=>setFollow(true));
  overlay.querySelector('[data-free]').addEventListener('click',()=>setFollow(false));
  overlay.querySelector('[data-exit]').addEventListener('click',leaveViewer);
  window.addEventListener('pagehide',reset);
  app.vrSpectator={get watching(){return role==='viewer'||localPreview;},get following(){return (role==='viewer'||localPreview)&&follow;},
    beforeFrame:viewerFrame,afterFrame:hostFrame};
  const invite=parseRoomInvite(location.hash);
  if(invite){find('[data-room]').value=invite.room;start(invite.role,invite.room,invite.key);}
  return app.vrSpectator;
}
