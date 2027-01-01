// Level: browser translation / writing-assistance guards (Round 56 fix
// verification, TR-1..3). Machine-value regions must carry
// translate="no" so page translation cannot rewrite seed/proof/
// addresses/amounts/confirm preview; title/text/encPass must carry
// autocapitalize/autocorrect/spellcheck guards so typed signed bytes
// and passphrase are not altered or cloud-spellchecked. UI prose and
// status regions stay translatable by design. No spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url));
const html=read('index.html'),workerSrc=read('scrypt-worker.js'),
  manifestRaw=read('manifest.webmanifest'),swSrc=read('sw.js');
const srv=http.createServer((q,r)=>{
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
const ctx=await b.newContext({viewport:{width:1280,height:900}});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));
p.on('dialog',d=>d.dismiss().catch(()=>{}));
await p.goto(base);await p.waitForTimeout(250);

const r=await p.evaluate(()=>{
  const g=id=>document.getElementById(id);
  const no=id=>{const e=g(id);return !!e&&e.getAttribute('translate')==='no'&&e.translate===false};
  const guards=id=>{const e=g(id);return !!e&&e.getAttribute('autocapitalize')==='off'
    &&e.getAttribute('autocorrect')==='off'&&e.getAttribute('spellcheck')==='false'};
  return {
    outs:['idOut','signOut','verifyOut','mintOut','passOut','coinOut'].map(id=>[id,no(id)]),
    confirm:no('confirmBody'),walletPick:no('walletPick'),
    title:guards('title'),text:guards('text'),encPass:guards('encPass'),
    importSeed:guards('importSeed'),
    statusTranslatable:['idOutStatus','signOutStatus','verifyOutStatus','mintOutStatus','passOutStatus','coinOutStatus']
      .every(id=>!g(id)||g(id).getAttribute('translate')!=='no'),
    lang:document.documentElement.lang,
    globalNotranslate:!!document.querySelector('meta[name="google"][content*="notranslate"]'),
    translateNoCount:document.querySelectorAll('[translate="no"]').length,
  }});
for(const [id,v] of r.outs)ok(`TR-1 #${id} translate=no`,v);
ok('TR-1 #confirmBody translate=no',r.confirm);
ok('TR-3 #walletPick translate=no',r.walletPick);
ok('exactly 8 translate=no regions (6 out + confirm + walletPick)',r.translateNoCount===8,r.translateNoCount);
ok('TR-2 #title autocapitalize/autocorrect/spellcheck guards',r.title);
ok('TR-2 #text autocapitalize/autocorrect/spellcheck guards',r.text);
ok('TR-3 #encPass guards match #importSeed',r.encPass&&r.importSeed);
ok('status prose stays translatable',r.statusTranslatable);
ok('lang=en, no global notranslate meta',r.lang==='en'&&!r.globalNotranslate,JSON.stringify(r));

// Dynamic output span from out() must sit inside translate=no region.
await p.click('#gen');
await p.waitForFunction(()=>/fingerprint|qv1_/i.test(document.getElementById('idOut').textContent),null,{timeout:8000}).catch(()=>{});
const dyn=await p.evaluate(()=>{
  const span=document.querySelector('#idOut span');
  return {span:!!span,insideNo:!!(span&&span.closest('[translate="no"]'))}});
ok('dynamic out() span inherits translate=no region',dyn.span&&dyn.insideNo,JSON.stringify(dyn));

// Typing still works normally in guarded fields.
await p.fill('#title','lowercase title stays');await p.fill('#text','lowercase work stays');
ok('guarded fields accept exact typed text',
  await p.evaluate(()=>document.getElementById('title').value+'|'+document.getElementById('text').value)
  ==='lowercase title stays|lowercase work stays');
ok('no page errors',errs.length===0,errs.join('; '));
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
