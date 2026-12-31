// Level: IME composition (CJK input methods). Prior keyboard/mobile/i18n
// rounds used plain Enter and finished Unicode text; none composed text.
// With a Japanese/Chinese/Korean IME, Enter confirms the composition
// candidate -- it must not run the app's Enter shortcuts. Chrome reports
// that keydown with isComposing=true; Safari reports keyCode 229 with
// isComposing=false. Both forms are dispatched here. No network/spend.
import {chromium} from 'playwright-core';import fs from 'fs';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,200))};
const ctx=await b.newContext({viewport:{width:1000,height:900}});
const p=await ctx.newPage();let errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
await p.waitForTimeout(300);
// Dispatch a keydown exactly as an IME-confirm Enter arrives.
const key=(id,opts)=>p.evaluate(([i,o])=>{
  const el=document.getElementById(i);el.focus();
  const e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...o});
  if(o.keyCode!==undefined)Object.defineProperty(e,'keyCode',{value:o.keyCode});
  el.dispatchEvent(e);
  return {active:document.activeElement.id,defaultPrevented:e.defaultPrevented};
},[id,opts]);
const text=id=>p.evaluate(i=>document.getElementById(i).textContent,id);
const chromeIme={isComposing:true,keyCode:229};
const safariIme={isComposing:false,keyCode:229};

// Focus-advance fields: composing Enter must keep focus in the field.
for(const[field,btn]of[['title','text'],['coin','coinBtn'],['guardians','coinBtn'],
  ['workId','buyLicense'],['encPass','exportEnc']]){
  let r=await key(field,chromeIme);
  ok(`Chrome IME Enter in #${field} keeps focus (no jump to #${btn})`,r.active===field,r.active);
  r=await key(field,safariIme);
  ok(`Safari IME Enter (229) in #${field} keeps focus`,r.active===field,r.active);
  r=await key(field,{isComposing:false,keyCode:13});
  ok(`plain Enter in #${field} still advances to #${btn}`,r.active===btn,r.active);
}
// Click fields: composing Enter must not activate the button.
for(const[field,out]of[['importSeed','idOut'],['price','mintOut'],['royalty','mintOut'],
  ['rotOld','coinOut'],['rotNew','coinOut'],['rotOldFp','coinOut'],['rotNewFp','coinOut']]){
  await p.evaluate(i=>{document.getElementById(i).textContent='SENTINEL'},out);
  await key(field,chromeIme);await p.waitForTimeout(150);
  ok(`Chrome IME Enter in #${field} does not click its button`,(await text(out))==='SENTINEL',await text(out));
  await key(field,safariIme);await p.waitForTimeout(150);
  ok(`Safari IME Enter (229) in #${field} does not click its button`,(await text(out))==='SENTINEL',await text(out));
}
// Plain Enter still clicks (restore with an empty seed errors visibly).
await p.evaluate(()=>{document.getElementById('idOut').textContent='SENTINEL'});
await key('importSeed',{isComposing:false,keyCode:13});await p.waitForTimeout(300);
ok('plain Enter in #importSeed still runs Restore',(await text('idOut'))!=='SENTINEL',await text('idOut'));
// A composed CJK title, committed, signs and verifies end to end.
await p.click('#gen');await p.waitForTimeout(400);
await p.evaluate(()=>{
  const t=document.getElementById('title');t.focus();
  t.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));
  t.value='量子ボールト作品';
  t.dispatchEvent(new CompositionEvent('compositionupdate',{bubbles:true,data:'量子ボールト作品'}));
  t.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'量子ボールト作品'}));
  document.getElementById('text').value='ime body';
});
await p.click('#sign');await p.waitForTimeout(600);
ok('committed CJK composition title signs',(await text('signOut')).includes('量子ボールト作品'),await text('signOut'));
await p.click('#verify');await p.waitForTimeout(400);
ok('CJK-title proof verifies',(await text('verifyOut')).includes('VERIFIED'),await text('verifyOut'));
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
