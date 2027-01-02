// Level: history / back-gesture with dialog open. Prior rounds covered
// bfcache restore and navigation during send (Round 40), and the
// re-sign overwrite dialog (Round 50), but never what the browser Back
// button / swipe-back gesture does in each state: clean page, unsaved
// seed, unsaved proof (seed already backed up), confirm dialog open,
// #main skip-link entry, scrubbed secret link + Forward, reload, and
// the same-tab repo link. The leave guard must prompt exactly when
// leaving destroys something that exists only in this page.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start='<!doctype html><title>start</title><a id="go" href="/app">open app</a>';
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});
  r.end(q.url.startsWith('/app')?html:start)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const errs=[];
// Fresh page arrived-at-from-/start, with a beforeunload recorder.
// mode.stay=true dismisses the leave prompt (Stay), false accepts (Leave).
async function fresh(){
  const ctx=await b.newContext({viewport:{width:900,height:800}});
  await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  const mode={stay:true,prompts:0};
  p.on('dialog',async d=>{if(d.type()==='beforeunload')mode.prompts++;
    try{mode.stay?await d.dismiss():await d.accept()}catch{}});
  await p.goto(base+'/start');await p.click('#go');
  await p.waitForFunction(()=>!document.getElementById('gen').disabled);
  return{ctx,p,mode};
}
const back=async p=>{await p.evaluate(()=>history.back());await p.waitForTimeout(700)};
const txt=(p,id)=>p.evaluate(i=>document.getElementById(i).textContent,id);
async function restoreAndSign(p){
  await p.fill('#importSeed','11'.repeat(32));await p.click('#restore');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await p.fill('#text','history back gesture work');await p.click('#sign');
  await p.waitForFunction(()=>/^Signed/.test(document.getElementById('signOut').textContent));
}

// 1. Clean page: Back leaves freely, no prompt; Forward returns fresh.
{
  const{ctx,p,mode}=await fresh();
  await back(p);
  ok('clean: Back leaves to previous page, no prompt',
    p.url()===base+'/start'&&mode.prompts===0,`${p.url()} prompts=${mode.prompts}`);
  await p.evaluate(()=>history.forward());await p.waitForTimeout(700);
  ok('clean: Forward returns to app',p.url()===base+'/app',p.url());
  await ctx.close();
}
// 2. Unsaved seed: Back prompts; Stay keeps the identity.
{
  const{ctx,p,mode}=await fresh();
  await p.click('#gen');
  await p.waitForFunction(()=>/Identity ready/.test(document.getElementById('idOut').textContent));
  await back(p);
  ok('unsaved seed: Back prompts and Stay keeps identity',
    mode.prompts===1&&p.url()===base+'/app'&&/Identity ready/.test(await txt(p,'idOut')),
    `prompts=${mode.prompts} url=${p.url()}`);
  await ctx.close();
}
// 3. Restored seed (backed up) + unsaved proof: Back must prompt --
//    the proof exists only in this page. Stay keeps it; after Copy
//    proof, Back leaves with no prompt.
{
  const{ctx,p,mode}=await fresh();
  await restoreAndSign(p);
  const proofBefore=await txt(p,'signOut');
  await back(p);
  ok('unsaved proof: Back prompts and Stay keeps proof',
    mode.prompts===1&&p.url()===base+'/app'&&(await txt(p,'signOut'))===proofBefore,
    `prompts=${mode.prompts} url=${p.url()}`);
  if(p.url()===base+'/app'){
    await p.click('#copyProof');await p.waitForTimeout(500);
    await back(p);
    ok('saved proof: Back leaves, no second prompt',
      p.url()===base+'/start'&&mode.prompts===1,
      `prompts=${mode.prompts} url=${p.url()}`);
  }else ok('saved proof: Back leaves, no second prompt',false,'already left');
  await ctx.close();
}
// 4. Confirm dialog open (replace proof): Back must not silently
//    abandon the app; Stay leaves the dialog open and Cancel works.
{
  const{ctx,p,mode}=await fresh();
  await restoreAndSign(p);
  await p.click('#sign');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open);
  await back(p);
  const open=await p.evaluate(()=>document.getElementById('confirmDlg').open).catch(()=>false);
  ok('dialog open: Back prompts, Stay keeps dialog open',
    mode.prompts===1&&p.url()===base+'/app'&&open,
    `prompts=${mode.prompts} url=${p.url()} open=${open}`);
  if(open){await p.click('#confirmCancel');await p.waitForTimeout(300);
    ok('dialog open: Cancel after Stay keeps proof',
      /Current proof kept/.test(await txt(p,'signOut')),
      await txt(p,'signOut'))}
  else ok('dialog open: Cancel after Stay keeps proof',false,'dialog gone');
  await ctx.close();
}
// 5. Identity-replace dialog with everything saved (seed restored,
//    proof copied): the open decision itself is guarded.
{
  const{ctx,p,mode}=await fresh();
  await restoreAndSign(p);
  await p.click('#copyProof');await p.waitForTimeout(500);
  await p.click('#gen');
  await p.waitForFunction(()=>document.getElementById('confirmDlg').open);
  await back(p);
  const open=await p.evaluate(()=>document.getElementById('confirmDlg').open).catch(()=>false);
  ok('saved state + dialog open: Back prompts, dialog survives Stay',
    mode.prompts===1&&p.url()===base+'/app'&&open,
    `prompts=${mode.prompts} url=${p.url()} open=${open}`);
  await ctx.close();
}
// 6. #main skip link adds a history entry: first Back only undoes
//    the fragment (still in app, no prompt when clean), second leaves.
{
  const{ctx,p,mode}=await fresh();
  await p.focus('.skip');await p.keyboard.press('Enter');await p.waitForTimeout(300);
  ok('skip link: fragment entry pushed',p.url()===base+'/app#main',p.url());
  await back(p);
  ok('skip link: first Back stays in app, no prompt',
    p.url()===base+'/app'&&mode.prompts===0,`url=${p.url()} prompts=${mode.prompts}`);
  await back(p);
  ok('skip link: second Back leaves',p.url()===base+'/start',p.url());
  await ctx.close();
}
// 7. Scrubbed secret link: Back goes to previous page (never the
//    secret URL), Forward returns to the clean URL with no identity.
{
  const ctx=await b.newContext({viewport:{width:900,height:800}});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base+'/start');
  await p.evaluate(()=>{location.href='/app?seed='+'ab'.repeat(32)+'#proof=x'});
  await p.waitForTimeout(800);
  ok('secret link: scrubbed on load',p.url()===base+'/app',p.url());
  await back(p);
  ok('secret link: Back leaves, secret URL not in history path',
    p.url()===base+'/start',p.url());
  await p.evaluate(()=>history.forward());await p.waitForTimeout(800);
  const state=await p.evaluate(()=>({url:location.href,
    seed:document.getElementById('importSeed').value,
    id:document.getElementById('idOut').textContent}));
  ok('secret link: Forward is clean, no identity resurrected',
    state.url===base+'/app'&&state.seed===''&&!/Identity ready/.test(state.id),
    JSON.stringify(state).slice(0,160));
  await ctx.close();
}
// 8. Reload with unsaved proof prompts; Stay keeps the proof.
{
  const{ctx,p,mode}=await fresh();
  await restoreAndSign(p);
  await p.evaluate(()=>location.reload()).catch(()=>{});
  await p.waitForTimeout(900);
  ok('reload: unsaved proof prompts, Stay keeps proof',
    mode.prompts===1&&/^Signed/.test(await txt(p,'signOut')),
    `prompts=${mode.prompts}`);
  await ctx.close();
}
// 9. Address-bar/bookmark navigation away with unsaved proof
//    prompts; Stay keeps proof. (The only external link ships inside
//    the hidden JS-off warning, so there is no visible same-tab link
//    to click in the running app -- asserted too.)
{
  const{ctx,p,mode}=await fresh();
  await restoreAndSign(p);
  const visibleExternal=await p.evaluate(()=>
    [...document.querySelectorAll('a[href^="http"]')]
      .filter(a=>a.offsetParent!==null).length);
  await p.evaluate(()=>{location.href='/start'}).catch(()=>{});
  await p.waitForTimeout(900);
  ok('navigate away: unsaved proof prompts, Stay keeps proof',
    mode.prompts===1&&p.url()===base+'/app'&&/^Signed/.test(await txt(p,'signOut'))&&
    visibleExternal===0,
    `prompts=${mode.prompts} url=${p.url()} visibleExternal=${visibleExternal}`);
  await ctx.close();
}
ok('no pageerrors',errs.length===0,errs.join(';'));
await b.close();srv.close();
console.log(`\nPASS ${pass} FAIL ${fail}`);
process.exit(fail?1:0);
