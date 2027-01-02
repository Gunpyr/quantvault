// Level: display_override / window-controls-overlay (desktop installed PWA).
// Ledger-listed unused since the share-target round. Without
// display_override the desktop install keeps the browser title bar; naively
// enabling WCO would put the OS min/max/close controls over the header's
// badge/install button (right on Windows, left on macOS), leave the window
// undraggable, and bury the focused skip link under macOS traffic lights.
// Headless Chromium cannot enter real WCO (CDP display-mode emulation does
// not flip the media query, navigator.windowControlsOverlay.visible stays
// false), so the simulated scenarios serve the shipped HTML with the WCO
// media block unwrapped, env(titlebar-area-*) replaced by concrete OS
// geometry, and the CSP meta stripped (the style hash would otherwise
// block the transformed stylesheet; the normal-mode page keeps real CSP).
// Layout, drag regions and click targets measured are the shipped rules.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const manifest=JSON.parse(fs.readFileSync(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
ok('M display_override prefers WCO, falls back standalone',
  JSON.stringify(manifest.display_override)==='["window-controls-overlay","standalone"]',
  JSON.stringify(manifest.display_override));
ok('M display standalone retained for non-WCO browsers',manifest.display==='standalone');
ok('M share_target + file_handlers intact beside override',
  !!manifest.share_target&&Array.isArray(manifest.file_handlers)&&manifest.file_handlers.length===1);
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const style=html.match(/<style>([\s\S]*?)<\/style>/)[1];
// Extract the WCO media block (balanced braces).
function wcoBlock(css){
  const i=css.indexOf('@media screen and (display-mode:window-controls-overlay)');
  if(i<0)return null;let j=css.indexOf('{',i),d=0;
  for(let k=j;k<css.length;k++){if(css[k]==='{')d++;else if(css[k]==='}'&&--d===0)
    return{full:css.slice(i,k+1),inner:css.slice(j+1,k)}}
  return null}
const blk=wcoBlock(style);
ok('C WCO media block shipped',!!blk);
const inner=blk?blk.inner:'';
ok('C header is the drag region',/header\{[^}]*app-region:drag/.test(inner));
ok('C headside (install+badge) and skip link are no-drag',
  /\.headside[^{]*\{[^}]*app-region:no-drag/.test(inner)&&/\.skip[^{]*\{[^}]*app-region:no-drag/.test(inner));
ok('C header insets use titlebar-area x+width env',
  /padding-left:max\(6vw,env\(titlebar-area-x/.test(inner)&&
  /padding-right:max\(6vw,calc\(100vw - env\(titlebar-area-x[^)]*\) - env\(titlebar-area-width/.test(inner),inner);
ok('C focused skip link clears the controls (x + height env)',
  /\.skip:focus\{[^}]*env\(titlebar-area-x/.test(inner)&&/\.skip:focus\{[^}]*env\(titlebar-area-height/.test(inner));
ok('C app-region declared nowhere outside WCO block (browser tab untouched)',
  !style.replace(blk?blk.full:'','').includes('app-region'));

let served=html;
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(served)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
async function page(vw){
  const ctx=await b.newContext({viewport:{width:vw,height:900}});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base);await p.waitForTimeout(300);return{ctx,p,errs}}
const geom=p=>p.evaluate(()=>{
  const r=s=>{const e=document.querySelector(s).getBoundingClientRect();
    return{left:e.left,right:e.right,top:e.top,width:e.width}};
  const h=document.querySelector('header'),cs=getComputedStyle(h);
  return{logo:r('.logo'),head:r('.headside'),badge:r('.badge'),
    drag:cs.webkitAppRegion||cs.appRegion,
    headDrag:getComputedStyle(document.querySelector('.headside')).webkitAppRegion,
    padL:parseFloat(cs.paddingLeft),padR:parseFloat(cs.paddingRight),
    scrollW:document.documentElement.scrollWidth,vw:innerWidth,
    mq:matchMedia('(display-mode: window-controls-overlay)').matches}});

// Normal browser tab: no WCO, header geometry/app-region unchanged, app works.
served=html;
{const{ctx,p,errs}=await page(1000);const g=await geom(p);
 ok('N normal tab: WCO mq false, header not draggable',!g.mq&&g.drag==='none',JSON.stringify(g));
 ok('N normal tab: header padding still 6vw both sides',g.padL===60&&g.padR===60,`${g.padL}/${g.padR}`);
 await p.click('#gen');await p.waitForTimeout(400);
 ok('N generate still works',/Identity ready/.test(await p.evaluate(()=>document.getElementById('idOut').textContent)));
 ok('N pageerrors []',errs.length===0,errs.join(';'));
 await ctx.close();}

// Simulated WCO geometries: [name, vw, titlebar x, width, height]
const scenarios=[
 ['Windows 1000 (controls right 138px)',1000,0,862,33],
 ['macOS 1000 (traffic lights left 78px)',1000,78,922,33],
 ['overlay toggled off 1000 (full width)',1000,0,1000,33],
 ['Windows narrow 500',500,0,362,33],
 ['macOS narrow 500',500,78,422,33]];
for(const[name,vw,x,w,h]of scenarios){
  const css=inner
    .replace(/env\(titlebar-area-x,[^)]*\)/g,x+'px')
    .replace(/env\(titlebar-area-width,[^)]*\)/g,w+'px')
    .replace(/env\(titlebar-area-height,[^)]*\)/g,h+'px');
  served=html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'')
    .replace('</style>',css+'</style>');
  const{ctx,p,errs}=await page(vw);const g=await geom(p);
  ok(`${name}: logo clear of left controls`,g.logo.left>=x-0.5,`logo.left=${g.logo.left} x=${x}`);
  ok(`${name}: badge/install clear of right controls`,g.head.right<=x+w+0.5,
    `head.right=${g.head.right} limit=${x+w}`);
  ok(`${name}: header drag, headside no-drag`,g.drag==='drag'&&g.headDrag==='no-drag',`${g.drag}/${g.headDrag}`);
  ok(`${name}: no horizontal overflow`,g.scrollW<=vw,`${g.scrollW}<=${vw}`);
  // Skip link focused: must land clear of the control strip.
  await p.evaluate(()=>document.querySelector('.skip').focus());
  await p.waitForTimeout(100);
  const sk=await p.evaluate(()=>{const e=document.querySelector('.skip').getBoundingClientRect();
    return{left:e.left,top:e.top}});
  ok(`${name}: focused skip link below/right of controls`,sk.left>=x&&sk.top>=h,JSON.stringify(sk));
  ok(`${name}: pageerrors []`,errs.length===0,errs.join(';'));
  await ctx.close();
}
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
