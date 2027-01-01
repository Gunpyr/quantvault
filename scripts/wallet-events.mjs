// Level: EIP-1193 wallet events (accountsChanged / chainChanged /
// disconnect). Prior rounds: wallet flips detected by re-reading
// eth_accounts/eth_chainId before a send (round 24), provider pinning
// (round 34). Never tested: the wallet PUSHING a change while idle.
// The app subscribed to no events, so after switching account/chain or
// disconnecting in the wallet it still displayed "Wallet connected
// Account: A" — and worse, eth_accounts can still LIST A (authorized)
// after the active account switched to B, so assertWalletCurrent's
// some() check passed and a send went out from A, the account the
// user had just switched away from. accountsChanged is the only
// signal of which account is active. Stubbed wallet + RPC; no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,260))};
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
const HASH='0x'+'ab'.repeat(32), BH='0x'+'11'.repeat(32);
const A='0x2222222222222222222222222222222222222222';
const B='0x3333333333333333333333333333333333333333';
const TS=Math.floor(Date.now()/1000)-60;

async function page(cfg={}){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__sends=[];window.__reqAccts=0;window.__chain='0xc4';
    window.__active=cfg.a;window.__authorized=[cfg.a];
    const listeners={};
    window.__emit=(ev,...args)=>{(listeners[ev]||[]).forEach(f=>f(...args))};
    window.ethereum={
      on:cfg.onThrows?()=>{throw new Error('on() wedged')}:(ev,f)=>{(listeners[ev]=listeners[ev]||[]).push(f)},
      removeListener:(ev,f)=>{listeners[ev]=(listeners[ev]||[]).filter(x=>x!==f)},
      request:async({method,params})=>{
        if(method==='eth_chainId')return window.__chain;
        if(method==='wallet_switchEthereumChain'){window.__chain='0xc4';return null}
        if(method==='eth_requestAccounts'){window.__reqAccts++;
          return window.__active?[window.__active]:[]}
        if(method==='eth_accounts')return window.__authorized;
        if(method==='eth_estimateGas')return '0x493e0';
        if(method==='eth_sendTransaction'){window.__sends.push(params[0].from);return cfg.hash}
        throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      const reply=result=>({ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})});
      if(body.method==='eth_chainId')return reply('0xc4');
      if(body.method==='eth_call')return reply('0x'+'0'.repeat(64));
      if(body.method==='eth_getTransactionReceipt')
        return reply({status:'0x1',blockNumber:'0x64',transactionHash:cfg.hash,blockHash:cfg.bh});
      if(body.method==='eth_getBlockByNumber')
        return reply({number:body.params[0],hash:cfg.bh,timestamp:'0x'+cfg.ts.toString(16)});
      if(body.method==='eth_getLogs')return reply([]);
      if(body.method==='eth_blockNumber')return reply('0x1000');
      throw new Error('unexpected rpc '+body.method)};
  },{hash:HASH,bh:BH,ts:TS,a:A,onThrows:!!cfg.onThrows});
  await p.goto(base);await p.waitForTimeout(300);
  await p.click('#gen');await p.fill('#text','wallet events work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#connectWallet');
  await p.waitForFunction(()=>/Wallet connected/.test(document.getElementById('mintOut').textContent),null,{timeout:8000});
  return {ctx,p,errs};
}
const mintOut=p=>p.evaluate(()=>document.getElementById('mintOut').textContent);
async function anchorAndConfirm(p){
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000})
    .catch(()=>{});
  const preview=await p.evaluate(()=>document.getElementById('confirmBody').textContent);
  if(await p.evaluate(()=>document.getElementById('confirmDlg').open))
    await p.click('#confirmSend');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(
    document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
  return preview;
}

// 1. Idle account switch: display stops claiming A is connected, and
//    anchoring reconnects and sends from the new active account B.
{const {ctx,p,errs}=await page();
 await p.evaluate(([a,b])=>{window.__active=b;window.__authorized=[b,a];
   window.__emit('accountsChanged',[b])},[A,B]);
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 const preview=await anchorAndConfirm(p);
 const s=await p.evaluate(()=>({sends:window.__sends,req:window.__reqAccts}));
 const t2=await mintOut(p);
 ok('idle accountsChanged clears stale connection, anchor sends from B',
   /changed|disconnected/i.test(t1)&&!/Wallet connected/.test(t1)&&
   preview.includes(B)&&s.sends.length===1&&s.sends[0].toLowerCase()===B&&
   /ANCHORED/.test(t2)&&!errs.length,
   `t1=${t1.replace(/\n/g,' | ')} sends=${s.sends} errs=${errs}`);
 await ctx.close()}

// 2. Idle disconnect (accountsChanged []): no stale connected claim,
//    passport read fails honestly instead of labelling A's score.
{const {ctx,p,errs}=await page();
 await p.evaluate(()=>{window.__active=null;window.__authorized=[];
   window.__emit('accountsChanged',[])});
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 await p.click('#readPassport');
 await p.waitForFunction(()=>/Passport read failed|Onchain passport/.test(
   document.getElementById('passOut').textContent),null,{timeout:8000}).catch(()=>{});
 const t2=await p.evaluate(()=>document.getElementById('passOut').textContent);
 ok('idle accountsChanged [] disconnects, no stale score',
   /disconnect/i.test(t1)&&/Passport read failed/.test(t2)&&!errs.length,
   `t1=${t1.replace(/\n/g,' | ')} pass=${t2.replace(/\n/g,' | ')}`);
 await ctx.close()}

// 3. Idle chain switch away: display clears; anchoring reconnects
//    (switches back to 196) and sends.
{const {ctx,p,errs}=await page();
 await p.evaluate(()=>{window.__chain='0x1';window.__emit('chainChanged','0x1')});
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 await anchorAndConfirm(p);
 const s=await p.evaluate(()=>window.__sends);
 const t2=await mintOut(p);
 ok('idle chainChanged clears connection, anchor reconnects on 196',
   /chain|network|disconnect/i.test(t1)&&!/Wallet connected/.test(t1)&&
   s.length===1&&/ANCHORED/.test(t2)&&!errs.length,
   `t1=${t1.replace(/\n/g,' | ')} sends=${s.length}`);
 await ctx.close()}

// 4. disconnect event idle: same clearing.
{const {ctx,p,errs}=await page();
 await p.evaluate(()=>{window.__active=null;window.__authorized=[];
   window.__emit('disconnect',{code:4900,message:'disconnected'})});
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 ok('idle disconnect event clears connection',
   /disconnect/i.test(t1)&&!/Wallet connected/.test(t1)&&!errs.length,
   t1.replace(/\n/g,' | '));
 await ctx.close()}

// 5. No-op events (same account, chain 196) keep the connection:
//    anchor sends without re-requesting accounts.
{const {ctx,p,errs}=await page();
 const req0=await p.evaluate(()=>window.__reqAccts);
 await p.evaluate(a=>{window.__emit('accountsChanged',[a.toUpperCase().replace('0X','0x')]);
   window.__emit('chainChanged','0xc4')},A);
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 await anchorAndConfirm(p);
 const s=await p.evaluate(()=>({sends:window.__sends,req:window.__reqAccts}));
 ok('same-account/196 events are no-ops',
   /Wallet connected/.test(t1)&&s.sends.length===1&&s.req===req0&&!errs.length,
   `req ${req0}->${s.req} sends=${s.sends.length}`);
 await ctx.close()}

// 6. Account switch under the confirm dialog while A stays authorized
//    (eth_accounts still lists A): confirming must send NOTHING —
//    the active account is B now, the preview's From: A is stale.
{const {ctx,p,errs}=await page();
 await p.click('#anchorBtn');
 await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000});
 await p.evaluate(([a,b])=>{window.__active=b;window.__authorized=[b,a];
   window.__emit('accountsChanged',[b])},[A,B]);
 await p.waitForTimeout(200);
 await p.click('#confirmSend');
 await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(
   document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
 const s=await p.evaluate(()=>window.__sends);
 const t=await mintOut(p);
 ok('account switch under dialog (A still authorized) sends nothing',
   s.length===0&&/Anchor failed/.test(t)&&/changed|nothing was sent/i.test(t)&&!errs.length,
   `sends=${s} t=${t.replace(/\n/g,' | ')}`);
 await ctx.close()}

// 7. Account switch during the receipt poll: the confirmed verdict
//    stands (tx already sent), but the connection is cleared after,
//    so the next anchor reconnects instead of reusing A.
{const {ctx,p,errs}=await page();
 await p.click('#anchorBtn');
 await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000});
 await p.click('#confirmSend');
 await p.waitForFunction(()=>window.__sends.length===1,null,{timeout:8000});
 await p.evaluate(([a,b])=>{window.__active=b;window.__authorized=[b,a];
   window.__emit('accountsChanged',[b])},[A,B]);
 await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(
   document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
 await p.waitForTimeout(300);
 const t1=await mintOut(p);
 const req0=await p.evaluate(()=>window.__reqAccts);
 // Second anchor of same work: preview must show From: B (reconnected).
 await p.click('#anchorBtn');
 await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000})
   .catch(()=>{});
 const preview=await p.evaluate(()=>document.getElementById('confirmBody').textContent);
 const req1=await p.evaluate(()=>window.__reqAccts);
 if(await p.evaluate(()=>document.getElementById('confirmDlg').open))
   await p.click('#confirmCancel');
 ok('switch during receipt poll: verdict stands, next anchor reconnects as B',
   /ANCHORED/.test(t1)&&preview.includes(B)&&req1>req0&&!errs.length,
   `t1=${t1.split('\n')[0]} req ${req0}->${req1} previewFromB=${preview.includes(B)}`);
 await ctx.close()}

// 8. Malformed event payloads disconnect safely, no page errors.
{const {ctx,p,errs}=await page();
 for(const payload of ['null','"x"','[123]','[null]']){
   // reconnect first if a previous payload disconnected us
   await p.evaluate(()=>{window.__active='0x2222222222222222222222222222222222222222';
     window.__authorized=[window.__active]});
   await p.click('#connectWallet');
   await p.waitForFunction(()=>/Wallet connected/.test(
     document.getElementById('mintOut').textContent),null,{timeout:8000}).catch(()=>{});
   await p.evaluate(pl=>window.__emit('accountsChanged',JSON.parse(pl)),payload);
   await p.waitForTimeout(200);
   const t=await mintOut(p);
   ok(`malformed accountsChanged ${payload} disconnects safely`,
     /disconnect|changed/i.test(t)&&!errs.length,t.replace(/\n/g,' | '));
 }
 await ctx.close()}

// 9. Provider whose on() throws: connect + anchor still work
//    (re-read checks remain the fallback).
{const {ctx,p,errs}=await page({onThrows:true});
 await anchorAndConfirm(p);
 const s=await p.evaluate(()=>window.__sends);
 const t=await mintOut(p);
 ok('throwing provider.on does not break connect/anchor',
   s.length===1&&/ANCHORED/.test(t)&&!errs.length,`sends=${s.length} errs=${errs}`);
 await ctx.close()}

console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
