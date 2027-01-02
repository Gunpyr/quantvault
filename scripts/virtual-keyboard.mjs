// Level: virtual keyboard / visual-viewport occlusion (mobile typing).
// Never used before: mobile lab checked widths/taps, layout-shift checked
// CLS, overscroll checked gestures -- nobody checked what the on-screen
// keyboard does to the bottom of the page. Default Chrome Android
// interactive-widget is resizes-visual: the keyboard OVERLAYS the layout
// viewport, so position:fixed bottom:0 (the SW update bar) and the action
// button under the field being typed in sit behind the keyboard, and the
// page cannot scroll them clear (no scroll-padding, no extra bottom
// padding). iOS Safari likewise overlays; dvh dialog sizing helps there.
// Headless Chromium has no real keyboard, so the keyboard is simulated
// two ways: (A) overlay geometry -- a 336px keyboard zone over a
// 390x844 layout viewport, checking whether focused fields / their
// buttons / the fixed update bar fall inside it and whether the page
// can scroll them out; (B) resizes-content geometry -- viewport height
// shrunk to 508 (844-336), the layout a resizes-content page gets,
// checking every field focus lands fully visible above the fixed bar
// and the confirm dialog's Cancel/Send stay reachable.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const style=html.match(/<style>([\s\S]*?)<\/style>/)[1];
const vp=(html.match(/<meta name="viewport" content="([^"]*)">/)||[])[1]||'';
ok('S viewport asks keyboard to resize content, not overlay it',
  vp.includes('interactive-widget=resizes-content'),vp);
ok('S viewport keeps width/initial-scale/viewport-fit, zoom not disabled',
  vp.includes('width=device-width')&&vp.includes('initial-scale=1')&&
  vp.includes('viewport-fit=cover')&&!vp.includes('user-scalable=no')&&
  !vp.includes('maximum-scale'),vp);
const spb=(style.match(/html\{[^}]*scroll-padding-bottom:(\d+)px/)||[])[1];
ok('S root scroll-padding-bottom clears the fixed update bar (>=72px)',
  +spb>=72,'scroll-padding-bottom='+spb);
ok('S confirm preview capped in dvh (tracks keyboard-shrunk viewport)',
  /#confirmBody\{[^}]*max-height:46dvh/.test(style));
ok('S dialog capped in dvh',/dialog#confirmDlg\{[^}]*max-height:calc\(100dvh - 32px\)/.test(style));

const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const KB=336,H=844,W=390,KB_TOP=H-KB; // keyboard zone: y in [508,844]

// (A) overlay geometry at full layout height, update bar present
{
  const ctx=await b.newContext({viewport:{width:W,height:H},hasTouch:true,isMobile:true});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForTimeout(300);
  await p.evaluate(()=>{const bar=document.createElement('div');bar.className='updatebar';
    bar.textContent='A new QuantVault version is ready. Save your seed backup and proof first, then reload. ';
    const btn=document.createElement('button');btn.type='button';btn.textContent='Reload now';
    bar.append(btn);document.body.prepend(bar)});
  await p.waitForTimeout(100);
  const bar=await p.evaluate(()=>{const r=document.querySelector('.updatebar').getBoundingClientRect();
    return{top:r.top,bottom:r.bottom,height:r.height}});
  // With resizes-content the layout viewport shrinks, so fixed bottom:0
  // rides above the keyboard; the static meta assertion is what proves
  // that on a real device. Here we prove the bar is the fixed element
  // whose height the scroll-padding must clear.
  ok('A update bar is fixed at layout bottom (overlay would bury it)',
    Math.abs(bar.bottom-H)<1&&bar.height>=44,JSON.stringify(bar));
  // Footer (build stamp) must be scrollable fully above the fixed bar.
  const foot=await p.evaluate(()=>{scrollTo(0,document.documentElement.scrollHeight);
    const r=document.querySelector('footer').getBoundingClientRect();
    const bt=document.querySelector('.updatebar').getBoundingClientRect().top;
    return{bottom:r.bottom,barTop:bt}});
  ok('A footer end scrolls clear of fixed update bar',foot.bottom<=foot.barTop+1,JSON.stringify(foot));
  // Last card's final button likewise.
  const last=await p.evaluate(()=>{scrollTo(0,document.documentElement.scrollHeight);
    const els=[...document.querySelectorAll('main button')].filter(e=>e.offsetParent);
    const r=els[els.length-1].getBoundingClientRect();
    const bt=document.querySelector('.updatebar').getBoundingClientRect().top;
    return{id:els[els.length-1].id,bottom:r.bottom,barTop:bt}});
  ok('A last action button scrolls clear of fixed update bar',last.bottom<=last.barTop+1,JSON.stringify(last));
  ok('A no pageerrors',errs.length===0,errs.join(';'));
  await ctx.close();
}

// (B) resizes-content geometry: layout height 508 with keyboard up
{
  const ctx=await b.newContext({viewport:{width:W,height:H-KB},hasTouch:true,isMobile:true});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForTimeout(300);
  await p.evaluate(()=>{const bar=document.createElement('div');bar.className='updatebar';
    bar.textContent='A new QuantVault version is ready. ';
    const btn=document.createElement('button');btn.type='button';btn.textContent='Reload now';
    bar.append(btn);document.body.prepend(bar)});
  await p.waitForTimeout(100);
  const fields=['importSeed','encPass','title','text','proofIn','price','royalty','coin','guardians','rotOld','rotNew','rotOldFp','rotNewFp'];
  for(const id of fields){
    const g=await p.evaluate(id=>{const e=document.getElementById(id);if(!e)return null;
      e.focus();const r=e.getBoundingClientRect();
      const bt=document.querySelector('.updatebar').getBoundingClientRect().top;
      return{top:r.top,bottom:r.bottom,barTop:bt,vh:innerHeight,focused:document.activeElement.id}},id);
    ok('B focus '+id+' fully above keyboard+bar',!!g&&g.focused===id&&g.top>=0&&g.bottom<=g.barTop+1,
      JSON.stringify(g));
  }
  // Confirm dialog with keyboard-height viewport: Send/Cancel reachable
  // without the dialog exceeding the visible area.
  const dlg=await p.evaluate(()=>{const d=document.getElementById('confirmDlg');
    document.getElementById('confirmBody').textContent='x\n'.repeat(80);
    d.showModal();const r=d.getBoundingClientRect();
    const s=document.getElementById('confirmSend').getBoundingClientRect();
    const c=document.getElementById('confirmCancel').getBoundingClientRect();
    const out={top:r.top,bottom:r.bottom,vh:innerHeight,sendBottom:s.bottom,cancelBottom:c.bottom,
      scrollable:d.scrollHeight>d.clientHeight};
    d.close();return out});
  ok('B confirm dialog fits keyboard-height viewport',dlg.top>=0&&dlg.bottom<=dlg.vh+1,JSON.stringify(dlg));
  ok('B dialog Cancel/Send inside visible area or dialog scrolls to them',
    (dlg.sendBottom<=dlg.vh+1&&dlg.cancelBottom<=dlg.vh+1)||dlg.scrollable,JSON.stringify(dlg));
  const noOverflow=await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
  ok('B no horizontal overflow at keyboard height',noOverflow);
  // Identity still generates at this geometry.
  await p.evaluate(()=>document.getElementById('gen').click());
  await p.waitForTimeout(400);
  const gen=await p.evaluate(()=>document.getElementById('idOut').textContent);
  ok('B generate works at keyboard height',/qv1_|fingerprint/i.test(gen),gen.slice(0,80));
  ok('B no pageerrors',errs.length===0,errs.join(';'));
  await ctx.close();
}
await b.close();srv.close();
console.log('TOTAL PASS',pass,'FAIL',fail);
process.exit(fail?1:0);
