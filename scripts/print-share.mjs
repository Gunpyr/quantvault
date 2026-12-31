// Print / share-target level: paper backup of seed+proof (print media,
// backgrounds off as browsers default), share-sheet proof export, and link
// preview metadata. Localhost only, no network, no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const srv=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const errs=[];
const check=(n,ok,d='')=>{console.log(ok?'PASS':'FAIL',n,d?'| '+d:'');ok?pass++:fail++};
const ctx=await b.newContext({viewport:{width:900,height:1000},permissions:['clipboard-read','clipboard-write']});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.goto(base);
await p.click('#gen');await p.waitForTimeout(150);
await p.click('#exportSeed');
await p.fill('#title','Print test work');await p.fill('#text','print me');
await p.click('#sign');await p.waitForTimeout(300);

// 1. Link-preview metadata: a shared URL must describe itself.
let meta=await p.evaluate(()=>{const g=s=>document.querySelector(s)?.getAttribute('content')||'';
  return{desc:g('meta[name="description"]'),ogT:g('meta[property="og:title"]'),
    ogD:g('meta[property="og:description"]'),ogType:g('meta[property="og:type"]')}});
check('meta description present',meta.desc.length>20,meta.desc);
check('og:title/description/type present',!!meta.ogT&&!!meta.ogD&&meta.ogType==='website',JSON.stringify(meta));

// 2. Share proof via the OS share sheet; never offer to share the seed.
let shareBtn=await p.evaluate(()=>!!document.getElementById('shareProof'));
check('share proof button exists',shareBtn);
let seedShare=await p.evaluate(()=>[...document.querySelectorAll('button')]
  .some(x=>/share/i.test(x.textContent)&&/seed|backup/i.test(x.textContent)));
check('no share-seed affordance',!seedShare);
if(shareBtn){
  await p.evaluate(()=>{window.__shared=null;
    Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{window.__shared=d}})});
  await p.click('#shareProof');await p.waitForTimeout(150);
  let shared=await p.evaluate(()=>window.__shared);
  let ok=false;try{const j=JSON.parse(shared.text);ok=j.manifest.title==='Print test work'&&!!j.signature}catch{}
  check('share sheet receives parseable proof JSON',ok,shared?Object.keys(shared).join(','):'null');
  // AbortError (user cancels sheet) must not error or claim success.
  await p.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,
    value:async()=>{const e=new Error('cancel');e.name='AbortError';throw e}})});
  await p.click('#shareProof');await p.waitForTimeout(150);
  let st=await p.evaluate(()=>document.getElementById('signOutStatus').textContent);
  check('share cancel reported honestly',/cancel/i.test(st),st);
  // No share API (desktop): falls back to clipboard copy.
  await p.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:undefined})});
  await p.click('#shareProof');await p.waitForTimeout(200);
  st=await p.evaluate(()=>document.getElementById('signOutStatus').textContent);
  check('no share API falls back to copy',/copied/i.test(st),st);
}

// 3. Print media: browsers drop backgrounds by default, so output text must
//    be dark on white, fully expanded (proof is ~10.5k chars), controls gone.
await p.emulateMedia({media:'print'});
let pr=await p.evaluate(()=>{const o=document.getElementById('signOut'),cs=getComputedStyle(o);
  const vis=s=>{const e=document.querySelector(s);return e?getComputedStyle(e).display:'missing'};
  return{color:cs.color,bg:cs.backgroundColor,maxH:cs.maxHeight,overflow:cs.overflow,
    clientH:o.clientHeight,scrollH:o.scrollHeight,
    btn:vis('button'),input:vis('input'),textarea:vis('textarea'),label:vis('label'),
    bodyBg:getComputedStyle(document.body).backgroundColor,
    idColor:getComputedStyle(document.getElementById('idOut')).color}});
const lum=rgb=>{const m=rgb.match(/\d+/g).map(Number);return(0.2126*m[0]+0.7152*m[1]+0.0722*m[2])/255};
check('print output text dark (readable without backgrounds)',lum(pr.color)<0.35&&lum(pr.idColor)<0.35,pr.color);
check('print output expanded, proof not truncated',pr.maxH==='none'&&pr.clientH>=pr.scrollH-2,
  `maxH=${pr.maxH} client=${pr.clientH} scroll=${pr.scrollH}`);
check('print hides buttons/inputs/textareas/labels',
  pr.btn==='none'&&pr.input==='none'&&pr.textarea==='none'&&pr.label==='none',JSON.stringify(pr));
const pdf=await p.pdf({printBackground:false});
const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length;
check('print PDF renders full proof over multiple pages',pdf.length>10000&&pages>=2,
  `${pdf.length}B pages~${pages}`);

// 4. Screen layout unchanged by print rules.
await p.emulateMedia({media:'screen'});
let sc=await p.evaluate(()=>{const o=document.getElementById('signOut'),cs=getComputedStyle(o);
  return{maxH:cs.maxHeight,btn:getComputedStyle(document.getElementById('gen')).display}});
check('screen .out still capped, buttons visible',sc.maxH==='180px'&&sc.btn!=='none',JSON.stringify(sc));
check('pageerrors []',errs.length===0,errs.join(';'));
console.log(`TOTAL PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
