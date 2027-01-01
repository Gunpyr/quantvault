// Level: Web Share Target (receiving shares into the installed PWA).
// Earlier rounds covered sharing OUT (shareProof) and deep-link injection
// (DL-1..3: all URL params scrubbed + seed-exposure warning), but the
// manifest declared no share_target, so the installed app could not receive
// a share at all. Intake must not reopen DL-1: only the exact title/text/url
// shape a genuine share sends is accepted, everything else keeps the DL
// warning, the URL is scrubbed either way, nothing signs/verifies/connects
// automatically, and a seed-shaped share is refused, never loaded.
// No spend; identity/sign/verify are local, wallet untouched.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url));
const html=read('index.html'),workerSrc=read('scrypt-worker.js'),
  manifestRaw=read('manifest.webmanifest'),swSrc=read('sw.js');
const srv=http.createServer({maxHeaderSize:262144},(q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  if(q.url.startsWith('/manifest.webmanifest')){r.writeHead(200,{'content-type':'application/manifest+json'});return r.end(manifestRaw)}
  if(q.url.startsWith('/sw.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(swSrc)}
  if(q.url.startsWith('/assets/')){r.writeHead(200,{'content-type':'image/png'});return r.end(Buffer.alloc(8))}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
async function page(path=''){
  const ctx=await b.newContext();const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base+path);await p.waitForTimeout(250);return p}
const val=(p,id)=>p.evaluate(i=>document.getElementById(i).value,id);
const txt=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);
const share=o=>'?'+new URLSearchParams(o).toString();

// 1. Manifest declares a spec-shaped share target inside scope.
{
  const m=JSON.parse(manifestRaw),st=m.share_target||{};
  ok('manifest: share_target present',!!m.share_target,JSON.stringify(st));
  ok('manifest: action resolves inside scope',
    !!st.action&&new URL(st.action,base+'manifest.webmanifest').pathname==='/'&&
    new URL(m.scope,base).pathname==='/',st.action);
  ok('manifest: method GET (no SW multipart handoff, no stored share)',
    (st.method||'GET')==='GET',st.method);
  ok('manifest: params map title/text/url exactly',
    st.params&&st.params.title==='title'&&st.params.text==='text'&&st.params.url==='url'&&
    Object.keys(st.params).length===3,JSON.stringify(st.params));
  ok('manifest: no file params (files stay with the file picker)',
    !(st.params&&st.params.files));
}

// 2. Genuine share: loaded for review, URL scrubbed, nothing automatic.
{
  const p=await page(share({title:'Sunset over Abuja',text:'my prompt v2',
    url:'https://example.com/work/1'}));
  ok('share: title loaded',await val(p,'title')==='Sunset over Abuja',await val(p,'title'));
  ok('share: text + url loaded',await val(p,'text')==='my prompt v2\nhttps://example.com/work/1',
    await val(p,'text'));
  ok('share: URL scrubbed from address bar',
    await p.evaluate(()=>location.search)==='',await p.evaluate(()=>location.href));
  ok('share: notice says review + nothing signed automatically',
    /Shared content loaded/.test(await txt(p,'signOut'))&&
    /Nothing was signed automatically/.test(await txt(p,'signOut')),await txt(p,'signOut'));
  ok('share: no DL seed warning for a genuine share',
    !/treat it as exposed/.test(await txt(p,'idOut')),await txt(p,'idOut'));
  ok('share: identity not auto-generated',/No identity yet/.test(await txt(p,'idOut')));
  ok('share: proof not auto-signed',!/Signed/.test(await txt(p,'signOutStatus')));
  // End to end: the shared content signs and verifies as shown.
  await p.click('#gen');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('share: signed manifest carries shared title',
    /"title": "Sunset over Abuja"/.test(await txt(p,'signOut')));
  await p.click('#verify');await p.waitForTimeout(300);
  ok('share: shared work verifies',/VERIFIED/.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
  await p.context().close();
}

// 3. Partial shares: url-only, title-only, url already inside text.
{
  const p=await page(share({url:'https://example.com/only'}));
  ok('url-only: text is the url, default title kept',
    await val(p,'text')==='https://example.com/only'&&await val(p,'title')==='My work');
  await p.context().close();
  const p2=await page(share({title:'Just a title'}));
  ok('title-only: title loaded, text empty, notice shown',
    await val(p2,'title')==='Just a title'&&await val(p2,'text')===''&&
    /Shared content loaded/.test(await txt(p2,'signOut')));
  await p2.context().close();
  const p3=await page(share({text:'see https://example.com/a now',url:'https://example.com/a'}));
  ok('url already in text: not duplicated',
    await val(p3,'text')==='see https://example.com/a now',await val(p3,'text'));
  await p3.context().close();
}

// 4. Hostile title: bidi/control stripped, capped at the 200-char manifest cap.
{
  const evil='A\u202Eevil\nline'+'x'.repeat(300);
  const p=await page(share({title:evil,text:'work'}));
  const t=await val(p,'title');
  ok('hostile title: bidi + newline stripped',!/[‮\n]/.test(t),JSON.stringify(t.slice(0,40)));
  ok('hostile title: capped at 200 code points',[...t].length<=200,[...t].length);
  ok('hostile title: shortening disclosed',/shortened/.test(await txt(p,'signOut')),
    await txt(p,'signOut'));
  await p.context().close();
}

// 5. Non-http(s) url param is dropped, never loaded as a link or text.
for(const u of ['javascript:alert(1)','data:text/html,<script>1</script>','//evil.example/x']){
  const p=await page(share({text:'work',url:u}));
  ok(`bad url ${u.slice(0,22)}: dropped, text kept, drop disclosed`,
    await val(p,'text')==='work'&&/link was ignored/.test(await txt(p,'signOut')),
    await val(p,'text')+' | '+await txt(p,'signOut'));
  await p.context().close();
}

// 6. Seed-shaped share: refused outright, never loaded, exposure warning.
{
  const seed='ab'.repeat(32);
  const p=await page(share({text:seed}));
  ok('seed share: text field stays empty',await val(p,'text')==='');
  ok('seed share: refused with exposure warning, seed not echoed',
    /looks like a backup seed/.test(await txt(p,'idOut'))&&
    /treat the seed as exposed/.test(await txt(p,'idOut'))&&
    !(await p.evaluate(()=>document.body.textContent)).includes(seed),
    await p.evaluate(s=>{const b=document.body.textContent,i=b.indexOf(s);
      return i<0?'seed absent':b.slice(i-60,i+80)},seed));
  ok('seed share: URL scrubbed',await p.evaluate(()=>location.search)==='');
  await p.context().close();
  const p2=await page(share({title:'x',text:'0x'+seed.toUpperCase()}));
  ok('seed share 0x/upper: also refused',await val(p2,'text')===''&&
    /looks like a backup seed/.test(await txt(p2,'idOut')));
  await p2.context().close();
}

// 7. DL-1 stays shut: unknown, duplicate, or fragment-carrying params are
//    not a genuine share and keep the original warning, loading nothing.
for(const [name,path] of [
  ['unknown param mixed in',share({text:'work',seed:'abc'})],
  ['duplicate text param','?text=one&text=two'],
  ['fragment alongside share',share({text:'work'})+'#seedhere'],
  ['plain seed param','?seed=abc']]){
  const p=await page(path);
  ok(`DL-1 ${name}: nothing loaded, warning kept, URL scrubbed`,
    await val(p,'text')===''&&await val(p,'title')==='My work'&&
    /treat it as exposed/.test(await txt(p,'idOut'))&&
    await p.evaluate(()=>location.search)==='',await txt(p,'idOut'));
  await p.context().close();
}

// 8. Empty share and oversize share: disclosed, nothing half-loaded.
{
  const p=await page(share({title:'',text:'',url:''}));
  ok('empty share: disclosed, fields untouched, no seed warning',
    /empty/.test(await txt(p,'signOut'))&&await val(p,'title')==='My work'&&
    !/treat it as exposed/.test(await txt(p,'idOut')),await txt(p,'signOut'));
  await p.context().close();
  const p2=await page(share({title:'big',text:'y'.repeat(20001)}));
  ok('oversize share: refused whole (no silent truncation of signed bytes)',
    await val(p2,'text')===''&&await val(p2,'title')==='My work'&&
    /too large/.test(await txt(p2,'signOut')),await txt(p2,'signOut'));
  await p2.context().close();
}

// 9. A shared proof JSON routes to the verify field, unverified until asked.
{
  const src=await page();
  await src.click('#gen');await src.fill('#text','proof work');await src.click('#sign');
  await src.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  const proof=await src.evaluate(()=>
    document.getElementById('signOut').textContent.trim().split('\n').pop());
  await src.context().close();
  const p=await page(share({text:proof}));
  ok('proof share: routed to proof field, text field empty',
    await val(p,'proofIn')===proof&&await val(p,'text')==='');
  ok('proof share: not auto-verified, notice says press Verify',
    !/VERIFIED/.test(await txt(p,'verifyOut'))&&
    /press Verify/.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
  await p.click('#verify');await p.waitForTimeout(300);
  ok('proof share: verifies on demand',/VERIFIED/.test(await txt(p,'verifyOut')));
  await p.context().close();
}

// 10. HTML payload in shared text is a field value, never markup.
{
  const payload='<img src=x onerror="window.__pwned=1">';
  const p=await page(share({title:payload,text:payload}));
  ok('html payload: inert field values, no element injected',
    await val(p,'text')===payload&&
    await p.evaluate(()=>!window.__pwned&&!document.querySelector('img[src="x"]')));
  await p.context().close();
}

// 11. Offline share navigation: SW shell serves the intake with no network.
{
  const ctx=await b.newContext();const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForTimeout(400);
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>1));
  await p.reload();await p.waitForTimeout(400);
  const controlled=await p.evaluate(()=>!!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await p.goto(base+share({title:'Offline share',text:'sealed offline'}));
  await p.waitForTimeout(300);
  ok('offline share: shell + intake work offline',
    controlled&&await val(p,'title')==='Offline share'&&
    await val(p,'text')==='sealed offline',
    'controlled='+controlled+' title='+await val(p,'title'));
  await ctx.close();
}

// 12. Plain load and #main skip link unchanged.
{
  const p=await page('#main');
  ok('#main: no warning, defaults intact',
    /No identity yet/.test(await txt(p,'idOut'))&&await val(p,'title')==='My work');
  await p.context().close();
}
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
