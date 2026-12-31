// Roadmap 2-4: wallet wiring (stubbed EIP-1193 + RPC), encrypted backup,
// trusted anchor timestamp. No real wallet, no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
import {id as selId,keccak256,toUtf8Bytes} from 'ethers';
const sel=s=>selId(s).slice(2,10);
const SEL={anchor:sel('anchor(uint256,uint16,bytes,bytes,bytes,bytes)'),license:sel('license(bytes32)'),
 works:sel('works(bytes32)'),score:sel('passportScore(address)'),coin:sel('setCoin(string)'),
 guardians:sel('setGuardians(address[3])'),propose:sel('proposeRotation(address,address,bytes32,bytes32)'),
 approve:sel('approveRotation(address)'),execute:sel('executeRotation(address)'),
 cancel:sel('cancelRotation()'),pending:sel('pendingRotation(address)'),successor:sel('successorAccount(address)')};
const word=v=>BigInt(v).toString(16).padStart(64,'0');
const CREATOR='1111111111111111111111111111111111111111';
const worksRet='0x'+CREATOR.padStart(64,'0')+word(1000)+word(0)+word('10000000000000000');
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){
    r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(({SEL,worksRet})=>{
  window.__txs=[];window.__confirm=true;window.__worksExists=true;
  window.__worksFp='0'.repeat(64);window.__worksMh='0'.repeat(64);
  // In-app confirm dialog (Cancel-default): drive it per __confirm flag.
  new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
    if(d&&d.open)document.getElementById(window.__confirm?'confirmSend':'confirmCancel').click()})
    .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
  const acct='0x2222222222222222222222222222222222222222';
  window.ethereum={request:async({method,params})=>{
    if(method==='eth_chainId')return '0xc4';
    if(method==='eth_requestAccounts')return [acct];
    if(method==='eth_accounts')return [acct];
    if(method==='eth_estimateGas')return '0x493e0';
    if(method==='eth_sendTransaction'){window.__txs.push(params[0]);return '0x'+'ab'.repeat(32)}
    throw new Error('unexpected '+method)}};
  const realFetch=window.fetch;
  window.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);let result;
    if(body.method==='eth_chainId')result='0xc4';
    else if(body.method==='eth_call'){const d=body.params[0].data.slice(2,10);
      if(d===SEL.works){const to=(body.params[0].to||'').toLowerCase();const v1=to.startsWith('0xdd37');const v3=to.startsWith('0xe4a9');
        const creator='0'.repeat(24)+'1111111111111111111111111111111111111111';
        const price=(10000000000000000n).toString(16).padStart(64,'0');
        const bps=(1000).toString(16).padStart(64,'0');
        result=!window.__worksExists?'0x'+'0'.repeat(v1?384:256)
          :!v3?'0x'+'0'.repeat(v1?384:256) // v2/v1 absent: work anchored on v3 only
          :'0x'+creator+bps+window.__worksFp+price}
      else if(d===SEL.score)result='0x'+(35).toString(16).padStart(64,'0');
      else if(d===SEL.pending)result='0x'+'66'.repeat(20).padStart(64,'0')+(1893456000).toString(16).padStart(64,'0')+(1).toString(16).padStart(64,'0')+'33'.repeat(20).padStart(64,'0')+'0'.repeat(64)+'0'.repeat(64)+'0'.repeat(64);
      else result='0x'+'0'.repeat(64)}
    else if(body.method==='eth_getTransactionReceipt')result={status:'0x1',blockNumber:'0x4c4b40',transactionHash:'0x'+'ab'.repeat(32)};
    else if(body.method==='eth_blockNumber')result='0x'+(79990000).toString(16);
    else if(body.method==='eth_getBlockByNumber')result={number:body.params[0],hash:'0x'+'ef'.repeat(32),timestamp:'0x'+(1798694400).toString(16)};
    else if(body.method==='eth_getLogs'){const f=body.params[0];
      result=[{address:f.address,topics:f.topics,
        data:'0x'+'0'.repeat(24)+'1111111111111111111111111111111111111111'+window.__worksMh,
        blockNumber:'0x'+(79988000).toString(16),blockHash:'0x'+'ef'.repeat(32),
        transactionHash:'0x'+'cd'.repeat(32),logIndex:'0x0',removed:false}]}
    else throw new Error('unexpected rpc '+body.method);
    return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
},{SEL,worksRet});
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
const txt=async id=>p.textContent('#'+id);
await p.click('#gen');await p.fill('#text','roadmap work');await p.click('#sign');
ok('sign ok',/Signed/.test(await txt('signOut')));
{const so=await txt('signOut');const proof=JSON.parse(so.slice(so.indexOf('{"manifest"')));
 const canon=JSON.stringify(Object.fromEntries(Object.entries(proof.manifest).sort(([a],[b])=>a<b?-1:1)));
 await p.evaluate(([fp,mh])=>{window.__worksFp=fp;window.__worksMh=mh},
   [keccak256('0x'+proof.publicKey).slice(2),keccak256(toUtf8Bytes(canon)).slice(2)])}
// exact decimal parsing
await p.fill('#price','0.0000000000000000001');await p.click('#mint');
ok('19dp price rejected',/exact decimal/.test(await txt('mintOut')));
await p.fill('#price','0.01');await p.fill('#royalty','10.555');await p.click('#mint');
ok('3dp royalty rejected',/Royalty/.test(await txt('mintOut')));
await p.fill('#royalty','10');await p.click('#mint');
ok('preview shows work id',/Work ID: 0x[0-9a-f]{64}/.test(await txt('mintOut')));
// anchor cancel: no send
await p.evaluate(()=>window.__confirm=false);await p.click('#anchorBtn');
await p.waitForFunction(()=>/Cancelled/.test(document.getElementById('mintOut').textContent));
ok('anchor cancel sends nothing',await p.evaluate(()=>window.__txs.length)===0);
// anchor send
await p.evaluate(()=>window.__confirm=true);await p.click('#anchorBtn');
await p.waitForFunction(()=>/ANCHORED/.test(document.getElementById('mintOut').textContent),null,{timeout:15000});
const tx0=await p.evaluate(()=>window.__txs[0]);
ok('anchor tx selector+value0',tx0.data.slice(2,10)===SEL.anchor&&tx0.value==='0x0',tx0.data.slice(0,10));
ok('anchor trusted timestamp shown',/Trusted timestamp \(block time\): 2026-/.test(await txt('mintOut')));
// buy license exact value
await p.fill('#workId','0x'+'12'.repeat(32));await p.click('#buyLicense');
await p.waitForFunction(()=>/LICENSED/.test(document.getElementById('mintOut').textContent),null,{timeout:15000});
const tx1=await p.evaluate(()=>window.__txs[1]);
ok('license tx value exact 0.01 OKB',tx1.data.slice(2,10)===SEL.license&&BigInt(tx1.value)===10000000000000000n,tx1.value);
// nonexistent work
await p.evaluate(()=>window.__worksExists=false);await p.click('#buyLicense');
await p.waitForFunction(()=>/No anchored work/.test(document.getElementById('mintOut').textContent));
ok('nonexistent license no send',await p.evaluate(()=>window.__txs.length)===2);
await p.evaluate(()=>window.__worksExists=true);
// check anchor timestamp via event
await p.click('#checkAnchor');
await p.waitForFunction(()=>/ANCHORED on X Layer/.test(document.getElementById('verifyOut').textContent),null,{timeout:15000});
ok('checkAnchor trusted timestamp',/Trusted timestamp \(anchor block time\)/.test(await txt('verifyOut')));
await p.evaluate(()=>window.__worksExists=false);await p.click('#checkAnchor');
await p.waitForFunction(()=>/NOT ANCHORED/.test(document.getElementById('verifyOut').textContent));
ok('checkAnchor not anchored honest',true);
await p.evaluate(()=>window.__worksExists=true);
// passport read
await p.click('#readPassport');
await p.waitForFunction(()=>/Score \(v2\): 35/.test(document.getElementById('passOut').textContent));
ok('passport onchain score read',true);
// coin + guardians
await p.fill('#guardians','Ada, Bola, Chidi');await p.click('#coinBtn');
await p.waitForFunction(()=>/wallet addresses/.test(document.getElementById('coinOut').textContent));
ok('guardian names rejected',await p.evaluate(()=>window.__txs.length)===2);
await p.fill('#coin','https://example.com/coin');
await p.fill('#guardians','0x'+'33'.repeat(20)+', 0x'+'44'.repeat(20)+', 0x'+'55'.repeat(20));
await p.click('#coinBtn');
await p.waitForFunction(()=>/Guardians registered/.test(document.getElementById('coinOut').textContent),null,{timeout:20000});
const txs=await p.evaluate(()=>window.__txs);
ok('setCoin+setGuardians sent',txs.length===4&&txs[2].data.slice(2,10)===SEL.coin&&txs[3].data.slice(2,10)===SEL.guardians);
ok('guardian rotation live honesty',/Recovery rotation is live on v3/.test(await txt('coinOut')));
await p.fill('#coin','');await p.fill('#guardians','0x'+'22'.repeat(20)+', 0x'+'44'.repeat(20)+', 0x'+'55'.repeat(20));
await p.click('#coinBtn');
await p.waitForFunction(()=>/own guardian/.test(document.getElementById('coinOut').textContent));
ok('self guardian rejected',await p.evaluate(()=>window.__txs.length)===4);

// guardian rotation UI (v2)
await p.fill('#rotOld','0x'+'11'.repeat(20));await p.fill('#rotNew','0x'+'66'.repeat(20));
await p.click('#rotRead');
await p.waitForFunction(()=>/Pending rotation/.test(document.getElementById('coinOut').textContent));
ok('rotRead shows pending + approvals',/Approvals: 1 of 2/.test(await txt('coinOut')));
await p.click('#rotPropose');
await p.waitForFunction(()=>/ROTATION PROPOSED/.test(document.getElementById('coinOut').textContent),null,{timeout:20000});
await p.click('#rotApprove');
await p.waitForFunction(()=>/ROTATION APPROVED/.test(document.getElementById('coinOut').textContent),null,{timeout:20000});
await p.click('#rotExecute');
await p.waitForFunction(()=>/ROTATION EXECUTED/.test(document.getElementById('coinOut').textContent),null,{timeout:20000});
await p.click('#rotCancel');
await p.waitForFunction(()=>/ROTATION CANCELLED/.test(document.getElementById('coinOut').textContent),null,{timeout:20000});
const rtxs=await p.evaluate(()=>window.__txs.slice(4));
ok('rotation tx selectors',rtxs.length===4&&rtxs[0].data.slice(2,10)===SEL.propose&&rtxs[1].data.slice(2,10)===SEL.approve&&rtxs[2].data.slice(2,10)===SEL.execute&&rtxs[3].data.slice(2,10)===SEL.cancel);
ok('rotation txs target v3 contract',rtxs.every(t=>t.to.toLowerCase()==='0xe4a9780d5dfabd2ae5d6fe80f41ed28ee53bcd5a'));
await p.fill('#rotOldFp','0x'+'ab'.repeat(32));await p.fill('#rotNewFp','');
await p.click('#rotPropose');
await p.waitForFunction(()=>/both old and new fingerprints/.test(document.getElementById('coinOut').textContent));
ok('one-sided fingerprint rejected no send',await p.evaluate(()=>window.__txs.length)===8);
await p.fill('#rotOldFp','');
// encrypted backup roundtrip
const fpBefore=(await txt('idOut')).match(/qv1_[0-9a-f]+/)[0];
await p.fill('#encPass','short');await p.click('#exportEnc');
await p.waitForFunction(()=>/at least 12/.test(document.getElementById('idOut').textContent));
ok('short passphrase rejected',true);
await p.fill('#encPass','correct horse battery staple');await p.click('#exportEnc');
await p.waitForFunction(()=>/ENCRYPTED BACKUP/.test(document.getElementById('idOut').textContent),null,{timeout:30000});
const blob=(await txt('idOut')).match(/\{.*\}/s)[0];
ok('encrypted blob shape',JSON.parse(blob).kdf==='scrypt'&&!/[0-9a-f]{64}/.test(blob));
await p.fill('#encBackup',blob);await p.fill('#encPass','wrong passphrase here');await p.click('#restoreEnc');
await p.waitForFunction(()=>/wrong passphrase/.test(document.getElementById('idOut').textContent),null,{timeout:30000});
ok('wrong passphrase rejected',true);
await p.fill('#encPass','correct horse battery staple');await p.click('#restoreEnc');
await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent),null,{timeout:30000});
ok('encrypted restore same fingerprint',(await txt('idOut')).includes(fpBefore));
// no wallet
const p2=await b.newPage();await p2.goto(`http://127.0.0.1:${srv.address().port}/`);
await p2.click('#connectWallet');
await p2.waitForFunction(()=>/No wallet found/.test(document.getElementById('mintOut').textContent));
ok('no-wallet plain error',true);
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
