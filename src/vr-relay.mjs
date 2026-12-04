// All classroom devices connect outbound over WSS, independently of their Wi-Fi.
export const RELAY_URL='wss://strucverse-relay.imis-laboratory.workers.dev';
export function relayRoomURL(room){
  if(!/^SV-[A-F0-9]{16}$/.test(room))throw Error('Código de sala no válido');
  return RELAY_URL+'/room/'+room;
}
export function joinMessage(role,token,key){
  if(role==='host')return {type:'join',role,token,key};
  if(role==='presenter')return {type:'join',role,key};
  if(role==='viewer')return {type:'join',role};
  throw Error('Rol no válido');
}
// Acknowledged joins, bounded backoff and explicit terminal room errors.
export function connectRelay({room,role,token,key,onMessage,onStatus,Socket=WebSocket}){
  let ws=null,joined=false,everJoined=false,stopped=false,attempt=0,retry=null,deadline=null,heartbeat=null,lastPong=0;
  const clear=()=>{clearTimeout(deadline);clearInterval(heartbeat);deadline=heartbeat=null;};
  const notify=(phase,detail='')=>onStatus?.(phase,detail);
  function open(){
    if(stopped)return;
    joined=false;notify(attempt?'reconnecting':'connecting');
    let socket;
    try{socket=new Socket(relayRoomURL(room));}catch{schedule();return;}
    ws=socket;
    const current=()=>!stopped&&ws===socket;
    const disconnect=()=>{if(current()){ws=null;joined=false;clear();try{socket.close();}catch{}schedule();}};
    deadline=setTimeout(disconnect,15000);
    socket.onopen=()=>{if(current())socket.send(JSON.stringify(joinMessage(role,token,key)));};
    socket.onmessage=event=>{
      if(!current())return;
      let msg;try{msg=JSON.parse(event.data);}catch{return;}
      if(msg.type==='joined'){
        joined=true;everJoined=true;attempt=0;clear();lastPong=Date.now();
        notify('connected');onMessage?.(msg);
        heartbeat=setInterval(()=>{
          if(!current())return;
          if(Date.now()-lastPong>60000){disconnect();return;}
          if(socket.readyState===1)try{socket.send(JSON.stringify({type:'ping'}));}catch{disconnect();}
        },20000);
      }else if(msg.type==='pong'){lastPong=Date.now();}
      else if(msg.type==='error'||msg.type==='closed'){
        // A stale socket can briefly occupy the role during a reconnect.
        if(msg.code==='room-full'&&everJoined&&attempt<5){disconnect();return;}
        stopped=true;joined=false;clear();clearTimeout(retry);
        notify('failed',msg.message||'Sala cerrada o caducada');try{socket.close();}catch{}
      }else if(joined)onMessage?.(msg);
    };
    socket.onerror=disconnect;
    socket.onclose=disconnect;
  }
  function schedule(){
    if(stopped)return;
    if(++attempt>6){stopped=true;notify('failed','No se pudo conectar al servidor Cloudflare. Comprueba internet.');return;}
    notify('reconnecting','Reintento '+attempt+'/6');
    retry=setTimeout(open,Math.min(8000,500*2**(attempt-1)));
  }
  const api={
    get ready(){return joined&&ws?.readyState===1;},
    get buffered(){return ws?.bufferedAmount??0;},
    send(data){if(!api.ready)return false;try{ws.send(JSON.stringify(data));return true;}catch{return false;}},
    close(closeRoom=false){if(closeRoom)api.send({type:'close'});stopped=true;joined=false;clear();clearTimeout(retry);const socket=ws;ws=null;try{socket?.close();}catch{}}
  };
  open();return api;
}
