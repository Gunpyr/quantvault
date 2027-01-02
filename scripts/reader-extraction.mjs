// Level: reader-mode / text extraction. Firefox Reader View (and the
// Readability-based clippers/summarisers modelled on it) snapshot the
// page as an "article" the user can save, share or print from the
// reader tab -- a copy the seed display's 60s auto-hide cannot retract.
// This runs Mozilla Readability itself (pinned 0.6.0, fetched live,
// sha256-checked; dummy seed only) against the real page in Chromium
// with bypassCSP, because Reader View runs privileged in browser
// chrome and the page CSP does not apply to it. No spend, no wallet.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
import crypto from 'crypto';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const PIN=[['Readability.js','34dcab3d0832d0019f02990eed6b6124e029e8c32b9f0c6f2550544ff8dff174'],
  ['Readability-readerable.js','a98d28805804c1986ceed470678a3f409f150ee7f1d227f8c8239c005d21de65']];
const libs=[];
for(const[name,sha]of PIN){
  const src=await(await fetch('https://raw.githubusercontent.com/mozilla/readability/0.6.0/'+name)).text();
  const got=crypto.createHash('sha256').update(src).digest('hex');
  if(got!==sha){console.log('FAIL pinned Readability hash',name,got);process.exit(1)}
  libs.push(src);
}
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];const SEED='11'.repeat(32);
const GUARD='0x1234567890AbcdEF1234567890aBcdef12345678';
async function fresh(){
  const ctx=await b.newContext({viewport:{width:900,height:900},bypassCSP:true});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForFunction(()=>!document.getElementById('gen').disabled);
  for(const src of libs)await p.addScriptTag({content:src});
  return{ctx,p};
}
// What Reader View would show: isProbablyReaderable gates the toolbar
// icon; Readability.parse() on a clone is the article snapshot.
const extract=p=>p.evaluate(()=>{
  const readerable=isProbablyReaderable(document);
  const art=new Readability(document.cloneNode(true)).parse();
  return{readerable,title:art&&art.title,excerpt:art&&art.excerpt,
    text:art?art.textContent:'',len:art?art.textContent.length:0};
});

// 1. Fresh page: reader is offered, metadata is the shipped copy, and
//    the article is the step instructions (no JS warning, no outputs).
{
  const{ctx,p}=await fresh();const r=await extract(p);
  ok('page is readerable (Reader icon offered)',r.readerable===true);
  ok('reader title/excerpt are the shipped title/meta description',
    r.title==='QuantVault: sign your work, prove it anywhere'&&
    /post-quantum ML-DSA-65 identity/.test(r.excerpt||''),r.title+' | '+r.excerpt);
  ok('fresh extraction carries step instructions, not the JS warning',
    /Your identity/.test(r.text)&&/Creator coin and recovery/.test(r.text)&&
    !/needs JavaScript/.test(r.text),`len=${r.len}`);
  ok('fresh extraction has no app-state output placeholders',
    !/No identity yet|Nothing signed yet|No passport yet/.test(r.text));
  await ctx.close();
}
// 2. Seed displayed + proof signed + private fields typed: the reader
//    snapshot must not carry the seed, the proof, or field values.
{
  const{ctx,p}=await fresh();
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.click('#exportSeed');
  await p.fill('#text','reader snapshot private work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
  await p.fill('#guardians',GUARD);
  await p.click('#verify');
  await p.waitForFunction(()=>/VERIFIED/.test(document.getElementById('verifyOut').textContent));
  const r=await extract(p);
  ok('reader snapshot does not contain the displayed backup seed',
    !r.text.includes(SEED)&&!/BACKUP SEED/.test(r.text),`len=${r.len}`);
  ok('reader snapshot does not contain the signed proof JSON',
    !/"publicKey"/.test(r.text)&&!/Proof JSON/.test(r.text),`len=${r.len}`);
  ok('reader snapshot does not contain the verify verdict output',
    !/VERIFIED/.test(r.text));
  ok('typed field values stay out of the snapshot (sealed text, guardians)',
    !r.text.includes('reader snapshot private work')&&!r.text.includes(GUARD));
  ok('instructions still extract after signing (reader stays useful)',
    /Seal media or a model/.test(r.text)&&/License and royalty/.test(r.text),`len=${r.len}`);
  // 3. Encrypted backup displayed: blob is safe to store, but a reader
  //    snapshot shared as "instructions" must not hand out an offline
  //    passphrase-guessing target either.
  await p.fill('#encPass','correct horse battery staple');await p.click('#exportEnc');
  await p.waitForFunction(()=>/ENCRYPTED BACKUP/.test(document.getElementById('idOut').textContent),
    null,{timeout:30000});
  const blobChunk=await p.evaluate(()=>{
    const t=document.getElementById('idOut').textContent;
    const m=t.match(/[A-Za-z0-9+/=_-]{40,}/);return m?m[0].slice(0,40):''});
  const r2=await extract(p);
  ok('reader snapshot does not contain the encrypted backup blob',
    blobChunk.length===40&&!r2.text.includes(blobChunk)&&!/ENCRYPTED BACKUP/.test(r2.text),
    `chunk=${blobChunk.slice(0,12)} len=${r2.len}`);
  await ctx.close();
}
// 4. Confirm dialog open (overwrite prompt): extraction must not carry
//    the dialog, and cancelling still works afterwards.
{
  const{ctx,p}=await fresh();
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.fill('#text','dialog work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
  await p.click('#gen');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open);
  const r=await extract(p);
  ok('reader snapshot excludes the open confirm dialog',
    !/Replace the current identity/.test(r.text),`len=${r.len}`);
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>!document.getElementById('confirmDlg').open);
  ok('identity intact after dialog cancel',
    /Identity ready|Fingerprint/.test(await p.evaluate(
      ()=>document.getElementById('idOut').textContent)));
  await ctx.close();
}
ok('no page errors',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
