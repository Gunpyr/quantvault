// Level: error-recovery dead-end audit. Every failure path must leave the
// user able to recover in the same session (no reload: identity/proof are
// memory-only, so a wedged lock or a reload-only escape destroys them):
// inputs preserved for correction, busy/copy locks released, state intact,
// and the error itself naming the next step. No spend, stubbed wallet/RPC.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext();
const errs=[];
async function page(){
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{window.__clip='';window.__clipMode='ok';
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async t=>{if(window.__clipMode==='fail')throw new Error('denied');window.__clip=t}}});
    document.execCommand=()=>window.__clipMode!=='fail';
    window.__rpcMode='down';
    const realFetch=window.fetch.bind(window);
    window.fetch=async(url,opts)=>{
      if(String(url).includes('xlayer')||String(url).includes('okx.com')){
        if(window.__rpcMode==='down')throw new TypeError('Failed to fetch');
        const body=JSON.parse(opts.body);
        const result=body.method==='eth_chainId'?'0xc4':'0x'+'0'.repeat(63)+'1';
        return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),
          {headers:{'content-type':'application/json'}})}
      return realFetch(url,opts)};
    window.__walletMode='reject';
    window.ethereum={isMetaMask:true,on:()=>{},request:async({method})=>{
      if(method==='eth_chainId')return '0xc4';
      if(method==='eth_requestAccounts'||method==='eth_accounts'){
        if(window.__walletMode==='reject'&&method==='eth_requestAccounts'){
          const e=new Error('User rejected');e.code=4001;throw e}
        return ['0x1111111111111111111111111111111111111111']}
      throw new Error('unexpected '+method)}}});
  await p.goto(base);await p.waitForTimeout(250);return p}
const txt=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);
const val=(p,id)=>p.evaluate(i=>document.getElementById(i).value,id);
const enabled=(p,id)=>p.evaluate(i=>!document.getElementById(i).disabled,id);

// 1. Bad seed restore: input kept for correction, then good seed restores.
{
  const p=await page();
  await p.fill('#importSeed','zz-not-hex');await p.click('#restore');await p.waitForTimeout(200);
  ok('bad seed: error names expected format',
    /Restore failed/.test(await txt(p,'idOut'))&&/64 hex|32 bytes/.test(await txt(p,'idOut')),await txt(p,'idOut'));
  ok('bad seed: typed value preserved for correction',await val(p,'importSeed')==='zz-not-hex');
  await p.fill('#importSeed','11'.repeat(32));await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent),null,{timeout:8000});
  ok('bad seed: corrected seed restores in same session',true);
  ok('bad seed: buttons re-enabled after failure+success',await enabled(p,'gen')&&await enabled(p,'sign'));
  await p.close();
}
// 2. Sign/verify failures keep state; recovery without reload.
{
  const p=await page();
  await p.click('#gen');await p.waitForTimeout(300);
  await p.fill('#title','Recovery Work');await p.click('#sign');await p.waitForTimeout(200);
  ok('empty sign: error, title preserved',
    /paste text|Choose a file/.test(await txt(p,'signOut'))&&await val(p,'title')==='Recovery Work',await txt(p,'signOut'));
  await p.fill('#text','alpha');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('empty sign: filling text then signs',true);
  await p.fill('#proofIn','{not json');await p.click('#verify');await p.waitForTimeout(200);
  const v=await txt(p,'verifyOut');
  ok('bad proof JSON: error tells user how to recover (fix/clear paste)',
    /Verify failed/.test(v)&&/clear|fix|paste/i.test(v),v);
  ok('bad proof JSON: paste preserved for correction',await val(p,'proofIn')==='{not json');
  await p.fill('#proofIn','');await p.click('#verify');await p.waitForTimeout(300);
  ok('bad proof JSON: clearing paste verifies held proof (state intact)',
    /VERIFIED/.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
  await p.close();
}
// 3. Mainnet RPC down, then up: retry succeeds, proof intact.
{
  const p=await page();
  await p.click('#gen');await p.fill('#text','beta');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#onchain');
  await p.waitForFunction(()=>/Mainnet check failed/.test(document.getElementById('verifyOut').textContent),null,{timeout:10000});
  ok('RPC down: failure says retry',/retry/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
  ok('RPC down: onchain button re-enabled',await enabled(p,'onchain'));
  await p.evaluate(()=>{window.__rpcMode='up'});
  await p.click('#onchain');
  await p.waitForFunction(()=>/MAINNET VERIFIED/.test(document.getElementById('verifyOut').textContent),null,{timeout:10000});
  ok('RPC down: retry after recovery verifies',true);
  await p.close();
}
// 4. Wallet rejection, then approval.
{
  const p=await page();
  await p.click('#connectWallet');
  await p.waitForFunction(()=>/Connect failed/.test(document.getElementById('mintOut').textContent),null,{timeout:8000});
  ok('wallet reject: error shown, connect re-enabled',
    /reject/i.test(await txt(p,'mintOut'))&&await enabled(p,'connectWallet'),await txt(p,'mintOut'));
  await p.evaluate(()=>{window.__walletMode='ok'});
  await p.click('#connectWallet');
  await p.waitForFunction(()=>/Wallet connected/.test(document.getElementById('mintOut').textContent),null,{timeout:8000});
  ok('wallet reject: retry connects',true);
  await p.close();
}
// 5. Clipboard failure, then success; copy guard released.
{
  const p=await page();
  await p.click('#gen');await p.waitForTimeout(300);
  await p.evaluate(()=>{window.__clipMode='fail'});
  await p.click('#copySeed');await p.waitForTimeout(300);
  ok('copy fail: honest failure + alternative named',
    /Copy failed/.test(await p.evaluate(()=>document.getElementById('idOutStatus').textContent)),
    await p.evaluate(()=>document.getElementById('idOutStatus').textContent));
  await p.evaluate(()=>{window.__clipMode='ok'});
  await p.click('#copySeed');await p.waitForTimeout(300);
  const clip=await p.evaluate(()=>window.__clip);
  ok('copy fail: retry copies 64-hex seed (guard released)',/^[0-9a-f]{64}$/.test(clip),clip.slice(0,20));
  await p.close();
}
// 6. Encrypted backup: wrong passphrase keeps blob, right one restores.
{
  const p=await page();
  await p.click('#gen');await p.waitForTimeout(300);
  const fp1=(await txt(p,'idOut')).match(/Fingerprint: (qv1_[0-9a-f]+)/)?.[1];
  await p.fill('#encPass','correct horse battery staple');await p.click('#exportEnc');
  await p.waitForFunction(()=>/ENCRYPTED BACKUP/.test(document.getElementById('idOut').textContent),null,{timeout:30000});
  const blob=(await txt(p,'idOut')).match(/\{.*\}/s)[0];
  await p.fill('#encBackup',blob);await p.fill('#encPass','wrong passphrase here');
  await p.click('#restoreEnc');
  await p.waitForFunction(()=>/wrong passphrase/.test(document.getElementById('idOut').textContent),null,{timeout:30000});
  ok('wrong passphrase: blob preserved, passphrase cleared',
    await val(p,'encBackup')===blob&&await val(p,'encPass')==='');
  await p.fill('#encPass','correct horse battery staple');await p.click('#restoreEnc');
  // restoring over a generated (unexported) identity asks first, after decrypt
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:30000});
  await p.click('#confirmSend');
  await p.waitForFunction(f=>document.getElementById('idOut').textContent.includes(f),fp1,{timeout:30000});
  ok('wrong passphrase: correct passphrase restores same identity',true,fp1);
  await p.close();
}
// 7. Confirm dialog that cannot open (showModal throws) must not wedge
// the busy lock: the operation fails closed and the next attempt works.
{
  const p=await page();
  await p.click('#gen');await p.fill('#text','one');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.evaluate(()=>{const d=document.getElementById('confirmDlg');
    d.__origShowModal=d.showModal.bind(d);
    d.showModal=()=>{throw new DOMException('already open','InvalidStateError')}});
  await p.fill('#text','two');await p.click('#sign');await p.waitForTimeout(600);
  ok('dialog cannot open: sign fails closed, buttons re-enabled (no wedge)',
    await enabled(p,'sign')&&await enabled(p,'gen')&&/cancel|kept|failed/i.test(await txt(p,'signOut')),
    await txt(p,'signOut'));
  await p.evaluate(()=>{const d=document.getElementById('confirmDlg');d.showModal=d.__origShowModal});
  await p.click('#sign');await p.waitForTimeout(500);
  const dlg=await p.evaluate(()=>document.getElementById('confirmDlg').open);
  ok('dialog cannot open: next sign reaches confirm again',dlg);
  if(dlg)await p.click('#confirmCancel');
  await p.waitForTimeout(300);
  await p.click('#verify');await p.waitForTimeout(300);
  ok('dialog cannot open: original proof still verifiable',
    /VERIFIED/.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
  await p.close();
}
// 8. File read failure: error names the escape (choose again / clear),
// and clearing + text signs.
{
  const p=await page();
  await p.click('#gen');await p.waitForTimeout(300);
  await p.evaluate(()=>{
    const f=new File(['x'.repeat(64)],'broken.bin');
    Object.defineProperty(f,'arrayBuffer',{value:async()=>{throw new Error('could not read file')}});
    const dt=new DataTransfer();dt.items.add(f);
    const input=document.getElementById('file');input.files=dt.files;
    input.dispatchEvent(new Event('change',{bubbles:true}))});
  await p.waitForTimeout(200);
  await p.click('#sign');await p.waitForTimeout(500);
  const s=await txt(p,'signOut');
  ok('file read fail: error names recovery (choose again / clear file)',
    /could not read|changed while reading/i.test(s)&&/choose|clear/i.test(s),s);
  ok('file read fail: sign re-enabled',await enabled(p,'sign'));
  await p.click('#clearFile');await p.fill('#text','fallback text');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('file read fail: clear + text signs',true);
  await p.close();
}
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
