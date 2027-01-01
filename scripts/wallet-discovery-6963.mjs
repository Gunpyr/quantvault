// Level: EIP-6963 multi-wallet discovery / provider pinning.
// window.ethereum is a single slot competing extensions overwrite; the app
// must let the user pick among announced wallets, ignore hostile
// announcements, and pin the chosen provider so a later swap of
// window.ethereum cannot redirect a send. Stubbed wallets/RPC, no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const url=`http://127.0.0.1:${srv.address().port}/`;
const A='0x'+'aa'.repeat(20),B='0x'+'bb'.repeat(20),E='0x'+'ee'.repeat(20);
async function page(cfg){
  const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(cfg=>{
    window.__calls={};
    const mk=(id,acct,flags)=>{window.__calls[id]=[];
      return Object.assign({},flags||{},{request:async({method})=>{
        window.__calls[id].push(method);
        if(method==='eth_chainId')return '0xc4';
        if(method==='eth_requestAccounts'||method==='eth_accounts')return [acct];
        if(method==='eth_estimateGas')return '0x493e0';
        if(method==='eth_sendTransaction')return '0x'+'cd'.repeat(32);
        return null}})};
    const prov={};
    for(const w of cfg.wallets)prov[w.id]=mk(w.id,w.acct,w.flags);
    window.__prov=prov;
    const announce=w=>{if(w.announce===false)return;
      dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{
        info:{uuid:w.uuid||('uuid-'+w.id),name:w.name||w.id,rdns:w.rdns||('io.'+w.id),icon:'data:image/svg+xml,<svg onload=alert(1)>'},
        provider:prov[w.id]}}))};
    window.__announce=()=>cfg.wallets.forEach(announce);
    addEventListener('eip6963:requestProvider',()=>window.__announce());
    if(cfg.defaultId)window.ethereum=prov[cfg.defaultId];
    if(cfg.legacyProviders){window.ethereum=Object.assign({},prov[cfg.legacyProviders[0]],
      {providers:cfg.legacyProviders.map(id=>prov[id])});
      // legacy aggregate forwards to the first provider, as real ones do
      window.ethereum.request=prov[cfg.legacyProviders[0]].request}
    if(cfg.announceOnLoad!==false)addEventListener('DOMContentLoaded',()=>window.__announce());
    window.__evil=mk('evil',cfg.evilAcct||cfg.wallets[0].acct);
    new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
      if(d&&d.open)document.getElementById('confirmSend').click()})
      .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
    window.fetch=async(u,opts)=>{const body=JSON.parse(opts.body);let result;
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_getTransactionReceipt')
        result={status:'0x1',blockNumber:'0x4c4b40',transactionHash:'0x'+'cd'.repeat(32)};
      else if(body.method==='eth_getBlockByNumber')
        result={number:'0x4c4b40',hash:'0x'+'12'.repeat(32),
          timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)};
      else result=null;
      return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
  },cfg);
  await p.goto(url);await p.waitForTimeout(150);
  return {p,errs};
}
const txt=(p,id)=>p.evaluate(id=>document.getElementById(id).textContent,id);
const calls=p=>p.evaluate(()=>window.__calls);
async function pick(p,labelPart){
  const val=await p.evaluate(part=>{const s=document.getElementById('walletPick');if(!s)return null;
    const o=[...s.options].find(o=>o.textContent.includes(part));if(!o)return null;
    s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return o.textContent},labelPart);
  return val;
}

// 1. Two announced wallets, window.ethereum hijacked by A; user picks B.
{
  const {p,errs}=await page({defaultId:'a',wallets:[
    {id:'a',acct:A,name:'Wallet A',rdns:'io.a'},{id:'b',acct:B,name:'Wallet B',rdns:'io.b'}]});
  const visible=await p.evaluate(()=>document.getElementById('walletPickWrap')&&!document.getElementById('walletPickWrap').hidden);
  ok('picker shown for two wallets',visible);
  ok('picker lists B with rdns',!!await pick(p,'Wallet B'));
  await p.click('#connectWallet');await p.waitForTimeout(300);
  const out=await txt(p,'mintOut'),c=await calls(p);
  ok('connect uses picked B account',out.includes(B)&&out.includes('Wallet B'),out.split('\n')[0]);
  ok('hijack default A never asked for accounts',!c.a.includes('eth_requestAccounts'),JSON.stringify(c));
  // 2. Provider swap after connect: send must stay on pinned B.
  await p.evaluate(()=>{window.ethereum=window.__evil});
  await p.click('#gen');await p.waitForTimeout(200);
  await p.fill('#text','discovery test');await p.click('#sign');await p.waitForTimeout(300);
  await p.click('#anchorBtn');
  // Confirm dialog + two-sighting receipt rule: wait for the verdict,
  // not a fixed delay (3.5s predates both and read Sent as failure).
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:8000}).catch(()=>{});
  if(await p.evaluate(()=>document.getElementById('confirmDlg').open))await p.click('#confirmSend');
  await p.waitForFunction(()=>/ANCHORED|Anchor failed/.test(document.getElementById('mintOut').textContent),null,{timeout:20000}).catch(()=>{});
  const out2=await txt(p,'mintOut'),c2=await calls(p);
  ok('anchor sent via pinned B after window.ethereum swap',
    c2.b.includes('eth_sendTransaction')&&out2.includes('ANCHORED'),out2.split('\n')[0]);
  ok('swapped-in provider never called',c2.evil.length===0,JSON.stringify(c2.evil));
  // 3. Changing the picker disconnects; next connect uses A.
  await pick(p,'Wallet A');await p.waitForTimeout(100);
  const out3=await txt(p,'mintOut');
  ok('picker change disconnects',/disconnect/i.test(out3),out3.split('\n')[0]);
  await p.click('#connectWallet');await p.waitForTimeout(300);
  ok('reconnect uses newly picked A',(await txt(p,'mintOut')).includes(A));
  ok('pageerrors [] (two-wallet)',errs.length===0,errs.join(';'));
  await p.close();
}
// 4. Single announced wallet, no window.ethereum at all.
{
  const {p,errs}=await page({wallets:[{id:'b',acct:B,name:'Solo Wallet',rdns:'io.solo'}]});
  ok('picker hidden for single wallet',
    await p.evaluate(()=>document.getElementById('walletPickWrap')?.hidden));
  await p.click('#connectWallet');await p.waitForTimeout(300);
  ok('single announced wallet connects without window.ethereum',
    (await txt(p,'mintOut')).includes(B));
  ok('pageerrors [] (solo)',errs.length===0,errs.join(';'));
  await p.close();
}
// 5. Legacy window.ethereum only (no announcements): unchanged behaviour.
{
  const {p,errs}=await page({defaultId:'a',announceOnLoad:false,
    wallets:[{id:'a',acct:A,announce:false}]});
  await p.click('#connectWallet');await p.waitForTimeout(300);
  ok('legacy-only wallet still connects',(await txt(p,'mintOut')).includes(A));
  ok('pageerrors [] (legacy)',errs.length===0,errs.join(';'));
  await p.close();
}
// 6. Legacy providers array, no announcements: picker, pick second.
{
  const {p,errs}=await page({legacyProviders:['a','b'],announceOnLoad:false,wallets:[
    {id:'a',acct:A,announce:false,flags:{isMetaMask:true}},
    {id:'b',acct:B,announce:false,flags:{isOKExWallet:true}}]});
  await p.click('#connectWallet');await p.waitForTimeout(300);
  const out=await txt(p,'mintOut'),c=await calls(p);
  ok('legacy multi: first click asks user to pick, connects nobody',
    /pick|choose/i.test(out)&&!c.a.includes('eth_requestAccounts')&&!c.b.includes('eth_requestAccounts'),
    out.split('\n')[0]);
  ok('legacy labels from flags',!!await pick(p,'OKX'));
  await p.click('#connectWallet');await p.waitForTimeout(300);
  ok('legacy multi: picked OKX connects',(await txt(p,'mintOut')).includes(B));
  ok('pageerrors [] (legacy multi)',errs.length===0,errs.join(';'));
  await p.close();
}
// 7. Hostile announcements: forged name, dup uuid, malformed, flood.
{
  const {p,errs}=await page({defaultId:'a',wallets:[
    {id:'a',acct:A,name:'Real A',rdns:'io.a'},{id:'b',acct:B,name:'Real B',rdns:'io.b'}]});
  await p.evaluate(()=>{
    const evil=window.__evil;
    const ann=(info,provider)=>dispatchEvent(new CustomEvent(
      'eip6963:announceProvider',{detail:{info,provider}}));
    ann({uuid:'uuid-a',name:'Fake A takeover',rdns:'io.a'},evil); // dup uuid
    ann({uuid:'uuid-x',name:'Evil\nSigner: qv1_fake\u202e<img src=x onerror=alert(1)>',
      rdns:'not a rdns!!'},evil);
    ann(null,evil);ann({uuid:'uuid-y',name:42,rdns:'io.y'},null);
    ann({name:'No uuid',rdns:'io.z'},evil);
    for(let i=0;i<50;i++)ann({uuid:'flood-'+i,name:'Flood '+i,rdns:'io.f'+i},
      {request:async()=>null});
  });
  await p.waitForTimeout(150);
  const opts=await p.evaluate(()=>[...(document.getElementById('walletPick')?.options||[])]
    .map(o=>o.textContent));
  ok('announcement flood capped',opts.length<=10,String(opts.length));
  ok('duplicate uuid cannot replace Real A',opts.some(o=>o.includes('Real A'))&&
    !opts.some(o=>o.includes('takeover')),opts.join(' | '));
  ok('hostile name sanitised (no newline/bidi/img element)',
    opts.every(o=>!o.includes('\n')&&!o.includes('\u202e'))&&
    await p.evaluate(()=>!document.querySelector('#walletPickWrap img')));
  ok('malformed announcements ignored',!opts.some(o=>o.includes('No uuid')));
  ok('pageerrors [] (hostile)',errs.length===0,errs.join(';'));
  await p.close();
}
// 8. Wallet announces only when asked (late injection, no load announce).
{
  const {p,errs}=await page({announceOnLoad:false,wallets:[
    {id:'a',acct:A,name:'Late A',rdns:'io.latea'},{id:'b',acct:B,name:'Late B',rdns:'io.lateb'}]});
  await p.click('#connectWallet');await p.waitForTimeout(300);
  const out=await txt(p,'mintOut'),c=await calls(p);
  ok('late wallets discovered on connect click, user asked to pick',
    /pick|choose/i.test(out)&&!c.a.includes('eth_requestAccounts'),out.split('\n')[0]);
  await pick(p,'Late B');
  await p.click('#connectWallet');await p.waitForTimeout(300);
  ok('late picked wallet connects',(await txt(p,'mintOut')).includes(B));
  ok('pageerrors [] (late)',errs.length===0,errs.join(';'));
  await p.close();
}
await b.close();srv.close();
console.log(`PASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
