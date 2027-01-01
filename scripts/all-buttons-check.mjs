// All-buttons check: drives EVERY button in the shipped UI (28 app
// buttons + 2 confirm-dialog buttons) against a local server with
// stubbed RPC (both endpoints, quorum) and a stubbed wallet. No live
// site, no network, no spend. The previous version was stale and
// false-green: it covered ~10 buttons with pre-roadmap expectations
// ("Local draft", passport score 25, guardian names), ran against the
// live site, and always exited 0. This version fails if any DOM button
// is not exercised, and exits nonzero on any failure.
import {chromium} from 'playwright-core';
import fs from 'fs';import http from 'http';
import {id as hashId} from 'ethers';
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const worker=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){
    r.writeHead(200,{'content-type':'text/javascript'});return r.end(worker)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1280,height:900}});
await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
let pass=0,fail=0;const fails=[];
const t=(name,ok,detail='')=>{ok?pass++:(fail++,fails.push(name));
  console.log((ok?'PASS':'FAIL'),name,'|',String(detail).replace(/\n/g,' ').slice(0,130))};
const covered=new Set();
const ACCT='0x'+'99'.repeat(20),CRE='0x'+'22'.repeat(20);
const V2='0x0D1eE60cD7d639604575207dB46A2464c2DdF430';
const V1='0xDD37485655735aC8A87d1f6a9e114F58FF662083';
const SEL={works:hashId('works(bytes32)').slice(2,10),
  score:hashId('passportScore(address)').slice(2,10),
  pending:hashId('pendingRotation(address)').slice(2,10),
  successor:hashId('successorAccount(address)').slice(2,10)};
const TOPIC=hashId('Anchored(bytes32,address,bytes32)');
const word=v=>BigInt(v).toString(16).padStart(64,'0');
const addrW=a=>'0'.repeat(24)+a.slice(2);
const ONE='0x'+'0'.repeat(63)+'1';
const HEAD=79935974+5000, BH='0x'+'c1'.repeat(32);
const state={workFound:false,workId:null,logBlock:79935974+2500};
await p.route(/rpc\.xlayer\.tech|xlayerrpc\.okx\.com/,async route=>{
  const body=JSON.parse(route.request().postData());
  const reply=result=>route.fulfill({contentType:'application/json',
    body:JSON.stringify({jsonrpc:'2.0',id:body.id,result})});
  const m=body.method,params=body.params||[];
  if(m==='eth_chainId')return reply('0xc4');
  if(m==='eth_blockNumber')return reply('0x'+HEAD.toString(16));
  if(m==='eth_getTransactionReceipt')return reply({status:'0x1',
    blockNumber:'0x'+HEAD.toString(16),transactionHash:params[0],blockHash:BH});
  if(m==='eth_getBlockByNumber')return reply({number:params[0],hash:BH,
    timestamp:'0x'+(1767225600).toString(16)});
  if(m==='eth_getLogs'){
    const f=params[0],from=parseInt(f.fromBlock,16),to=parseInt(f.toBlock,16);
    const inRange=state.workFound&&state.logBlock>=from&&state.logBlock<=to;
    return reply(inRange?[{address:V2,topics:[TOPIC,state.workId],
      data:'0x'+addrW(CRE)+'0'.repeat(64),
      blockNumber:'0x'+state.logBlock.toString(16),
      transactionHash:'0x'+'a1'.repeat(32),blockHash:BH,logIndex:'0x0'}]:[])}
  if(m==='eth_call'){
    const to=(params[0].to||'').toLowerCase(),d=params[0].data.slice(2,10);
    if(to==='0x786c617965720000000000000000000000000100')return reply(ONE);
    if(d===SEL.works){
      if(state.workFound&&to===V2.toLowerCase())
        return reply('0x'+addrW(CRE)+word(500)+'f'.repeat(64)+word(10000000000000000n));
      return reply('0x'+'0'.repeat(to===V1.toLowerCase()?384:256))}
    if(d===SEL.score)return reply('0x'+word(to===V1.toLowerCase()?3:7));
    if(d===SEL.pending)return reply('0x'+'0'.repeat(448));
    if(d===SEL.successor)return reply('0x'+'0'.repeat(64));
    return reply('0x'+'0'.repeat(64))} // simulations succeed
  return reply(null)});
await p.addInitScript(({ACCT})=>{
  window.__confirmVal=true;
  new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
    if(d&&d.open)document.getElementById(
      window.__confirmVal?'confirmSend':'confirmCancel').click()})
    .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
  let n=0;
  window.ethereum={request:async({method})=>{
    if(method==='eth_chainId')return '0xc4';
    if(method==='eth_requestAccounts'||method==='eth_accounts')return [ACCT];
    if(method==='eth_estimateGas')return '0x493e0';
    if(method==='eth_sendTransaction')return '0x'+(++n).toString(16).padStart(64,'0');
    throw new Error('unexpected wallet '+method)}};
},{ACCT});
await p.goto(base,{waitUntil:'domcontentloaded'});
const txt=async id=>(await p.textContent('#'+id))||'';
const setConfirm=async v=>{await p.evaluate(x=>{window.__confirmVal=x},v);
  covered.add(v?'confirmSend':'confirmCancel')};
async function click(id){covered.add(id);await p.click('#'+id)}
async function clickWait(id,outId,re,timeout=40000){
  await click(id);
  await p.waitForFunction(([o,r])=>new RegExp(r).test(
    document.getElementById(o).textContent),[outId,re.source],{timeout})
    .catch(()=>{});
  await p.waitForFunction(i=>!document.getElementById(i).disabled,id,{timeout})
    .catch(()=>{});
  return txt(outId)}
t('load title',/QuantVault/.test(await p.title()),await p.title());
const domButtons=await p.evaluate(()=>
  [...document.querySelectorAll('button[id]')].map(x=>x.id));
t('DOM button count is 31 (29 app + 2 dialog)',domButtons.length===31,domButtons.join(','));
t('installBtn hidden before beforeinstallprompt',await p.evaluate(()=>document.getElementById('installBtn').hidden));
await p.evaluate(()=>{window.__installPrompts=0;const e=new Event('beforeinstallprompt');
  e.prompt=async()=>{window.__installPrompts++};
  e.userChoice=Promise.resolve({outcome:'accepted',platform:'web'});
  window.dispatchEvent(e)});
t('installBtn shown by beforeinstallprompt',await p.evaluate(()=>!document.getElementById('installBtn').hidden));
await click('installBtn');await p.waitForTimeout(150);
t('installBtn prompts once then hides',await p.evaluate(()=>
  window.__installPrompts===1&&document.getElementById('installBtn').hidden));

// ---- invalid-first paths (fresh state) ----
t('exportSeed no-identity',/Generate identity first/.test(
  await clickWait('exportSeed','idOut',/Generate identity first/)));
t('copySeed no-identity',/Generate identity first/.test(
  await clickWait('copySeed','idOut',/Generate identity first/)));
t('copyEnc no-backup',/Export an encrypted backup first/.test(
  await clickWait('copyEnc','idOut',/Export an encrypted backup first/)));
await p.fill('#importSeed','zz');
t('restore invalid seed',/Restore failed/.test(
  await clickWait('restore','idOut',/Restore failed/)));
await p.fill('#encPass','correct horse battery staple');
t('exportEnc no-identity',/Generate identity first/.test(
  await clickWait('exportEnc','idOut',/Generate identity first/)));
await p.fill('#encBackup','{"bogus":1}');
t('restoreEnc bogus blob (timing-equalised reject)',/not a QuantVault encrypted backup/.test(
  await clickWait('restoreEnc','idOut',/not a QuantVault encrypted backup/,60000)));
t('sign no-identity',/Generate identity first/.test(
  await clickWait('sign','signOut',/Generate identity first/)));
t('copyProof no-proof',/Sign something first/.test(
  await clickWait('copyProof','signOut',/Sign something first/)));
t('shareProof no-proof',/Sign something first/.test(
  await clickWait('shareProof','signOut',/Sign something first/)));
t('verify no-proof',/Sign something or paste/.test(
  await clickWait('verify','verifyOut',/Sign something or paste/)));
t('tamper no-proof',/Sign something first/.test(
  await clickWait('tamper','verifyOut',/Sign something first/)));
t('onchain no-proof',/Sign something first/.test(
  await clickWait('onchain','verifyOut',/Sign something first/)));
t('checkAnchor no-proof',/Sign something or paste/.test(
  await clickWait('checkAnchor','verifyOut',/Sign something or paste/)));
t('mint no-proof',/Sign first/.test(await clickWait('mint','mintOut',/Sign first/)));
t('anchorBtn no-proof',/Sign first/.test(
  await clickWait('anchorBtn','mintOut',/Sign first/)));
await p.fill('#workId','nope');
t('buyLicense bad work id',/Paste a work ID/.test(
  await clickWait('buyLicense','mintOut',/Paste a work ID/)));
t('passport preview zero',/Signed works this session: 0/.test(
  await clickWait('passport','passOut',/Signed works this session: 0/)));
t('connectWallet',/Wallet connected on X Layer/.test(
  await clickWait('connectWallet','mintOut',/Wallet connected/)));
t('readPassport onchain score',/Score \(v2\): 7/.test(
  await clickWait('readPassport','passOut',/Score \(v2\): 7/)) &&
  /Total: 17/.test(await txt('passOut'))); // v3 7 + v2 7 + v1 3
t('withdrawBtn no pending balance',/No pending withdrawal balance/.test(
  await clickWait('withdrawBtn','passOut',/No pending withdrawal balance/)));
await p.fill('#coin','');await p.fill('#guardians','');
t('coinBtn blank',/Enter a coin link/.test(
  await clickWait('coinBtn','coinOut',/Enter a coin link/)));
await p.fill('#coin','http://x.com');
t('coinBtn http rejected',/valid https/.test(
  await clickWait('coinBtn','coinOut',/valid https/)));
await p.fill('#coin','https://example.com/coin');
await p.fill('#guardians','alice,bob,carol');
t('coinBtn guardian names rejected',/wallet addresses/.test(
  await clickWait('coinBtn','coinOut',/wallet addresses/)));
const G=['0x'+'11'.repeat(20),'0x'+'22'.repeat(20),'0x'+'33'.repeat(20)];
await p.fill('#guardians',G[0]+','+G[0]+','+G[1]);
t('coinBtn guardian dup rejected',/distinct/.test(
  await clickWait('coinBtn','coinOut',/distinct/)));
await p.fill('#guardians',G.join(','));
t('coinBtn coin+guardians sent',/Coin set onchain/.test(
  await clickWait('coinBtn','coinOut',/Guardians registered onchain/)));
t('rotRead invalid old account',/old account address/.test(
  await clickWait('rotRead','coinOut',/old account address/)));
t('rotPropose invalid inputs',/old account address/.test(
  await clickWait('rotPropose','coinOut',/old account address/)));
t('rotApprove invalid inputs',/old account address/.test(
  await clickWait('rotApprove','coinOut',/old account address/)));
t('rotExecute invalid inputs',/old account address/.test(
  await clickWait('rotExecute','coinOut',/old account address/)));
await setConfirm(true);
t('rotCancel veto sent',/ROTATION CANCELLED/.test(
  await clickWait('rotCancel','coinOut',/ROTATION CANCELLED/)));

// ---- identity + encrypted backup ----
const id1=await clickWait('gen','idOut',/Identity ready/);
t('gen identity',/Identity ready/.test(id1)&&/qv1_/.test(id1),id1);
const fp1=(id1.match(/qv1_[0-9a-f]+/)||[])[0];
const seedOut=await clickWait('exportSeed','idOut',/BACKUP SEED/);
const seed=(seedOut.match(/[0-9a-f]{64}/)||[])[0];
t('exportSeed valid',!!seed);
await click('copySeed');await p.waitForTimeout(300);
t('copySeed status',/Backup seed copied/.test(await txt('idOutStatus')),
  await txt('idOutStatus'));
await p.fill('#encPass','short');
t('exportEnc weak passphrase',/at least 12 characters/.test(
  await clickWait('exportEnc','idOut',/at least 12 characters/)));
await p.fill('#encPass','correct horse battery staple');
const encOut=await clickWait('exportEnc','idOut',/ENCRYPTED BACKUP/,60000);
const blob=(encOut.match(/\{.*\}/s)||[])[0];
t('exportEnc blob',!!blob&&JSON.parse(blob).kind==='encrypted-seed');
await click('copyEnc');await p.waitForTimeout(300);
t('copyEnc status',/Encrypted backup copied/.test(await txt('idOutStatus')),
  await txt('idOutStatus'));
await p.fill('#encBackup',blob);await p.fill('#encPass','wrong passphrase here');
t('restoreEnc wrong passphrase',/wrong passphrase or damaged backup/.test(
  await clickWait('restoreEnc','idOut',/wrong passphrase/,60000)));

// ---- sign / verify / mainnet / anchor / license ----
await p.fill('#title','My Work');await p.fill('#text','');
t('sign empty rejected',/Choose a file or paste/.test(
  await clickWait('sign','signOut',/Choose a file or paste/)));
await p.fill('#text','hello quantvault');
const signOut=await clickWait('sign','signOut',/Signed/);
t('sign text valid',/Signed/.test(signOut)&&/Proof JSON/.test(signOut));
const proofJson=signOut.slice(signOut.indexOf('{"manifest"'));
let proof;try{proof=JSON.parse(proofJson)}catch{}
t('proof JSON parses',!!proof&&proof.manifest.title==='My Work');
await click('copyProof');await p.waitForTimeout(300);
t('copyProof status',/Proof JSON copied/.test(await txt('signOutStatus')),
  await txt('signOutStatus'));
await click('shareProof');await p.waitForTimeout(500);
t('shareProof status',/shared|copied|Share cancelled/.test(await txt('signOutStatus')),
  await txt('signOutStatus'));
t('verify local',/VERIFIED/.test(await clickWait('verify','verifyOut',/VERIFIED/)));
t('tamper rejected',/TAMPER REJECTED/.test(
  await clickWait('tamper','verifyOut',/TAMPER REJECTED/)));
await p.fill('#proofIn','{bad json');
t('verify bad JSON',/Verify failed/.test(
  await clickWait('verify','verifyOut',/Verify failed/)));
await p.fill('#proofIn',proofJson);
t('verify imported',/VERIFIED/.test(await clickWait('verify','verifyOut',/VERIFIED/)));
await p.fill('#proofIn','');
t('onchain quorum verified',/MAINNET VERIFIED/.test(
  await clickWait('onchain','verifyOut',/MAINNET VERIFIED/)) &&
  /Both X Layer RPCs agreed/.test(await txt('verifyOut')));
t('checkAnchor not anchored',/NOT ANCHORED/.test(
  await clickWait('checkAnchor','verifyOut',/NOT ANCHORED/)));
await p.fill('#price','-5');await p.fill('#royalty','10');
t('mint negative price',/Price must/.test(await clickWait('mint','mintOut',/Price must/)));
await p.fill('#price','2');await p.fill('#royalty','101');
t('mint royalty>100',/Royalty must/.test(
  await clickWait('mint','mintOut',/Royalty must/)));
await p.fill('#price','2.5');await p.fill('#royalty','10');
const mintOut=await clickWait('mint','mintOut',/Anchor preview/);
const workId=(mintOut.match(/Work ID: (0x[0-9a-f]{64})/)||[])[1];
t('mint preview + work id',!!workId&&/2\.5 OKB/.test(mintOut),mintOut);
await setConfirm(false);
t('anchorBtn confirm-cancel sends nothing',/Cancelled before sending/.test(
  await clickWait('anchorBtn','mintOut',/Cancelled before sending/)));
await setConfirm(true);
t('anchorBtn anchored',/ANCHORED on X Layer/.test(
  await clickWait('anchorBtn','mintOut',/ANCHORED on X Layer/)));
state.workFound=true;state.workId=workId;
await p.fill('#workId',workId);
t('buyLicense licensed',/LICENSED/.test(
  await clickWait('buyLicense','mintOut',/LICENSED/)));
t('passport preview 1 work',/Signed works this session: 1/.test(
  await clickWait('passport','passOut',/Signed works this session: 1/)));

// ---- file sign + clearFile ----
await p.setInputFiles('#file',{name:'art.txt',mimeType:'text/plain',
  buffer:Buffer.from('file content here')});
const fileSign=await clickWait('sign','signOut',/Signed/);
t('sign file valid',/Signed/.test(fileSign)&&/art\.txt/.test(fileSign));
t('verify file proof',/VERIFIED/.test(await clickWait('verify','verifyOut',/VERIFIED/)));
await click('clearFile');await p.waitForTimeout(200);
t('clearFile status',/File cleared/.test(await txt('signOutStatus')),
  await txt('signOutStatus'));

// ---- rotation valid paths ----
await p.fill('#rotOld','0x'+'44'.repeat(20));
await p.fill('#rotNew','0x'+'55'.repeat(20));
t('rotRead no pending',/No pending rotation/.test(
  await clickWait('rotRead','coinOut',/No pending rotation/)));
t('rotPropose sent',/ROTATION PROPOSED/.test(
  await clickWait('rotPropose','coinOut',/ROTATION PROPOSED/)));
t('rotApprove sent',/ROTATION APPROVED/.test(
  await clickWait('rotApprove','coinOut',/ROTATION APPROVED/)));
t('rotExecute sent',/ROTATION EXECUTED/.test(
  await clickWait('rotExecute','coinOut',/ROTATION EXECUTED/)));

// ---- restore paths (confirm cancel, then accept) ----
await p.fill('#encBackup',blob);await p.fill('#encPass','correct horse battery staple');
await setConfirm(false);
t('restoreEnc confirm-cancel keeps identity',/Restore cancelled/.test(
  await clickWait('restoreEnc','idOut',/Restore cancelled/,60000)));
await p.fill('#encPass','correct horse battery staple');
await setConfirm(true);
const idEnc=await clickWait('restoreEnc','idOut',/Identity ready/,60000);
t('restoreEnc same fingerprint',idEnc.includes(fp1),idEnc);
await p.fill('#importSeed',seed);
const id2=await clickWait('gen','idOut',/Identity ready/); // gen over restored (saved, 0 works: no confirm)
t('gen again ready',/Identity ready/.test(id2));
await p.fill('#importSeed',seed);
const id3=await clickWait('restore','idOut',/Identity ready/);
t('restore seed same fingerprint',id3.includes(fp1),id3);
// XSS title inert
await p.fill('#title','<img src=x onerror=window.__xss=1>');await p.fill('#text','x');
await clickWait('sign','signOut',/Signed/);
t('XSS title inert',await p.evaluate(()=>
  !window.__xss&&!document.querySelector('#signOut img')));
t('page errors none',errs.length===0,errs.join(';'));
const uncovered=domButtons.filter(id=>!covered.has(id));
t('every DOM button exercised',uncovered.length===0,'uncovered: '+uncovered.join(','));
console.log(`\nTOTAL PASS ${pass} FAIL ${fail}`+
  (fails.length?' fails: '+fails.join(' | '):''));
await b.close();srv.close();
process.exit(fail?1:0);
