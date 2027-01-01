// Level: chain reorg / receipt finality. Prior rounds: wallet-failure
// (malformed/foreign receipt, reverted receipt), rpc quorum (receipt
// subset compare), anchor-timestamp (event block time). Never tested:
// a receipt that is later reorged out, moves block, flips status, or
// whose block is replaced between the receipt and block fetches. The
// first-seen receipt used to be final: ANCHORED / "reverted" was
// declared on one sighting, and the trusted timestamp came from
// whatever block sat at that height when fetched, unchecked against
// the receipt's blockHash.
// Stubbed wallet + RPC only; no spend, no deploy.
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
const rc=(status,block,bh,extra={})=>({status,blockNumber:block,transactionHash:HASH,blockHash:bh,...extra});
// cfg.seq: one receipt per poll (both quorum endpoints answer the same
// element; last element repeats). cfg.blocks: blockNumber -> {hash,ts}.
async function scenario(cfg){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__receiptCalls=0;window.__txs=[];
    new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
      if(d&&d.open)document.getElementById('confirmSend').click()})
      .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
    window.ethereum={request:async({method,params})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts')
        return ['0x2222222222222222222222222222222222222222'];
      if(method==='eth_estimateGas')return '0x493e0';
      if(method==='eth_sendTransaction'){window.__txs.push(params[0]);return cfg.hash}
      throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);let result;
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_getTransactionReceipt'){
        const poll=Math.floor(window.__receiptCalls/2);window.__receiptCalls++;
        result=cfg.seq[Math.min(poll,cfg.seq.length-1)]}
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
  await p.click('#gen');await p.fill('#text','reorg work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(document.getElementById('mintOut').textContent),null,{timeout:30000});
  const t=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  const calls=await p.evaluate(()=>window.__receiptCalls);
  await ctx.close();
  return {t,calls,errs};
}
const blocks={'0x64':{hash:BH1,ts:TS},'0x65':{hash:BH2,ts:TS+2}};

// 1. Stable receipt: still anchors, but only after a confirming sighting.
{const s=await scenario({seq:[rc('0x1','0x64',BH1)],blocks});
 ok('stable receipt anchors after re-sighting',/ANCHORED/.test(s.t)&&s.calls>=4&&/Trusted timestamp/.test(s.t),s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 2. Reorged out, re-included in a later block: final word is the new block.
{const s=await scenario({seq:[rc('0x1','0x64',BH1),null,rc('0x1','0x65',BH2)],blocks});
 ok('reorg-out then re-include anchors at new block',/ANCHORED/.test(s.t)&&s.calls>=8,s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 3. Reverted sighting reorged into a success: no false "reverted" final.
{const s=await scenario({seq:[rc('0x0','0x64',BH1),rc('0x1','0x65',BH2)],blocks});
 ok('reverted-then-success anchors',/ANCHORED/.test(s.t)&&!/reverted/.test(s.t),s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 4. Success sighting reorged into a revert: no false ANCHORED.
{const s=await scenario({seq:[rc('0x1','0x64',BH1),rc('0x0','0x65',BH2)],blocks});
 ok('success-then-reverted reports reverted',!/ANCHORED/.test(s.t)&&/reverted/.test(s.t),s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 5. Block replaced between receipt and block fetch: timestamp from the
//    replacement block must not be presented as the anchor block time.
{const s=await scenario({seq:[rc('0x1','0x64',BH1)],
   blocks:{'0x64':{hash:BH2,ts:TS}}});
 ok('block-hash mismatch drops trusted timestamp',/ANCHORED/.test(s.t)&&!/Trusted timestamp/.test(s.t),s.t.replace(/\n/g,' | '))}
// 6. Receipt with no transactionHash is not proof of this tx.
{const noHash=rc('0x1','0x64',BH1);delete noHash.transactionHash;
 const s=await scenario({seq:[noHash,rc('0x1','0x65',BH2)],blocks});
 ok('hashless receipt ignored until real one sticks',/ANCHORED/.test(s.t)&&s.calls>=6,s.calls+' calls | '+s.t.replace(/\n/g,' | '))}
// 7. Receipt vanishes and returns identical: sightings either side of
//    the gap do not combine into finality.
{const s=await scenario({seq:[rc('0x1','0x64',BH1),null,rc('0x1','0x64',BH1)],blocks});
 ok('vanish-and-return needs two fresh sightings',/ANCHORED/.test(s.t)&&s.calls>=8,s.calls+' calls | '+s.t.replace(/\n/g,' | '))}

console.log(`receipt-reorg PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
