// Level: screen-reader simulation — Chromium accessibility tree (CDP
// Accessibility.getFullAXTree) + live-region announcement capture
// (MutationObserver on every .status). Keyboard/static a11y rounds never
// checked what a screen reader is actually told: landmark count, alert
// assertiveness, warning lines in announcements, stale aria-describedby,
// identical-repeat re-announcement, progress-announcement flooding.
// Stubbed RPC only; no spend, no network.
import {chromium} from 'playwright-core';import fs from 'fs';
import {ml_dsa65} from '@noble/post-quantum/ml-dsa.js';
import {sha256} from '@noble/hashes/sha2.js';
import {keccak_256} from '@noble/hashes/sha3.js';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
// A validly signed future-dated proof (verify must warn, announcement too).
const kp=ml_dsa65.keygen(new Uint8Array(32).fill(7));
const manifest={app:'QuantVault',version:1,title:'Future work',sha256:hex(sha256(new TextEncoder().encode('x'))),
  size:1,chain:196,alg:'ML-DSA-65',time:'2036-01-01T00:00:00.000Z'};
const canon=o=>JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[c])=>a<c?-1:1)));
const futureProof=JSON.stringify({manifest,publicKey:hex(kp.publicKey),
  signature:hex(ml_dsa65.sign(new TextEncoder().encode(canon(manifest)),kp.secretKey))});

const ctx=await b.newContext({viewport:{width:1280,height:900},permissions:['clipboard-read','clipboard-write']});
const p=await ctx.newPage();let errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{
  // One RPC answers the precompile with 1, the other is down: single-source.
  window.fetch=async(url,opts)=>{
    const u=String(url);
    if(u.includes('okx.com'))throw new Error('down');
    if(u.includes('xlayer')){
      const body=JSON.parse(opts.body);
      const result=body.method==='eth_chainId'?'0xc4':'0x'+'0'.repeat(63)+'1';
      return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),
        {headers:{'content-type':'application/json'}});
    }
    throw new Error('unexpected fetch '+u);
  };
});
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
await p.waitForTimeout(300);
// Announcement capture: every text mutation of a live status element.
await p.evaluate(()=>{
  window.__ann=[];
  for(const el of document.querySelectorAll('.status')){
    new MutationObserver(()=>window.__ann.push({id:el.id,role:el.getAttribute('role'),
      live:el.getAttribute('aria-live'),text:el.textContent}))
      .observe(el,{childList:true,characterData:true,subtree:true});
  }
});
const ann=async()=>p.evaluate(()=>window.__ann.splice(0));
const statusOf=id=>p.evaluate(i=>{const e=document.getElementById(i);
  return{role:e.getAttribute('role'),live:e.getAttribute('aria-live'),text:e.textContent}},id);

// 1. Accessibility tree: landmarks, headings, named controls.
const cdp=await ctx.newCDPSession(p);
const {nodes}=await cdp.send('Accessibility.getFullAXTree');
const live=nodes.filter(n=>!n.ignored);
const roleOf=n=>n.role&&n.role.value,nameOf=n=>(n.name&&n.name.value)||'';
const landmarks=live.filter(n=>['banner','main','contentinfo','region','navigation','complementary','search','form'].includes(roleOf(n)));
console.log('landmarks:',landmarks.map(n=>roleOf(n)+':'+nameOf(n)).join(' | '));
ok('landmarks <= 9 (banner/main/contentinfo + 6 steps, outputs are not landmarks)',
  landmarks.length<=9,landmarks.length);
const headings=live.filter(n=>roleOf(n)==='heading');
ok('headings: one h1 + six step h2',headings.length===7,headings.map(nameOf).join('|'));
const buttons=live.filter(n=>roleOf(n)==='button');
ok('every button in AX tree has a name',buttons.every(n=>nameOf(n).trim()),buttons.map(nameOf).join('|'));
ok('button names unique',new Set(buttons.map(nameOf)).size===buttons.length,buttons.map(nameOf).join('|'));
const fields=live.filter(n=>['textbox','spinbutton','combobox'].includes(roleOf(n)));
ok('every field in AX tree has a name',fields.length>0&&fields.every(n=>nameOf(n).trim()),
  fields.map(n=>roleOf(n)+':'+nameOf(n)).join('|'));

// 2. Generate + export: announcement must never carry the seed.
await p.click('#gen');await p.waitForTimeout(500);
await p.click('#exportSeed');await p.waitForTimeout(300);
const seed=(await p.textContent('#idOut')).match(/[0-9a-f]{64}/)[0];
let a=await ann();
ok('seed not in any live announcement',a.every(x=>!x.text.includes(seed)),JSON.stringify(a).slice(0,200));
let st=await statusOf('idOutStatus');
ok('success status is polite',st.role==='status'&&(st.live==='polite'||st.live===null),JSON.stringify(st));

// 3. Sign, then a price error: alert must be assertive, describedby only on
//    the invalid field (not stale-read on sibling fields sharing the status).
await p.fill('#text','sealed for screen reader test');
await p.click('#sign');await p.waitForTimeout(500);
st=await statusOf('signOutStatus');
ok('sign announcement short, no proof JSON',/Signed/.test(st.text)&&st.text.length<200,st.text);
await p.fill('#price','');
await p.click('#mint');await p.waitForTimeout(300);
st=await statusOf('mintOutStatus');
ok('error announced as assertive alert (aria-live must not override to polite)',
  st.role==='alert'&&(st.live==='assertive'||st.live===null),JSON.stringify(st));
const desc=await p.evaluate(()=>Object.fromEntries(['price','royalty','workId'].map(id=>
  [id,{invalid:document.getElementById(id).getAttribute('aria-invalid'),
       describedby:document.getElementById(id).getAttribute('aria-describedby')}])));
ok('invalid field described by the error',desc.price.invalid==='true'&&desc.price.describedby==='mintOutStatus',
  JSON.stringify(desc));
ok('sibling fields do not read the stale error as their description',
  desc.royalty.describedby!=='mintOutStatus'&&desc.workId.describedby!=='mintOutStatus',JSON.stringify(desc));

// 4. Future-dated proof: VERIFIED announcement must include the warning.
await p.fill('#proofIn',futureProof);
await p.click('#verify');await p.waitForTimeout(300);
st=await statusOf('verifyOutStatus');
ok('future-time warning is in the announcement, not only line 5 of the output',
  /VERIFIED/.test(st.text)&&/WARNING: signed time is in the future/.test(st.text),st.text);

// 5. Identical repeat must re-announce (a textContent no-op is silent).
await ann();
await p.click('#verify');await p.waitForTimeout(400);
a=await ann();
ok('repeating the same verify re-announces (live region mutates)',
  a.some(x=>x.id==='verifyOutStatus'&&/VERIFIED/.test(x.text)),JSON.stringify(a).slice(0,200));

// 6. Mainnet single-source: warning must be announced with the verdict.
await p.fill('#proofIn','');
await p.click('#onchain');await p.waitForTimeout(800);
st=await statusOf('verifyOutStatus');
ok('single-source warning announced with MAINNET VERIFIED',
  /MAINNET VERIFIED/.test(st.text)&&/single-source/.test(st.text),st.text);

// 7. File selection announces the title it silently copies into the field.
await p.setInputFiles('#file',{name:'sr-check.txt',mimeType:'text/plain',buffer:Buffer.from('hello')});
await p.waitForTimeout(300);
const fi=await p.textContent('#fileInfo');
ok('file selection announcement says the title field was set from the file name',
  /sr-check\.txt/.test(fi)&&/title (field )?(set|now)/i.test(fi),fi);

// 8. Dialog: alertdialog named, preview is a labelled group (not landmark),
//    initial focus on Cancel (screen reader starts at the safe choice).
await p.fill('#coin','https://example.com/coin');
await p.fill('#guardians','');
await p.evaluate(()=>{window.ethereum={request:async({method})=>{
  if(method==='eth_chainId')return'0xc4';
  if(method==='eth_requestAccounts'||method==='eth_accounts')return['0x1111111111111111111111111111111111111111'];
  throw Object.assign(new Error('stub'),{code:4001})}}});
await p.click('#coinBtn');await p.waitForTimeout(600);
const dlg=await p.evaluate(()=>{const d=document.getElementById('confirmDlg');
  return{open:d.open,role:d.getAttribute('role'),labelledby:d.getAttribute('aria-labelledby'),
    title:document.getElementById('confirmTitle').textContent,
    bodyRole:document.getElementById('confirmBody').getAttribute('role'),
    focus:document.activeElement.id}});
ok('confirm dialog open, alertdialog, named, Cancel focused',
  dlg.open&&dlg.role==='alertdialog'&&dlg.labelledby==='confirmTitle'&&dlg.focus==='confirmCancel',
  JSON.stringify(dlg));
ok('transaction preview is a group, not a landmark region',dlg.bodyRole==='group',dlg.bodyRole);
await p.keyboard.press('Escape');await p.waitForTimeout(300);
st=await statusOf('coinOutStatus');
ok('cancel error is assertive alert',st.role==='alert'&&(st.live==='assertive'||st.live===null),JSON.stringify(st));

// 9. Anchor event scan progress must not flood the live region: 20,000
//    blocks = ~200 chunks = ~21 progress waves on a fresh page whose RPC
//    stub reports the future proof anchored on v2, absent on v1, no logs.
{
  const fp=hex(keccak_256(kp.publicKey));
  const mh=hex(keccak_256(new TextEncoder().encode(canon(manifest))));
  const word=v=>String(v).padStart(64,'0');
  const worksV2='0x'+word('1111111111111111111111111111111111111111')+word('3e8')+fp+word('0');
  const worksV1='0x'+'0'.repeat(64*6);
  const head='0x'+(79935974+20000).toString(16);
  const ctx2=await b.newContext({viewport:{width:1280,height:900}});
  const p2=await ctx2.newPage();p2.on('pageerror',e=>errs.push(e.message));
  await p2.addInitScript(({worksV2,worksV1,head})=>{
    window.fetch=async(url,opts)=>{
      const body=JSON.parse(opts.body);let result;
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_blockNumber')result=head;
      else if(body.method==='eth_getLogs')result=[];
      else if(body.method==='eth_call')
        result=body.params[0].to.toLowerCase().includes('0d1ee60c')?worksV2:worksV1;
      else throw new Error('stub '+body.method);
      return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),
        {headers:{'content-type':'application/json'}});
    };
  },{worksV2,worksV1,head});
  await p2.goto('file:///home/hatch/workspace/quantvault/index.html');
  await p2.waitForTimeout(300);
  await p2.evaluate(()=>{
    window.__ann=[];
    const el=document.getElementById('verifyOutStatus');
    new MutationObserver(()=>window.__ann.push({live:el.getAttribute('aria-live'),text:el.textContent}))
      .observe(el,{childList:true,characterData:true,subtree:true});
  });
  await p2.fill('#proofIn',futureProof);
  await p2.click('#checkAnchor');
  await p2.waitForFunction(()=>/ANCHORED/.test(document.getElementById('verifyOutStatus').textContent),
    null,{timeout:30000});
  await p2.waitForTimeout(300);
  const ann2=await p2.evaluate(()=>window.__ann);
  const progress=ann2.filter(x=>/Searching anchor events/.test(x.text)&&x.live!=='off');
  console.log('progress announcements:',progress.length,'of',ann2.length,'status mutations');
  ok('anchor scan progress throttled for screen readers (<=11 of ~21 waves)',
    progress.length>=1&&progress.length<=11,progress.length);
  ok('final ANCHORED verdict announced after progress',
    ann2.some(x=>/ANCHORED/.test(x.text)),JSON.stringify(ann2.slice(-2)));
  await ctx2.close();
}

ok('no pageerrors',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();
process.exit(fail?1:0);
