import {UI_CATALOG} from './i18n-catalog-ui.mjs';
import {DETAIL_CATALOG} from './i18n-catalog-detail.mjs';

export const LANGUAGES=['es','en'];
const STORE='strucverse-language';
let selected='es';
const dictionary=new Map(),outputs=new Set();
for(const line of (UI_CATALOG+'\n'+DETAIL_CATALOG).split('\n')){
 const sep=line.indexOf('|');if(sep<1)continue;
 const a=line.slice(0,sep).trim(),b=line.slice(sep+1).trim();
 if(a&&b&&a.toLowerCase()!=='sin')dictionary.set(a.toLocaleLowerCase('es'),b);
}
for(const v of dictionary.values())outputs.add(v.toLowerCase());
const escaped=s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
const pattern=new RegExp('(?<![\\p{L}\\p{N}_@])(?:'+[...dictionary.keys()].filter(k=>k.length>1).sort((a,b)=>b.length-a.length).map(escaped).join('|')+')(?![\\p{L}\\p{N}_@])','giu');
const cache=new Map();
const caseLike=(source,target)=>/[A-ZÁÉÍÓÚÑ]/.test(source)&&source===source.toLocaleUpperCase('es')?target.toUpperCase():source[0]===source[0].toLocaleUpperCase('es')&&/[A-ZÁÉÍÓÚÑ]/.test(source[0])?target[0].toUpperCase()+target.slice(1):target[0].toLowerCase()+target.slice(1);
export function getLanguage(){return selected;}
export function languageLocale(){return selected==='en'?'en-GB':'es-ES';}
export function translate(value,lang=selected){
 if(typeof value!=='string'||lang!=='en'||!value.trim())return value;
 if(cache.has(value))return cache.get(value);
 const s=value.trim(),key=s.toLocaleLowerCase('es');let result=value;
 if(dictionary.has(key))result=value.replace(s,caseLike(s,dictionary.get(key)));
 else if(!outputs.has(key)){
  // Match known phrases in messages with computed values. Do not change
  // email addresses, file paths, URLs, identifiers or input values.
  const protectedPattern=/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[\w.-]+\.(?:ifc|json|csv|pdf|usdz|png|jpg|webp)(?=\s|$)/gi;
  const tokens=[];const safe=value.replace(protectedPattern,v=>'\uE000'+(tokens.push(v)-1)+'\uE001');
  result=safe.replace(pattern,m=>caseLike(m,dictionary.get(m.toLocaleLowerCase('es')))).replace(/\uE000(\d+)\uE001/g,(_,i)=>tokens[Number(i)]);
 }
 if(cache.size>=4096)cache.clear();cache.set(value,result);return result;
}
const listeners=new Set();
export function onLanguageChange(fn){listeners.add(fn);return()=>listeners.delete(fn);}
export function setLanguage(lang,{persist=true}={}){
 if(!LANGUAGES.includes(lang))return false;
 selected=lang;
 if(typeof document!=='undefined')document.documentElement.lang=lang;
 if(persist)try{globalThis.localStorage?.setItem(STORE,lang);}catch{}
 for(const fn of listeners)fn(lang);
 return true;
}
export function toggleLanguage(){return setLanguage(selected==='es'?'en':'es');}
const literalCanvasContexts=new WeakSet();
export function keepCanvasTextLiteral(ctx){literalCanvasContexts.add(ctx);return ctx;}
let installed=false;
export function setupLanguage(app){
 if(installed||typeof document==='undefined')return;installed=true;
 const state=new WeakMap(),attrState=new WeakMap();
 const attrs=['title','aria-label','placeholder','alt','data-tooltip'];
 const skip=n=>Boolean(n?.closest?.('script,style,textarea,[contenteditable="true"],[data-no-translate]'));
 const textNode=n=>{
  if(!n.parentElement||skip(n.parentElement))return;
  const old=state.get(n),source=old&&n.data===old.rendered?old.source:n.data;
  const rendered=translate(source);state.set(n,{source,rendered});
  if(n.data!==rendered)n.data=rendered;
 };
 const element=e=>{
  if(skip(e))return;
  let saved=attrState.get(e);
  for(const key of attrs){
   if(!e.hasAttribute(key))continue;
   if(!saved){saved=new Map();attrState.set(e,saved);}
   const cur=e.getAttribute(key),old=saved.get(key),source=old&&cur===old.rendered?old.source:cur,rendered=translate(source);
   saved.set(key,{source,rendered});if(cur!==rendered)e.setAttribute(key,rendered);
  }
 };
 const visit=node=>{
  if(node.nodeType===3){textNode(node);return;}
  if(node.nodeType!==1&&node.nodeType!==9&&node.nodeType!==11)return;
  if(node.nodeType===1)element(node);
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode;if(n.nodeType===3)textNode(n);else element(n);}
 };
 // All canvas-based XR, engineering labels, diagrams and report graphics use
 // the same local catalogue. The solver state remains in its original form.
 for(const proto of [globalThis.CanvasRenderingContext2D?.prototype,globalThis.OffscreenCanvasRenderingContext2D?.prototype].filter(Boolean)){
  for(const method of ['fillText','strokeText','measureText']){
   const original=proto[method];if(typeof original!=='function')continue;
   proto[method]=function(value,...args){return original.call(this,literalCanvasContexts.has(this)?value:translate(value),...args);};
  }
 }
 for(const method of ['alert','confirm']){
  const original=window[method];if(typeof original==='function')window[method]=function(message){return original.call(window,translate(message));};
 }
 const button=document.getElementById('language-toggle');
 button?.addEventListener('click',toggleLanguage);
 onLanguageChange(lang=>{
  visit(document.documentElement);
  if(button){button.textContent=lang==='es'?'English':'Español';button.setAttribute('aria-label',lang==='es'?'Switch to English':'Cambiar a español');}
  if(app?.xrControls){app.xrControls.dirty=true;if(app.xrControls.ctx)app.xrControls.repaint();}
  app?.refreshLanguage?.();
 });
 const observer=new MutationObserver(records=>{
  for(const m of records){
   if(m.type==='characterData')textNode(m.target);
   else if(m.type==='attributes')element(m.target);
   else for(const n of m.addedNodes)visit(n);
  }
 });
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
 let saved='es';try{saved=globalThis.localStorage?.getItem(STORE)||'es';}catch{}
 setLanguage(saved==='en'?'en':'es',{persist:false});
}
