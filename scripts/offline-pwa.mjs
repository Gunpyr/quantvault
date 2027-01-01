// OFF-1..4 fixes: installable offline shell, insecure-context hashing,
// offline signal on mainnet check, build stamp. Localhost only.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';import path from 'path';
const root=new URL('..',import.meta.url).pathname;
const types={'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.png':'image/png'};
const srv=http.createServer((req,res)=>{let f=path.join(root,req.url==='/'?'index.html':req.url.split('?')[0]);
  fs.readFile(f,(e,d)=>{if(e){res.statusCode=404;res.end()}else{res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(d)}})});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const errs=[];
const check=(n,ok,d='')=>{console.log(ok?'PASS':'FAIL',n,d?'| '+d:'');ok?pass++:fail++};
const ctx=await b.newContext({viewport:{width:900,height:1000}});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
// OFF-2: simulate insecure context (no crypto.subtle) before app runs
await p.addInitScript(()=>{try{Object.defineProperty(window,'crypto',{value:{getRandomValues:crypto.getRandomValues.bind(crypto)}})}catch{}});
await p.goto(base);
check('manifest link + theme-color',await p.evaluate(()=>!!document.querySelector('link[rel=manifest]')&&!!document.querySelector('meta[name=theme-color]')));
check('build stamp in footer',await p.evaluate(()=>/Build \d{4}-\d{2}-\d{2} \([a-z0-9-]+\)/.test(document.querySelector('footer').textContent)));
await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForTimeout(600);
check('service worker active',await p.evaluate(async()=>(await navigator.serviceWorker.getRegistration())?.active?.state==='activated'));
check('shell cached, no seed/proof in cache',await p.evaluate(async()=>{const ks=await caches.keys();if(!ks.length)return false;
  const c=await caches.open(ks[0]);const urls=(await c.keys()).map(r=>r.url);return urls.some(u=>u.endsWith('index.html'))&&urls.every(u=>!/seed|proof/i.test(u))}));
await p.click('#gen');await p.waitForTimeout(200);
check('gen works without crypto.subtle',/Fingerprint/.test(await p.textContent('#idOut')));
await p.fill('#text','offline work');await p.click('#sign');await p.waitForTimeout(300);
check('sign works without crypto.subtle',/Signed/.test(await p.textContent('#signOut')));
// OFF-3 offline label + message
await ctx.setOffline(true);await p.waitForTimeout(200);
check('onchain button labels offline',/offline/.test(await p.textContent('#onchain')));
await p.click('#onchain');await p.waitForTimeout(200);
check('offline mainnet message, no hang',/You are offline/.test(await p.textContent('#verifyOut')));
// OFF-1 offline reload from SW shell
await p.reload({waitUntil:'load'});await p.waitForTimeout(400);
check('offline reload loads shell',await p.evaluate(()=>!!document.getElementById('gen')));
await p.click('#gen');await p.waitForTimeout(200);
check('offline reload gen works',/Fingerprint/.test(await p.textContent('#idOut')));
await ctx.setOffline(false);
check('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
