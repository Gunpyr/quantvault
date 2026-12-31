// Level: autofill / password-manager / form-history interference.
// Round 8 proved no web storage is written, but browsers persist typed
// field values outside web storage: form-history databases (suggestions on
// later visits, shared-device leakage of guardian addresses / work text /
// proof JSON) and password managers (save prompts, cross-filling the seed
// field with a site password or the backup passphrase with the seed).
// Controls under test: autocomplete="off" on every non-file control,
// vendor ignore hints on the two password fields, no <form> (submission
// triggers save-password heuristics), no Credential Management API use,
// no reload/back-nav form restoration, manager-style value injection
// (set value + input/change, no keystrokes) still works when intended.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';import path from 'path';
const root=new URL('..',import.meta.url).pathname;
const types={'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.png':'image/png'};
const srv=http.createServer((req,res)=>{let f=path.join(root,req.url==='/'?'index.html':req.url.split('?')[0]);
  fs.readFile(f,(e,d)=>{if(e){res.statusCode=404;res.end()}else{res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(d)}})});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
let pass=0,fail=0;const errs=[];
const check=(n,ok,d='')=>{console.log(ok?'PASS':'FAIL',n,d?'| '+d:'');ok?pass++:fail++};
// ---- static ----
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const main=fs.readFileSync(path.join(root,'app/main.js'),'utf8');
const controls=[...html.matchAll(/<(input|textarea)\b[^>]*>/g)].map(m=>m[0]);
const nonFile=controls.filter(c=>!/type="file"/.test(c));
check('control inventory 16 (15 non-file)',controls.length===16&&nonFile.length===15,
  `${controls.length}/${nonFile.length}`);
for(const c of nonFile){
  const id=(c.match(/id="([^"]+)"/)||[])[1];
  check(`#${id} autocomplete=off (no form-history persistence)`,
    /autocomplete="off"/.test(c),c.slice(0,110));
}
for(const id of ['importSeed','encPass']){
  const c=controls.find(x=>x.includes(`id="${id}"`))||'';
  check(`#${id} password-manager ignore hints (1Password/LastPass/Bitwarden)`,
    /data-1p-ignore/.test(c)&&/data-lpignore="true"/.test(c)&&/data-bwignore/.test(c),c.slice(0,140));
  check(`#${id} stays type=password + autocomplete=off`,
    /type="password"/.test(c)&&/autocomplete="off"/.test(c));
}
const textCtl=controls.find(c=>c.includes('id="text"'))||'';
check('#text spellcheck+autocorrect off (sealed bytes not rewritten / sent to spellcheck)',
  /spellcheck="false"/.test(textCtl)&&/autocorrect="off"/.test(textCtl),textCtl.slice(0,110));
check('no <form> element (no submit/save-password heuristic, no navigation)',
  !/<form\b/i.test(html));
check('no credential-looking name= attributes for managers to key on',
  !/name="(username|password|email|login|passwd)"/i.test(html));
check('app never calls Credential Management API',
  !/credentials\.(get|store|create|preventSilentAccess)/.test(main));
// ---- live ----
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:900,height:1100}});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.goto(base);
// Type marker values like a user (keyboard), then reload: browser form
// restoration must not resurrect them on a shared device.
const markers={title:'SECRET-TITLE-MARKER',text:'SECRET-TEXT-MARKER',
  proofIn:'{"marker":"proof"}',encBackup:'{"marker":"backup"}',
  workId:'0x'+'ab'.repeat(32),coin:'https://example.com/secret-coin',
  guardians:'0x'+'11'.repeat(20),rotOld:'0x'+'22'.repeat(20),
  rotNew:'0x'+'33'.repeat(20),rotOldFp:'0x'+'44'.repeat(32),rotNewFp:'0x'+'55'.repeat(32)};
for(const[id,v]of Object.entries(markers)){await p.click('#'+id);await p.keyboard.type(v)}
await p.click('#price');await p.keyboard.press('Control+a');await p.keyboard.type('7.77');
await p.reload();await p.waitForTimeout(400);
const afterReload=await p.evaluate(ids=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).value])),
  [...Object.keys(markers),'price','royalty','importSeed','encPass']);
for(const[id,v]of Object.entries(markers))
  check(`reload does not restore #${id}`,afterReload[id]!==v&&!afterReload[id].includes('SECRET'),
    JSON.stringify(afterReload[id].slice(0,40)));
check('reload price back to default (not typed 7.77)',afterReload.price==='0.01',afterReload.price);
check('reload password fields empty',afterReload.importSeed===''&&afterReload.encPass==='');
// Back-navigation: fill again, leave to a same-origin page, come back.
await p.click('#guardians');await p.keyboard.type(markers.guardians);
await p.click('#text');await p.keyboard.type(markers.text);
await p.goto(base+'manifest.webmanifest');await p.goBack();await p.waitForTimeout(400);
const afterBack=await p.evaluate(()=>({g:document.getElementById('guardians').value,
  t:document.getElementById('text').value,seed:document.getElementById('importSeed').value}));
check('back-nav does not resurrect guardians/text/seed',
  !afterBack.g.includes('1111')&&!afterBack.t.includes('SECRET')&&afterBack.seed==='',
  JSON.stringify(afterBack).slice(0,120));
// Manager-style injection (value set + input/change, zero keystrokes):
// a deliberate paste/autofill of the seed must still restore, then clear.
await p.evaluate(()=>{const el=document.getElementById('importSeed');
  el.value='11'.repeat(32);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}))});
await p.click('#restore');await p.waitForTimeout(600);
check('manager-style seed injection restores identity + field cleared',
  await p.evaluate(()=>/qv1_/.test(document.getElementById('idOut').textContent)
    &&document.getElementById('importSeed').value===''));
// Manager-style passphrase injection for encrypted export, then cleared.
await p.evaluate(()=>{const el=document.getElementById('encPass');
  el.value='correct horse battery staple';
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}))});
await p.click('#exportEnc');
// scrypt export duration is machine-dependent; wait for the result, not a
// fixed 2.5s (flaked 40/41 on a loaded VM, 2027-01-01 lifecycle round).
await p.waitForFunction(()=>/ENCRYPTED BACKUP|Encrypted export failed/
  .test(document.getElementById('idOut').textContent),null,{timeout:60000});
check('manager-style passphrase injection exports encrypted backup + field cleared',
  await p.evaluate(()=>document.getElementById('encPass').value===''
    &&/quantvault|encrypted/i.test(document.getElementById('idOut').textContent
      +document.getElementById('encBackup').value)),
  await p.evaluate(()=>document.getElementById('idOut').textContent.slice(0,80)));
check('pageerrors []',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
