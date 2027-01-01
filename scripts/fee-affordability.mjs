// Level: transaction cost transparency / fee + balance affordability.
// Prior rounds: preview showed estimated gas UNITS only (round 24
// malformed-estimate handling); the fee in OKB, the wallet balance and
// value+fee total were never shown, and balance was never read at all.
// A user could approve the in-app preview for a 0.01 OKB license with
// 0.005 OKB in the wallet, or under a gas-price spike that landed
// while the confirm dialog sat open, and only learn from a wallet
// rejection. Stubbed wallet + RPC (per-endpoint answers); no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
import {id as selId} from 'ethers';
const sel=s=>selId(s).slice(2,10);
const SEL={works:sel('works(bytes32)')};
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
// gas 300,000 units x 20,000,001 wei = 6,000,000,300,000 wei
const FEE='0.0000060000003';

async function page(cfg={}){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__sends=[];
    // Mutable chain economics, per endpoint where a scenario needs it.
    window.__gasPrice=cfg.gasPrice;      // hex string, or [primary,secondary]
    window.__balance=cfg.balance;        // hex string, or [primary,secondary]
    window.__feeRpcDown=!!cfg.feeRpcDown;
    window.ethereum={on:()=>{},removeListener:()=>{},
      request:async({method,params})=>{
        if(method==='eth_chainId')return '0xc4';
        if(method==='eth_requestAccounts'||method==='eth_accounts')return [cfg.a];
        if(method==='eth_estimateGas'){
          if(cfg.noEstimate)throw new Error('estimate unavailable');
          return '0x493e0'} // 300,000
        if(method==='eth_sendTransaction'){window.__sends.push(params[0]);return cfg.hash}
        throw new Error('unexpected '+method)}};
    const pick=(v,url)=>Array.isArray(v)?(url.includes('okx')?v[1]:v[0]):v;
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      const reply=result=>({ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})});
      if(body.method==='eth_chainId')return reply('0xc4');
      if(body.method==='eth_gasPrice'){
        if(window.__feeRpcDown)throw new Error('down');
        return reply(pick(window.__gasPrice,url))}
      if(body.method==='eth_getBalance'){
        if(window.__feeRpcDown)throw new Error('down');
        return reply(pick(window.__balance,url))}
      if(body.method==='eth_call'){
        const d=body.params[0].data.slice(2,10);
        if(d===cfg.worksSel){
          const to=(body.params[0].to||'').toLowerCase();
          if(!to.startsWith('0xe4a9'))return reply('0x'+'0'.repeat(256));
          const creator='0'.repeat(24)+'1111111111111111111111111111111111111111';
          const bps=(1000).toString(16).padStart(64,'0');
          const price=(10000000000000000n).toString(16).padStart(64,'0'); // 0.01 OKB
          return reply('0x'+creator+bps+'0'.repeat(64)+price)}
        return reply('0x'+'0'.repeat(64))}
      if(body.method==='eth_getTransactionReceipt')
        return reply({status:'0x1',blockNumber:'0x64',transactionHash:cfg.hash,blockHash:cfg.bh});
      if(body.method==='eth_getBlockByNumber')
        return reply({number:body.params[0],hash:cfg.bh,timestamp:'0x'+cfg.ts.toString(16)});
      if(body.method==='eth_getLogs')return reply([]);
      if(body.method==='eth_blockNumber')return reply('0x1000');
      throw new Error('unexpected rpc '+body.method)};
  },{hash:HASH,bh:BH,ts:TS,a:A,worksSel:SEL.works,
     gasPrice:'gasPrice' in cfg?cfg.gasPrice:'0x1312d01', // 20,000,001 wei
     balance:'balance' in cfg?cfg.balance:'0xde0b6b3a7640000', // 1 OKB
     feeRpcDown:cfg.feeRpcDown,noEstimate:cfg.noEstimate});
  await p.goto(base);await p.waitForTimeout(300);
  await p.click('#gen');await p.fill('#text','fee affordability work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#connectWallet');
  await p.waitForFunction(()=>/Wallet connected/.test(document.getElementById('mintOut').textContent),null,{timeout:8000});
  return {ctx,p,errs};
}
const mintOut=p=>p.evaluate(()=>document.getElementById('mintOut').textContent);
const sends=p=>p.evaluate(()=>window.__sends.length);
async function openPreview(p,btn){
  await p.click(btn);
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000}).catch(()=>{});
  const open=await p.evaluate(()=>document.getElementById('confirmDlg').open);
  const preview=open?await p.evaluate(()=>document.getElementById('confirmBody').textContent):'';
  return {open,preview};
}
async function confirmAndSettle(p,rx){
  await p.click('#confirmSend');
  await p.waitForFunction(r=>new RegExp(r).test(document.getElementById('mintOut').textContent),
    rx.source,{timeout:20000}).catch(()=>{});
  return mintOut(p);
}

// 1. Anchor preview prices the fee in OKB exactly and shows balance+total.
{const {ctx,p,errs}=await page();
 const {open,preview}=await openPreview(p,'#anchorBtn');
 ok('preview shows exact estimated fee, balance and total',
   open&&preview.includes('Estimated network fee: ~'+FEE+' OKB')&&
   preview.includes('Wallet balance: 1 OKB')&&
   preview.includes('Estimated total: '+FEE+' OKB')&&!errs.length,
   preview.replace(/\n/g,' | '));
 await p.click('#confirmCancel');await ctx.close()}

// 2. Zero balance, value-0 anchor: preview warns the fee is uncovered.
{const {ctx,p,errs}=await page({balance:'0x0'});
 const {open,preview}=await openPreview(p,'#anchorBtn');
 ok('zero-balance anchor preview warns fee uncovered',
   open&&/balance/i.test(preview)&&/may not cover|not cover|below/i.test(preview)&&!errs.length,
   preview.replace(/\n/g,' | '));
 await p.click('#confirmCancel');await ctx.close()}

// 3. License price above balance: blocked before the dialog, no send,
//    message names balance and price.
{const {ctx,p,errs}=await page({balance:'0x11c37937e08000'}); // 0.005 OKB
 await p.fill('#workId','0x'+'12'.repeat(32));
 const {open}=await openPreview(p,'#buyLicense');
 await p.waitForTimeout(300);
 const t=await mintOut(p);
 ok('license above balance blocked pre-dialog, nothing sent',
   !open&&(await sends(p))===0&&/insufficient/i.test(t)&&
   t.includes('0.005')&&t.includes('0.01')&&!errs.length,
   t.replace(/\n/g,' | '));
 await ctx.close()}

// 4. Balance exactly the price, fee on top uncovered: preview warns.
{const {ctx,p,errs}=await page({balance:'0x2386f26fc10000'}); // 0.01 OKB
 await p.fill('#workId','0x'+'12'.repeat(32));
 const {open,preview}=await openPreview(p,'#buyLicense');
 ok('exact-price balance preview warns fee shortfall',
   open&&preview.includes('Estimated total: 0.0100060000003 OKB')&&
   /may not cover|not cover|below/i.test(preview)&&!errs.length,
   preview.replace(/\n/g,' | '));
 await p.click('#confirmCancel');await ctx.close()}

// 5. Balance drains under the dialog: confirming sends nothing.
{const {ctx,p,errs}=await page();
 await p.fill('#workId','0x'+'12'.repeat(32));
 const {open}=await openPreview(p,'#buyLicense');
 await p.evaluate(()=>{window.__balance='0x11c37937e08000'}); // 0.005
 const t=await confirmAndSettle(p,/License failed/);
 ok('balance drain under dialog aborts, nothing sent',
   open&&(await sends(p))===0&&/insufficient/i.test(t)&&/nothing was sent/i.test(t)&&!errs.length,
   t.replace(/\n/g,' | '));
 await ctx.close()}

// 6. Gas price spikes 100x under the dialog: stale fee preview aborts.
{const {ctx,p,errs}=await page();
 const {open}=await openPreview(p,'#anchorBtn');
 await p.evaluate(()=>{window.__gasPrice='0x'+(2000000100).toString(16)});
 const t=await confirmAndSettle(p,/Anchor failed/);
 ok('gas-price spike under dialog aborts, nothing sent',
   open&&(await sends(p))===0&&/fee/i.test(t)&&/nothing was sent/i.test(t)&&!errs.length,
   t.replace(/\n/g,' | '));
 await ctx.close()}

// 7. Endpoint disagreement: balance takes the lower claim, gas price
//    within 2x takes the higher; wild gas-price disagreement degrades
//    to fee-unavailable instead of a forged number.
{const {ctx,p,errs}=await page({
   balance:['0xde0b6b3a7640000','0x6f05b59d3b20000'], // 1 vs 0.5 OKB
   gasPrice:['0x1312d01','0x2625a02']});              // 20,000,001 vs 40,000,002
 const {preview}=await openPreview(p,'#anchorBtn');
 ok('disagreeing endpoints: lower balance, higher gas price shown',
   preview.includes('Wallet balance: 0.5 OKB')&&
   preview.includes('Estimated network fee: ~0.0000120000006 OKB')&&!errs.length,
   preview.replace(/\n/g,' | '));
 await p.click('#confirmCancel');await ctx.close()}
{const {ctx,p,errs}=await page({gasPrice:['0x1312d01','0x'+(20000001000).toString(16)]});
 const {open,preview}=await openPreview(p,'#anchorBtn');
 const t=await confirmAndSettle(p,/ANCHORED/);
 ok('wild gas-price disagreement: fee unavailable, send still works',
   open&&/Estimated network fee: unavailable/.test(preview)&&
   (await sends(p))===1&&/ANCHORED/.test(t)&&!errs.length,
   preview.replace(/\n/g,' | '));
 await ctx.close()}

// 8. Malformed fee/balance answers degrade, never forge or block.
for(const bad of [true,'1',null,'0xZZ','0x'+'f'.repeat(200)]){
 const {ctx,p,errs}=await page({gasPrice:bad,balance:bad});
 const {open,preview}=await openPreview(p,'#anchorBtn');
 const t=await confirmAndSettle(p,/ANCHORED/);
 ok(`malformed gasPrice/balance ${JSON.stringify(bad)?.slice(0,24)} degrades`,
   open&&/Estimated network fee: unavailable/.test(preview)&&
   /Wallet balance: unavailable/.test(preview)&&
   (await sends(p))===1&&/ANCHORED/.test(t)&&!errs.length,
   preview.replace(/\n/g,' | '));
 await ctx.close()}

// 9. Fee RPCs down entirely: unavailable wording, anchor still sends.
{const {ctx,p,errs}=await page({feeRpcDown:true});
 const {open,preview}=await openPreview(p,'#anchorBtn');
 const t=await confirmAndSettle(p,/ANCHORED/);
 ok('fee RPCs down: unavailable, send unaffected',
   open&&/Estimated network fee: unavailable/.test(preview)&&
   (await sends(p))===1&&/ANCHORED/.test(t)&&!errs.length,
   preview.replace(/\n/g,' | '));
 await ctx.close()}

// 10. No gas estimate: fee unavailable but balance still shown and the
//     balance<value license block still applies.
{const {ctx,p,errs}=await page({noEstimate:true,balance:'0x11c37937e08000'});
 await p.fill('#workId','0x'+'12'.repeat(32));
 const {open}=await openPreview(p,'#buyLicense');
 await p.waitForTimeout(300);
 const t=await mintOut(p);
 ok('no estimate: balance block still applies',
   !open&&(await sends(p))===0&&/insufficient/i.test(t)&&!errs.length,
   t.replace(/\n/g,' | '));
 await ctx.close()}

console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
