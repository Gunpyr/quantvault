// Level: overscroll / pull-to-refresh / scroll-chaining / gesture nav.
// Identity + proof are memory-only, so a stray gesture that reloads or
// navigates the page destroys them: pull-to-refresh at the top (Chrome
// Android), horizontal overscroll swipe back/forward (desktop Chrome),
// and scroll-chaining out of the proof box into the page. Earlier rounds
// covered drop-navigation, bfcache, beforeunload and keyboard scroll, but
// never overscroll-behavior. Also: confirm dialog reachability on a
// short landscape viewport, and layout shift when the modal opens.
// No spend; identity/sign are local, wallet untouched.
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
async function page(vp={width:1280,height:900}){
  const ctx=await b.newContext({viewport:vp});const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  p.on('dialog',d=>d.dismiss().catch(()=>{}));
  await p.goto(base);await p.waitForTimeout(250);return p}
const cs=(p,sel,prop)=>p.evaluate(([s,pr])=>{
  const el=s==='html'?document.documentElement:s==='body'?document.body:document.querySelector(s);
  return getComputedStyle(el)[pr]},[sel,prop]);

// 1. Root overscroll: pull-to-refresh + swipe-nav must be contained.
{
  const p=await page();
  for(const sel of ['html','body']){
    ok(`root ${sel} overscroll-behavior-y contain (no pull-to-refresh)`,
      await cs(p,sel,'overscrollBehaviorY')==='contain',await cs(p,sel,'overscrollBehaviorY'));
    ok(`root ${sel} overscroll-behavior-x contain (no swipe back/forward)`,
      await cs(p,sel,'overscrollBehaviorX')==='contain',await cs(p,sel,'overscrollBehaviorX'));
  }
  // Inner scrollers must not chain into the page.
  for(const sel of ['#signOut','#idOut','#confirmBody','#proofIn','#text','#encBackup']){
    ok(`inner ${sel} overscroll contain (no scroll-chaining)`,
      await cs(p,sel,'overscrollBehaviorY')==='contain',await cs(p,sel,'overscrollBehaviorY'));
  }
  ok('dialog overscroll contain',await cs(p,'#confirmDlg','overscrollBehaviorY')==='contain',
    await cs(p,'#confirmDlg','overscrollBehaviorY'));
  // Pinch-zoom / pan must stay available (gesture fix must not block zoom).
  ok('body touch-action still allows pan+pinch (auto)',
    await cs(p,'body','touchAction')==='auto',await cs(p,'body','touchAction'));
  ok('proof output text selectable (long-press copy fallback)',
    ['text','auto'].includes(await cs(p,'#signOut','userSelect')),await cs(p,'#signOut','userSelect'));
  await p.context().close();
}

// 2. Live scroll-chaining: wheel at the proof box's end must not move page.
{
  const p=await page();
  await p.click('#gen');await p.fill('#text','overscroll probe work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  const box=await p.evaluate(()=>{
    const el=document.getElementById('signOut');
    el.scrollIntoView({block:'center'});
    el.scrollTop=el.scrollHeight; // at the very end of the proof
    const r=el.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,scrollable:el.scrollHeight>el.clientHeight}});
  ok('proof box is internally scrollable',box.scrollable);
  await p.waitForTimeout(150);
  const y0=await p.evaluate(()=>window.scrollY);
  await p.mouse.move(box.x,box.y);await p.mouse.wheel(0,600);await p.waitForTimeout(350);
  const y1=await p.evaluate(()=>window.scrollY);
  ok('wheel past proof end does not scroll the page',Math.abs(y1-y0)<2,`y ${y0} -> ${y1}`);
  // And at the top of the box, wheeling up must not chain either.
  await p.evaluate(()=>{const el=document.getElementById('signOut');el.scrollTop=0});
  const y2=await p.evaluate(()=>window.scrollY);
  await p.mouse.wheel(0,-600);await p.waitForTimeout(350);
  const y3=await p.evaluate(()=>window.scrollY);
  ok('wheel above proof start does not scroll the page',Math.abs(y3-y2)<2,`y ${y2} -> ${y3}`);
  await p.context().close();
}

// 3. Confirm dialog on a short landscape phone: both buttons reachable,
//    background does not scroll behind it, no layout shift on open.
{
  const p=await page({width:844,height:390});
  await p.click('#gen');await p.waitForTimeout(300);
  const logoX0=await p.evaluate(()=>document.querySelector('.logo').getBoundingClientRect().left);
  await p.click('#gen'); // overwrite confirm (unexported seed)
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open,null,{timeout:5000});
  await p.waitForTimeout(200);
  const geo=await p.evaluate(()=>{
    const d=document.getElementById('confirmDlg'),r=d.getBoundingClientRect();
    const c=document.getElementById('confirmCancel').getBoundingClientRect();
    const s=document.getElementById('confirmSend').getBoundingClientRect();
    return {top:r.top,bottom:r.bottom,h:innerHeight,
      cancelIn:c.top>=0&&c.bottom<=innerHeight,sendIn:s.top>=0&&s.bottom<=innerHeight,
      dlgScrollable:d.scrollHeight>d.clientHeight,
      logoX:document.querySelector('.logo').getBoundingClientRect().left}});
  ok('landscape dialog fits viewport or scrolls internally',
    (geo.top>=-1&&geo.bottom<=geo.h+1)||geo.dlgScrollable,JSON.stringify(geo));
  ok('landscape dialog Cancel reachable without page scroll',geo.cancelIn||geo.dlgScrollable,JSON.stringify(geo));
  ok('landscape dialog Send reachable without page scroll',geo.sendIn||geo.dlgScrollable,JSON.stringify(geo));
  ok('modal open causes no horizontal layout shift',Math.abs(geo.logoX-logoX0)<1,`${logoX0} -> ${geo.logoX}`);
  const y0=await p.evaluate(()=>window.scrollY);
  await p.mouse.move(60,60);await p.mouse.wheel(0,800);await p.waitForTimeout(300);
  ok('wheel on backdrop does not scroll background',
    Math.abs(await p.evaluate(()=>window.scrollY)-y0)<2);
  await p.keyboard.press('Escape');await p.waitForTimeout(200);
  ok('Esc still cancels after gesture changes',
    await p.evaluate(()=>!document.getElementById('confirmDlg').open));
  const y4=await p.evaluate(()=>window.scrollY);
  await p.mouse.move(422,195);await p.mouse.wheel(0,800);await p.waitForTimeout(300);
  ok('page scroll restored after dialog closes (lock released)',
    await p.evaluate(()=>window.scrollY)>y4+50,`${y4} -> ${await p.evaluate(()=>window.scrollY)}`);
  await p.context().close();
}

// 4. Normal page scroll still works (containment is not a scroll lock).
{
  const p=await page({width:390,height:844});
  await p.mouse.move(195,400);await p.mouse.wheel(0,900);await p.waitForTimeout(400);
  ok('page still scrolls normally',await p.evaluate(()=>window.scrollY)>100,
    await p.evaluate(()=>window.scrollY));
  await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(150);
  ok('page returns to top',await p.evaluate(()=>window.scrollY)===0);
  await p.context().close();
}

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
