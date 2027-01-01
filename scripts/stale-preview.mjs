// Level: stale preview / chain state changing while the confirm dialog
// is open. Prior rounds: wallet flips under the dialog (round 24,
// assertWalletCurrent), receipt reorg, tx replacement. Never tested:
// the CONTRACT state the preview was simulated against changing during
// dialog dwell — work anchored from another tab/device (Exists),
// license already bought, withdraw pending drained by a third party
// (anyone may trigger withdraw), rotation vetoed/executed, guardians
// changed elsewhere. sendTx simulated only BEFORE the dialog, so a
// preview that was true when shown sent a now-reverting tx and burned
// gas, with a generic onchain-revert message inviting a retry.
// Stubbed wallet + RPC only; no spend, no deploy.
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
const FROM='0x2222222222222222222222222222222222222222';
const TS=Math.floor(Date.now()/1000)-60;
// cfg.mode at confirm time: 'ok' | 'revert' (both RPCs) | 'down'
// (fetch throws) | 'split' (one RPC reverts, other succeeds).
// cfg.flipBack: revert during dwell, ok again before confirm.
// cfg.cancel: cancel instead of confirm.
async function scenario(cfg){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__sends=0;window.__simCalls=0;window.__mode='ok';
    window.ethereum={request:async({method})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts')return [cfg.from];
      if(method==='eth_estimateGas')return '0x493e0';
      if(method==='eth_sendTransaction'){window.__sends++;return cfg.hash}
      throw new Error('unexpected '+method)}};
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);const ep=String(url).includes('okx')?'okx':'xlayer';
      const reply=result=>({ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})});
      if(body.method==='eth_chainId')return reply('0xc4');
      if(body.method==='eth_call'){
        window.__simCalls++;
        const m=window.__mode;
        if(m==='down')throw new Error('network down');
        if(m==='revert'||(m==='split'&&ep==='okx'))
          return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,
            error:{code:3,message:'execution reverted',data:'0x846ec056'}})};
        return reply('0x'+'0'.repeat(64))}
      if(body.method==='eth_getTransactionReceipt')
        return reply({status:'0x1',blockNumber:'0x64',transactionHash:cfg.hash,blockHash:cfg.bh});
      if(body.method==='eth_getBlockByNumber')
        return reply({number:body.params[0],hash:cfg.bh,timestamp:'0x'+cfg.ts.toString(16)});
      if(body.method==='eth_getLogs')return reply([]);
      if(body.method==='eth_blockNumber')return reply('0x1000');
      throw new Error('unexpected rpc '+body.method)};
  },{hash:HASH,bh:BH,ts:TS,from:FROM});
  await p.goto(base);await p.waitForTimeout(300);
  await p.click('#gen');await p.fill('#text','stale preview work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#anchorBtn');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000});
  const simsAtDialog=await p.evaluate(()=>window.__simCalls);
  // Chain state moves while the user reads the preview.
  if(cfg.mode)await p.evaluate(m=>{window.__mode=m},cfg.mode);
  await p.waitForTimeout(cfg.dwell??400);
  if(cfg.flipBack)await p.evaluate(()=>{window.__mode='ok'});
  await p.click(cfg.cancel?'#confirmCancel':'#confirmSend');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed|Cancelled/.test(
    document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
  const s=await p.evaluate(()=>({t:document.getElementById('mintOut').textContent,
    sends:window.__sends,simCalls:window.__simCalls}));
  await ctx.close();
  return {...s,simsAtDialog,errs};
}

// 1. State flips to reverting under the dialog: nothing sent, honest
//    stale-state wording, no ANCHORED.
{const s=await scenario({mode:'revert'});
 ok('revert-under-dialog sends nothing, stale wording',
   s.sends===0&&!/ANCHORED/.test(s.t)&&/nothing was sent/i.test(s.t)&&
   /changed|would fail/i.test(s.t),`sends=${s.sends} `+s.t.replace(/\n/g,' | '))}
// 2. No flip, long dwell: re-check passes, sends once, anchors; sim
//    ran again after confirm (endpoint calls doubled vs at dialog).
{const s=await scenario({dwell:1500});
 ok('unchanged state after long dwell anchors, re-simulated',
   s.sends===1&&/ANCHORED/.test(s.t)&&s.simCalls>s.simsAtDialog,
   `sends=${s.sends} sims ${s.simsAtDialog}->${s.simCalls} `+s.t.replace(/\n/g,' | '))}
// 3. Flip and flip back before confirm: state at confirm governs.
{const s=await scenario({mode:'revert',flipBack:true});
 ok('state restored before confirm anchors',
   s.sends===1&&/ANCHORED/.test(s.t),`sends=${s.sends} `+s.t.replace(/\n/g,' | '))}
// 4. RPCs unreachable at re-check: fail closed, nothing sent, wording
//    says could-not-recheck (not a forged revert claim).
{const s=await scenario({mode:'down'});
 ok('RPC down at re-check fails closed, nothing sent',
   s.sends===0&&!/ANCHORED/.test(s.t)&&/nothing was sent/i.test(s.t)&&
   /re-check|could not/i.test(s.t),`sends=${s.sends} `+s.t.replace(/\n/g,' | '))}
// 5. Endpoints split at re-check (one revert, one success): quorum
//    disagreement fails closed, nothing sent.
{const s=await scenario({mode:'split'});
 ok('split RPCs at re-check fail closed, nothing sent',
   s.sends===0&&!/ANCHORED/.test(s.t)&&/nothing was sent|disagree/i.test(s.t),
   `sends=${s.sends} `+s.t.replace(/\n/g,' | '))}
// 6. Cancel after flip: still just cancelled, nothing sent.
{const s=await scenario({mode:'revert',cancel:true});
 ok('cancel after flip sends nothing',
   s.sends===0&&/Cancelled|nothing was sent/i.test(s.t),
   `sends=${s.sends} `+s.t.replace(/\n/g,' | '))}

console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
