// Level: algorithmic complexity / hostile-size inputs (ReDoS + parser blowup).
// Prior rounds capped field lengths, proof size, file size and money digits,
// but never asked what a hostile RPC body, a deeply nested JSON value inside
// an existing size cap, or a megabyte-scale paste does to the parsers that
// run BEFORE those caps: fetch().json() with no body cap, recursive normRpc
// quorum comparison, JSON.stringify deep-clone in the tamper test, and
// grapheme segmentation before the passphrase length check. A lying/broken
// RPC (or a hostile proof paste) must not freeze/OOM the tab holding the
// memory-only identity. Stubbed fetch/wallet, no spend.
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
async function page(init){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  if(init)await p.addInitScript(init);
  await p.goto(base);await p.waitForTimeout(250);
  return{ctx,p,errs}}
async function signed(p){
  await p.click('#gen');await p.fill('#text','complexity work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000})}
const outText=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);

// A. Hostile RPC streams an 8MB body per endpoint on the mainnet check.
// The reader must stop at a cap instead of buffering/parsing it all.
{
  const{ctx,p,errs}=await page(()=>{
    window.__pulled=0;
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      if(body.method==='eth_chainId')
        return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:'0xc4'}),
          {headers:{'content-type':'application/json'}});
      let sent=0;const total=8*1024*1024,chunk=new Uint8Array(65536).fill(97);
      const stream=new ReadableStream({pull(c){
        if(sent>=total){c.close();return}
        sent+=chunk.length;window.__pulled+=chunk.length;c.enqueue(chunk)}});
      return new Response(stream,{headers:{'content-type':'application/json'}})}});
  await signed(p);
  const t0=Date.now();await p.click('#onchain');
  await p.waitForFunction(()=>/Mainnet check failed|MAINNET/.test(
    document.getElementById('verifyOut').textContent),null,{timeout:30000});
  const t=await outText(p,'verifyOut'),pulled=await p.evaluate(()=>window.__pulled);
  ok('A huge RPC body: verdict fails closed, never verified',
    /Mainnet check failed/.test(t)&&!/MAINNET VERIFIED/.test(t),t);
  ok('A huge RPC body: download stopped at cap (both endpoints)',
    pulled<3*1024*1024,'pulled='+pulled+' elapsed='+(Date.now()-t0));
  ok('A identity survives',/Identity ready/.test(await outText(p,'idOut')));
  ok('A pageerrors []',errs.length===0,errs.join(';'));
  await ctx.close();
}
// B. Deeply nested RPC result (60k levels) in the quorum comparison:
// normRpc recursion must not stack-overflow into the user-facing output.
{
  const{ctx,p,errs}=await page(()=>{
    let deep=1;for(let i=0;i<60000;i++)deep=[deep];
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      const result=body.method==='eth_chainId'?'0xc4':deep;
      return{ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}}});
  await signed(p);await p.click('#checkAnchor');
  await p.waitForFunction(()=>/Anchor check|NOT ANCHORED|ANCHORED/.test(
    document.getElementById('verifyOut').textContent),null,{timeout:30000});
  const t=await outText(p,'verifyOut');
  ok('B deep RPC result: fails closed',/Anchor check failed/.test(t),t);
  ok('B deep RPC result: no stack-overflow text leaks',!/call stack/i.test(t),t);
  ok('B pageerrors []',errs.length===0,errs.join(';'));
  await ctx.close();
}
// C. Deeply nested proof paste inside the 100k cap, tamper test:
// JSON.stringify deep-clone must not throw uncaught.
{
  const{ctx,p,errs}=await page();
  await p.evaluate(()=>{document.getElementById('proofIn').value=
    '['.repeat(40000)+']'.repeat(40000)});
  await p.click('#tamper');await p.waitForTimeout(500);
  const t=await outText(p,'verifyOut');
  ok('C deep proof paste: tamper answers Invalid proof',/Invalid proof/.test(t),t);
  ok('C pageerrors []',errs.length===0,errs.join(';'));
  // clean control: signed proof still tamper-rejects
  await p.evaluate(()=>{document.getElementById('proofIn').value=''});
  await signed(p);await p.click('#tamper');await p.waitForTimeout(300);
  ok('C clean tamper still rejected',/TAMPER REJECTED/.test(await outText(p,'verifyOut')));
  await ctx.close();
}
// D. Megabyte passphrase: length cap must run before grapheme segmentation.
{
  const{ctx,p,errs}=await page();
  await p.click('#gen');
  await p.evaluate(()=>{document.getElementById('encPass').value=
    'aB3!xY9zQw'.repeat(500000)});
  const t0=Date.now();await p.click('#exportEnc');
  await p.waitForFunction(()=>/Passphrase too long|ENCRYPTED/.test(
    document.getElementById('idOut').textContent),null,{timeout:30000});
  const el=Date.now()-t0,t=await outText(p,'idOut');
  ok('D huge passphrase rejected as too long',/Passphrase too long/.test(t),t);
  ok('D huge passphrase rejected fast (<1500ms)',el<1500,'elapsed='+el);
  ok('D pageerrors []',errs.length===0,errs.join(';'));
  await ctx.close();
}
// E. ReDoS battery: hostile long inputs to every regex-validated field
// must reject in well under a second each (no catastrophic backtracking).
{
  const{ctx,p,errs}=await page();
  await signed(p); // mint parses price/royalty only once a proof exists
  const cases=[
    ['price 1M digits + bang','#price','9'.repeat(1000000)+'!','#mint','#mintOut'],
    ['royalty 1M digits + bang','#royalty','9'.repeat(1000000)+'!','#mint','#mintOut'],
    ['workId 1M hex','#workId','0x'+'a'.repeat(1000000),'#buyLicense','#mintOut'],
    ['importSeed 1M hex','#importSeed','a'.repeat(1000000),'#restore','#idOut'],
    ['coin 1M chars','#coin','https://'+'a'.repeat(1000000)+'.example','#coinBtn','#coinOut'],
    ['guardians 1M chars','#guardians','0x'+'a'.repeat(1000000),'#coinBtn','#coinOut'],
  ];
  for(const[name,field,val,btn,outId]of cases){
    await p.evaluate(([f,v])=>{document.getElementById(f.slice(1)).value=v},[field,val]);
    const t0=Date.now();await p.click(btn);await p.waitForTimeout(120);
    const el=Date.now()-t0,t=await outText(p,outId.slice(1));
    ok('E '+name+' rejects fast',el<1500&&t.length>0&&t.length<2000,
      'elapsed='+el+' outlen='+t.length+' '+t.slice(0,90));
    await p.evaluate(f=>{document.getElementById(f.slice(1)).value=''},field);
  }
  ok('E pageerrors []',errs.length===0,errs.join(';'));
  await ctx.close();
}
// F. Clean control: legit small RPC answers still verify on mainnet
// through the (capped) reader, both endpoints agreeing.
{
  const{ctx,p,errs}=await page(()=>{
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);
      const result=body.method==='eth_chainId'?'0xc4':'0x'+'0'.repeat(63)+'1';
      return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),
        {headers:{'content-type':'application/json'}})}});
  await signed(p);await p.click('#onchain');
  await p.waitForFunction(()=>/MAINNET VERIFIED|Mainnet check failed/.test(
    document.getElementById('verifyOut').textContent),null,{timeout:15000});
  const t=await outText(p,'verifyOut');
  ok('F clean mainnet verify still passes',/MAINNET VERIFIED/.test(t),t);
  ok('F pageerrors []',errs.length===0,errs.join(';'));
  await ctx.close();
}
await b.close();srv.close();
console.log(`PASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
