// Level: user-preference media queries (prefers-color-scheme dark,
// prefers-contrast more, prefers-reduced-data). Earlier rounds covered
// reduced-motion, forced-colors, zoom and print in light mode only; a
// dark-mode user got the full light paper theme, white fields and a light
// theme-color, and printing from dark mode must not put light ink on white
// paper. Reduced-data must fetch nothing beyond the shell essentials.
// No spend; identity/sign/verify are local.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const workerSrc=fs.readFileSync(new URL('../scrypt-worker.js',import.meta.url));
const manifest=fs.readFileSync(new URL('../manifest.webmanifest',import.meta.url));
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(workerSrc)}
  if(q.url.startsWith('/manifest.webmanifest')){r.writeHead(200,{'content-type':'application/manifest+json'});return r.end(manifest)}
  if(q.url.startsWith('/assets/')){r.writeHead(200,{'content-type':'image/png'});return r.end(Buffer.alloc(8))}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
async function page(opts={},media=null,cdpFeatures=null,reqs=null){
  const ctx=await b.newContext(opts);const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  if(reqs)p.on('response',async r=>{try{reqs.push({url:r.url(),bytes:(await r.body()).length})}catch{}});
  if(media)await p.emulateMedia(media);
  if(cdpFeatures){const s=await ctx.newCDPSession(p);
    await s.send('Emulation.setEmulatedMedia',{features:cdpFeatures});
    await s.send('Emulation.setDataSaverOverride',{dataSaverEnabled:true}).catch(()=>{});}
  await p.goto(base);await p.waitForTimeout(250);return p}
// WCAG contrast from computed rgb() strings.
const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
const lum=c=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4};
  return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};
const cr=(a,b2)=>{const x=lum(rgb(a)),y=lum(rgb(b2));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const style=(p,sel,prop,pseudo)=>p.evaluate(([s,pr,ps])=>
  getComputedStyle(document.querySelector(s),ps||undefined)[pr],[sel,prop,pseudo]);
const pair=async(p,fgSel,bgSel)=>[await style(p,fgSel,'color'),await style(p,bgSel,'backgroundColor')];

// 1. Dark scheme: real dark surfaces, AA text everywhere it is read.
{
  const p=await page({colorScheme:'dark',viewport:{width:1280,height:900}});
  ok('dark: matchMedia dark matches',
    await p.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches));
  const bodyBg=await style(p,'body','backgroundColor'),bodyFg=await style(p,'body','color');
  ok('dark: body background is dark',lum(rgb(bodyBg))<0.03,bodyBg);
  ok('dark: body ink on paper >=7',cr(bodyFg,bodyBg)>=7,cr(bodyFg,bodyBg).toFixed(2));
  ok('dark: color-scheme declares dark (native controls/scrollbars)',
    /dark/.test(await p.evaluate(()=>getComputedStyle(document.documentElement).colorScheme)),
    await p.evaluate(()=>getComputedStyle(document.documentElement).colorScheme));
  const [muted,panel]=await pair(p,'.card p:not(.step)','.card');
  ok('dark: card panel is dark',lum(rgb(panel))<0.05,panel);
  ok('dark: muted card text >=4.5',cr(muted,panel)>=4.5,cr(muted,panel).toFixed(2));
  const [step]=await pair(p,'.step','.card');
  ok('dark: step label >=4.5',cr(step,panel)>=4.5,cr(step,panel).toFixed(2));
  ok('dark: step label renders at intended 12px (not .card p 15px)',
    await style(p,'.step','fontSize')==='12px',await style(p,'.step','fontSize'));
  const [kicker]=await pair(p,'.kicker','body');
  ok('dark: kicker >=4.5',cr(kicker,bodyBg)>=4.5,cr(kicker,bodyBg).toFixed(2));
  const [foot]=await pair(p,'footer','body');
  ok('dark: footer muted >=4.5',cr(foot,bodyBg)>=4.5,cr(foot,bodyBg).toFixed(2));
  const [badgeFg,badgeBg]=await pair(p,'.badge','.badge');
  ok('dark: badge >=4.5',cr(badgeFg,badgeBg)>=4.5,cr(badgeFg,badgeBg).toFixed(2));
  const inBg=await style(p,'#title','backgroundColor'),inFg=await style(p,'#title','color');
  ok('dark: input field is dark, text >=4.5',lum(rgb(inBg))<0.05&&cr(inFg,inBg)>=4.5,
    inBg+' '+cr(inFg,inBg).toFixed(2));
  const ph=await style(p,'#importSeed','color','::placeholder');
  ok('dark: placeholder >=4.5 on field',cr(ph,inBg)>=4.5,ph+' '+cr(ph,inBg).toFixed(2));
  const [btnFg,btnBg]=await pair(p,'#gen','#gen');
  ok('dark: primary button text >=4.5',cr(btnFg,btnBg)>=4.5,cr(btnFg,btnBg).toFixed(2));
  const [ghostFg,ghostBg]=await pair(p,'#exportSeed','#exportSeed');
  ok('dark: ghost button text >=4.5',cr(ghostFg,ghostBg)>=4.5,cr(ghostFg,ghostBg).toFixed(2));
  await p.evaluate(()=>document.getElementById('gen').classList.add('done'));await p.waitForFunction(()=>getComputedStyle(document.getElementById('gen')).backgroundColor==='rgb(29, 51, 37)',null,{timeout:8000});
  const [doneFg,doneBg]=await pair(p,'#gen','#gen');
  ok('dark: done button text >=4.5',cr(doneFg,doneBg)>=4.5,cr(doneFg,doneBg).toFixed(2));
  await p.evaluate(()=>{const o=document.getElementById('idOut');
    o.innerHTML='<span class="ok">ok</span> <span class="bad">bad</span>'});
  const outBg=await style(p,'#idOut','backgroundColor');
  ok('dark: .ok on output >=4.5',cr(await style(p,'#idOut .ok','color'),outBg)>=4.5);
  ok('dark: .bad on output >=4.5',cr(await style(p,'#idOut .bad','color'),outBg)>=4.5);
  const dlgBg=await style(p,'#confirmDlg','backgroundColor'),dlgFg=await style(p,'#confirmDlg','color');
  ok('dark: confirm dialog dark + ink >=7',lum(rgb(dlgBg))<0.05&&cr(dlgFg,dlgBg)>=7,
    dlgBg+' '+cr(dlgFg,dlgBg).toFixed(2));
  await p.evaluate(()=>{const d=document.createElement('div');d.className='updatebar';
    d.id='ubTest';d.textContent='update';document.body.prepend(d)});
  const [ubFg,ubBg]=await pair(p,'#ubTest','#ubTest');
  ok('dark: update bar text >=4.5',cr(ubFg,ubBg)>=4.5,ubFg+' on '+ubBg+' '+cr(ubFg,ubBg).toFixed(2));
  await p.focus('.skip');await p.waitForTimeout(100);
  const [skipFg,skipBg]=await pair(p,'.skip','.skip');
  ok('dark: skip link focused >=4.5',cr(skipFg,skipBg)>=4.5,skipFg+' on '+skipBg);
  const metas=await p.evaluate(()=>[...document.querySelectorAll('meta[name="theme-color"]')]
    .map(m=>({media:m.media||'',content:m.content})));
  ok('dark: theme-color has a dark-media variant with a dark colour',
    metas.some(m=>/dark/.test(m.media)&&lum(rgb('rgb('+[1,3,5].map(i=>
      parseInt(m.content.slice(i,i+2),16)).join(',')+')'))<0.05),JSON.stringify(metas));
  // Function still works in dark.
  await p.click('#gen');await p.fill('#text','dark work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  await p.click('#verify');await p.waitForTimeout(300);
  ok('dark: gen/sign/verify works',/VERIFIED/.test(await p.evaluate(
    ()=>document.getElementById('verifyOut').textContent)));
  await p.screenshot({path:new URL('../app-screenshot-dark.png',import.meta.url).pathname});
  await p.context().close();
}
// 2. Light scheme unchanged (no regression for the shipped look).
{
  const p=await page({colorScheme:'light'});
  ok('light: paper/ink/button colours unchanged',
    await style(p,'body','backgroundColor')==='rgb(244, 241, 232)'&&
    await style(p,'body','color')==='rgb(20, 32, 26)'&&
    await style(p,'#gen','backgroundColor')==='rgb(11, 107, 74)'&&
    await style(p,'#title','backgroundColor')==='rgb(255, 255, 255)');
  await p.context().close();
}
// 3. prefers-contrast: more (light and dark): secondary text and borders
//    strengthen instead of staying at the default muted level.
for(const scheme of ['light','dark']){
  const p=await page({colorScheme:scheme},{contrast:'more'});
  ok(`contrast-more ${scheme}: media matches`,await p.evaluate(
    ()=>matchMedia('(prefers-contrast: more)').matches));
  const [muted,panel]=await pair(p,'.card p:not(.step)','.card');
  ok(`contrast-more ${scheme}: muted card text >=7`,cr(muted,panel)>=7,cr(muted,panel).toFixed(2));
  const [step]=await pair(p,'.step','.card');
  ok(`contrast-more ${scheme}: step label >=7`,cr(step,panel)>=7,cr(step,panel).toFixed(2));
  const [foot,bodyBg]=await pair(p,'footer','body');
  ok(`contrast-more ${scheme}: footer >=7`,cr(foot,bodyBg)>=7,cr(foot,bodyBg).toFixed(2));
  const border=await style(p,'#title','borderTopColor');
  ok(`contrast-more ${scheme}: input border vs panel >=3`,cr(border,panel)>=3,
    border+' '+cr(border,panel).toFixed(2));
  await p.context().close();
}
// 4. Print from dark mode: black on white, never light ink on white paper.
{
  const p=await page({colorScheme:'dark'},{media:'print'});
  const bodyBg=await style(p,'body','backgroundColor'),bodyFg=await style(p,'body','color');
  ok('print+dark: body black-ish on white',lum(rgb(bodyBg))>0.8&&cr(bodyFg,bodyBg)>=7,
    bodyFg+' on '+bodyBg+' '+cr(bodyFg,bodyBg).toFixed(2));
  const [muted,cardBg]=await pair(p,'.card p:not(.step)','.card');
  ok('print+dark: card text >=7 on white card',lum(rgb(cardBg))>0.8&&cr(muted,cardBg)>=7,
    muted+' on '+cardBg+' '+cr(muted,cardBg).toFixed(2));
  const outBg=await style(p,'#idOut','backgroundColor'),outFg=await style(p,'#idOut','color');
  ok('print+dark: output black on white >=7',lum(rgb(outBg))>0.8&&cr(outFg,outBg)>=7,
    outFg+' on '+outBg);
  await p.context().close();
}
// 5. prefers-reduced-data: nothing beyond shell essentials is fetched, no
//    CSS background imagery exists to suppress, signing still works.
{
  const reqs=[];
  const p=await page({},null,[{name:'prefers-reduced-data',value:'reduce'}],reqs);
  // This Chromium cannot emulate prefers-reduced-data (matchMedia stays
  // false under both CDP routes), so the level is verified by the request
  // log + stylesheet below instead of a media assertion.
  const rdMatches=await p.evaluate(()=>matchMedia('(prefers-reduced-data: reduce)').matches);
  console.log('SKIP reduced-data media emulation unsupported here, matches='+rdMatches);
  const paths=reqs.map(r=>new URL(r.url).pathname);
  const total=reqs.reduce((a,r)=>a+r.bytes,0);
  ok('reduced-data: only shell essentials fetched (no screenshot/og/logo art)',
    paths.every(x=>x==='/'||x.endsWith('manifest.webmanifest')||x.includes('icon')||
      x.endsWith('scrypt-worker.js')),JSON.stringify(paths));
  ok('reduced-data: initial transfer < 250KB',total<250000,total+'B '+JSON.stringify(reqs.map(r=>r.bytes)));
  const css=await p.evaluate(()=>document.querySelector('style').textContent);
  ok('reduced-data: stylesheet has no url() imagery',!/url\(/.test(css));
  await p.click('#gen');await p.fill('#text','lean work');await p.click('#sign');
  await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
  ok('reduced-data: gen/sign works',true);
  await p.context().close();
}
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
