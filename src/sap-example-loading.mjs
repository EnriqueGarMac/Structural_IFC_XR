// Built-in large BIM examples: on phones keep the complete calculation
// dataset but avoid the additional IFC/WASM import and architectural meshes.
export function preferLightSapExample({userAgent='',platform='',maxTouchPoints=0}={}){
  if(/OculusBrowser|Quest/i.test(userAgent))return false;
  return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent)||
    (platform==='MacIntel'&&maxTouchPoints>1);
}
export async function fetchSapExample(id,{fetcher,readContext,light=false}){
  const base='ejemplos/'+encodeURIComponent(id);
  let text,raw;
  try{
    const response=await fetcher(base+'.json');
    if(!response.ok)throw Error('HTTP '+response.status);
    text=await response.text();
    // Some mobile caches serve JSON as octet-stream. Validate its contents,
    // not the transport MIME type; reject HTML/error documents explicitly.
    raw=JSON.parse(text);
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('JSON no válido');
  }catch(error){throw Error('Resultados SAP2000: '+(error?.message??error));}
  let context=null,contextError=null;
  if(!light&&readContext){
    try{
      const response=await fetcher(base+'.ifc');
      if(!response.ok)throw Error('HTTP '+response.status);
      if(/html/i.test(response.headers?.get('content-type')??''))throw Error('respuesta HTML en lugar del IFC');
      const blob=await response.blob();
      if(!blob.size)throw Error('IFC vacío');
      const result=await readContext(blob);
      context={blob,result};
    }catch(error){contextError=error?.message??String(error);}
  }
  return {text,raw,context,contextError,ifcUrl:readContext?base+'.ifc':null};
}
