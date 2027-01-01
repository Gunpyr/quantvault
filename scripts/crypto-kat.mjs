// Crypto KAT level (2026-12-30): Wycheproof ML-DSA-65 vectors (C2SP, fetched live)
// against the exact noble build the app ships, plus app-level encoding/identity
// binding in headless Chromium. No network except vector fetch; RPC stubbed.
import {ml_dsa65, ml_dsa44} from '@noble/post-quantum/ml-dsa.js';
import {chromium} from 'playwright-core';
import fs from 'fs'; import {createHash} from 'node:crypto';
const unhex=h=>h?Uint8Array.from(Buffer.from(h,'hex')):new Uint8Array(0);
const hex=b=>Buffer.from(b).toString('hex');
const eq=(a,b)=>Buffer.from(a).equals(Buffer.from(b));
let pass=0,fail=0;const fails=[];
const t=(name,cond,extra='')=>{cond?pass++:(fail++,fails.push(name+' '+extra));console.log(cond?'PASS':'FAIL',name,extra)};

// --- Wycheproof verify: 210 cases (valid, modified sig, invalid hints,
 // infinity-norm z, boundary, zero pk, bad lengths, ctx>255) ---
const v=await (await fetch('https://raw.githubusercontent.com/C2SP/wycheproof/main/testvectors_v1/mldsa_65_verify_test.json')).json();
let vPass=0,vTotal=0;const vFails=[];
for(const g of v.testGroups)for(const tc of g.tests){
  vTotal++;let ok;
  try{ok=ml_dsa65.verify(unhex(tc.sig),unhex(tc.msg),unhex(g.publicKey),
    tc.ctx!==undefined?{context:unhex(tc.ctx)}:undefined)}
  catch{ok=false} // length/ctx violations throw in noble = rejection; app pre-gates lengths in check()
  if(ok===(tc.result==='valid'))vPass++;else vFails.push(tc.tcId);
}
t(`wycheproof verify ${vPass}/${vTotal}`,vPass===vTotal,'fails:'+vFails.join(','));

// --- Wycheproof sign_seed: keygen pk exact + deterministic/rnd/internal sig exact ---
const s=await (await fetch('https://raw.githubusercontent.com/C2SP/wycheproof/main/testvectors_v1/mldsa_65_sign_seed_test.json')).json();
let kgPass=0,kgBadSeed=0,sgPass=0,sgTotal=0;const sgFails=[];
for(const g of s.testGroups){
  let keys;try{keys=ml_dsa65.keygen(unhex(g.privateSeed))}catch{kgBadSeed++;continue}
  if(eq(keys.publicKey,unhex(g.publicKey)))kgPass++;else sgFails.push('keygen-pk');
  for(const tc of g.tests){
    if(tc.result!=='valid')continue;sgTotal++;let sig;
    try{
      if(tc.flags?.includes('Internal'))
        sig=ml_dsa65.internal.sign(unhex(tc.mu),keys.secretKey,{extraEntropy:false,externalMu:true});
      else if(tc.rnd!==undefined)
        sig=ml_dsa65.sign(unhex(tc.msg),keys.secretKey,{context:unhex(tc.ctx||''),extraEntropy:unhex(tc.rnd)});
      else
        sig=ml_dsa65.sign(unhex(tc.msg),keys.secretKey,{context:unhex(tc.ctx||''),extraEntropy:false});
    }catch(e){sgFails.push(tc.tcId+':'+e.message);continue}
    if(eq(sig,unhex(tc.sig)))sgPass++;else sgFails.push(tc.tcId);
  }
}
t(`wycheproof keygen pk exact ${kgPass} groups, ${kgBadSeed} bad-seed-length rejected`,kgBadSeed===3&&sgFails.length===0,sgFails.join(','));
t(`wycheproof sign exact ${sgPass}/${sgTotal}`,sgPass===sgTotal,sgFails.join(','));

// --- App-level: encoding + identity binding (headless, RPC stubbed) ---
const canon=o=>JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:1)));
const keys=ml_dsa65.keygen(new Uint8Array(32).fill(9));
const manifest={app:'QuantVault',version:1,title:'KAT work',sha256:createHash('sha256').update('kat').digest('hex'),
  size:3,chain:196,alg:'ML-DSA-65',time:'2026-12-30T21:00:00.000Z'};
const fp='qv1_'+createHash('sha256').update(keys.publicKey).digest('hex').slice(0,32);
const proofFor=msgBytes=>({manifest,publicKey:hex(keys.publicKey),
  signature:hex(ml_dsa65.sign(msgBytes,keys.secretKey))});
const legacy=proofFor(new TextEncoder().encode(JSON.stringify(manifest))); // pre-canon app encoding
const canonical=proofFor(new TextEncoder().encode(canon(manifest)));
const ctxBound={manifest,publicKey:hex(keys.publicKey),
  signature:hex(ml_dsa65.sign(new TextEncoder().encode(canon(manifest)),keys.secretKey,
    {context:new TextEncoder().encode('QuantVault')}))};
const k44=ml_dsa44.keygen(new Uint8Array(32).fill(9));
const crossParam={manifest,publicKey:hex(k44.publicKey),
  signature:hex(ml_dsa44.sign(new TextEncoder().encode(canon(manifest)),k44.secretKey))};

const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:375,height:800}});
let errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
// stub RPC: capture eth_call data, answer chainId + 32B 1
await p.evaluate(()=>{window.__calls=[];window.fetch=async(url,opts)=>{
  const body=JSON.parse(opts.body);window.__calls.push(body);
  const result=body.method==='eth_chainId'?'0xc4':'0x'+'0'.repeat(63)+'1';
  return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}}});
const sentMsg=async()=>{const data=await p.evaluate(()=>window.__calls.at(-1).params[0].data);
  return Buffer.from(data.slice(2+(1952+3309)*2),'hex').toString()};

for(const [name,proof,wantMsg] of [['legacy',legacy,JSON.stringify(manifest)],
                                   ['canonical',canonical,canon(manifest)]]){
  await p.fill('#proofIn',JSON.stringify(proof));await p.click('#verify');
  const vout=await p.textContent('#verifyOut');
  t(`${name} proof verifies locally`,vout.includes('VERIFIED'),vout.slice(0,80));
  t(`${name} verify output binds signer+work (fp/title/sha)`,
    vout.includes(fp)&&vout.includes('KAT work')&&vout.includes(manifest.sha256),vout.slice(0,120));
  await p.click('#onchain');await p.waitForTimeout(300);
  const oout=await p.textContent('#verifyOut');
  t(`${name} onchain sends the exact bytes that verified`,
    (await sentMsg())===wantMsg&&oout.includes('MAINNET VERIFIED'),oout.slice(0,80));
}
await p.fill('#proofIn',JSON.stringify(ctxBound));await p.click('#verify');
t('context-bound sig rejected by empty-ctx app',(await p.textContent('#verifyOut')).includes('FAILED'));
await p.fill('#proofIn',JSON.stringify(crossParam));await p.click('#verify');
t('ML-DSA-44 cross-parameter proof rejected',(await p.textContent('#verifyOut')).includes('FAILED'));
const badType=JSON.parse(JSON.stringify(canonical));badType.publicKey=12345;
await p.fill('#proofIn',JSON.stringify(badType));await p.click('#verify');
const bout=await p.textContent('#verifyOut');
t('non-string pk is FAILED, not a verify error',bout.startsWith('FAILED'),bout.slice(0,80));
// hedged signing: same work signed twice in-app -> different sigs, both verify
await p.fill('#proofIn','');await p.click('#gen');await p.waitForTimeout(200);
await p.fill('#title','hedge');await p.fill('#text','same bytes');await p.click('#sign');await p.waitForTimeout(300);
const s1=await p.textContent('#signOut');
await p.click('#sign');await p.waitForTimeout(300);await p.click('#confirmSend');await p.waitForTimeout(300);
const s2=await p.textContent('#signOut');
const sigOf=o=>JSON.parse(o.slice(o.indexOf('{"manifest"'))).signature;
t('hedged signatures differ for identical work',sigOf(s1)!==sigOf(s2));
await p.click('#verify');
t('second hedged proof verifies',(await p.textContent('#verifyOut')).includes('VERIFIED'));
t('no page errors',errs.length===0,errs.join(';'));
await b.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);if(fails.length)console.log('fails:',fails);
process.exit(fail?1:0);
