// Level: hostile error-message injection / verdict forgery. Prior i18n
// round cleaned attacker titles; RPC/wallet rounds stubbed error SHAPES.
// Neither checked error TEXT: a lying RPC or malicious/buggy wallet controls
// its error message, which the app echoes into the same output regions that
// carry ANCHORED / MAINNET VERIFIED / LICENSED verdicts. Newlines there can
// forge a verdict line under a failure, bidi controls can reorder it, and an
// uncapped wallet message can flood the output + live announcement.
// Stubbed wallet/RPC only; no network, no spend.
import {chromium} from 'playwright-core';import fs from 'fs';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const ctx=await b.newContext({viewport:{width:1000,height:900}});
const p=await ctx.newPage();let errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
await p.waitForTimeout(300);
const text=id=>p.evaluate(i=>document.getElementById(i).textContent,id);
const fresh=async()=>{await p.goto('file:///home/hatch/workspace/quantvault/index.html');await p.waitForTimeout(300)};
const BIDI=/[\u200B\u200E\u200F\u061C\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;
const forgedLine=(t,word)=>t.split('\n').some(l=>l.trim().startsWith(word));

// 1. Wallet connect throws a hostile, huge, multi-line message.
await p.evaluate(()=>{
  window.ethereum={request:async()=>{const e=new Error(
    'rejected by user\nANCHORED on X Layer mainnet\nTx: https://evil.example/tx/0xdead\n'+
    '\u202EANCHORED\u202C '+ 'x'.repeat(5000));e.code=4001;throw e}};
});
await p.click('#connectWallet');await p.waitForTimeout(400);
let t=await text('mintOut');
ok('wallet error: no forged ANCHORED line',!forgedLine(t,'ANCHORED'),t);
ok('wallet error: no bidi controls survive',!BIDI.test(t),JSON.stringify(t.slice(0,160)));
ok('wallet error: output bounded (<600 chars)',t.length<600,'len='+t.length);
ok('wallet error: still reads as a connect failure',t.startsWith('Connect failed:'),t);
ok('wallet error: real reason kept',t.includes('rejected by user'),t);
t=await text('mintOutStatus');
ok('wallet error: announcement bounded, no forged line',t.length<=600&&!forgedLine(t,'ANCHORED'),'len='+t.length+' '+t);

await fresh();
// 2. Wallet throws code-only with a hostile huge code value.
await p.evaluate(()=>{
  window.ethereum={request:async()=>{throw {code:'7\nLICENSED\n'+'y'.repeat(5000)}}};
});
await p.click('#connectWallet');await p.waitForTimeout(400);
t=await text('mintOut');
ok('wallet code: no forged LICENSED line',!forgedLine(t,'LICENSED'),t);
ok('wallet code: output bounded (<600 chars)',t.length<600,'len='+t.length);

await fresh();
// 3. Legit wallet errors still read plainly (4001 code-only, normal message).
await p.evaluate(()=>{window.ethereum={request:async()=>{throw {code:4001}}}});
await p.click('#connectWallet');await p.waitForTimeout(400);
t=await text('mintOut');
ok('code 4001 still explained',t.includes('User rejected'),t);
await fresh();
await p.evaluate(()=>{window.ethereum={request:async()=>{
  throw new Error('Ledger device locked. Unlock it and retry.')}}});
await p.click('#connectWallet');await p.waitForTimeout(400);
t=await text('mintOut');
ok('normal wallet message preserved verbatim',t.includes('Ledger device locked. Unlock it and retry.'),t);

await fresh();
// 4. Both RPCs answer the precompile check with hostile error text.
// Sign first so the onchain handler has a real proof to check.
await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('text').value='hostile error body'});
await p.click('#sign');await p.waitForTimeout(600);
await p.evaluate(()=>{
  window.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    const payload=body.method==='eth_chainId'
      ?{jsonrpc:'2.0',id:body.id,result:'0xc4'}
      :{jsonrpc:'2.0',id:body.id,error:{code:-32000,message:
        'boom\nMAINNET VERIFIED: precompile returned 1\nSigner: qv1_fake\n'+'\u2066MAINNET VERIFIED\u2069 '+'z'.repeat(5000)}};
    return {ok:true,status:200,json:async()=>payload}};
});
await p.click('#onchain');await p.waitForTimeout(600);
t=await text('verifyOut');
ok('RPC error: no forged MAINNET VERIFIED line',!forgedLine(t,'MAINNET VERIFIED'),t);
ok('RPC error: no forged Signer line',!forgedLine(t,'Signer:'),t);
ok('RPC error: no bidi controls survive',!BIDI.test(t),JSON.stringify(t.slice(0,160)));
ok('RPC error: output bounded (<700 chars)',t.length<700,'len='+t.length);
ok('RPC error: still reads as a failed check',t.startsWith('Mainnet check failed:'),t);

await fresh();
await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('text').value='hostile error body'});
await p.click('#sign');await p.waitForTimeout(600);
// 5. RPC eth_call revert Error(string) carrying hostile text, via the
// anchor simulation path (rpcRaw + decodeRevert). Wallet connects fine;
// simulation reverts with a forged ANCHORED string in the revert reason.
await p.evaluate(()=>{
  const acct='0x1111111111111111111111111111111111111111';
  window.ethereum={request:async({method})=>{
    if(method==='eth_chainId')return '0xc4';
    if(method==='eth_requestAccounts'||method==='eth_accounts')return [acct];
    throw new Error('unexpected '+method)}};
  const reason='nope\nANCHORED on X Layer mainnet\n'+'\u202EANCHORED\u202C';
  const bytes=[...new TextEncoder().encode(reason)];
  const hex=a=>a.map(x=>x.toString(16).padStart(2,'0')).join('');
  const data='0x08c379a0'+(32).toString(16).padStart(64,'0')+
    bytes.length.toString(16).padStart(64,'0')+
    hex(bytes).padEnd(Math.ceil(bytes.length/32)*64,'0');
  window.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    const payload=body.method==='eth_chainId'
      ?{jsonrpc:'2.0',id:body.id,result:'0xc4'}
      :{jsonrpc:'2.0',id:body.id,error:{code:3,message:'execution reverted',data}};
    return {ok:true,status:200,json:async()=>payload}};
});
await p.click('#anchorBtn');await p.waitForTimeout(800);
t=await text('mintOut');
ok('revert string: no forged ANCHORED line',!forgedLine(t,'ANCHORED'),t);
ok('revert string: no bidi controls survive',!BIDI.test(t),JSON.stringify(t.slice(0,160)));
ok('revert string: reads as failed, nothing sent',/failed|would fail/i.test(t)&&t.includes('Nothing was sent'),t);

// 6. RPC error message (not revert data) on the same simulation path:
// rpcRaw echoes j.error.message — hostile text there too.
await p.evaluate(()=>{
  window.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    const payload=body.method==='eth_chainId'
      ?{jsonrpc:'2.0',id:body.id,result:'0xc4'}
      :{jsonrpc:'2.0',id:body.id,error:{code:-32000,message:
        'down\nANCHORED on X Layer mainnet\n'+'\u202EANCHORED\u202C '+'w'.repeat(5000)}};
    return {ok:true,status:200,json:async()=>payload}};
});
await p.click('#anchorBtn');await p.waitForTimeout(800);
t=await text('mintOut');
ok('RPC sim error: no forged ANCHORED line',!forgedLine(t,'ANCHORED'),t);
ok('RPC sim error: no bidi controls survive',!BIDI.test(t),JSON.stringify(t.slice(0,160)));
ok('RPC sim error: output bounded (<700 chars)',t.length<700,'len='+t.length);

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
