// Level: background-tab timer throttling / sleep overshoot.
// Prior rounds: receipt-reorg (two-sighting finality), tx-replacement,
// wake-lock static (screen sleep), page-lifecycle/bfcache. Never tested:
// what the 2-minute receipt deadline does when the 2s poll sleep is
// throttled/suspended in a hidden tab and wakes long past the deadline,
// or a receipt first sighted in the last seconds of the window. The
// two-sighting rule needs a confirming poll, but the loop condition was
// checked before the sleep: a first sighting at/after the deadline hit
// `continue`, the deadline had passed, and the app threw the generic
// "not confirmed within 2 minutes" for a transaction it had just seen
// in a block (success OR revert) -- inviting a duplicate resend.
// Simulation: stubbed wallet/RPC, Date.now jumped forward at the first
// receipt poll (wall clock leapt while the poll timer slept, exactly
// what a suspended hidden tab looks like on wake). No spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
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
const HASH='0x'+'ab'.repeat(32), BH1='0x'+'11'.repeat(32), BH2='0x'+'22'.repeat(32);
const TS=Math.floor(Date.now()/1000)-60;
const rc=(status,block,bh)=>({status,blockNumber:block,transactionHash:HASH,blockHash:bh});
async function scenario(cfg){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__receiptCalls=0;window.__offset=0;
    const origNow=Date.now.bind(Date);
    Date.now=()=>origNow()+window.__offset;
    // The leap happens DURING the first 2s poll sleep (frozen tab):
    // when that timer finally fires, wall clock is jumpMs ahead.
    const origST=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...a)=>origST(()=>{
      if(ms===2000&&!window.__jumped){window.__jumped=true;
        window.__offset=cfg.jumpMs||0}
      fn(...a)},ms,...a);
    new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
      if(d&&d.open)document.getElementById('confirmSend').click()})
      .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
    window.ethereum={request:async({method,params})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts')
        return ['0x2222222222222222222222222222222222222222'];
      if(method==='eth_estimateGas')return '0x493e0';
      if(method==='eth_sendTransaction')return cfg.hash
      throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);let result;
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_getTransactionReceipt'){
        const poll=Math.floor(window.__receiptCalls/2);window.__receiptCalls++;
        result=cfg.flap
          ? (poll%2?cfg.seq[1]:cfg.seq[0])
          : cfg.seq[Math.min(poll,cfg.seq.length-1)]}
      else if(body.method==='eth_getBlockByNumber'){
        const blk=cfg.blocks[body.params[0]];
        result=blk?{number:body.params[0],hash:blk.hash,
          timestamp:'0x'+blk.ts.toString(16)}:null}
      else if(body.method==='eth_getLogs')result=[];
      else if(body.method==='eth_blockNumber')result='0x1000';
      else throw new Error('unexpected rpc '+body.method);
      return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
  },{hash:HASH,...cfg});
  await p.goto(base);await p.waitForTimeout(300);
  await p.click('#gen');await p.fill('#text','throttled work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  const t0=Date.now();
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(document.getElementById('mintOut').textContent),null,{timeout:35000});
  const t=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  const calls=await p.evaluate(()=>window.__receiptCalls);
  await ctx.close();
  return {t,calls,errs,elapsed:Date.now()-t0};
}
const blocks={'0x64':{hash:BH1,ts:TS},'0x65':{hash:BH2,ts:TS+2}};

// 1. Wake past deadline, receipt stable: confirming poll must still run.
{const s=await scenario({seq:[rc('0x1','0x64',BH1)],blocks,jumpMs:119500});
 ok('overshoot wake: seen receipt gets confirming poll and anchors',
   /ANCHORED/.test(s.t)&&s.calls>=4,s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 2. Wake past deadline, receipt reverted: report the revert, not generic
//    "not confirmed" (which invites resending a paid action).
{const s=await scenario({seq:[rc('0x0','0x64',BH1)],blocks,jumpMs:119500});
 ok('overshoot wake: reverted receipt reported as reverted',
   /reverted onchain/.test(s.t)&&!/not confirmed/.test(s.t),s.t.replace(/\n/g,' | '))}
// 3. Seen in grace window, then vanishes: grace polls happen, no anchor,
//    and the wait still terminates.
{const s=await scenario({seq:[rc('0x1','0x64',BH1),null],blocks,jumpMs:119500});
 ok('seen-then-vanished in grace: polls continue, no false anchor, terminates',
   !/ANCHORED/.test(s.t)&&/not confirmed/.test(s.t)&&s.calls>=8&&s.elapsed<30000,
   s.calls+' calls '+s.elapsed+'ms | '+s.t.replace(/\n/g,' | '))}
// 4. Flapping receipt (alternating blocks) in grace: extension is bounded,
//    never anchors on alternating sightings.
{const s=await scenario({seq:[rc('0x1','0x64',BH1),rc('0x1','0x65',BH2)],blocks,jumpMs:119500,flap:true});
 ok('flapping receipt in grace: bounded, no anchor',
   !/ANCHORED/.test(s.t)&&s.calls>=8&&s.elapsed<30000,
   s.calls+' calls '+s.elapsed+'ms | '+s.t.replace(/\n/g,' | '))}
// 5. Wake past deadline, receipt not yet visible on the wake poll, then
//    stable: the suspension itself must earn grace polls, not just a
//    first sighting (zero polls ran while the tab was frozen).
{const s=await scenario({seq:[null,rc('0x1','0x64',BH1)],blocks,jumpMs:119500});
 ok('overshoot wake with null first poll: grace polls run and anchor',
   /ANCHORED/.test(s.t)&&s.calls>=6,s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 6. No jump, normal stable receipt: unchanged behaviour.
{const s=await scenario({seq:[rc('0x1','0x64',BH1)],blocks,jumpMs:0});
 ok('normal receipt still anchors',/ANCHORED/.test(s.t)&&s.calls>=4,s.t.replace(/\n/g,' | '))}

// 7. Seed display: hiding the tab hides it immediately, not on the 60s timer.
{const ctx=await b.newContext();const p=await ctx.newPage();
 await p.goto(base);await p.waitForTimeout(300);
 await p.click('#gen');await p.click('#exportSeed');
 const shown=await p.evaluate(()=>document.getElementById('idOut').textContent);
 const seedHex=(shown.match(/[0-9a-f]{64}/)||[])[0];
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'))});
 const after=await p.evaluate(()=>document.getElementById('idOut').textContent);
 ok('seed hides on tab-hide immediately (not 60s timer)',
   !!seedHex&&/hidden for safety/.test(after)&&!after.includes(seedHex),after.slice(0,120));
 await ctx.close()}

// 8. Wallet-wait reminder recomputes elapsed from wall clock after a jump
//    (throttled reminder must not under-report how long it has waited).
{const ctx=await b.newContext();const p=await ctx.newPage();
 await p.addInitScript(()=>{
   window.__offset=0;const origNow=Date.now.bind(Date);
   Date.now=()=>origNow()+window.__offset;
   window.ethereum={request:async({method})=>{
     if(method==='eth_chainId')return '0xc4';
     if(method==='eth_requestAccounts'){window.__offset=65000;
       return new Promise(()=>{})} // wallet prompt hangs (tab away)
     throw new Error('unexpected '+method)}}});
 await p.goto(base);await p.waitForTimeout(300);
 await p.click('#connectWallet');
 await p.waitForTimeout(5800);
 const st=await p.evaluate(()=>document.getElementById('mintOutStatus').textContent);
 const secs=Number((st.match(/\((?:eth_requestAccounts), (\d+)s\)/)||[])[1]);
 ok('wallet reminder reports true wall-clock wait after throttling',
   /Still waiting for your wallet/.test(st)&&secs>=65,secs+'s | '+st.slice(0,140));
 await ctx.close()}

console.log(`timer-throttling PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
