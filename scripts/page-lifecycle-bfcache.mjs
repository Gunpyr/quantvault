// Level: page lifecycle — bfcache restore consistency + navigation during
// an in-flight wallet send. Prior rounds: storage (back-nav was a fresh
// load, no bfcache), autofill (pageshow reset noted to also clear fields
// on bfcache restore, "privacy over convenience"), concurrency/clipboard
// (in-page races). Never tested: what a bfcache restore actually returns
// (identity/proof/seed display survive in the frozen heap, so clearing
// only the form fields protects nothing and silently resets the anchor
// price/royalty to defaults while the signed proof is retained), and
// leaving/reloading while eth_sendTransaction or the receipt poll is in
// flight once the seed is backed up (beforeunload only guarded an
// unexported seed: the tx can still submit, its hash/status are lost,
// and a license/withdraw can be paid twice on return).
// Stubbed wallet + RPC only; no spend, no deploy.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,200))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){
    r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  if(q.url.startsWith('/other')){
    r.writeHead(200,{'content-type':'text/html'});return r.end('<title>other</title>other')}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const HASH='0x'+'ab'.repeat(32);
async function page(cfg={}){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__cfg=cfg;window.__sendStarted=false;window.__txs=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}}});
    if(cfg.autoConfirm)new MutationObserver(()=>{
      const d=document.getElementById('confirmDlg');
      if(d&&d.open)document.getElementById('confirmSend').click()})
      .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
    window.ethereum={request:async({method,params})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts')
        return ['0x2222222222222222222222222222222222222222'];
      if(method==='eth_estimateGas')return '0x493e0';
      if(method==='eth_sendTransaction'){window.__sendStarted=true;
        if(cfg.hangSendMs)await new Promise(r=>setTimeout(r,cfg.hangSendMs));
        window.__txs.push(params[0]);return '0x'+'ab'.repeat(32)}
      throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);let result;
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_getTransactionReceipt')
        result='receipt' in cfg?cfg.receipt
          :{status:'0x1',blockNumber:'0x4c4b40',transactionHash:'0x'+'ab'.repeat(32)};
      else if(body.method==='eth_getBlockByNumber')
        result={number:'0x4c4b40',hash:'0x'+'ef'.repeat(32),
          timestamp:'0x'+(1798694400).toString(16)};
      else if(body.method==='eth_getLogs')result=[];
      else throw new Error('unexpected rpc '+body.method);
      return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
  },cfg);
  await p.goto(base);await p.waitForTimeout(300);
  return {ctx,p,errs,
    txt:id=>p.evaluate(i=>document.getElementById(i).textContent,id),
    val:id=>p.evaluate(i=>document.getElementById(i).value,id),
    set:(id,v)=>p.evaluate(([i,v])=>{document.getElementById(i).value=v},[id,v]),
    beforeUnload:()=>p.evaluate(()=>{
      const e=new Event('beforeunload',{cancelable:true});
      window.dispatchEvent(e);return e.defaultPrevented})};
}
async function signed(s){
  await s.p.click('#gen');await s.p.waitForTimeout(400);
  await s.p.click('#copySeed');await s.p.waitForTimeout(150); // seedSaved (TAINT-1: display-only export no longer disarms)
  await s.set('title','Lifecycle work');await s.set('text','lifecycle body');
  await s.set('price','5');await s.set('royalty','25');
  await s.p.click('#sign');await s.p.waitForTimeout(700);
}

// 1. Synthetic bfcache restore (pageshow persisted=true): the frozen heap
//    returns, so identity/proof/seed display are back; form fields must
//    match that state, not silently reset anchor terms to defaults.
//    Secret entry fields (seed/passphrase) must still clear.
{const s=await page();await signed(s);
 await s.set('guardians','0x'+'11'.repeat(20));
 await s.set('coin','https://example.com/coin');
 await s.set('importSeed','cd'.repeat(32));
 await s.set('encPass','correct horse battery staple');
 await s.p.evaluate(()=>window.dispatchEvent(
   new PageTransitionEvent('pageshow',{persisted:true})));
 await s.p.waitForTimeout(150);
 ok('bfcache restore keeps price 5 (not default 0.01)',await s.val('price')==='5',await s.val('price'));
 ok('bfcache restore keeps royalty 25 (not default 10)',await s.val('royalty')==='25',await s.val('royalty'));
 ok('bfcache restore keeps title/text/guardians/coin',
   await s.val('title')==='Lifecycle work'&&await s.val('text')==='lifecycle body'
   &&(await s.val('guardians')).includes('1111')
   &&await s.val('coin')==='https://example.com/coin');
 ok('bfcache restore clears seed + passphrase entry fields',
   await s.val('importSeed')===''&&await s.val('encPass')==='');
 ok('bfcache restore: signed proof still held (mint preview uses kept terms)',
   await s.p.evaluate(()=>{document.getElementById('mint').click();
     return document.getElementById('mintOut').textContent})
     .then(t=>/License price: 5 OKB, Royalty: 25%/.test(t)));
 ok('no pageerrors (bfcache synthetic)',s.errs.length===0,s.errs.join(';'));
 await s.ctx.close()}

// 2. Fresh load / form-restoration pageshow (persisted=false) still resets
//    every field: autofill-round protection must not regress.
{const s=await page();await signed(s);
 await s.set('guardians','0x'+'11'.repeat(20));
 await s.p.evaluate(()=>window.dispatchEvent(
   new PageTransitionEvent('pageshow',{persisted:false})));
 await s.p.waitForTimeout(150);
 ok('fresh pageshow resets price/royalty/title/text/guardians',
   await s.val('price')==='0.01'&&await s.val('royalty')==='10'
   &&await s.val('title')==='My work'&&await s.val('text')===''
   &&await s.val('guardians')==='');
 await s.ctx.close()}

// 3. Real navigation away and back: record whether bfcache engages; if it
//    does, the same consistency must hold end-to-end (and the exported
//    seed display returning proves field-clearing was not privacy).
{const s=await page();await signed(s);
 await s.p.evaluate(()=>{window.__ps=[];
   addEventListener('pageshow',e=>window.__ps.push(e.persisted))});
 await s.p.goto(base+'other');await s.p.waitForTimeout(400);
 await s.p.goBack();await s.p.waitForTimeout(600);
 const ps=await s.p.evaluate(()=>window.__ps||null).catch(()=>null);
 const persisted=Array.isArray(ps)&&ps[ps.length-1]===true;
 console.log('INFO real back-nav pageshow persisted =',persisted,'events',JSON.stringify(ps));
 if(persisted){
   ok('real bfcache: price/royalty/title retained',
     await s.val('price')==='5'&&await s.val('royalty')==='25'
     &&await s.val('title')==='Lifecycle work',
     await s.val('price')+'/'+await s.val('royalty'));
   ok('real bfcache: identity/proof output retained (heap frozen, not fresh)',
     /Signed|proof/i.test(await s.txt('signOut')));
 }else{
   ok('real back-nav fresh load: fields reset, no identity resurrection',
     await s.val('price')==='0.01'&&await s.val('text')==='');
 }
 ok('no pageerrors (real nav)',s.errs.length===0,s.errs.join(';'));
 await s.ctx.close()}

// 4. Leaving during the wallet send prompt (seed already backed up):
//    beforeunload must warn — the tx may still submit without the page.
{const s=await page({autoConfirm:true,hangSendMs:6000});await signed(s);
 // Round 70: seed saved but proof never copied -- leaving destroys
 // the only proof, so the guard is armed even at idle.
 ok('idle + seed saved, proof unsaved: leave warning armed (Round 70)',
   await s.beforeUnload());
 await s.p.click('#anchorBtn');
 await s.p.waitForFunction(()=>window.__sendStarted,null,{timeout:10000});
 ok('during eth_sendTransaction: leave warning armed',await s.beforeUnload());
 await s.ctx.close()}

// 5. Leaving during the receipt poll (hash shown, confirmation pending):
//    same warning; and at the confirm preview (nothing sent yet) no nag.
{const s=await page({receipt:null});await signed(s);
 await s.p.click('#anchorBtn');
 await s.p.waitForFunction(()=>document.getElementById('confirmDlg').open,
   null,{timeout:10000});
 // Round 70: a pending confirm decision is guarded -- desktop
 // history-Back abandons the app under the modal instead of
 // cancelling it, so leaving must prompt (Stay keeps the dialog).
 ok('confirm preview open, nothing sent: leave warning armed (Round 70)',
   await s.beforeUnload());
 await s.p.click('#confirmSend');
 await s.p.waitForFunction(
   ()=>document.getElementById('mintOut').textContent.includes('Waiting for confirmation'),
   null,{timeout:10000});
 ok('during receipt poll: leave warning armed',await s.beforeUnload());
 ok('receipt poll shows the hash being guarded',
   (await s.txt('mintOut')).includes(HASH));
 await s.ctx.close()}

// 6. A completed send disarms the warning again (no sticky nag).
{const s=await page({autoConfirm:true});await signed(s);
 await s.p.click('#anchorBtn');
 await s.p.waitForFunction(
   ()=>document.getElementById('mintOut').textContent.includes('ANCHORED'),
   null,{timeout:20000});
 // Anchoring does not save the proof JSON, so the guard stays armed
 // for the unsaved proof; copying the proof disarms it (no sticky nag).
 ok('after confirmed send, proof unsaved: still armed (Round 70)',
   await s.beforeUnload());
 await s.p.click('#copyProof');await s.p.waitForTimeout(400);
 ok('after copying proof: leave warning disarmed',!(await s.beforeUnload()));
 ok('no pageerrors (send lifecycle)',s.errs.length===0,s.errs.join(';'));
 await s.ctx.close()}

console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
