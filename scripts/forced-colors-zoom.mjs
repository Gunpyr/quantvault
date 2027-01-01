// Level: forced-colors (Windows HC) + zoom reflow + WCAG text-spacing.
// Emulated forcedColors, 320 CSS px (=1280 @400% zoom), text-spacing override.
import {chromium} from 'playwright-core';import fs from 'fs';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''))};
const p=await b.newPage({viewport:{width:1280,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.emulateMedia({forcedColors:'active'});
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
ok('forced-colors media active',await p.evaluate(()=>matchMedia('(forced-colors: active)').matches));
await p.click('#gen');await p.fill('#text','forced colors work');await p.click('#sign');await p.click('#verify');
const fc=await p.evaluate(()=>{
  const cs=(s,prop)=>getComputedStyle(document.querySelector(s))[prop];
  const rgb=s=>s.match(/[\d.]+/g).map(Number);
  const dist=(a,b)=>{const x=rgb(a),y=rgb(b);return Math.abs(x[0]-y[0])+Math.abs(x[1]-y[1])+Math.abs(x[2]-y[2])};
  return {
    bodyText:cs('body','color'),bodyBg:cs('body','backgroundColor'),
    btnText:cs('#gen','color'),btnBg:cs('#gen','backgroundColor'),
    btnBorder:cs('#gen','borderTopColor'),btnBorderW:cs('#gen','borderTopWidth'),
    ghostText:cs('button.ghost','color'),ghostBg:cs('button.ghost','backgroundColor'),
    inputBorder:cs('#title','borderTopColor'),inputBg:cs('#title','backgroundColor'),inputText:cs('#title','color'),
    outText:cs('#signOut','color'),outBg:cs('#signOut','backgroundColor'),
    outBorderW:cs('#signOut','borderTopWidth'),outBorderStyle:cs('#signOut','borderTopStyle'),
    cardBorderW:cs('.card','borderRightWidth'),
    dist,
  };
});
const D=(a,b2)=>{const r=s=>s.match(/[\d.]+/g).map(Number);const x=r(a),y=r(b2);return Math.abs(x[0]-y[0])+Math.abs(x[1]-y[1])+Math.abs(x[2]-y[2])};
ok('body text distinct from bg',D(fc.bodyText,fc.bodyBg)>60,fc.bodyText+'/'+fc.bodyBg);
ok('primary button text distinct from bg',D(fc.btnText,fc.btnBg)>60,fc.btnText+'/'+fc.btnBg);
ok('primary button border visible',parseFloat(fc.btnBorderW)>=1&&D(fc.btnBorder,fc.bodyBg)>30,fc.btnBorderW+' '+fc.btnBorder);
ok('ghost button text distinct from bg',D(fc.ghostText,fc.ghostBg)>60,fc.ghostText+'/'+fc.ghostBg);
ok('input text+border distinct',D(fc.inputText,fc.inputBg)>60&&D(fc.inputBorder,fc.inputBg)>30,fc.inputBorder+'/'+fc.inputBg);
ok('proof output text distinct from bg',D(fc.outText,fc.outBg)>60,fc.outText+'/'+fc.outBg);
ok('proof output has visible boundary in forced colors',parseFloat(fc.outBorderW)>=1&&fc.outBorderStyle!=='none',fc.outBorderW+' '+fc.outBorderStyle);
ok('card boundaries visible',parseFloat(fc.cardBorderW)>=1,fc.cardBorderW);
// focus indicator under forced colors
await p.focus('.skip');
for(let i=0;i<30;i++){await p.keyboard.press('Tab');const id=await p.evaluate(()=>document.activeElement.id);if(id==='sign')break}
const foc=await p.evaluate(()=>{const s=getComputedStyle(document.activeElement);return{id:document.activeElement.id,w:s.outlineWidth,style:s.outlineStyle,color:s.outlineColor,bg:getComputedStyle(document.body).backgroundColor}});
ok('focus outline >=2px solid, distinct from page bg',parseFloat(foc.w)>=2&&foc.style==='solid'&&D(foc.color,foc.bg)>30,JSON.stringify(foc));
// skip link on focus
await p.focus('.skip');
const skip=await p.evaluate(()=>{const e=document.querySelector('.skip');const r=e.getBoundingClientRect();const s=getComputedStyle(e);return{left:r.left,w:r.width,color:s.color,bg:s.backgroundColor}});
ok('skip link visible on focus',skip.left>=0&&skip.w>40&&D(skip.color,skip.bg)>60,JSON.stringify(skip));
// disabled state distinguishable (busy during sign is brief; set directly)
const dis=await p.evaluate(()=>{const e=document.querySelector('#gen');e.disabled=true;const s=getComputedStyle(e);const r={color:s.color,bg:s.backgroundColor,opacity:s.opacity};e.disabled=false;return r});
ok('disabled button still readable',D(dis.color,dis.bg)>30,JSON.stringify(dis));
// 400% zoom reflow: 320 CSS px, no 2D scroll, no clipped controls
await p.emulateMedia({forcedColors:'none'});
await p.setViewportSize({width:320,height:640});
await p.waitForTimeout(150);
const zoom=await p.evaluate(()=>{
  const de=document.documentElement;
  const clipped=[...document.querySelectorAll('button,h1,h2,label,.badge')].filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className||e.tagName);
  const past=[...document.querySelectorAll('button,input,textarea')].filter(e=>e.getBoundingClientRect().right>321).map(e=>e.id);
  return{sw:de.scrollWidth,clipped,past};
});
ok('320px (400% zoom) no horizontal scroll',zoom.sw<=320,'scrollWidth='+zoom.sw);
ok('320px no clipped control text',zoom.clipped.length===0,zoom.clipped.join(','));
ok('320px no control past right edge',zoom.past.length===0,zoom.past.join(','));
// WCAG 1.4.12 text spacing override at 375px
await p.setViewportSize({width:375,height:800});
await p.evaluate(()=>{const sh=document.styleSheets[0];sh.insertRule('*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}',sh.cssRules.length);sh.insertRule('p{margin-bottom:2em!important}',sh.cssRules.length)});
await p.waitForTimeout(150);
const ts=await p.evaluate(()=>{
  const de=document.documentElement;
  const clipped=[...document.querySelectorAll('button,h1,h2,.badge')].filter(e=>e.offsetParent&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+24)).map(e=>(e.id||e.className||e.tagName)+':'+e.scrollWidth+'x'+e.scrollHeight+'/'+e.clientWidth+'x'+e.clientHeight);
  return{sw:de.scrollWidth,clipped};
});
ok('text-spacing no horizontal scroll',ts.sw<=375,'scrollWidth='+ts.sw);
ok('text-spacing no clipped headings/buttons',ts.clipped.length===0,ts.clipped.join(' | '));
// flow still works after all emulation
await p.click('#verify');
ok('verify still works',(await p.textContent('#verifyOut')).includes('VERIFIED'));
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
