// Level: multi-tab simultaneous send + carried TAINT-1..3 fixes.
// Prior rounds guarded one tab (busyOp, stale preview re-simulation,
// wallet events) but two tabs of the same origin shared nothing: both
// could preview the same license/anchor, and while tab A's wallet
// prompt or receipt poll was pending (simulation still passing, first
// tx unmined), tab B could confirm a duplicate payment. Also verifies
// round 47's unfixed secret-taint findings now that fixes are applied:
// export-display must not disarm the seed-loss guard, a displayed seed
// must auto-hide, and cancelling plain Restore must clear the field.
// Stubbed wallet + RPC; no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){
    r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const HASH='0x'+'ab'.repeat(32),BH='0x'+'11'.repeat(32);
const A='0x2222222222222222222222222222222222222222';
const TS=Math.floor(Date.now()/1000)-60;

async function tab(ctx,cfg={}){
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__sends=[];window.__hangSend=!!cfg.hangSend;
    if(cfg.noLocks)Object.defineProperty(navigator,'locks',{value:undefined,configurable:true});
    window.ethereum={on:()=>{},removeListener:()=>{},
      request:async({method,params})=>{
        if(method==='eth_chainId')return '0xc4';
        if(method==='eth_requestAccounts'||method==='eth_accounts')return [cfg.a];
        if(method==='eth_estimateGas')return '0x493e0';
        if(method==='eth_sendTransaction'){
          window.__sends.push(params[0]);
          if(window.__hangSend)await new Promise(r=>{window.__releaseSend=r});
          return cfg.hash}
        throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      const reply=result=>({ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})});
      if(body.method==='eth_chainId')return reply('0xc4');
      if(body.method==='eth_gasPrice')return reply('0x1312d01');
      if(body.method==='eth_getBalance')return reply('0xde0b6b3a7640000');
      if(body.method==='eth_call')return reply('0x'+'0'.repeat(64));
      if(body.method==='eth_getTransactionReceipt')
        return reply({status:'0x1',blockNumber:'0x64',transactionHash:cfg.hash,blockHash:cfg.bh});
      if(body.method==='eth_getBlockByNumber')
        return reply({number:body.params[0],hash:cfg.bh,timestamp:'0x'+cfg.ts.toString(16)});
      if(body.method==='eth_getLogs')return reply([]);
      if(body.method==='eth_blockNumber')return reply('0x1000');
      throw new Error('unexpected rpc '+body.method)};
  },{hash:HASH,bh:BH,ts:TS,a:A,hangSend:cfg.hangSend,noLocks:cfg.noLocks});
  await p.goto(base);await p.waitForTimeout(300);
  await p.click('#gen');await p.fill('#text','multi tab work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#connectWallet');
  await p.waitForFunction(()=>/Wallet connected/.test(document.getElementById('mintOut').textContent),null,{timeout:8000});
  return {p,errs};
}
const mintOut=p=>p.evaluate(()=>document.getElementById('mintOut').textContent);
const sends=p=>p.evaluate(()=>window.__sends.length);
const dlgOpen=p=>p.evaluate(()=>document.getElementById('confirmDlg').open);
async function tryAnchor(p){
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open||
    /another|other tab|failed/i.test(document.getElementById('mintOut').textContent),
    null,{timeout:8000}).catch(()=>{});
  await p.waitForTimeout(200);
  return {open:await dlgOpen(p),out:await mintOut(p)};
}

// 1-2. Tab A preview open blocks tab B; cancelling A frees B.
{const ctx=await b.newContext({viewport:{width:1000,height:900}});
 const {p:a,errs:ea}=await tab(ctx);const {p:bb,errs:eb}=await tab(ctx);
 const ra=await tryAnchor(a);
 const rb=await tryAnchor(bb);
 ok('tab B blocked while tab A preview open, nothing sent',
   ra.open&&!rb.open&&(await sends(bb))===0&&/another QuantVault tab/i.test(rb.out)&&!ea.length&&!eb.length,
   rb.out.replace(/\n/g,' | '));
 if(rb.open)await bb.click('#confirmCancel');
 await a.click('#confirmCancel');await a.waitForTimeout(300);
 const rb2=await tryAnchor(bb);
 ok('tab B can preview after tab A cancels (lock released)',
   rb2.open&&(await sends(bb))===0,rb2.out.replace(/\n/g,' | '));
 await bb.click('#confirmCancel');
 // 3. Tab A confirmed, wallet prompt hanging: B still blocked; after A
 //    anchors, B is free again.
 await a.evaluate(()=>{window.__hangSend=true});
 const ra2=await tryAnchor(a);
 await a.click('#confirmSend');
 await a.waitForFunction(()=>window.__sends.length===1,null,{timeout:8000});
 const rb3=await tryAnchor(bb);
 ok('tab B blocked while tab A send is in flight, no duplicate send',
   ra2.open&&!rb3.open&&(await sends(bb))===0&&/another QuantVault tab/i.test(rb3.out),
   rb3.out.replace(/\n/g,' | '));
 if(rb3.open)await bb.click('#confirmCancel');
 await a.evaluate(()=>window.__releaseSend());
 await a.waitForFunction(()=>/ANCHORED/.test(document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
 const rb4=await tryAnchor(bb);
 ok('tab B free after tab A anchors',rb4.open&&/ANCHORED/.test(await mintOut(a)));
 await bb.click('#confirmCancel');await ctx.close()}

// 4. Closing the preview tab releases the lock (no stale lease).
{const ctx=await b.newContext({viewport:{width:1000,height:900}});
 const {p:a}=await tab(ctx);const {p:bb}=await tab(ctx);
 const ra=await tryAnchor(a);
 await a.close();await bb.waitForTimeout(400);
 const rb=await tryAnchor(bb);
 ok('closing tab A releases the send lock for tab B',ra.open&&rb.open);
 await bb.click('#confirmCancel');await ctx.close()}

// 5. No Web Locks (older browser): single-tab send still works.
{const ctx=await b.newContext({viewport:{width:1000,height:900}});
 const {p,errs}=await tab(ctx,{noLocks:true});
 const r=await tryAnchor(p);
 await p.click('#confirmSend');
 await p.waitForFunction(()=>/ANCHORED/.test(document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
 ok('without Web Locks the send still completes (documented residual)',
   r.open&&(await sends(p))===1&&/ANCHORED/.test(await mintOut(p))&&!errs.length);
 await ctx.close()}

// 6. TAINT-1: merely displaying the seed must not disarm the overwrite
//    guard; TAINT-2: hiding the tab clears the displayed seed;
//    TAINT-3: cancelling plain Restore clears the pasted seed field.
{const ctx=await b.newContext({viewport:{width:1000,height:900}});
 const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(base);await p.waitForTimeout(300);
 await p.click('#gen');
 await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent),null,{timeout:8000});
 await p.click('#exportSeed');
 const shown=await p.evaluate(()=>document.getElementById('idOut').textContent);
 const seedHex=(shown.match(/[0-9a-f]{64}/)||[])[0];
 ok('export displays the seed',!!seedHex,shown.slice(0,120));
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'))});
 await p.waitForTimeout(200);
 const afterHide=await p.evaluate(()=>document.getElementById('idOut').textContent);
 ok('hiding the tab clears the displayed seed (TAINT-2)',
   !!seedHex&&!afterHide.includes(seedHex)&&/hidden/i.test(afterHide),afterHide.slice(0,160));
 await p.click('#gen');
 await p.waitForTimeout(400);
 const guardDlg=await dlgOpen(p);
 ok('display-only export still warns before overwrite (TAINT-1)',guardDlg);
 if(guardDlg)await p.click('#confirmCancel');
 await p.fill('#importSeed','11'.repeat(32));
 await p.click('#restore');
 await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000}).catch(()=>{});
 if(await dlgOpen(p))await p.click('#confirmCancel');
 await p.waitForTimeout(300);
 const field=await p.evaluate(()=>document.getElementById('importSeed').value);
 ok('cancelling Restore clears the pasted seed field (TAINT-3)',
   field===''&&!errs.length,'field length '+field.length);
 await ctx.close()}

console.log(`\n${pass} pass, ${fail} fail`);
await b.close();srv.close();
process.exit(fail?1:0);
