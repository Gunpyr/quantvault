// Level: layout shift / scroll anchoring (Round 59 CLS-1..6 fix pass).
// Async insertions must not move controls under the user's finger:
// SW update bar overlays, .out/.status reserve height, wallet picker and
// install button reserve their space while hidden, offline label swap
// keeps #onchain width. Live Chromium geometry at mobile width.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url));
const html=read('index.html').toString();
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(read('scrypt-worker.js'))}
  if(q.url.startsWith('/manifest.webmanifest')){r.writeHead(200,{'content-type':'application/manifest+json'});return r.end(read('manifest.webmanifest'))}
  if(q.url.startsWith('/sw.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(read('sw.js'))}
  if(q.url.startsWith('/assets/')){r.writeHead(200,{'content-type':'image/png'});return r.end(Buffer.alloc(8))}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
const ctx=await b.newContext({viewport:{width:375,height:800}});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto(base);await p.waitForTimeout(250);

// CLS-1: update bar insertion + fill moves nothing.
const cls1=await p.evaluate(()=>{
  const y=()=>document.querySelector('h1').getBoundingClientRect().top+scrollY;
  const before=y();
  const bar=document.createElement('div');bar.className='updatebar';
  bar.setAttribute('role','status');document.body.prepend(bar);
  const empty=y();
  const btn=document.createElement('button');btn.textContent='Reload now';
  bar.textContent='A new QuantVault version is ready. Save your seed backup and proof first, then reload. ';
  bar.append(btn);
  const filled=y();const c=getComputedStyle(bar);
  const r={before,empty,filled,pos:c.position,bottom:c.bottom,z:c.zIndex};
  bar.remove();return r});
ok('CLS-1 updatebar is fixed overlay at bottom',cls1.pos==='fixed'&&cls1.bottom==='0px',JSON.stringify(cls1));
ok('CLS-1 updatebar insert+fill shifts page 0px',cls1.empty===cls1.before&&cls1.filled===cls1.before,JSON.stringify(cls1));

// CLS-2: .out height reserved; long verdict / shrink moves nothing below.
const cls2=await p.evaluate(()=>{
  const out=document.querySelector('.out');
  const below=out.closest('.card').nextElementSibling;
  const y=()=>below.getBoundingClientRect().top+scrollY;
  out.textContent='short';const h1=out.getBoundingClientRect().height,y1=y();
  out.textContent='x'.repeat(4000);const h2=out.getBoundingClientRect().height,y2=y();
  out.textContent='';const h3=out.getBoundingClientRect().height,y3=y();
  return{h1,h2,h3,y1,y2,y3}});
ok('CLS-2 .out fixed reserved height 180px',cls2.h1===180&&cls2.h2===180&&cls2.h3===180,JSON.stringify(cls2));
ok('CLS-2 verdict grow/shrink shifts card below 0px',cls2.y1===cls2.y2&&cls2.y2===cls2.y3,JSON.stringify(cls2));

// CLS-3: .status reserves 3 lines.
const cls3=await p.evaluate(()=>{
  const s=document.querySelector('.status');
  const min=getComputedStyle(s).minHeight;
  s.textContent='';const h1=s.getBoundingClientRect().height;
  s.textContent='warning '.repeat(14);const h2=s.getBoundingClientRect().height;
  s.textContent='';return{min,h1,h2}});
ok('CLS-3 .status min-height 56px (3 lines)',cls3.min==='56px',JSON.stringify(cls3));
ok('CLS-3 status empty vs 3-line text same height',cls3.h1===cls3.h2,JSON.stringify(cls3));

// CLS-4: wallet picker space reserved while hidden; reveal moves no buttons.
const cls4=await p.evaluate(()=>{
  const wrap=document.getElementById('walletPickWrap');
  const y=()=>document.getElementById('anchorBtn').getBoundingClientRect().top+scrollY;
  const hiddenH=wrap.getBoundingClientRect().height;
  const vis=getComputedStyle(wrap).visibility;
  const y1=y();wrap.hidden=false;const y2=y();
  wrap.hidden=true;return{hiddenH,vis,y1,y2}});
ok('CLS-4 wallet picker reserves space while hidden',cls4.hiddenH>40&&cls4.vis==='hidden',JSON.stringify(cls4));
ok('CLS-4 wallet picker reveal shifts Anchor 0px',cls4.y1===cls4.y2,JSON.stringify(cls4));

// CLS-5: install button space reserved while hidden; reveal shifts nothing.
const cls5=await p.evaluate(()=>{
  const btn=document.getElementById('installBtn');
  const y=()=>document.querySelector('.hero').getBoundingClientRect().top+scrollY;
  const hiddenH=btn.getBoundingClientRect().height;
  const vis=getComputedStyle(btn).visibility;
  const y1=y();btn.hidden=false;const y2=y();
  btn.hidden=true;return{hiddenH,vis,y1,y2}});
ok('CLS-5 install button reserves space while hidden',cls5.hiddenH>=44&&cls5.vis==='hidden',JSON.stringify(cls5));
ok('CLS-5 install reveal shifts hero 0px',cls5.y1===cls5.y2,JSON.stringify(cls5));

// CLS-6: offline label swap keeps #onchain width.
const cls6=await p.evaluate(()=>{
  const btn=document.getElementById('onchain');
  btn.textContent='Verify on mainnet';const w1=btn.getBoundingClientRect().width;
  btn.textContent='Verify on mainnet (offline)';const w2=btn.getBoundingClientRect().width;
  btn.textContent='Verify on mainnet';
  return{w1,w2,min:getComputedStyle(btn).minWidth}});
ok('CLS-6 #onchain width stable across offline label',cls6.w1===cls6.w2,JSON.stringify(cls6));

// Print: reserved screen height must not clip printed proof.
await p.emulateMedia({media:'print'});
const pr=await p.evaluate(()=>{
  const out=document.querySelector('.out');
  out.textContent='line\n'.repeat(60);
  const c=getComputedStyle(out);
  return{h:out.getBoundingClientRect().height,maxH:c.maxHeight,overflow:c.overflow}});
await p.emulateMedia({media:'screen'});
ok('print .out height auto (no 180px clip)',pr.h>180&&pr.maxH==='none',JSON.stringify(pr));
ok('no page errors',errs.length===0,errs.join('; '));
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
