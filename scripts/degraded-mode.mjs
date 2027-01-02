// Level: degraded mode -- JavaScript disabled, inline script blocked
// (script blocker / CSP hash mismatch / corrupt partial upload), and
// CSS off. Never tested before: every earlier round assumed the bundle
// ran. Pre-fix the shipped page had no <noscript> and all 48 controls
// shipped enabled, so with JS off or the script blocked the page looked
// fully ready, accepted a backup seed typed into a dead field, and
// every button silently did nothing. Fix: controls ship disabled, a
// #jsWarn bar ships visible, and app/main.js enables everything and
// hides the bar only as its last init step -- any failure to run the
// bundle to completion leaves an honest dead page, not a fake live one.
// The bar is position:fixed so removing it shifts no layout (CLS).
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
// Script-blocked variant: corrupt the CSP script hash so Chromium
// refuses the inline bundle exactly as a script blocker would.
const blocked=html.replace(/script-src 'sha256-[^']+'/,
  "script-src 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='");
// No-CSS variant: author stylesheet stripped entirely.
const nocss=html.replace(/<style>[\s\S]*?<\/style>/,'');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});
  r.end(q.url==='/blocked'?blocked:q.url==='/nocss'?nocss:html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const controls='button,input,textarea,select';
const state=async p=>p.evaluate(s=>{const els=[...document.querySelectorAll(s)];
  const w=document.getElementById('jsWarn');
  return{total:els.length,enabled:els.filter(e=>!e.disabled).length,
    warnExists:!!w,warnVisible:!!w&&!w.hidden&&getComputedStyle(w).display!=='none',
    warnText:w?w.textContent:''}},controls);

// 1. JavaScript disabled entirely.
{
  const ctx=await b.newContext({javaScriptEnabled:false,viewport:{width:900,height:800}});
  const p=await ctx.newPage();await p.goto(base+'/');await p.waitForTimeout(300);
  const s=await state(p);
  ok('JS-off: warning bar visible',s.warnVisible,s.warnText.slice(0,80));
  ok('JS-off: warning says do not enter seed/passphrase',
    /do not enter your backup seed/i.test(s.warnText));
  ok('JS-off: every control disabled',s.total>=48&&s.enabled===0,
    `${s.enabled}/${s.total} enabled`);
  let filled=true;
  try{await p.fill('#importSeed','aa'.repeat(32),{timeout:1200})}catch{filled=false}
  const val=await p.evaluate(()=>document.getElementById('importSeed').value);
  ok('JS-off: seed field refuses typing',!filled&&val==='',`value=${val.length} chars`);
  const hidden=await p.evaluate(()=>['installBtn','clearFile','walletPickWrap']
    .every(id=>getComputedStyle(document.getElementById(id)).display==='none'||
      getComputedStyle(document.getElementById(id)).visibility==='hidden')&&
    !document.getElementById('confirmDlg').open);
  ok('JS-off: hidden controls/dialog stay hidden',hidden);
  const text=await p.evaluate(()=>document.body.innerText);
  ok('JS-off: steps still readable',/Step 1/.test(text)&&/Step 6/.test(text));
  await p.screenshot({path:new URL('../app-screenshot-degraded.png',import.meta.url).pathname});
  await ctx.close();
}
// 2. Script blocked by CSP hash mismatch (JS enabled, bundle refused).
{
  const ctx=await b.newContext({viewport:{width:900,height:800}});
  const p=await ctx.newPage();await p.goto(base+'/blocked');await p.waitForTimeout(400);
  const s=await state(p);
  ok('script-blocked: warning bar visible',s.warnVisible,s.warnText.slice(0,80));
  ok('script-blocked: every control disabled',s.enabled===0,
    `${s.enabled}/${s.total} enabled`);
  await ctx.close();
}
// 3. Normal load: bar gone, controls live, no layout shift from removal.
{
  const ctx=await b.newContext({viewport:{width:900,height:800}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{window.__cls=0;
    new PerformanceObserver(l=>{for(const e of l.getEntries())
      if(!e.hadRecentInput)window.__cls+=e.value}).observe({type:'layout-shift',buffered:true})});
  await p.goto(base+'/');await p.waitForTimeout(500);
  const s=await state(p);
  ok('normal: warning exists but hidden',s.warnExists&&!s.warnVisible);
  ok('normal: every control enabled after init',s.enabled===s.total,
    `${s.enabled}/${s.total} enabled`);
  const cls=await p.evaluate(()=>window.__cls);
  ok('normal: warning removal caused no layout shift',cls<0.01,`CLS=${cls}`);
  await p.click('#gen');await p.waitForTimeout(400);
  const id=await p.evaluate(()=>document.getElementById('idOut').textContent);
  ok('normal: Generate works',/Identity ready/.test(id),id.split('\n')[1]||id);
  await p.emulateMedia({media:'print'});
  const printWarn=await p.evaluate(()=>
    getComputedStyle(document.getElementById('jsWarn')).display);
  ok('print: warning bar never prints',printWarn==='none',printWarn);
  ok('normal: no pageerrors',errs.length===0,errs.join(';'));
  await ctx.close();
}
// 4. CSS off, JS on: UA defaults only -- order, hidden state, function.
{
  const ctx=await b.newContext({viewport:{width:900,height:800}});
  const p=await ctx.newPage();await p.goto(base+'/nocss');await p.waitForTimeout(400);
  const s=await state(p);
  ok('no-CSS: warning hidden by JS, controls enabled',
    !s.warnVisible&&s.enabled===s.total,`${s.enabled}/${s.total}`);
  const hidden=await p.evaluate(()=>['installBtn','clearFile','walletPickWrap']
    .every(id=>getComputedStyle(document.getElementById(id)).display==='none')&&
    !document.getElementById('confirmDlg').open);
  ok('no-CSS: [hidden] + closed dialog stay hidden (UA rules)',hidden);
  const order=await p.evaluate(()=>{const t=document.body.innerText;
    return t.indexOf('Step 1')<t.indexOf('Step 3')&&
      t.indexOf('Step 3')<t.indexOf('Step 6')});
  ok('no-CSS: document order Step 1..6 readable',order);
  await p.click('#gen');await p.waitForTimeout(400);
  const id=await p.evaluate(()=>document.getElementById('idOut').textContent);
  ok('no-CSS: Generate still works',/Identity ready/.test(id));
  await ctx.close();
}
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
