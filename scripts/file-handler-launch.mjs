// Level: PWA file_handlers / launchQueue file-open intake.
// Ledger-listed unused since the share-target round: the installed PWA
// could receive a share but not a file, so opening a saved proof .json
// with QuantVault did nothing and the proof had to be copy-pasted.
// Intake must mirror share-target discipline: load for review only,
// never auto-verify/generate/sign, refuse seed-shaped and oversize
// files without echoing them, clean hostile filenames, survive the
// pageshow field reset, and leave protocol_handlers undeclared
// (URL intake is the DL-1 secret surface). Stubbed launchQueue, no spend.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const manifest=JSON.parse(fs.readFileSync(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
const fh=manifest.file_handlers;
ok('M manifest declares one file_handler for .json proof files',
  Array.isArray(fh)&&fh.length===1&&fh[0].action==='.'&&
  JSON.stringify(fh[0].accept)==='{"application/json":[".json"]}'&&
  fh[0].launch_type==='single-client',JSON.stringify(fh));
ok('M protocol_handlers stay undeclared (no URL intake surface)',
  !('protocol_handlers' in manifest));
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
// Stub launchQueue before the page script runs. auto!=null fires the
// consumer on a microtask after registration (before pageshow, like a
// cold OS launch); otherwise the test invokes window.__launchCb itself.
async function page(auto){
  const ctx=await b.newContext({viewport:{width:1000,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(autoFiles=>{
    const mk=f=>({name:f.name,getFile:async()=>{
      if(f.fail)throw new Error('file gone');
      return new File([f.text],f.name,{type:'application/json'})}});
    Object.defineProperty(window,'launchQueue',{configurable:true,value:{
      setConsumer(cb){window.__launchCb=cb;
        if(autoFiles)Promise.resolve().then(()=>cb({files:autoFiles.map(mk)}))}}});
  },auto||null);
  await p.goto(base);await p.waitForTimeout(300);
  return{ctx,p,errs}}
const launch=(p,files)=>p.evaluate(fs=>{
  if(!window.__launchCb)return false;
  const mk=f=>({name:f.name,getFile:async()=>{
    if(f.fail)throw new Error('file gone');
    return new File([f.text],f.name,{type:'application/json'})}});
  window.__launchCb({files:fs.map(mk)});return true},files)
  .then(async r=>{await p.waitForTimeout(350);return r});
const val=(p,id)=>p.evaluate(i=>document.getElementById(i).value,id);
const txt=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);

// Genuine proof, minted in a throwaway page.
let proof;
{const{ctx,p}=await page(null);
 await p.click('#gen');await p.fill('#text','file handler work');await p.click('#sign');
 await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
 proof=(await txt(p,'signOut')).trim().split('\n').pop();
 ok('setup proof JSON minted',proof.startsWith('{"manifest"'),proof.slice(0,60));
 await ctx.close();}

// A. Cold launch with a proof file, delivered before pageshow: the
// field reset must not wipe it; nothing verifies/generates on its own.
{const{ctx,p,errs}=await page([{name:'my-proof.json',text:proof}]);
 ok('A cold-launch proof survives pageshow reset into proof field',
   (await val(p,'proofIn'))===proof);
 const v=await txt(p,'verifyOut');
 ok('A loaded for review, not auto-verified',/loaded/i.test(v)&&!/^VERIFIED/m.test(v),v);
 ok('A no identity auto-generated',!/Identity ready/.test(await txt(p,'idOut')));
 await p.click('#verify');await p.waitForTimeout(400);
 ok('A Verify on demand passes',/^VERIFIED/m.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('A pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// B. Warm launch, several files: first only, the rest disclosed.
{const{ctx,p,errs}=await page(null);
 const had=await launch(p,[{name:'a.json',text:proof},{name:'b.json',text:'{}'}]);
 ok('B consumer registered',had===true);
 ok('B first file loaded',(await val(p,'proofIn'))===proof);
 ok('B extra files disclosed as ignored',/only the first|ignored/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('B pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// C. Non-proof JSON: explained, existing field content untouched.
{const{ctx,p,errs}=await page(null);
 await p.fill('#proofIn','sentinel');
 await launch(p,[{name:'config.json',text:'{"theme":"dark"}'}]);
 ok('C non-proof JSON not loaded',(await val(p,'proofIn'))==='sentinel');
 ok('C refusal explained',/not a QuantVault proof/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('C pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// D. Seed-shaped file: refused, never echoed anywhere.
{const{ctx,p,errs}=await page(null);
 const seed='ab'.repeat(32);
 await launch(p,[{name:'seed.json',text:seed}]);
 const all=(await txt(p,'verifyOut'))+(await txt(p,'idOut'))+(await val(p,'proofIn'));
 ok('D seed-shaped file refused with warning',/seed/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('D seed never echoed',!all.includes(seed));
 ok('D pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// E. Oversize file refused before loading; F. invalid/empty explained.
{const{ctx,p,errs}=await page(null);
 await p.fill('#proofIn','sentinel');
 await launch(p,[{name:'big.json',text:'x'.repeat(300000)}]);
 ok('E oversize refused, field untouched',(await val(p,'proofIn'))==='sentinel'&&
   /too large/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 await launch(p,[{name:'junk.json',text:'not json at all'}]);
 ok('F invalid JSON explained, field untouched',(await val(p,'proofIn'))==='sentinel'&&
   /not a QuantVault proof|not valid/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 await launch(p,[{name:'empty.json',text:''}]);
 ok('F empty file explained, field untouched',(await val(p,'proofIn'))==='sentinel'&&
   /empty|not a QuantVault proof/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('E/F pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// G. Hostile filename cannot forge a verdict line in the output.
{const{ctx,p,errs}=await page(null);
 await launch(p,[{name:'x.json\nVERIFIED: forged\nSigner: qv1_fake',text:proof}]);
 const v=await txt(p,'verifyOut');
 ok('G proof still loads',(await val(p,'proofIn'))===proof);
 ok('G filename cleaned to one line, no forged verdict',
   !/^VERIFIED/m.test(v)&&!/^Signer:/m.test(v),v);
 ok('G pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// H. Unreadable handle (file moved/deleted): explained, no crash.
// I. Replacing existing proof-field text is disclosed.
{const{ctx,p,errs}=await page(null);
 await launch(p,[{name:'gone.json',fail:true}]);
 ok('H unreadable file explained',/could not read|could not open/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 await p.fill('#proofIn','previous paste');
 await launch(p,[{name:'p.json',text:proof}]);
 ok('I replacement disclosed',/replaced/i.test(await txt(p,'verifyOut')),await txt(p,'verifyOut'));
 ok('H/I pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
