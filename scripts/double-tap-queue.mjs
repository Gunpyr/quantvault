// Level: double-tap / queued-input re-activation of fast ops.
// Never used before: concurrency races (round 6) clicked via el.click()
// while buttons were disabled, which the browser suppresses. Real input
// is different: a second tap/press generated while a synchronous op
// (ML-DSA keygen/sign, ~64ms unthrottled, far longer on a slow phone)
// blocks the main thread is QUEUED by the browser and dispatched only
// after the handler finishes and busy() has cleared its lock -- so the
// op runs twice from one intended activation. Double-tap Generate
// popped "Replace the current identity?", double-tap Sign popped
// "Replace the current proof?" (and confirming double-counted works).
// Async ops (scrypt backup, wallet sends) do not have this hole: the
// main thread is free, so the second click is dispatched onto the
// disabled button and suppressed. Fix in busy(): an activation whose
// trusted input timestamp falls inside the same button's previous busy
// window was generated before the user could see the result, so it is
// dropped; a later intentional activation (timestamp after the window)
// runs normally, dialogs included.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1000,height:900}});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const cdp=await ctx.newCDPSession(p);
await p.goto(base);await p.waitForTimeout(250);
// Slow-phone simulation: widen the synchronous keygen/sign window so a
// human double-tap reliably lands inside it.
await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
const dlgOpen=()=>p.evaluate(()=>document.getElementById('confirmDlg').open);
const dismiss=async()=>{if(await dlgOpen()){await p.click('#confirmCancel');await p.waitForTimeout(250)}};
const works=async()=>{await p.click('#passport');await p.waitForTimeout(80);
  return p.evaluate(()=>document.getElementById('passOut').textContent)};

// 1. Double-tap Generate: one identity, no replace dialog.
await p.dblclick('#gen');await p.waitForTimeout(900);
ok('double-tap Generate opens no replace-identity dialog',!(await dlgOpen()));
const id1=await p.evaluate(()=>document.getElementById('idOut').textContent);
await dismiss();
ok('double-tap Generate made one identity',/Identity ready/.test(id1),id1.split('\n')[1]);

// 2. Double-tap Sign: one proof, works=1, no replace dialog.
await p.fill('#text','hello quantvault');
await p.dblclick('#sign');await p.waitForTimeout(900);
ok('double-tap Sign opens no replace-proof dialog',!(await dlgOpen()));
await dismiss();
ok('double-tap Sign counted one work',/Signed works this session: 1,/.test(await works()));

// 3. Intentional second Sign (after seeing the result) still asks.
await p.waitForTimeout(400);await p.click('#sign');await p.waitForTimeout(700);
ok('intentional re-Sign still asks replace-proof',await dlgOpen());
await p.click('#confirmCancel');await p.waitForTimeout(200);
ok('cancel keeps one work',/Signed works this session: 1,/.test(await works()));

// 4. Intentional re-Sign + Replace still works (guard is not a lockout).
await p.click('#sign');await p.waitForTimeout(700);
ok('re-Sign dialog again',await dlgOpen());
await p.click('#confirmSend');await p.waitForTimeout(700);
ok('confirmed replace counted second work',/Signed works this session: 2,/.test(await works()));

// 5. Keyboard double-Space on Sign: queued press must not re-run sign.
await p.focus('#sign');
await p.keyboard.press(' ');await p.keyboard.press(' ');
await p.waitForTimeout(900);
ok('double-Space Sign opens no replace-proof dialog',!(await dlgOpen()));
await dismiss();
ok('double-Space Sign counted no extra work',/Signed works this session: 2,/.test(await works()));

// 6. Intentional Generate with works>0 still asks; cancel keeps identity.
await p.waitForTimeout(400);await p.click('#gen');await p.waitForTimeout(700);
ok('intentional Generate still asks replace-identity',await dlgOpen());
await p.click('#confirmCancel');await p.waitForTimeout(200);
const id2=await p.evaluate(()=>document.getElementById('idOut').textContent);
ok('identity unchanged after cancel',id2.includes(id1.split('\n')[1]),id2.split('\n')[1]);

// 7. Async op double-tap (encrypted backup, scrypt in worker): the
// displayed blob must survive -- second click lands on disabled button.
await p.fill('#encPass','correct horse battery staple 42');
await p.dblclick('#exportEnc');await p.waitForTimeout(4000);
const enc=await p.evaluate(()=>document.getElementById('idOut').textContent);
ok('double-tap encrypted export keeps blob displayed',enc.startsWith('ENCRYPTED BACKUP'),enc.slice(0,60));

// 8. Fast sync non-busy op double-tap stays idempotent (Verify).
await p.dblclick('#verify');await p.waitForTimeout(900);
const ver=await p.evaluate(()=>document.getElementById('verifyOut').textContent);
ok('double-tap Verify still VERIFIED',ver.startsWith('VERIFIED'),ver.split('\n')[0]);

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
