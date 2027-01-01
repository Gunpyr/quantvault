// Level: keyboard-only full journey (no mouse). Playwright keyboard only for
// interaction; evaluate() only reads state / installs stubs.
import {chromium} from 'playwright-core';import fs from 'fs';
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,x)};
const ctx=await b.newContext({viewport:{width:1280,height:900},permissions:['clipboard-read','clipboard-write']});
const p=await ctx.newPage();let errs=[];p.on('pageerror',e=>errs.push(e.message));
// Stub wallet + RPC (no spend): anchor sim ok, send returns hash, receipt ok.
await p.addInitScript(()=>{
  window.__sent=[];
  window.ethereum={request:async({method,params})=>{
    if(method==='eth_requestAccounts'||method==='eth_accounts')return['0x1111111111111111111111111111111111111111'];
    if(method==='eth_chainId')return'0xc4';
    if(method==='eth_sendTransaction'){window.__sent.push(params[0]);return'0x'+'ab'.repeat(32)}
    throw Object.assign(new Error('stub '+method),{code:4001});
  }};
  const realFetch=window.fetch.bind(window);
  window.fetch=async(url,opts)=>{
    if(String(url).includes('xlayer')||String(url).includes('okx.com')){
      const body=JSON.parse(opts.body);let result='0x';
      if(body.method==='eth_chainId')result='0xc4';
      else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
      else if(body.method==='eth_estimateGas')result='0x493e0';
      else if(body.method==='eth_getTransactionReceipt')result={status:'0x1',blockNumber:'0x123',transactionHash:'0x'+'ab'.repeat(32)};
      else if(body.method==='eth_getBlockByNumber')result={timestamp:'0x67700000'};
      else if(body.method==='eth_getLogs')result=[];
      return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),{headers:{'content-type':'application/json'}});
    }
    return realFetch(url,opts);
  };
});
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
const active=()=>p.evaluate(()=>{const a=document.activeElement;return a?(a.id||a.className||a.tagName):'none'});
async function tabUntil(id,max=80,shift=false){
  for(let i=0;i<max;i++){if(await active()===id)return true;await p.keyboard.press(shift?'Shift+Tab':'Tab');}
  return await active()===id;
}
// 1. First Tab = skip link, visible, Enter lands on main, next Tab = gen
await p.keyboard.press('Tab');
ok('first tab is skip link',await active()==='skip',await active());
ok('skip link visible on focus',await p.evaluate(()=>{const r=document.querySelector('.skip').getBoundingClientRect();return r.left>=0&&r.width>0}));
await p.keyboard.press('Enter');await p.waitForTimeout(100);
ok('skip Enter focuses main',await active()==='main',await active());
await p.keyboard.press('Tab');
ok('tab after main is gen',await active()==='gen',await active());
// 2. Full forward tab order: every interactive reachable, no repeats, hidden skipped, outline visible
const order=[];let outlinesOk=true;
for(let i=0;i<70;i++){
  const info=await p.evaluate(()=>{const a=document.activeElement;const cs=getComputedStyle(a);
    return{id:a.id||a.className||a.tagName,outline:cs.outlineStyle+' '+cs.outlineWidth,tag:a.tagName}});
  if(order.includes(info.id))break;
  order.push(info.id);
  if(info.tag!=='BODY'&&info.outline.startsWith('none'))outlinesOk=false;
  await p.keyboard.press('Tab');
}
console.log('tab order:',order.join(' > '));
const expected=['gen','exportSeed','copySeed','importSeed','restore','encPass','exportEnc','copyEnc','encBackup','restoreEnc','idOut','title','file','text','sign','copyProof','shareProof','signOut','proofIn','verify','tamper','onchain','checkAnchor','verifyOut','price','royalty','connectWallet','mint','anchorBtn','workId','buyLicense','mintOut','passport','readPassport','withdrawBtn','passOut','coin','guardians','coinBtn','rotOld','rotNew','rotOldFp','rotNewFp','rotPropose','rotApprove','rotExecute','rotCancel','rotRead','coinOut'];
ok('tab order == DOM order, all reachable',JSON.stringify(order.slice(0,expected.length))===JSON.stringify(expected));
ok('hidden clearFile not in tab order',!order.includes('clearFile'));
ok('focus outline visible on every stop',outlinesOk);
// Shift+Tab goes backwards
await tabUntil('sign',80,true); // walk back if needed (wraps via browser chrome? in page it cycles to skip)
ok('shift+tab can reach sign backwards',await active()==='sign',await active());
// 3. Space activates Generate, focus retained (not lost to body during disable)
ok('tab to gen',await tabUntil('gen',80,true)||await tabUntil('gen'));
await p.keyboard.press('Space');await p.waitForTimeout(600);
ok('space gen creates identity',/qv1_/.test(await p.textContent('#idOut')));
ok('focus retained on gen after busy',await active()==='gen',await active());
// 4. Enter activates Export, seed shown, focus retained
await tabUntil('exportSeed');await p.keyboard.press('Enter');await p.waitForTimeout(300);
ok('enter export shows seed',/BACKUP SEED \(keep secret[^)]*\): [0-9a-f]{64}/.test(await p.textContent('#idOut')));
ok('focus retained on exportSeed',await active()==='exportSeed',await active());
// 5. Type title/text by keyboard; Enter in title moves to text
await tabUntil('title');await p.keyboard.press('Control+a');await p.keyboard.type('Keyboard work');
await p.keyboard.press('Enter');
ok('enter in title focuses text',await active()==='text',await active());
await p.keyboard.type('sealed by keyboard only');
await tabUntil('sign');await p.keyboard.press('Space');await p.waitForTimeout(600);
ok('space sign produces proof',(await p.textContent('#signOut')).includes('"manifest"'));
ok('focus retained on sign',await active()==='sign',await active());
// 6. .out region keyboard scroll
await tabUntil('signOut');
const sc0=await p.evaluate(()=>document.getElementById('signOut').scrollTop);
await p.keyboard.press('PageDown');await p.waitForTimeout(100);
const sc1=await p.evaluate(()=>document.getElementById('signOut').scrollTop);
ok('PageDown scrolls proof output',sc1>sc0,`${sc0}->${sc1}`);
await p.keyboard.press('Home');await p.waitForTimeout(100);
// 7. Verify + tamper by keyboard
await tabUntil('verify');await p.keyboard.press('Enter');await p.waitForTimeout(400);
ok('keyboard verify VERIFIED',/VERIFIED/.test(await p.textContent('#verifyOut')));
await tabUntil('tamper');await p.keyboard.press('Enter');await p.waitForTimeout(400);
ok('keyboard tamper rejected',/TAMPER|FAILED|REJECT/i.test(await p.textContent('#verifyOut')), (await p.textContent('#verifyOut')).slice(0,80));
// 8. Enter in guardians only focuses coinBtn (no save/send), Enter again activates
await tabUntil('guardians');await p.keyboard.type('not-an-address');
await p.keyboard.press('Enter');await p.waitForTimeout(200);
ok('enter in guardians focuses coinBtn only',await active()==='coinBtn',await active());
ok('no coin save yet on enter-in-field',(await p.textContent('#coinOut')).includes('Nothing saved yet'));
await p.keyboard.press('Enter');await p.waitForTimeout(300);
ok('second enter activates coinBtn with error',!/Nothing saved yet/.test(await p.textContent('#coinOut')),(await p.textContent('#coinOut')).slice(0,80));
// 9. Anchor confirm dialog keyboard: open via anchorBtn, focus Cancel, preview scrollable, Tab cycle, Esc cancels, focus returns
await tabUntil('anchorBtn',80,true)||await tabUntil('anchorBtn');
await p.keyboard.press('Enter');await p.waitForTimeout(800);
const dlgOpen=await p.evaluate(()=>document.getElementById('confirmDlg').open);
ok('anchor dialog opens',dlgOpen);
ok('dialog focus starts on Cancel',await active()==='confirmCancel',await active());
// preview must be keyboard-scrollable: tab stops inside dialog should include confirmBody if it overflows
const bodyInfo=await p.evaluate(()=>{const e=document.getElementById('confirmBody');return{tab:e.tabIndex,scrollH:e.scrollHeight,clientH:e.clientHeight,role:e.getAttribute('role'),label:e.getAttribute('aria-label')}});
console.log('confirmBody',bodyInfo);
ok('confirm preview keyboard-focusable labelled region',bodyInfo.tab===0&&!!bodyInfo.label,JSON.stringify(bodyInfo));
const stops=[];
for(let i=0;i<4;i++){await p.keyboard.press('Tab');stops.push(await active());}
console.log('dialog tab stops:',stops.join(' > '));
ok('dialog tab stays inside dialog',stops.every(s=>['confirmCancel','confirmSend','confirmBody'].includes(s)));
ok('dialog tab cycle reaches preview+send+cancel',new Set(stops).size===3,stops.join(','));
ok('dialog tab sequence Cancel>Send>Body>Cancel>Send',JSON.stringify(stops)===JSON.stringify(['confirmSend','confirmBody','confirmCancel','confirmSend']),stops.join(','));
const stopsBack=[];
for(let i=0;i<3;i++){await p.keyboard.press('Shift+Tab');stopsBack.push(await active());}
console.log('dialog shift+tab stops:',stopsBack.join(' > '));
ok('dialog shift+tab sequence Send>Cancel>Body>Send',JSON.stringify(stopsBack)===JSON.stringify(['confirmCancel','confirmBody','confirmSend']),stopsBack.join(','));
await p.keyboard.press('Escape');await p.waitForTimeout(400);
ok('esc closes dialog, nothing sent',!(await p.evaluate(()=>document.getElementById('confirmDlg').open))&&(await p.evaluate(()=>window.__sent.length))===0);
ok('focus returns to anchorBtn after esc',await active()==='anchorBtn',await active());
// 10. Reopen and Send by keyboard (stubbed wallet, no real spend)
await p.keyboard.press('Enter');await p.waitForTimeout(800);
ok('dialog reopens',await p.evaluate(()=>document.getElementById('confirmDlg').open));
ok('tab to confirmSend',await tabUntil('confirmSend',5));
await p.keyboard.press('Space');await p.waitForTimeout(600);
ok('keyboard send reaches stub wallet once',(await p.evaluate(()=>window.__sent.length))===1);
ok('focus lands on mintOut during receipt poll (not BODY)',await active()==='mintOut',await active());
await p.waitForFunction(()=>document.getElementById('mintOut').textContent.includes('ANCHORED'),null,{timeout:10000});
ok('anchor completes after keyboard send',true);
ok('focus stays on mintOut after confirmation',await active()==='mintOut',await active());
// 11. Generate-overwrite confirm dialog: Esc keeps identity
const fpBefore=await p.evaluate(()=>document.getElementById('idOut').textContent);
await tabUntil('gen',80,true)||await tabUntil('gen');
await p.keyboard.press('Enter');await p.waitForTimeout(500);
const owOpen=await p.evaluate(()=>document.getElementById('confirmDlg').open);
console.log('overwrite dialog open:',owOpen,'active:',await active());
if(owOpen){await p.keyboard.press('Escape');await p.waitForTimeout(400);}
ok('overwrite esc keeps identity output', (await p.evaluate(()=>document.getElementById('idOut').textContent))===fpBefore);
ok('focus returns after overwrite esc',await active()==='gen',await active());
// 12. File input keyboard: focusable, Space opens chooser (cancel it)
await tabUntil('file');
const chooserP=p.waitForEvent('filechooser',{timeout:3000}).catch(()=>null);
await p.keyboard.press('Space');
const chooser=await chooserP;
ok('space on file input opens chooser',!!chooser);
ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
