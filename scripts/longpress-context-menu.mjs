// Level: long-press / context-menu. Prior rounds scoped Ctrl/Cmd+A to
// the output region (Round 55) but left its residual open: the native
// context menu / mobile long-press "Select all" is browser-controlled
// and selects the WHOLE page, so Copy (or drag-out) of that selection
// carries the displayed backup seed along with the proof the user
// meant to copy. Native menus cannot be clicked headless, so this
// drives the exact operations the menu invokes (execCommand
// selectAll/copy/cut, real Ctrl+C, real mouse drag) plus real touch
// holds and right-clicks. The menu itself must stay available:
// long-press Paste into the seed field is a primary restore path.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];const SEED='11'.repeat(32);
async function fresh(mobile=false){
  const ctx=await b.newContext(mobile
    ?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}
    :{viewport:{width:900,height:900}});
  await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForFunction(()=>!document.getElementById('gen').disabled);
  return{ctx,p};
}
async function seedAndSign(p){
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.click('#exportSeed');
  await p.fill('#text','context menu work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
}
const clip=p=>p.evaluate(()=>navigator.clipboard.readText());
const setClip=(p,t)=>p.evaluate(t=>navigator.clipboard.writeText(t),t);
const status=p=>p.evaluate(()=>document.getElementById('idOutStatus').textContent);

// 1. Touch hold then slide off and release: the cancel gesture must
//    not activate the button (paid/destructive buttons included).
{
  const{ctx,p}=await fresh(true);const cdp=await ctx.newCDPSession(p);
  const g=await p.locator('#gen').boundingBox();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:g.x+g.width/2,y:g.y+g.height/2,id:1}]});
  await p.waitForTimeout(900);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:g.x+g.width/2,y:g.y+220,id:1}]});
  await p.waitForTimeout(200);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForTimeout(600);
  ok('touch hold + slide-off release does not activate Generate',
    /No identity yet/.test(await p.evaluate(()=>document.getElementById('idOut').textContent)));
  await ctx.close();
}
// 2. Desktop right-click: no activation anywhere, and the context
//    menu is never suppressed (paste into fields must survive).
{
  const{ctx,p}=await fresh();
  await p.evaluate(()=>{window.__cm=[];addEventListener('contextmenu',
    e=>__cm.push((e.target.id||e.target.tagName)+':'+e.defaultPrevented))});
  for(const sel of['#gen','#importSeed','#idOut'])await p.click(sel,{button:'right'});
  await p.waitForTimeout(300);
  const cm=await p.evaluate(()=>__cm);
  ok('right-click activates nothing',/No identity yet/.test(
    await p.evaluate(()=>document.getElementById('idOut').textContent)),cm.join(' '));
  ok('context menu not suppressed on button/field/output',
    cm.length===3&&cm.every(s=>s.endsWith(':false')),cm.join(' '));
  await ctx.close();
}
// 3. The hazard + fix: native Select All (context menu / long-press)
//    from the proof region selects the whole page incl. the seed;
//    copying it must redact the seed, keep the proof, and warn.
{
  const{ctx,p}=await fresh();await seedAndSign(p);
  await setClip(p,'sentinel');
  await p.click('#signOut'); // right-click/long-press lands a caret first
  const sel=await p.evaluate(()=>{document.execCommand('selectAll');
    const t=String(getSelection());
    return{len:t.length,hasSeed:t.includes('11'.repeat(32))}});
  ok('native Select All from proof region is page-wide incl. seed (hazard)',
    sel.hasSeed&&sel.len>5000,JSON.stringify(sel));
  await p.evaluate(()=>document.execCommand('copy'));await p.waitForTimeout(300);
  const c=await clip(p);
  ok('copy of page-wide selection: seed redacted, proof kept, marker shown',
    !c.includes(SEED)&&c.includes('[backup seed removed]')&&/Signed/.test(c),
    `len=${c.length} seed=${c.includes(SEED)}`);
  ok('copy redaction warns on the identity status line',
    /removed from what you copied/i.test(await status(p)),await status(p));
  // Ctrl+C of the same native selection takes the same path.
  await setClip(p,'sentinel2');
  await p.keyboard.press('Control+c');await p.waitForTimeout(300);
  const c2=await clip(p);
  ok('Ctrl+C of page-wide selection also redacted',
    !c2.includes(SEED)&&c2.includes('[backup seed removed]'),`len=${c2.length}`);
  // Cut must never put the seed on the clipboard either.
  await setClip(p,'sentinel3');
  await p.keyboard.press('Control+x');await p.waitForTimeout(300);
  const c3=await clip(p);
  ok('Ctrl+X of page-wide selection never carries the seed',
    !c3.includes(SEED),c3.slice(0,60));
  await ctx.close();
}
// 4. Deliberate confined copies stay exact: seed alone from its own
//    region (manual backup path), proof alone, field text, and the
//    Copy backup seed button.
{
  const{ctx,p}=await fresh();await seedAndSign(p);
  await p.evaluate(()=>{const el=document.getElementById('idOut');
    const r=document.createRange();r.selectNodeContents(el);
    getSelection().removeAllRanges();getSelection().addRange(r);
    document.execCommand('copy')});
  await p.waitForTimeout(300);
  ok('copy confined to seed region still carries the seed (manual backup)',
    (await clip(p)).includes(SEED));
  await p.evaluate(()=>{const el=document.getElementById('signOut');
    const r=document.createRange();r.selectNodeContents(el);
    getSelection().removeAllRanges();getSelection().addRange(r);
    document.execCommand('copy')});
  await p.waitForTimeout(300);
  const pc=await clip(p);
  ok('copy confined to proof region untouched',
    /Signed/.test(pc)&&!pc.includes(SEED)&&!pc.includes('[backup seed removed]'));
  await p.fill('#title','field copy text');
  await p.evaluate(()=>{const el=document.getElementById('title');el.focus();el.select();
    document.execCommand('copy')});
  await p.waitForTimeout(300);
  ok('copy from a text field untouched',(await clip(p))==='field copy text');
  await p.click('#copySeed');await p.waitForTimeout(400);
  ok('Copy backup seed button still copies the exact seed',(await clip(p))===SEED);
  await ctx.close();
}
// 5. Drag-out: dragging a page-wide selection to another app/field
//    must not carry the seed in text/plain or text/html; dragging
//    the seed alone (deliberate, e.g. to a password manager) works.
async function dragCapture(p,fromSel){
  await p.evaluate(()=>{window.__drop=null;
    addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();
      window.__drop={plain:e.dataTransfer.getData('text/plain'),
        html:e.dataTransfer.getData('text/html')}},{capture:true,once:true})});
  for(let attempt=0;attempt<2;attempt++){
    const f=await p.locator(fromSel).boundingBox(),t=await p.locator('#title').boundingBox();
    await p.mouse.move(f.x+60,f.y+30);await p.mouse.down();
    await p.mouse.move(t.x+60,t.y+15,{steps:25});await p.waitForTimeout(300);
    await p.mouse.up();await p.waitForTimeout(400);
    const d=await p.evaluate(()=>window.__drop);
    if(d)return d;
    // the redaction warning can shift layout mid-drag; re-arm and retry
    await p.evaluate(()=>{window.__drop=null;
      addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();
        window.__drop={plain:e.dataTransfer.getData('text/plain'),
          html:e.dataTransfer.getData('text/html')}},{capture:true,once:true})});
  }
  return null;
}
{
  const{ctx,p}=await fresh();await seedAndSign(p);
  await p.click('#signOut');
  await p.evaluate(()=>document.execCommand('selectAll'));
  const d=await dragCapture(p,'#signOut');
  ok('drag-out of page-wide selection: no seed in plain or html',
    !!d&&!d.plain.includes(SEED)&&!d.html.includes(SEED)&&
    d.plain.includes('[backup seed removed]'),
    d?`plain=${d.plain.length} html=${d.html.length} seedPlain=${d.plain.includes(SEED)} seedHtml=${d.html.includes(SEED)}`:'no drop captured');
  ok('drag-out redaction warns',/removed from what you dragged/i.test(await status(p)),await status(p));
  await p.evaluate(()=>{const el=document.getElementById('idOut');
    const r=document.createRange();r.selectNodeContents(el);
    getSelection().removeAllRanges();getSelection().addRange(r)});
  const d2=await dragCapture(p,'#idOut');
  ok('drag-out confined to seed region still carries the seed',
    !!d2&&d2.plain.includes(SEED),d2?`plain=${d2.plain.length}`:'no drop captured');
  await ctx.close();
}
// 6. Seed not displayed: page-wide copy is ordinary, no warning.
{
  const{ctx,p}=await fresh();
  await p.fill('#importSeed',SEED);await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.click('#idOut');
  await p.evaluate(()=>{document.execCommand('selectAll');
    document.execCommand('copy')});
  await p.waitForTimeout(300);
  const c=await clip(p);
  ok('seed hidden: page-wide copy has no seed and no redaction marker',
    !c.includes(SEED)&&!c.includes('[backup seed removed]'),`len=${c.length}`);
  await ctx.close();
}
ok('no page errors',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
