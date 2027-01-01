// Level: seed re-entry / field confusion (paste + drag vectors).
// TAINT (round 47) tracked the seed VARIABLE to sinks; share-target
// (round 53) refused seed-shaped incoming shares. Never tested: the user
// themselves pasting/dragging their displayed backup seed into a PUBLIC
// field. The seed (64 hex) looks exactly like the public values around
// it -- fingerprint, work ID, SHA-256 title -- so confusion is plausible:
//   title     -> signed into the manifest, shared in every proof copy
//   coin URL  -> stored onchain forever
//   rotOldFp/rotNewFp -> proposeRotation calldata, onchain forever
//   workId    -> sent to both RPC operators in eth_call
// The exact current seed must be refused in all of them, before any
// signing/RPC/wallet step. A seed-SHAPED title that is not the current
// seed (old/paper seed, identity not loaded) gets a confirm, since a
// hash title is legitimate. Text content is hash-only, so sealing the
// seed as the work itself must still sign and must not leak it.
// No spend: RPC intercepted, wallet never reached on guarded paths.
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
const errs=[],rpcBodies=[];
const SEED='11'.repeat(32),OTHER='22'.repeat(32);
async function page(url=base){
  const ctx=await b.newContext({viewport:{width:1280,height:900},
    permissions:['clipboard-read','clipboard-write']});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  p.on('dialog',d=>d.dismiss().catch(()=>{}));
  await p.route(/rpc\.xlayer\.tech|xlayerrpc\.okx\.com/,async route=>{
    const body=route.request().postData()||'';rpcBodies.push(body);
    let id=0;try{id=JSON.parse(body).id}catch{}
    const method=(()=>{try{return JSON.parse(body).method}catch{return ''}})();
    const result=method==='eth_chainId'?'0xc4':'0x'+'0'.repeat(64);
    await route.fulfill({contentType:'application/json',
      body:JSON.stringify({jsonrpc:'2.0',id,result})}).catch(()=>{})});
  await p.goto(url);await p.waitForTimeout(250);return p}
const text=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);
const dlgOpen=p=>p.evaluate(()=>document.getElementById('confirmDlg').open);
async function restore(p){
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/qv1_/i.test(document.getElementById('idOut').textContent),null,{timeout:8000})}

// 1. Title = current seed (exact / 0x+upper / embedded / spaced bytes):
//    signing must refuse and mint no proof carrying the seed.
{
  const p=await page();await restore(p);
  for(const[what,title]of[['exact',SEED],['0x uppercase','0X'+SEED.toUpperCase()],
      ['embedded','my work '+SEED+' final'],
      ['spaced bytes',SEED.match(/../g).join(' ')]]){
    await p.fill('#title',title);await p.fill('#text','seed confusion probe');
    await p.click('#sign');await p.waitForTimeout(400);
    if(await dlgOpen(p)){await p.click('#confirmCancel');await p.waitForTimeout(300)}
    const out=await text(p,'signOut');
    ok(`title seed (${what}) refused at sign`,/backup seed/i.test(out)&&!/Signed/.test(out),out.slice(0,160));
    ok(`title seed (${what}) mints no proof with seed`,!out.includes(SEED)&&!/Proof JSON/.test(out),out.slice(0,120));
  }
  // Real paste vector: copy the seed, paste into title, sign.
  await p.click('#copySeed');await p.waitForTimeout(300);
  await p.fill('#title','');await p.focus('#title');
  await p.keyboard.press('Control+V');await p.waitForTimeout(200);
  const pasted=await p.evaluate(()=>document.getElementById('title').value);
  ok('paste vector lands seed in title field',pasted===SEED,pasted.slice(0,20));
  await p.click('#sign');await p.waitForTimeout(400);
  ok('pasted seed title refused',/backup seed/i.test(await text(p,'signOut')),await text(p,'signOut').then(s=>s.slice(0,140)));
  await p.context().close();
}
// 2. Seed-shaped title that is NOT the current seed: confirm gate.
//    Cancel signs nothing; explicit confirm keeps hash titles possible.
{
  const p=await page();await restore(p);
  await p.fill('#title',OTHER);await p.fill('#text','hash titled work');
  await p.click('#sign');await p.waitForTimeout(500);
  ok('seed-shaped foreign title asks first',await dlgOpen(p));
  if(await dlgOpen(p))await p.click('#confirmCancel');
  await p.waitForTimeout(300);
  ok('cancel signs nothing',!/Signed/.test(await text(p,'signOut')),await text(p,'signOut').then(s=>s.slice(0,140)));
  await p.click('#sign');await p.waitForTimeout(500);
  if(await dlgOpen(p))await p.click('#confirmSend');
  await p.waitForTimeout(600);
  ok('confirmed hash title still signs',/Signed/.test(await text(p,'signOut')),await text(p,'signOut').then(s=>s.slice(0,140)));
  await p.context().close();
}
// 3. Coin URL carrying the seed: refused before wallet/RPC/dialog.
{
  const p=await page();await restore(p);rpcBodies.length=0;
  await p.fill('#coin','https://example.com/coin/'+SEED);
  await p.click('#coinBtn');await p.waitForTimeout(500);
  const out=await text(p,'coinOut');
  ok('coin URL with seed refused',/backup seed/i.test(out),out.slice(0,180));
  ok('coin seed reaches no RPC/dialog',rpcBodies.length===0&&!(await dlgOpen(p)),'rpc='+rpcBodies.length);
  await p.context().close();
}
// 4. Work ID = seed: refused before any RPC eth_call leaks it.
{
  const p=await page();await restore(p);rpcBodies.length=0;
  await p.fill('#workId','0x'+SEED);await p.click('#buyLicense');await p.waitForTimeout(600);
  const out=await text(p,'mintOut');
  ok('workId = seed refused',/backup seed/i.test(out),out.slice(0,180));
  ok('seed never sent to RPC',rpcBodies.length===0&&!rpcBodies.join('').includes(SEED),'rpc='+rpcBodies.length);
  // A non-seed work ID is not blocked by the guard (RPC is attempted).
  rpcBodies.length=0;
  await p.fill('#workId','0x'+OTHER);await p.click('#buyLicense');await p.waitForTimeout(1200);
  ok('non-seed workId still reaches lookup',rpcBodies.length>0,'rpc='+rpcBodies.length);
  await p.context().close();
}
// 5. Rotation fingerprint = seed: refused, no preview/send path.
{
  const p=await page();await restore(p);rpcBodies.length=0;
  await p.fill('#rotOld','0x'+'aa'.repeat(20));
  await p.fill('#rotNew','0x'+'bb'.repeat(20));
  await p.fill('#rotOldFp','0x'+SEED);await p.fill('#rotNewFp','0x'+OTHER);
  await p.click('#rotPropose');await p.waitForTimeout(600);
  const out=await text(p,'coinOut');
  ok('rotation fingerprint = seed refused',/backup seed/i.test(out),out.slice(0,200));
  ok('rotation seed reaches no RPC/dialog',rpcBodies.length===0&&!(await dlgOpen(p)),'rpc='+rpcBodies.length);
  await p.context().close();
}
// 6. Share-target title that is seed-shaped: title dropped with
//    disclosure, text still loads for review, nothing auto-signs.
{
  const p=await page(base+'?title='+OTHER+'&text='+encodeURIComponent('shared work body'));
  const title=await p.evaluate(()=>document.getElementById('title').value);
  const body=await p.evaluate(()=>document.getElementById('text').value);
  const out=await text(p,'signOut');
  ok('shared seed-shaped title not loaded',title==='',title.slice(0,30));
  ok('shared text still loads',body==='shared work body',body.slice(0,40));
  ok('shared title drop disclosed',/seed/i.test(out),out.slice(0,200));
  await p.context().close();
}
// 7. Sealing the seed as the work TEXT is hash-only: must sign, and
//    the proof must not contain the seed.
{
  const p=await page();await restore(p);
  await p.fill('#title','hash only probe');await p.fill('#text',SEED);
  await p.click('#sign');await p.waitForTimeout(600);
  const out=await text(p,'signOut');
  ok('seed as text content signs (hash only)',/Signed/.test(out),out.slice(0,140));
  ok('proof of seed-text contains no seed',!out.toLowerCase().includes(SEED));
  await p.context().close();
}
// 8. Drag vectors: text dropped on a field is the browser's insert
//    (handler must not preventDefault it away); text dropped elsewhere
//    stays prevented so the page never navigates to it.
{
  const p=await page();
  const r=await p.evaluate(()=>{
    const mk=(target)=>{
      const dt=new DataTransfer();dt.setData('text/plain','dragged words');
      const e=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt});
      target.dispatchEvent(e);return e.defaultPrevented};
    return{field:mk(document.getElementById('text')),
      body:mk(document.body)}});
  ok('text drop on field not blocked by file handler',r.field===false,JSON.stringify(r));
  ok('text drop on page body still prevented',r.body===true,JSON.stringify(r));
  await p.context().close();
}
ok('no page errors',errs.length===0,errs.join('; '));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
