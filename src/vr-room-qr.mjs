// Room invitations are local URL fragments, not query strings sent to Pages.
export const SOURCE_LABEL='strucverse-presenter-v2';
export const VIEWER_LABEL='strucverse-spectator-v1';
export const validRoom=code=>/^SV-[A-F0-9]{16}$/.test(code??'');
export const validKey=key=>/^[A-F0-9]{32}$/.test(key??'');
export function makePresenterKey(bytes){
  if(bytes.length!==16)throw Error('16 random bytes required');
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function roomLinks(base,room,key){
  if(!validRoom(room)||!validKey(key))throw Error('Invalid room credentials');
  const viewer=new URL(base),presenter=new URL(base);
  viewer.hash=new URLSearchParams({spectator:room}).toString();
  presenter.hash=new URLSearchParams({presenter:room,key}).toString();
  return {viewer:viewer.href,presenter:presenter.href};
}
export function parseRoomInvite(hash){
  const params=new URLSearchParams(String(hash).replace(/^#/,'')),room=params.get('presenter');
  if(room!==null){const key=params.get('key');return validRoom(room)&&validKey(key)?{role:'presenter',room,key}:null;}
  const spectator=params.get('spectator');
  return validRoom(spectator)?{role:'viewer',room:spectator}:null;
}
export function canAcceptPresenter(connection,key,current){
  return !current&&validKey(key)&&connection?.label===SOURCE_LABEL&&connection.metadata?.key===key;
}
// Generate the QR entirely in the browser. The room secret is not sent to
// a remote QR image service.
let qrModule;
export async function renderRoomQR(canvas,value){
  qrModule??=import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm').catch(error=>{qrModule=null;throw error;});
  const mod=await qrModule;
  const factory=mod.default;
  if(typeof factory!=='function')throw Error('QR library unavailable');
  const qr=factory(0,'M');
  qr.addData(value,'Byte');qr.make();
  const count=qr.getModuleCount(),quiet=4,scale=Math.max(3,Math.floor(1200/(count+quiet*2)));
  canvas.width=canvas.height=(count+quiet*2)*scale;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))
    ctx.fillRect((x+quiet)*scale,(y+quiet)*scale,scale,scale);
}
