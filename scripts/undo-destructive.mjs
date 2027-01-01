// Level: undo / destructive-action recovery + carried DL-1..3 fixes.
// Destructive inventory: identity replace (already confirmed), sign
// overwriting the only in-memory proof, file selection overwriting the
// title field, clear-file, plus round 49's deep-link findings (secret in
// URL never scrubbed/warned, frame-refusal echoing raw href, SW offline
// fallback serving the shell for deep paths). No spend, no network.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  if(q.url.startsWith('/frame-host')){r.writeHead(200,{'content-type':'text/html'});
    return r.end(`<!doctype html><iframe src="/?seed=deadbeef#proof=cafe" style="width:900px;height:700px"></iframe>`)}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext();
const errs=[];
async function page(url=base){
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{window.__clip='';Object.defineProperty(navigator,'clipboard',
    {value:{writeText:async t=>{window.__clip=t}},configurable:true})});
  await p.goto(url);await p.waitForTimeout(250);return p}
const dlgOpen=p=>p.evaluate(()=>document.getElementById('confirmDlg').open);
const signOut=p=>p.evaluate(()=>document.getElementById('signOut').textContent);

// DL-1: secret-bearing link scrubbed + warned, secret nowhere in page
{
  const p=await page(base+'?seed='+'ab'.repeat(32)+'#proof=cafe');
  ok('DL-1 query+fragment scrubbed from address bar',p.url()===base,p.url());
  const body=await p.evaluate(()=>document.body.innerText);
  ok('DL-1 notice warns link params ignored / seed exposed',
    /link parameters are ignored/i.test(body)&&/never put a backup seed in a url/i.test(body),body.slice(0,200));
  ok('DL-1 secret from URL not echoed in page',!body.includes('ab'.repeat(32)));
  await p.close();
  const p2=await page(base+'#main');
  ok('DL-1 bare #main skip fragment preserved, no warning',
    p2.url()===base+'#main'&&!/link parameters are ignored/i.test(await p2.evaluate(()=>document.body.innerText)),p2.url());
  await p2.close();
}
// DL-2: frame refusal link carries no query/fragment
{
  const p=await page(base+'frame-host');
  await p.waitForTimeout(400);
  const frame=p.frames().find(f=>f!==p.mainFrame());
  const link=frame?await frame.evaluate(()=>{const a=document.querySelector('a');
    return a?{href:a.href,text:a.textContent}:null}).catch(()=>null):null;
  ok('DL-2 framed refusal link is origin+path only',
    !!link&&link.href===base&&link.text===base,JSON.stringify(link));
  await p.close();
}
// DL-3: SW offline navigation fallback gated to shell paths (static)
{
  const sw=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  ok('DL-3 SW fallback only for shell pathnames',
    /catch\(\(\)=>SHELL_PATHS\.has\(u\.pathname\)/.test(sw.replace(/\s+/g,'')),sw.slice(sw.indexOf("mode==='navigate'"),sw.indexOf("mode==='navigate'")+600));
}
// Sign overwriting an unsaved proof: confirm, cancel keeps, copy disarms
{
  const p=await page();
  await p.click('#gen');await p.fill('#title','Work A');await p.fill('#text','alpha');
  await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('first sign needs no dialog',!(await dlgOpen(p)));
  // invalid second sign must not prompt to destroy, proof kept
  await p.fill('#text','');await p.click('#sign');await p.waitForTimeout(300);
  ok('invalid re-sign: no dialog, error shown',!(await dlgOpen(p))&&/paste text/.test(await signOut(p)),await signOut(p));
  // valid second sign over unsaved proof prompts; Cancel keeps A
  await p.fill('#title','Work B');await p.fill('#text','beta');await p.click('#sign');
  await p.waitForTimeout(400);
  ok('re-sign over unsaved proof opens confirm',await dlgOpen(p));
  if(await dlgOpen(p))await p.click('#confirmCancel');
  await p.waitForTimeout(300);
  await p.click('#verify');await p.waitForTimeout(200);
  const v=await p.evaluate(()=>document.getElementById('verifyOut').textContent);
  ok('cancel keeps proof A verifiable',/VERIFIED/.test(v)&&/Work A/.test(v),v);
  // confirm replaces with B; B unsaved so next sign prompts again
  await p.click('#sign');await p.waitForTimeout(400);
  if(await dlgOpen(p))await p.click('#confirmSend');
  await p.waitForFunction(()=>/Work B/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('confirm replaces proof with B',/Work B/.test(await signOut(p)));
  await p.fill('#title','Work C');await p.fill('#text','gamma');await p.click('#sign');
  await p.waitForTimeout(400);
  ok('unsaved B prompts again',await dlgOpen(p));
  if(await dlgOpen(p))await p.click('#confirmCancel');
  await p.waitForTimeout(300);
  // copying B disarms: signing C proceeds with no dialog
  await p.click('#copyProof');await p.waitForTimeout(300);
  await p.click('#sign');await p.waitForTimeout(600);
  ok('copied proof: re-sign needs no dialog',!(await dlgOpen(p))&&/Work C/.test(await signOut(p)),await signOut(p));
  await p.close();
}
// Title undo across file select / replace / clear
{
  const p=await page();
  await p.fill('#title','My Original Title');
  await p.setInputFiles('#file',{name:'song.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('x')});
  await p.waitForTimeout(200);
  ok('file select sets title to filename',
    await p.evaluate(()=>document.getElementById('title').value)==='song.mp3');
  await p.setInputFiles('#file',{name:'other.mp4',mimeType:'video/mp4',buffer:Buffer.from('y')});
  await p.waitForTimeout(200);
  await p.click('#clearFile');await p.waitForTimeout(200);
  ok('clear after replace restores pre-file title',
    await p.evaluate(()=>document.getElementById('title').value)==='My Original Title',
    await p.evaluate(()=>document.getElementById('title').value));
  // edited title after selection is the user's: clear must not revert it
  await p.setInputFiles('#file',{name:'third.txt',mimeType:'text/plain',buffer:Buffer.from('z')});
  await p.waitForTimeout(200);
  await p.fill('#title','Edited By Me');
  await p.click('#clearFile');await p.waitForTimeout(200);
  ok('clear keeps user-edited title',
    await p.evaluate(()=>document.getElementById('title').value)==='Edited By Me');
  await p.close();
}
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
