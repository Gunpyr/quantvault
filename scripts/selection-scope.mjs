// Level: text selection / select-all scope / manual-copy leakage.
// Copy buttons copy exact values, but manual selection is the fallback
// (clipboard API denied, long-press, Ctrl+A in the proof box). If
// select-all inside one output region selects the whole document, a
// user copying their proof by hand also copies a backup seed displayed
// in another output, every heading, and the confirm preview — and
// pastes the seed wherever the proof was going. Earlier rounds covered
// clipboard races, print, share and overscroll, never selection scope.
// No spend; identity/sign are local, wallet untouched.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url));
const html=read('index.html'),workerSrc=read('scrypt-worker.js'),
  manifestRaw=read('manifest.webmanifest'),swSrc=read('sw.js');
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  if(q.url.startsWith('/manifest.webmanifest')){r.writeHead(200,{'content-type':'application/manifest+json'});return r.end(manifestRaw)}
  if(q.url.startsWith('/sw.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(swSrc)}
  if(q.url.startsWith('/assets/')){r.writeHead(200,{'content-type':'image/png'});return r.end(Buffer.alloc(8))}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
async function page(vp={width:1280,height:900}){
  const ctx=await b.newContext({viewport:vp});const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  p.on('dialog',d=>d.dismiss().catch(()=>{}));
  await p.goto(base);await p.waitForTimeout(250);return p}
const selText=p=>p.evaluate(()=>window.getSelection().toString());
async function signedWithSeed(p){
  await p.click('#gen');
  await p.waitForFunction(()=>/fingerprint|qv1_/i.test(document.getElementById('idOut').textContent),null,{timeout:8000}).catch(()=>{});
  await p.click('#exportSeed');
  const seed=(await p.evaluate(()=>document.getElementById('idOut').textContent)).match(/[0-9a-f]{64}/)?.[0];
  await p.fill('#text','selection scope probe work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  return seed}

// 1. Ctrl+A inside the proof output must select only that output.
{
  const p=await page();const seed=await signedWithSeed(p);
  ok('seed displayed for leak probe',!!seed);
  await p.focus('#signOut');await p.keyboard.press('Control+a');
  const s=await selText(p);
  const proof=await p.evaluate(()=>document.getElementById('signOut').textContent);
  ok('Ctrl+A in proof output selects the proof',s.includes('"manifest"')||s.length>1000,'len '+s.length);
  ok('Ctrl+A in proof output does NOT include displayed backup seed',seed&&!s.includes(seed),'len '+s.length);
  ok('Ctrl+A in proof output does not include page headings',!/Skip to signing|Step 1/.test(s),s.slice(0,120));
  ok('selection equals proof output text exactly',s.trim()===proof.trim(),`sel ${s.length} proof ${proof.length}`);
  await p.context().close();
}
// 2. Same for every output region + confirm preview body.
{
  const p=await page();const seed=await signedWithSeed(p);
  for(const id of ['idOut','verifyOut','mintOut','passOut','coinOut']){
    await p.focus('#'+id);await p.keyboard.press('Control+a');
    const s=await selText(p);
    const own=await p.evaluate(i=>document.getElementById(i).textContent,id);
    ok(`Ctrl+A in #${id} scoped to that region`,s.trim()===own.trim(),`sel ${s.length} own ${own.length}`);
    if(id!=='idOut')ok(`Ctrl+A in #${id} excludes seed`,seed&&!s.includes(seed));
  }
  // Confirm dialog preview: open via a stubbed send path is heavy; the
  // element exists hidden — dispatch the keydown path directly instead.
  const dlg=await p.evaluate(()=>{
    const el=document.getElementById('confirmBody');
    el.textContent='Preview line one\nPreview line two';
    document.getElementById('confirmDlg').showModal();
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true}));
    return window.getSelection().toString()});
  ok('Ctrl+A in confirm preview scoped to preview',dlg.trim()==='Preview line one\nPreview line two',dlg.slice(0,120));
  ok('confirm preview selection excludes seed',seed&&!dlg.includes(seed));
  await p.context().close();
}
// 3. Meta+A (macOS) behaves the same.
{
  const p=await page();const seed=await signedWithSeed(p);
  await p.focus('#signOut');
  const s=await p.evaluate(()=>{
    document.getElementById('signOut').dispatchEvent(
      new KeyboardEvent('keydown',{key:'a',metaKey:true,bubbles:true,cancelable:true}));
    return window.getSelection().toString()});
  ok('Meta+A in proof output scoped, no seed',seed&&!s.includes(seed)&&s.length>1000,'len '+s.length);
  await p.context().close();
}
// 4. Select-all in real fields stays native (field-scoped already).
{
  const p=await page();
  await p.fill('#title','Native field title');await p.focus('#title');
  await p.keyboard.press('Control+a');
  const r=await p.evaluate(()=>{const el=document.getElementById('title');
    return {start:el.selectionStart,end:el.selectionEnd,len:el.value.length}});
  ok('Ctrl+A in title input selects field text natively',r.start===0&&r.end===r.len,JSON.stringify(r));
  await p.fill('#text','some work text');await p.focus('#text');
  await p.keyboard.press('Control+a');
  const r2=await p.evaluate(()=>{const el=document.getElementById('text');
    return {start:el.selectionStart,end:el.selectionEnd,len:el.value.length}});
  ok('Ctrl+A in text area selects field text natively',r2.start===0&&r2.end===r2.len,JSON.stringify(r2));
  await p.context().close();
}
// 5. Plain 'a' typing and Ctrl+C path unaffected; selection highlight
//    must be visible (not transparent / same as background).
{
  const p=await page();
  await p.fill('#title','');await p.focus('#title');await p.keyboard.type('abc');
  ok('plain typing unaffected',await p.evaluate(()=>document.getElementById('title').value)==='abc');
  const sel=await p.evaluate(()=>{
    const el=document.getElementById('signOut');
    const cs=getComputedStyle(el,'::selection');
    return {bg:cs.backgroundColor,color:cs.color}});
  ok('selection highlight has a background',sel.bg&&sel.bg!=='transparent'&&sel.bg!=='rgba(0, 0, 0, 0)',JSON.stringify(sel));
  await p.context().close();
}
ok('no page errors',errs.length===0,errs.join('; '));
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
