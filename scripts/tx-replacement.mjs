// Level: transaction replacement / cancellation / nonce-gap (mempool
// lifecycle). Prior rounds: wallet-failure (malformed/foreign/reverted
// receipt), receipt-reorg (receipt seen then vanishing/flipping),
// rpc quorum. Never tested: the hash never getting a receipt because
// the user sped it up / cancelled it in the wallet (same nonce, new
// hash), an earlier pending tx blocking its nonce, the tx being
// dropped from the mempool, or the RPCs never seeing the hash at all.
// All of those used to read as a generic 2-minute "not confirmed,
// check the explorer" — inviting a duplicate resend of a license
// payment / anchor that a replacement already completed.
// Stubbed wallet + RPC only; no spend, no deploy.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,240))};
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
const FROM='0x2222222222222222222222222222222222222222';
const TS=Math.floor(Date.now()/1000)-60;
const rc={status:'0x1',blockNumber:'0x64',transactionHash:HASH,blockHash:BH};
const pend=nonce=>({hash:HASH,from:FROM,nonce:'0x'+nonce.toString(16),blockNumber:null,
  to:'0x3333333333333333333333333333333333333333',value:'0x0',gas:'0x493e0'});
// cfg.receipts: one per receipt poll; cfg.txs: one per advisory check
// (both quorum endpoints answer the same element; last repeats).
// cfg.count: account nonce (number) or {xlayer,okx} per-endpoint.
// cfg.extraByUrl: add endpoint-specific fields to the tx object.
async function scenario(cfg){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__receiptCalls=0;window.__txCalls=0;window.__countCalls=0;window.__log=[];
    new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
      if(d&&d.open)document.getElementById('confirmSend').click()})
      .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
    window.ethereum={request:async({method,params})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts')return [cfg.from];
      if(method==='eth_estimateGas')return '0x493e0';
      if(method==='eth_sendTransaction')return cfg.hash;
      throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);let result;
      const ep=String(url).includes('okx')?'okx':'xlayer';
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_getTransactionReceipt'){
        const poll=Math.floor(window.__receiptCalls/2);window.__receiptCalls++;
        result=cfg.receipts[Math.min(poll,cfg.receipts.length-1)]}
      else if(body.method==='eth_getTransactionByHash'){
        const i=Math.floor(window.__txCalls/2);window.__txCalls++;
        result=cfg.txs[Math.min(i,cfg.txs.length-1)];
        if(result&&cfg.extraByUrl)result={...result,
          gasPrice:ep==='okx'?'0x2':'0x1',v:ep==='okx'?'0x1':'0x0'}}
      else if(body.method==='eth_getTransactionCount'){
        window.__countCalls++;
        const c=typeof cfg.count==='object'?cfg.count[ep]:cfg.count;
        result='0x'+c.toString(16)}
      else if(body.method==='eth_getBlockByNumber')
        result={number:body.params[0],hash:cfg.bh,timestamp:'0x'+cfg.ts.toString(16)};
      else if(body.method==='eth_getLogs')result=[];
      else if(body.method==='eth_blockNumber')result='0x1000';
      else throw new Error('unexpected rpc '+body.method);
      return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
  },{hash:HASH,bh:BH,ts:TS,from:FROM,...cfg});
  await p.goto(base);await p.waitForTimeout(300);
  await p.evaluate(()=>{const el=document.getElementById('mintOut');
    new MutationObserver(()=>{const t=el.textContent;
      if(window.__log[window.__log.length-1]!==t)window.__log.push(t)})
      .observe(el,{subtree:true,childList:true,characterData:true})});
  await p.click('#gen');await p.fill('#text','replacement work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(document.getElementById('mintOut').textContent),
    null,{timeout:25000}).catch(()=>{});
  const s=await p.evaluate(()=>({t:document.getElementById('mintOut').textContent,
    log:window.__log.join('\n---\n'),txCalls:window.__txCalls,countCalls:window.__countCalls}));
  await ctx.close();
  return {...s,errs};
}

// 1. Speed-up/cancel: pending seen, hash then unknown, nonce consumed
//    by a different tx -> stop early, replaced wording, no resend.
{const s=await scenario({receipts:[null],txs:[pend(5),null,null],count:6});
 ok('replaced/cancelled stops with do-not-resend wording',
   /replaced or cancelled/.test(s.t)&&/do not resend|resending could duplicate/i.test(s.t)&&!/ANCHORED/.test(s.t),
   s.t.replace(/\n/g,' | '))}
// 2. Nonce gap: queued behind earlier pending tx -> warn, then anchor.
{const s=await scenario({receipts:[null,null,rc,rc],txs:[pend(7)],count:5});
 ok('nonce-gap warning shown, still anchors',
   /queued behind an earlier pending/.test(s.log)&&/ANCHORED/.test(s.t),
   s.log.replace(/\n/g,' | ').slice(-240))}
// 3. Hash never seen by RPCs -> warn do-not-resend, then anchor.
{const s=await scenario({receipts:[null,null,null,null,rc,rc],txs:[null,null],count:5});
 ok('never-seen hash warning shown, still anchors',
   /do not see this transaction yet/.test(s.log)&&/ANCHORED/.test(s.t),
   s.log.replace(/\n/g,' | ').slice(-240))}
// 4. Dropped from mempool (seen, then unknown, nonce still unused)
//    -> warn but keep polling; late receipt still anchors.
{const s=await scenario({receipts:[null,null,null,null,null,null,rc,rc],
   txs:[pend(5),null,null],count:5});
 ok('dropped warning shown, keeps polling, anchors',
   /dropped from the mempool/.test(s.log)&&/ANCHORED/.test(s.t),
   s.log.replace(/\n/g,' | ').slice(-240))}
// 5. Foreign/malformed tx object + inflated count must not forge a
//    replaced verdict.
{const foreign={hash:'0x'+'cd'.repeat(32),from:'0x4444444444444444444444444444444444444444',
   nonce:'0x0',blockNumber:null};
 const s=await scenario({receipts:[null,null,rc,rc],txs:[foreign],count:99});
 ok('foreign tx object cannot forge replaced verdict',
   /ANCHORED/.test(s.t)&&!/replaced or cancelled/.test(s.log),s.t.replace(/\n/g,' | '))}
// 6. Endpoints differing only in extra tx fields (gasPrice/v) agree
//    on the subset; advisory actually ran.
{const s=await scenario({receipts:[null,null,rc,rc],txs:[pend(5)],count:5,extraByUrl:true});
 ok('tx subset quorum ignores extra-field differences',
   /ANCHORED/.test(s.t)&&s.txCalls>=2&&!/disagree/.test(s.log),
   s.txCalls+' tx calls | '+s.t.replace(/\n/g,' | '))}
// 7. Account-nonce disagreement between endpoints is ignored
//    (advisory only), never a false gap/replaced verdict.
{const s=await scenario({receipts:[null,null,rc,rc],txs:[pend(5)],count:{xlayer:5,okx:6}});
 ok('nonce-count disagreement ignored, anchors clean',
   /ANCHORED/.test(s.t)&&!/replaced or cancelled|queued behind/.test(s.log),
   s.t.replace(/\n/g,' | '))}

await b.close();srv.close();
console.log(`PASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
