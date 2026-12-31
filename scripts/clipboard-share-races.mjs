// Level: clipboard / share-sheet async races + fallback focus theft.
// Prior rounds copied seed/proof with an instant clipboard (mobile lab)
// and raced identity/sign/onchain (concurrency), but copy/share handlers
// are async WITHOUT the busy lock: a slow clipboard write (permission
// prompt, unfocused document, share sheet) completes after the user has
// replaced the identity or started another copy. A stale completion must
// not mark the NEW identity backed up, claim the NEW proof was copied,
// or leave clipboard content contradicting the last status. The
// execCommand fallback must not steal focus/selection or expose the seed
// in an unlabelled textarea. Stubbed clipboard/share only; no spend.
import {chromium} from 'playwright-core';import fs from 'fs';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const ctx=await b.newContext({viewport:{width:1000,height:900}});
const p=await ctx.newPage();let errs=[];p.on('pageerror',e=>errs.push(e.message));
const URL='file:///home/hatch/workspace/quantvault/index.html';
const text=id=>p.evaluate(i=>document.getElementById(i).textContent,id);
const fresh=async()=>{await p.goto(URL);await p.waitForTimeout(300);errs=[]};
// Delayed clipboard: writeText parks until window.__release() is called;
// window.__clip records what actually landed, in completion order.
const delayClip=()=>p.evaluate(()=>{
  window.__clip=[];window.__pending=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    writeText:t=>new Promise(res=>window.__pending.push(()=>{window.__clip.push(t);res()}))}});
  window.__release=()=>{const f=window.__pending.shift();if(f)f()};
});
const genAndReplace=async()=>{ // Generate, confirming the overwrite dialog if it appears
  await p.click('#gen');await p.waitForTimeout(350);
  const open=await p.evaluate(()=>document.getElementById('confirmDlg').open);
  if(open){await p.click('#confirmSend');await p.waitForTimeout(350)}
};
const beforeUnloadArmed=()=>p.evaluate(()=>{
  const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented});

// 1. Slow copySeed, identity replaced meanwhile, then write completes:
//    the NEW identity was never backed up, so beforeunload must stay armed
//    and the status must not claim the current seed was copied.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await delayClip();
await p.click('#copySeed');await p.waitForTimeout(150);
await genAndReplace();
await p.evaluate(()=>window.__release());await p.waitForTimeout(250);
ok('stale copySeed: beforeunload still armed for new identity',await beforeUnloadArmed());
let t=await text('idOutStatus');
ok('stale copySeed: status does not claim current seed copied',
  !/^Backup seed copied\./.test(t)&&/previous|not backed up/i.test(t),t);

// 2. Same for copyEnc: encrypted blob belongs to the replaced identity.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('encPass').value='correct horse battery staple 42'});
await p.click('#exportEnc');
await p.waitForFunction(()=>document.getElementById('idOut').textContent.includes('ENCRYPTED BACKUP'),null,{timeout:60000});
await delayClip();
await p.click('#copyEnc');await p.waitForTimeout(150);
await genAndReplace();
await p.evaluate(()=>window.__release());await p.waitForTimeout(250);
ok('stale copyEnc: beforeunload still armed for new identity',await beforeUnloadArmed());
t=await text('idOutStatus');
ok('stale copyEnc: status does not claim current backup copied',
  !/^Encrypted backup copied\./.test(t)&&/previous|not backed up/i.test(t),t);

// 3. Slow copyProof, identity replaced (proof cleared), write completes:
//    status must not say the (now nonexistent) proof was copied.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('text').value='clipboard race body'});
await p.click('#sign');await p.waitForTimeout(600);
await delayClip();
await p.click('#copyProof');await p.waitForTimeout(150);
await genAndReplace();
await p.evaluate(()=>window.__release());await p.waitForTimeout(250);
t=await text('signOutStatus');
ok('stale copyProof: status names previous proof, not current',
  !/^Proof JSON copied\./.test(t)&&/previous/i.test(t),t);
ok('stale copyProof: sign output still reset for new identity',
  (await text('signOut')).includes('Nothing signed yet'),await text('signOut'));

// 4. Two copies in flight completing out of order: copySeed (slow) then
//    copyProof (fast). Final clipboard must match the last status the user
//    reads — never seed in clipboard under a "proof copied" status.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('text').value='order body'});
await p.click('#sign');await p.waitForTimeout(600);
await delayClip();
await p.click('#copySeed');await p.waitForTimeout(120);
await p.click('#copyProof');await p.waitForTimeout(120);
// Release in reverse start order if both parked; then release the rest.
await p.evaluate(()=>{const q=window.__pending;if(q.length>1){const f=q.pop();f()}});
await p.waitForTimeout(150);
await p.evaluate(()=>{while(window.__pending.length)window.__release()});
await p.waitForTimeout(250);
const clip=await p.evaluate(()=>window.__clip);
const lastClip=clip[clip.length-1]||'';
const seedStatus=await text('idOutStatus'),proofStatus=await text('signOutStatus');
const lastIsSeed=/^[0-9a-f]{64}$/.test(lastClip);
ok('double copy: clipboard content matches a truthful status',
  lastIsSeed?/seed/i.test(seedStatus)&&!/^Proof JSON copied\./.test(proofStatus)
            :/proof/i.test(proofStatus),
  'lastClip='+(lastIsSeed?'SEED':'proof/other')+' seedStatus='+seedStatus+' proofStatus='+proofStatus);
ok('double copy: second copy while first in flight is told to wait or queued truthfully',
  /wait/i.test(proofStatus)||clip.length===2,proofStatus+' clipWrites='+clip.length);

// 5. Slow share sheet, identity replaced, share resolves: same stale rule.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{document.getElementById('text').value='share race body'});
await p.click('#sign');await p.waitForTimeout(600);
await p.evaluate(()=>{
  window.__shareRelease=null;
  Object.defineProperty(navigator,'share',{configurable:true,
    value:()=>new Promise(res=>{window.__shareRelease=res})});
});
await p.click('#shareProof');await p.waitForTimeout(150);
await genAndReplace();
await p.evaluate(()=>window.__shareRelease&&window.__shareRelease());await p.waitForTimeout(250);
t=await text('signOutStatus');
ok('stale shareProof: status names previous proof',
  !/^Proof shared\./.test(t)&&/previous/i.test(t),t);

// 6. execCommand fallback: clipboard API rejects, fallback textarea must
//    restore focus + selection and stay out of the accessibility tree.
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    writeText:async()=>{throw new Error('denied')}}});
  window.__fallbackAria=null;
  const orig=document.execCommand.bind(document);
  document.execCommand=cmd=>{const ta=document.querySelector('body>textarea');
    window.__fallbackAria=ta?ta.getAttribute('aria-hidden'):null;return orig(cmd)};
  const title=document.getElementById('title');title.focus();title.setSelectionRange(0,2);
});
await p.evaluate(()=>document.getElementById('copySeed').click());
await p.waitForTimeout(400);
const focusState=await p.evaluate(()=>({id:document.activeElement.id,
  sel:[document.getElementById('title').selectionStart,document.getElementById('title').selectionEnd],
  aria:window.__fallbackAria}));
ok('fallback copy: focus restored to prior field',focusState.id==='title',JSON.stringify(focusState));
ok('fallback copy: prior selection restored',focusState.sel[0]===0&&focusState.sel[1]===2,JSON.stringify(focusState));
ok('fallback copy: seed textarea aria-hidden',focusState.aria==='true',JSON.stringify(focusState));
t=await text('idOutStatus');
ok('fallback copy: success or honest failure reported',/copied|Copy failed/i.test(t),t);

// 7. Normal instant copy still works and marks backup saved (guard disarms).
await fresh();await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{
  window.__clip=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    writeText:async t=>{window.__clip.push(t)}}});
});
await p.click('#copySeed');await p.waitForTimeout(300);
ok('instant copySeed: 64-hex seed written',
  await p.evaluate(()=>/^[0-9a-f]{64}$/.test(window.__clip[0]||'')));
ok('instant copySeed: beforeunload disarmed',!(await beforeUnloadArmed()));
t=await text('idOutStatus');
ok('instant copySeed: status confirms copy',/^Backup seed copied\./.test(t),t);

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
