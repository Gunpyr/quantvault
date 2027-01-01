// Level: accidental input-modality mutation of money fields.
// Round 45 proved parseOKB/parseRoyaltyBps exactness for typed strings,
// but price/royalty are <input type=number>: the browser itself can
// rewrite the value without typing — mouse-wheel over a focused field
// (scrolling the page), ArrowUp/Down, PageUp/Down, and the spinner
// buttons all step the value (step="any" still steps by 1 in Chrome),
// and type=number silently sanitises what was typed ("1e-2" becomes a
// valid 0.01 the exact parser never sees, "0,01" becomes empty).
// Anchor terms are immutable onchain, so a silently stepped price is
// a real money bug. No spend: local sign + preview only.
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
const val=(p,id)=>p.evaluate(i=>document.getElementById(i).value,id);

// 1. Wheel over a focused money field must not step it, and the page
//    must still scroll (no scroll trap as the "fix").
for(const id of ['price','royalty']){
  const p=await page();
  await p.evaluate(i=>document.getElementById(i).scrollIntoView({block:'center'}),id);
  await p.focus('#'+id);
  const before=await val(p,id);
  const box=await p.locator('#'+id).boundingBox();
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
  const y0=await p.evaluate(()=>scrollY);
  await p.mouse.wheel(0,600);await p.waitForTimeout(300);
  ok(`wheel down over focused #${id} does not change value`,await val(p,id)===before,`${before} -> ${await val(p,id)}`);
  ok(`wheel over focused #${id} still scrolls page`,await p.evaluate(()=>scrollY)>y0,`scrollY ${y0} -> ${await p.evaluate(()=>scrollY)}`);
  await p.mouse.wheel(0,-1200);await p.waitForTimeout(300);
  ok(`wheel up over focused #${id} does not change value`,await val(p,id)===before,`${before} -> ${await val(p,id)}`);
  await p.context().close();
}
// 2. Arrow / Page keys while editing must not step the value.
for(const id of ['price','royalty']){
  const p=await page();await p.focus('#'+id);
  const before=await val(p,id);
  for(const k of ['ArrowUp','ArrowDown','PageUp','PageDown']){
    await p.keyboard.press(k);await p.waitForTimeout(60);
    ok(`${k} in #${id} does not change value`,await val(p,id)===before,`${before} -> ${await val(p,id)}`);
  }
  await p.context().close();
}
// 3. No native spinner stepping surface: field must not be type=number
//    (spinner buttons are tiny, adjacent to the field edge, and step
//    by 1 — 100x the default price — per click).
{
  const p=await page();
  for(const id of ['price','royalty']){
    const t=await p.evaluate(i=>document.getElementById(i).type,id);
    ok(`#${id} is not type=number (no spinner/wheel stepping)`,t!=='number',t);
    const im=await p.evaluate(i=>document.getElementById(i).getAttribute('inputmode'),id);
    ok(`#${id} keeps inputmode=decimal for mobile keypad`,im==='decimal',im);
  }
  await p.context().close();
}
// 4. Typed strings reach the exact parser unsanitised: exponent and
//    comma forms are rejected in plain words, never silently converted
//    to a different valid amount or to empty.
{
  const p=await page();
  await p.click('#gen');
  await p.waitForFunction(()=>/qv1_/i.test(document.getElementById('idOut').textContent),null,{timeout:8000});
  await p.fill('#text','wheel mutation probe work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.fill('#price','1e-2');await p.fill('#royalty','10');await p.click('#mint');
  let out=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  ok('typed exponent price rejected, not sanitised to 0.01',/exact decimal/.test(out),out.slice(0,140));
  await p.fill('#price','0,01');await p.click('#mint');
  out=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  ok('typed comma price rejected in plain words',/exact decimal/.test(out),out.slice(0,140));
  ok('comma price value not silently emptied by browser',await val(p,'price')==='0,01',await val(p,'price'));
  await p.fill('#price','0.01');await p.fill('#royalty','1e1');await p.click('#mint');
  out=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  ok('typed exponent royalty rejected, not sanitised to 10',/Royalty must be/.test(out),out.slice(0,140));
  // 5. Exact typed values still preview exactly (regression).
  await p.fill('#price','0.01');await p.fill('#royalty','10');await p.click('#mint');
  out=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  ok('exact price/royalty preview unchanged',/License price: 0\.01 OKB, Royalty: 10%/.test(out),out.slice(0,200));
  await p.fill('#price','2.500');await p.fill('#royalty','12.5');await p.click('#mint');
  out=await p.evaluate(()=>document.getElementById('mintOut').textContent);
  ok('trailing-zero price + fractional royalty preview exact',/License price: 2\.5 OKB, Royalty: 12\.5%/.test(out),out.slice(0,200));
  await p.context().close();
}
ok('no page errors',errs.length===0,errs.join('; '));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
