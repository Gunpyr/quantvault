// Level: colour-vision deficiency (CVD) simulation + colour-only signals.
// Earlier rounds measured contrast ratios (light/dark/contrast-more/print)
// but never whether the success/failure colour pair stays distinguishable
// under deuteranopia/protanopia/tritanopia, whether verdicts carry a
// non-colour cue, or whether an aria-invalid field looks different at all.
// Machado et al. (2009) simulation matrices, severity 1.0, applied to the
// shipped CSS colours; live Chromium for computed styles in screen, print
// and dark emulation. No spend, no network beyond localhost.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,300))};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url));
const html=read('index.html').toString();
const css=html.split('<script>')[0].match(/<style>([\s\S]*?)<\/style>/)[1];
const MATS={
  deuteranopia:[[0.367,0.861,-0.228],[0.280,0.673,0.047],[-0.012,0.043,0.969]],
  protanopia:[[0.152,1.053,-0.205],[0.115,0.786,0.099],[-0.004,-0.048,1.052]],
  tritanopia:[[1.256,-0.077,-0.179],[-0.078,0.931,0.148],[0.005,0.691,0.304]],
  achromatopsia:[[0.299,0.587,0.114],[0.299,0.587,0.114],[0.299,0.587,0.114]]};
const rgb=h=>h.startsWith('#')?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255)
  :h.match(/[\d.]+/g).slice(0,3).map(v=>+v/255);
const sim=(h,m)=>{const c=rgb(h);return m.map(r=>Math.min(1,Math.max(0,
  r.reduce((s,v,j)=>s+v*c[j],0))))};
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const lum=c=>{const l=c.map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
  return .2126*l[0]+.7152*l[1]+.0722*l[2]};
const cr=(a,b)=>{const[la,lb]=[lum(rgb(a)),lum(rgb(b))];
  return (Math.max(la,lb)+.05)/(Math.min(la,lb)+.05)};
const cssCol=re=>css.match(re)?.[1];

// Static: the shipped success/failure pair on the output background.
const okC=cssCol(/\.ok\{color:(#[0-9a-f]{6})/i),badC=cssCol(/\.bad\{color:(#[0-9a-f]{6})/i);
const outBg=cssCol(/\.out\{[^}]*background:(#[0-9a-f]{6})/i);
ok('ok/bad/out colours found in CSS',!!(okC&&badC&&outBg),`${okC} ${badC} on ${outBg}`);
for(const[name,m]of Object.entries(MATS)){
  const d=dist(sim(okC,m),sim(badC,m));
  ok(`ok vs bad distinguishable under ${name} (sim distance >=0.15)`,d>=0.15,d.toFixed(3));
  const c1=cr('#'+sim(okC,m).map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join(''),
    '#'+sim(outBg,m).map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join(''));
  ok(`ok text contrast under ${name} >=4.5`,c1>=4.5,c1.toFixed(2));
}
ok('ok contrast on out bg >=4.5',cr(okC,outBg)>=4.5,cr(okC,outBg).toFixed(2));
ok('bad contrast on out bg >=4.5',cr(badC,outBg)>=4.5,cr(badC,outBg).toFixed(2));
// Non-colour redundant cue: ok/bad must differ in more than colour.
const okRule=css.match(/\.ok\{([^}]*)\}/)[1],badRule=css.match(/\.bad\{([^}]*)\}/)[1];
const strip=r=>r.replace(/color:#[0-9a-f]{6}/i,'').replace(/currentColor/gi,'X');
ok('ok/bad carry a non-colour cue (rule differs beyond colour)',
  strip(okRule)!==strip(badRule),`ok{${okRule}} bad{${badRule}}`);
// Invalid fields must look different, in both schemes.
ok('aria-invalid fields have a visual style',/\[aria-invalid="true"\]\{[^}]*\}/.test(css));
const badVarLight=cssCol(/:root\{[^}]*--bad:(#[0-9a-f]{6})/i);
const darkBlock=css.match(/@media\(prefers-color-scheme:dark\)\{:root\{([^}]*)\}/)?.[1]||'';
const badVarDark=darkBlock.match(/--bad:(#[0-9a-f]{6})/i)?.[1];
ok('--bad defined for dark scheme too',!!badVarDark,badVarDark||'missing (light value leaks)');
if(badVarLight)ok('--bad vs light panel contrast >=3',cr(badVarLight,'#fffdf6')>=3,
  cr(badVarLight,'#fffdf6').toFixed(2));
if(badVarDark)ok('--bad vs dark panel contrast >=3',cr(badVarDark,'#1a231c')>=3,
  cr(badVarDark,'#1a231c').toFixed(2));
// Print: ok/bad spans sit on white paper, not the dark output bg.
const printBlock=css.match(/@media print\{([\s\S]*?)\}\}/)?.[1]||'';
ok('print overrides ok/bad span colour to a paper-safe value',
  /\.ok[^{]*\{[^}]*color:#000/.test(printBlock)||/\.bad[^{]*\{[^}]*color:#000/.test(printBlock),
  printBlock.slice(0,120));
// Done buttons already pair colour with a check mark: keep it.
ok('button.done keeps non-colour check mark',/button\.done::after\{content:"\\2713"/.test(css));

// Live: computed styles for real ok/bad verdicts, print and dark.
const srv=http.createServer((q,r)=>{
  if(q.url.startsWith('/scrypt-worker.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(read('scrypt-worker.js'))}
  if(q.url.startsWith('/manifest.webmanifest')){r.writeHead(200,{'content-type':'application/manifest+json'});return r.end(read('manifest.webmanifest'))}
  if(q.url.startsWith('/sw.js')){r.writeHead(200,{'content-type':'text/javascript'});return r.end(read('sw.js'))}
  if(q.url.startsWith('/assets/')){r.writeHead(200,{'content-type':'image/png'});return r.end(Buffer.alloc(8))}
  r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
const ctx=await b.newContext({viewport:{width:900,height:1000}});
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto(base);await p.waitForTimeout(250);
await p.click('#gen');
await p.waitForFunction(()=>/Fingerprint/.test(document.getElementById('idOut').textContent),null,{timeout:8000});
await p.fill('#text','colour vision probe');await p.click('#sign');
await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});
const okSpan=await p.evaluate(()=>{const s=document.querySelector('#signOut span');
  const c=getComputedStyle(s);return{cls:s.className,color:c.color,
    borderLeftStyle:c.borderLeftStyle,fontWeight:c.fontWeight,
    text:s.textContent.slice(0,6)}});
ok('live Signed verdict is ok-classed with text cue',okSpan.cls==='ok'&&okSpan.text==='Signed',JSON.stringify(okSpan));
await p.fill('#proofIn','{"manifest":{}}');await p.click('#verify');
await p.waitForFunction(()=>/FAILED/.test(document.getElementById('verifyOut').textContent),null,{timeout:8000});
const badSpan=await p.evaluate(()=>{const s=document.querySelector('#verifyOut span');
  const c=getComputedStyle(s);return{cls:s.className,color:c.color,
    borderLeftStyle:c.borderLeftStyle,fontWeight:c.fontWeight,
    text:s.textContent.slice(0,6)}});
ok('live FAILED verdict is bad-classed with text cue',badSpan.cls==='bad'&&badSpan.text==='FAILED',JSON.stringify(badSpan));
ok('live ok/bad differ beyond colour (border style or weight)',
  okSpan.borderLeftStyle!==badSpan.borderLeftStyle||okSpan.fontWeight!==badSpan.fontWeight,
  `${okSpan.borderLeftStyle}/${okSpan.fontWeight} vs ${badSpan.borderLeftStyle}/${badSpan.fontWeight}`);
// Invalid field visual: bad price through the license preview path.
await p.fill('#price','not-a-price');await p.fill('#royalty','10');await p.click('#mint');
await p.waitForTimeout(400);
const inv=await p.evaluate(()=>{const f=document.getElementById('price');
  const c=getComputedStyle(f);const g=getComputedStyle(document.getElementById('royalty'));
  return{aria:f.getAttribute('aria-invalid'),border:c.borderTopColor,shadow:c.boxShadow,
    validBorder:g.borderTopColor,validShadow:g.boxShadow}});
ok('invalid price field is aria-invalid',inv.aria==='true',JSON.stringify(inv));
ok('invalid field looks different from a valid field',
  inv.border!==inv.validBorder||inv.shadow!==inv.validShadow,JSON.stringify(inv));
// Print rendering: span colours on white must stay readable.
await p.emulateMedia({media:'print'});
const pr=await p.evaluate(()=>{const s=document.querySelector('#signOut span');
  const t=document.querySelector('#verifyOut span');
  return{ok:getComputedStyle(s).color,bad:getComputedStyle(t).color}});
await p.emulateMedia({media:'screen'});
const toHex=c=>'#'+c.match(/[\d.]+/g).slice(0,3).map(v=>(+v).toString(16).padStart(2,'0')).join('');
ok('printed ok verdict contrast on white >=4.5',cr(toHex(pr.ok),'#ffffff')>=4.5,
  `${pr.ok} ${cr(toHex(pr.ok),'#ffffff').toFixed(2)}`);
ok('printed bad verdict contrast on white >=4.5',cr(toHex(pr.bad),'#ffffff')>=4.5,
  `${pr.bad} ${cr(toHex(pr.bad),'#ffffff').toFixed(2)}`);
// Dark scheme: invalid border must not be the near-invisible light --bad.
await p.emulateMedia({colorScheme:'dark'});
const dk=await p.evaluate(()=>getComputedStyle(document.getElementById('price')).borderTopColor);
await p.emulateMedia({colorScheme:'light'});
ok('dark invalid border contrast vs dark panel >=3',cr(toHex(dk),'#1a231c')>=3,
  `${dk} ${cr(toHex(dk),'#1a231c').toFixed(2)}`);
ok('no page errors',errs.length===0,errs.join('; '));
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
