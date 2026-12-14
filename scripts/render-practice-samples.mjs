import {spawn,execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'ignore'});
try{
 for(let i=0;i<80;i++){try{const r=await fetch('http://127.0.0.1:4179/tests/fixtures/academic-report.html');if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 mkdirSync('report-samples',{recursive:true});
 for(const lang of ['es','en']){
  const html=execFileSync('google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--virtual-time-budget=30000','--dump-dom','http://127.0.0.1:4179/tests/fixtures/academic-report.html?lang='+lang],{maxBuffer:24*1024*1024,timeout:90000,stdio:['ignore','pipe','ignore']}).toString();
  const match=html.match(/<pre id="output">data:application\/pdf;base64,([A-Za-z0-9+/=]+)<\/pre>/);
  if(!match)throw Error('Report renderer failed: '+(html.match(/<pre id="output">[\s\S]*?<\/pre>/)?.[0]??html.slice(0,500)));
  const pdf=Buffer.from(match[1],'base64');writeFileSync('report-samples/guion-'+lang+'.pdf',pdf);
  console.log(lang+': '+pdf.length+' bytes');
 }
}finally{vite.kill();}
