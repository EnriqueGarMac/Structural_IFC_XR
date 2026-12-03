// Enable developer performance tools explicitly with ?diagnostics=1.
export const PERFORMANCE_DIAGNOSTICS=new URLSearchParams(
  typeof location==='undefined'?'':location.search).get('diagnostics')==='1';

// Classroom debugging only; deliberately opt-in per URL, not persisted.
export const TEACHER_DEBUG=new URLSearchParams(
  typeof location==='undefined'?'':location.search).get('profesor')==='1';
