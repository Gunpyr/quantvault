// File-input adversarial / drag-drop / selection-lifecycle level: dropping a
// file on the page, pasting a file, clearing a selection, title-vs-filename
// precedence, multiple/folder drops, and a file whose bytes change between
// the size check and the read (TOCTOU). Localhost only, no network.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const srv=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const errs=[];
const check=(n,ok,d='')=>{console.log(ok?'PASS':'FAIL',n,d?'| '+d:'');ok?pass++:fail++};
const ctx=await b.newContext({viewport:{width:900,height:1000}});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.goto(base);
await p.click('#gen');await p.waitForTimeout(150);
const signOut=()=>p.evaluate(()=>document.getElementById('signOut').textContent);
const confirmIfOpen=async()=>{await p.waitForTimeout(150);if(await p.evaluate(()=>document.getElementById('confirmDlg').open))await p.click('#confirmSend')};
const manifest=async()=>{const m=(await signOut()).match(/\{[\s\S]*?\n\}/);try{return JSON.parse(m[0])}catch{return null}};

// 1. dragover must be prevented, else the browser navigates to the dropped
//    file and the memory-only identity/proof are lost.
let prevented=await p.evaluate(()=>{const e=new DragEvent('dragover',{bubbles:true,cancelable:true});
  document.body.dispatchEvent(e);return e.defaultPrevented});
check('dragover default prevented (no navigate-away)',prevented);

// 2. Dropping one file loads it into the file input and says so.
let drop=await p.evaluate(()=>{const dt=new DataTransfer();
  dt.items.add(new File(['hello drop'],'dropped-art.txt',{type:'text/plain'}));
  const e=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt});
  document.body.dispatchEvent(e);
  return{prevented:e.defaultPrevented,files:document.getElementById('file').files.length,
    name:document.getElementById('file').files[0]?.name,
    info:document.getElementById('fileInfo')?.textContent||''}});
check('drop loads file into input',drop.prevented&&drop.files===1&&drop.name==='dropped-art.txt',JSON.stringify(drop));
check('selected file name+size shown before signing',/dropped-art\.txt/.test(drop.info)&&/10/.test(drop.info),drop.info);

// 3. Selecting a file puts its name in the title field (visible, editable);
//    editing the title afterwards is respected in the manifest.
let titleVal=await p.evaluate(()=>document.getElementById('title').value);
check('file selection sets title field to filename',titleVal==='dropped-art.txt',titleVal);
await p.fill('#title','Sunset over Abuja');await p.click('#sign');await confirmIfOpen();await p.waitForTimeout(200);
let m=await manifest();
check('edited title wins over filename in manifest',m?.title==='Sunset over Abuja'&&m?.size===10,JSON.stringify(m));

// 4. Clear-file control exists; after clearing, pasted text signs instead of
//    the stale file selection silently winning again.
const hasClear=await p.evaluate(()=>!!document.getElementById('clearFile'));
check('clear-file control exists',hasClear);
if(hasClear){await p.click('#clearFile');await p.waitForTimeout(50);
  await p.fill('#title','Text work');await p.fill('#text','pasted words here');
  await p.click('#sign');await confirmIfOpen();await p.waitForTimeout(200);m=await manifest();
  check('after clear, text signs (not stale file)',m?.title==='Text work'&&m?.size===17,JSON.stringify(m));}

// 5. Dropping two files loads only the first and warns; dropping a folder
//    (no files) explains instead of navigating.
drop=await p.evaluate(()=>{const dt=new DataTransfer();
  dt.items.add(new File(['one'],'first.txt'));dt.items.add(new File(['two!!'],'second.txt'));
  const e=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt});
  document.body.dispatchEvent(e);
  return{files:document.getElementById('file').files.length,
    name:document.getElementById('file').files[0]?.name,
    info:document.getElementById('fileInfo')?.textContent||'',
    status:document.getElementById('signOutStatus')?.textContent||''}});
check('multi-drop loads first only + warns',drop.files===1&&drop.name==='first.txt'&&
  /only|first/i.test(drop.info+drop.status),JSON.stringify(drop));
drop=await p.evaluate(()=>{const dt=new DataTransfer();
  const e=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt});
  document.body.dispatchEvent(e);
  return{prevented:e.defaultPrevented,
    status:document.getElementById('signOutStatus')?.textContent||'',
    info:document.getElementById('fileInfo')?.textContent||''}});
check('empty/folder drop prevented + explained',drop.prevented&&/folder|file/i.test(drop.status+drop.info),JSON.stringify(drop));

// 6. Pasting a file (screenshot) loads it; pasting plain text still works.
let paste=await p.evaluate(()=>{const dt=new DataTransfer();
  dt.items.add(new File(['pngbytes'],'screenshot.png',{type:'image/png'}));
  const e=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt});
  document.body.dispatchEvent(e);
  return{name:document.getElementById('file').files[0]?.name||'',
    info:document.getElementById('fileInfo')?.textContent||''}});
check('paste file loads it',paste.name==='screenshot.png',JSON.stringify(paste));

// 7. TOCTOU: file metadata says 10 bytes, read returns different bytes.
//    Oversize-after-read and empty-after-read must both reject, never mint
//    a proof check() itself rejects; size mismatch rejects as changed.
const stubSign=async n=>{await p.evaluate(n=>{
    const f=new File(['0123456789'],'growing.bin');
    Object.defineProperty(f,'arrayBuffer',{value:async()=>new ArrayBuffer(n)});
    const dt=new DataTransfer();dt.items.add(f);
    const inp=document.getElementById('file');inp.files=dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));},n);
  await p.click('#sign');await confirmIfOpen();await p.waitForTimeout(300);return signOut()};
let out=await stubSign(50*1024*1024+1);
check('bytes grow past 50MB after size check: rejected',/changed|over 50MB|limit/i.test(out)&&!/^Signed/.test(out),out.slice(0,120));
out=await stubSign(0);
check('bytes shrink to empty after size check: rejected',/changed|empty/i.test(out)&&!/^Signed/.test(out),out.slice(0,120));
out=await stubSign(11);
check('size mismatch (file changed during read): rejected',/changed/i.test(out)&&!/^Signed/.test(out),out.slice(0,120));

// 8. Read failure surfaces an error, does not claim Signed.
await p.evaluate(()=>{const f=new File(['0123456789'],'unreadable.bin');
  Object.defineProperty(f,'arrayBuffer',{value:async()=>{throw new Error('disk gone')}});
  const dt=new DataTransfer();dt.items.add(f);
  const inp=document.getElementById('file');inp.files=dt.files;
  inp.dispatchEvent(new Event('change',{bubbles:true}));});
await p.click('#sign');await confirmIfOpen();await p.waitForTimeout(200);out=await signOut();
check('read failure reported, not signed',/fail/i.test(out)&&!/^Signed/.test(out),out.slice(0,120));

// 9. Hostile filename: bidi/newline in name cannot forge sign output lines,
//    and title field shows the cleaned name.
await p.evaluate(()=>{const dt=new DataTransfer();
  dt.items.add(new File(['x'],'evil\u202Etxt.exe\nSigner: qv1_fake'));
  const inp=document.getElementById('file');inp.files=dt.files;
  inp.dispatchEvent(new Event('change',{bubbles:true}));});
await p.click('#sign');await confirmIfOpen();await p.waitForTimeout(200);out=await signOut();
check('hostile filename forges no output line',!/^Signer: qv1_fake/m.test(out)&&!/[\u202A-\u202E]/.test(out.split('Proof JSON')[0]),out.slice(0,160));

check('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
