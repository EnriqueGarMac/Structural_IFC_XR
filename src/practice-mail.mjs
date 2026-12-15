// The class code is entered by the group, never embedded in the public bundle.
export const MAIL_ENDPOINT='https://strucverse-mail.vercel.app/api/send';
export const MAIL_MAX_BYTES=3200000;
export function smallPracticeCSV(model,record,{ptvOnly=false}={}){
 const p=record?.part1??{},fmt=v=>Number.isFinite(v)?String(Number(v.toPrecision(11))).replace('.',','):'';
 return '\ufeff'+[ptvOnly?'Barra;Nudo_i;Nudo_j;L_m;A_m2;E_kN_m2;N_kN;n_kN;sentido_virtual':'Barra;Nudo_i;Nudo_j;L_m;A_m2;E_kN_m2;N_kN;n_kN;a_kN;b;sentido_virtual;sentido_P;P0_kN',...model.bars.map(b=>{
 const i=model.nodes.find(n=>n.id===b.i),j=model.nodes.find(n=>n.id===b.j);
 const values=[Math.hypot(j.x-i.x,j.z-i.z),b.A_m2,b.E_kN_m2,p.realAxials?.[b.id],p.virtualAxials?.[b.id]];
 return [b.id,b.i,b.j,...values.concat(ptvOnly?[1]:[p.castAxials?.['a:'+b.id],p.castAxials?.['b:'+b.id],1,p.parameter?.sign,p.parameter?.P0]).map(fmt)].join(';');
 })].join('\r\n');
}
export function smallTablesReady(model,record,{ptvOnly=false}={}){const p=record?.part1;return Boolean(p&&model.bars.every(b=>Number.isFinite(p.realAxials?.[b.id])&&Number.isFinite(p.virtualAxials?.[b.id])&&(ptvOnly||[p.castAxials?.['a:'+b.id],p.castAxials?.['b:'+b.id],p.parameter?.sign,p.parameter?.P0].every(Number.isFinite))));}
export async function sendPracticeAttachments({email,code,files,fetcher=globalThis.fetch}){
 if(!email||email.endsWith('.invalid'))throw Error('No hay correo registrado.');
 if(!code)throw Error('Introduce el código de clase.');
 const entries=Object.entries(files).filter(([,b])=>b);
 if(!entries.length)throw Error('No hay archivos para enviar.');
 if(entries.reduce((n,[,b])=>n+b.size,0)>MAIL_MAX_BYTES)throw Error('Archivos demasiado grandes. Descarga el PDF localmente.');
 const body={email,code};
 for(const [k,b] of entries){
 const u=new Uint8Array(await b.arrayBuffer());let s='';
 for(let i=0;i<u.length;i+=16384)s+=String.fromCharCode(...u.subarray(i,i+16384));
 body[k]=btoa(s);
 }
 const response=await fetcher(MAIL_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit'});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.ok!==true){const error=Error(result.error||('Error de envío ('+response.status+').'));error.status=response.status;throw error;}
 return true;
}

// Use the same endpoint and attachment transport as the actual practice.
// No student names, results, PDF or report-delivery flags are involved.
export async function sendPracticeTestMail({email,code,fetcher}={}){
 const address=String(email??'').trim();
 if(!/^[a-z0-9._%+-]+@gmail\.com$/i.test(address))throw Error('Introduce una dirección @gmail.com válida.');
 // The deployed mail service validates the exact CSV header for axials without PDF.
 const csv=new Blob(['\ufeffBarra;L [m];A [m2];E [kN/m2];N real [kN];N virtual [kN];dN/dP [-]\r\nPRUEBA - NO SON RESULTADOS;1;0,001;210000000;0;0;0\r\n'],{type:'text/csv;charset=utf-8'});
 return sendPracticeAttachments({email:address,code,files:{axials:csv},fetcher});
}
