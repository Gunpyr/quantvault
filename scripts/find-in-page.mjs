// Level: find-in-page / text-fragment navigation. Every prior round
// assumed the user reads outputs top-down; nobody checked Ctrl+F.
// The real find bar is browser chrome (not drivable headless), so this
// drives the two page-visible find surfaces: window.find() (the
// selection-based find embedded webviews and some engines use) and
// #:~:text= fragment navigation. Questions: can find reach text the UI
// deliberately hides (JS warning, reserved wallet/install space, closed
// confirm preview, password fields, auto-hidden seed)? Can a crafted
// text-fragment link forge a verdict highlight? And when a match sits
// deep inside a 180px .out box holding an 11k proof, is it brought
// into view or selected invisibly below the fold? No spend, no wallet.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];const SEED='11'.repeat(32);
async function fresh(url=base){
  const ctx=await b.newContext({viewport:{width:900,height:900}});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.goto(url);await p.waitForFunction(()=>!document.getElementById('gen').disabled);
  return{ctx,p};
}
// window.find from a clean slate; report match geometry vs its .out box
// and the viewport, after giving selectionchange handlers a tick.
const find=async(p,t)=>{const r=await p.evaluate(t=>{
  getSelection().removeAllRanges();window.scrollTo(0,0);
  const found=window.find(t);const sel=getSelection();
  let rect=null,box=null,boxId=null;
  if(sel.rangeCount){const g=sel.getRangeAt(0).getBoundingClientRect();
    rect={top:Math.round(g.top),bottom:Math.round(g.bottom),left:Math.round(g.left)};
    const node=sel.anchorNode;
    const el=node?(node.nodeType===1?node:node.parentElement):null;
    const bx=el&&el.closest?el.closest('.out,#confirmBody'):null;
    if(bx){boxId=bx.id;const q=bx.getBoundingClientRect();
      box={top:Math.round(q.top),bottom:Math.round(q.bottom),scrollTop:Math.round(bx.scrollTop)}}}
  return{found,sel:sel.toString().slice(0,60),y:Math.round(scrollY),rect,box,boxId,innerH:innerHeight};
},t);await p.waitForTimeout(150);
  // re-measure after any selectionchange assist has run
  return p.evaluate(prev=>{
    const sel=getSelection();let rect=null,box=null;
    if(sel.rangeCount){const g=sel.getRangeAt(0).getBoundingClientRect();
      rect={top:Math.round(g.top),bottom:Math.round(g.bottom),left:Math.round(g.left)};
      const node=sel.anchorNode;
      const el=node?(node.nodeType===1?node:node.parentElement):null;
      const bx=el&&el.closest?el.closest('.out,#confirmBody'):null;
      if(bx){const q=bx.getBoundingClientRect();
        box={top:Math.round(q.top),bottom:Math.round(q.bottom),scrollTop:Math.round(bx.scrollTop)}}}
    return{...prev,rect,box,y:Math.round(scrollY)};
  },r)};
const inView=r=>r.rect&&r.rect.top>=0&&r.rect.bottom<=r.innerH;
const inBox=r=>r.rect&&r.box&&r.rect.top>=r.box.top&&r.rect.bottom<=r.box.bottom;

// 1. Fresh page: hidden surfaces and the verdict word are unfindable;
//    labels, placeholders and field values are findable.
{
  const{ctx,p}=await fresh();
  const hidden=[];
  for(const t of ['needs JavaScript','Install app','more than one wallet','Clear file','Send transaction'])
    if((await find(p,t)).found)hidden.push(t);
  ok('hidden surfaces unfindable (JS warn, install, wallet reserve, clear-file, closed dialog)',
    hidden.length===0,hidden.join(','));
  ok('VERIFIED absent before any verification (no false verdict match)',
    !(await find(p,'VERIFIED')).found);
  ok('label + placeholder-only text findable',
    (await find(p,'Or paste a proof JSON')).found&&
    (await find(p,'account being recovered')).found);
  await p.fill('#importSeed',SEED);await p.fill('#encPass','hunter2hunter2');
  ok('password field values unfindable (seed + passphrase)',
    !(await find(p,SEED.slice(0,24))).found&&!(await find(p,'hunter2')).found);
  await p.fill('#text','find probe sealed xyzzy');
  await p.fill('#proofIn','{"marker":"proofin-find-marker"}');
  ok('ordinary field values findable (sealed text, pasted proof, title)',
    (await find(p,'xyzzy')).found&&(await find(p,'proofin-find-marker')).found&&
    (await find(p,'My work')).found);
  await ctx.close();
}
// 2. Signed + verified: verdict findable in its output; deep proof
//    matches (below and above the visible slice) brought into view;
//    seed findable only while displayed.
{
  const{ctx,p}=await fresh();
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.fill('#text','deep find work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
  await p.click('#verify');
  await p.waitForFunction(()=>/VERIFIED/.test(document.getElementById('verifyOut').textContent));
  const v=await find(p,'VERIFIED');
  ok('VERIFIED findable after verification, in view',v.found&&inView(v),JSON.stringify(v));
  const tail=await p.evaluate(()=>{const t=document.getElementById('signOut').textContent;
    return t.slice(t.length-60,t.length-20)});
  const deep=await find(p,tail);
  ok('deep proof match (tail) brought into the output box and viewport',
    deep.found&&deep.boxId==='signOut'&&inBox(deep)&&inView(deep),JSON.stringify(deep));
  await p.evaluate(()=>{const e=document.getElementById('signOut');e.scrollTop=e.scrollHeight});
  const head=await find(p,'"app": "QuantVault"');
  ok('proof match above the visible slice brought back into view',
    head.found&&head.boxId==='signOut'&&inBox(head)&&inView(head),JSON.stringify(head));
  // Region select-all and drag-select must not be fought by any assist.
  await p.evaluate(()=>{document.getElementById('signOut').scrollTop=0});
  await p.focus('#signOut');await p.keyboard.press('Control+a');await p.waitForTimeout(150);
  const selAll=await p.evaluate(()=>({len:getSelection().toString().length,
    st:document.getElementById('signOut').scrollTop}));
  ok('Ctrl+A in proof output still scoped, no scroll yank',
    selAll.len>10000&&selAll.st===0,JSON.stringify(selAll));
  const box=await p.evaluate(()=>{getSelection().removeAllRanges();
    const e=document.getElementById('signOut');
    e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
    return{x:r.left,y:r.top,w:r.width}});
  await p.mouse.move(box.x+20,box.y+20);await p.mouse.down();
  await p.mouse.move(box.x+260,box.y+80,{steps:8});await p.mouse.up();
  await p.waitForTimeout(150);
  const drag=await p.evaluate(()=>({len:getSelection().toString().length,
    st:document.getElementById('signOut').scrollTop}));
  ok('drag-select inside proof output not fought (selection kept, box unmoved)',
    drag.len>0&&drag.st<50,JSON.stringify(drag));
  // Seed display: findable while shown, gone after auto-hide on tab hide.
  await p.click('#exportSeed');
  ok('displayed backup seed findable while shown',
    (await find(p,SEED.slice(0,24))).found);
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'))});
  await p.waitForFunction(()=>/Backup seed hidden/.test(document.getElementById('idOut').textContent));
  ok('auto-hidden seed unfindable afterwards',
    !(await find(p,SEED.slice(0,24))).found);
  await ctx.close();
}
// 3. Confirm dialog: preview findable while open (incl. deep in a long
//    preview), unfindable and cleared once closed.
{
  const{ctx,p}=await fresh();
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.fill('#text','dialog find work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
  await p.click('#gen');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open);
  const open=await find(p,'Replace the current identity');
  ok('open confirm preview findable in view',open.found&&inView(open),JSON.stringify(open));
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>!document.getElementById('confirmDlg').open);
  const after=await p.evaluate(()=>({body:document.getElementById('confirmBody').textContent,
    title:document.getElementById('confirmTitle').textContent}));
  ok('closed confirm preview cleared from the page (not just hidden)',
    after.body===''&&after.title==='',JSON.stringify(after).slice(0,140));
  ok('closed confirm preview unfindable',
    !(await find(p,'Replace the current identity')).found);
  // Long preview (guardian/rotation previews run long): simulate the
  // body the way selection-scope does, then find its tail.
  await p.evaluate(()=>{const el=document.getElementById('confirmBody');
    el.textContent='Preview line\n'.repeat(60)+'TAIL-MARKER-amount 0.01 OKB';
    document.getElementById('confirmTitle').textContent='Send this transaction?';
    document.getElementById('confirmDlg').showModal()});
  const tail=await find(p,'TAIL-MARKER');
  ok('deep confirm-preview match brought into the preview box',
    tail.found&&tail.boxId==='confirmBody'&&inBox(tail)&&inView(tail),JSON.stringify(tail));
  await p.keyboard.press('Escape');await p.waitForTimeout(150);
  await ctx.close();
}
// 4. Text-fragment links: visible instructions scroll (and the
//    fragment is scrubbed from the URL); hidden/verdict targets do not.
for(const[frag,shouldScroll,label]of[
  ['#:~:text=Or%20paste%20a%20proof%20JSON',true,'instruction text'],
  ['#:~:text=VERIFIED',false,'verdict word on a fresh page'],
  ['#:~:text=needs%20JavaScript',false,'hidden JS warning'],
  ['#:~:text=Send%20transaction',false,'closed dialog']]){
  const{ctx,p}=await fresh(base+'/'+frag);
  await p.waitForTimeout(400);
  const r=await p.evaluate(()=>({y:Math.round(scrollY),hash:location.hash}));
  ok(`text fragment to ${label}: ${shouldScroll?'scrolls':'does not scroll'}, URL scrubbed`,
    (r.y>0)===shouldScroll&&r.hash==='',JSON.stringify(r));
  await ctx.close();
}
// 5. With the fixed SW update bar up, a find match at the page end
//    lands above the bar, not under it.
{
  const{ctx,p}=await fresh();
  await p.evaluate(()=>{const s=document.createElement('div');s.className='updatebar';
    s.setAttribute('role','status');
    s.textContent='A new QuantVault version is ready. Save your seed backup and proof first, then reload. ';
    const btn=document.createElement('button');btn.textContent='Reload now';s.append(btn);
    document.body.prepend(s)});
  await p.waitForTimeout(100);
  const barTop=await p.evaluate(()=>Math.round(document.querySelector('.updatebar').getBoundingClientRect().top));
  const f=await find(p,'A declaration is not truth');
  ok('footer find match lands above the fixed update bar',
    f.found&&f.rect&&f.rect.bottom<=barTop,`match=${JSON.stringify(f.rect)} barTop=${barTop}`);
  await ctx.close();
}
ok('no page errors',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
