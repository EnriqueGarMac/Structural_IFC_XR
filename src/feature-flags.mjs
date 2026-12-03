// Enable developer performance tools explicitly with ?diagnostics=1.
export const PERFORMANCE_DIAGNOSTICS=new URLSearchParams(
  typeof location==='undefined'?'':location.search).get('diagnostics')==='1';
