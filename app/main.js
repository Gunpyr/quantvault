import {ml_dsa65} from '@noble/post-quantum/ml-dsa.js';
import {sha256} from '@noble/hashes/sha2.js';
import {keccak_256} from '@noble/hashes/sha3.js';
import {scryptAsync} from '@noble/hashes/scrypt.js';
const $=id=>document.getElementById(id);
// Clearing a secret field with el.value='' is not enough: the browser's
// per-field undo stack still holds the typed/pasted seed or passphrase,
// and Ctrl+Z followed by redo (Ctrl+Shift+Z / Ctrl+Y, or a mobile
// keyboard's undo/redo buttons) replays it into the cleared field.
// Removing and reinserting the SAME node destroys that undo stack while
// keeping its listeners, attributes and disabled state (verified
// headless: value-only, disabled-toggle and blur all resurrect;
// remove/reinsert, clone-replace and type-toggle do not -- same-node
// reinsert is the only one that keeps the Enter-key handlers).
function clearField(id,value){const el=$(id);if(!el)return;
  const focused=document.activeElement===el,par=el.parentNode;
  if(!par){el.value=value||'';return}
  const nxt=el.nextSibling;par.removeChild(el);el.value=value||'';
  par.insertBefore(el,nxt);
  if(focused&&!el.disabled)el.focus()}
// The seed lives in this page, so it must never operate inside a frame: a
// cross-origin embedder cannot read the DOM, but it can overlay fake UI and
// clickjack Generate/Export/Copy. GitHub Pages cannot send X-Frame-Options
// or frame-ancestors, and meta frame-ancestors is ignored, so refuse here.
if(window.top!==window.self){
  document.body.textContent='';
  const s=document.createElement('section');s.className='hero';
  const h=document.createElement('h1');h.textContent='Open QuantVault directly.';
  const p=document.createElement('p');p.className='sub';
  p.textContent='QuantVault will not run inside a frame, because a framing page could trick you into exposing your backup seed. Open it in its own tab: ';
  const bare=location.origin+location.pathname; // never echo query/fragment: they may carry a seed (DL-2)
  const a=document.createElement('a');a.href=bare;a.target='_top';
  a.rel='noopener noreferrer';a.textContent=bare;
  p.append(a);s.append(h,p);document.body.append(s);
}else{
// Nothing legitimate arrives by URL except a Web Share Target share: the
// installed PWA declares share_target (manifest), so the OS may open it
// with exactly title/text/url query params. Only that exact shape (each
// param at most once, no others, no fragment but the #main skip link) is
// intake, loaded for review below and never acted on automatically; every
// other query/fragment keeps the DL-1 treatment. Either way scrub both
// before anything else so shared content (or a seed pasted into a link)
// does not sit in the address bar, history and sync.
const shareParams=new URLSearchParams(location.search);
const shareKeys=[...shareParams.keys()];
const shared=(shareKeys.length&&shareKeys.every(k=>k==='title'||k==='text'||k==='url')&&
  new Set(shareKeys).size===shareKeys.length&&(!location.hash||location.hash==='#main'))
  ?{title:shareParams.get('title')||'',text:shareParams.get('text')||'',
    url:shareParams.get('url')||''}:null;
const linkParams=(!!location.search&&!shared)||(!!location.hash&&location.hash!=='#main');
if(location.search||linkParams)try{history.replaceState(null,'',location.pathname)}catch{}
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex=h=>{if(typeof h!=='string')throw new Error('invalid hex');h=h.trim().replace(/^0x/i,'').replace(/\s+/g,'');if(!/^[0-9a-fA-F]+$/.test(h)||h.length%2||h.length>20000)throw new Error('invalid hex');return new Uint8Array(h.match(/.{2}/g).map(x=>parseInt(x,16)))};
const canon=o=>JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:1)));
const trunc=(s,n)=>{let r='',i=0;for(const c of String(s)){if(i++>=n)break;r+=c}return r};
const sha=async b=>hex(sha256(b)); // noble sync: works in insecure contexts where crypto.subtle is undefined (OFF-2)
const fpOf=pk=>'qv1_'+hex(sha256(pk)).slice(0,32); // sync: verify output must name the signer it verified
// Display-only sanitising for attacker-controlled strings (imported proof titles,
// guardian names): newlines forge extra output lines ("Signer: qv1_fake"), bidi
// controls reorder the verdict visually, zero-width chars fake distinct names.
// The signed bytes/proof are untouched; ZWJ/ZWNJ stay (emoji, Persian/Arabic).
const disp=s=>String(s).replace(/[\u0000-\u001F\u007F-\u009F]+/g,' ')
  .replace(/[\u200B\u200E\u200F\u061C\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g,'');
// Error text from a wallet/RPC is attacker-controlled (lying endpoint,
// malicious or buggy wallet) and lands in the same output regions as the
// ANCHORED / MAINNET VERIFIED verdicts: raw newlines forge a verdict line
// under a failure, bidi controls reorder it, and an uncapped message floods
// the output and the live announcement. Clean + cap it where it enters.
// Slice BEFORE cleaning: a hostile wallet/RPC error message can be
// megabytes, and disp/replace over all of it freezes the page to produce
// a 200-char string. 4x headroom covers stripped control/bidi chars.
const errText=(s,n)=>disp((typeof s==='string'?s:String(s)).slice(0,Math.max(2000,(n||200)*4))).replace(/\s+/g,' ').trim().slice(0,n||200);
// Proofs and encrypted backups are meant to travel, so they arrive
// mangled by the road: markdown code fences (GitHub/X/Discord), email
// "> " quoting and 72-column hard wrap inside the long hex/base64
// strings, Word smart quotes, NBSP/ZWSP copied from web pages, a BOM
// from Windows Notepad, chat prose around the JSON. Strict JSON.parse
// rejected every one of those, so "paste it anywhere to verify" failed
// on the first real paste. Repair candidates are tried only after the
// exact text fails, in least-destructive order, and a repair can never
// forge anything: the result still has to pass ML-DSA verification or
// AES-GCM authentication downstream, and the verdict names the signer.
// Two objects in one paste stay rejected (the extracted span will not
// parse), as do single-quote JS literals and trailing commas.
function parsePastedJSON(raw){
  if(typeof raw!=='string')return null;
  const t=raw.replace(/^\uFEFF/,'').trim();
  if(!t)return null;
  const unquote=x=>x.split(/\r?\n/).map(l=>l.replace(/^\s*>\s?/,'')).join('\n').trim();
  const unfence=x=>{const m=/^```[A-Za-z0-9_-]*\s*\n([\s\S]*?)\n?```$/.exec(x.trim());
    return m?m[1].trim():x};
  const extract=x=>{const a=x.indexOf('{'),z=x.lastIndexOf('}');
    return a>=0&&z>a?x.slice(a,z+1):x};
  const smart=x=>x.replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g,'"')
    .replace(/[\u2018\u2019\u201A]/g,"'");
  const invis=x=>x.replace(/\u00A0/g,' ').replace(/[\u200B\u2060\uFEFF]/g,'');
  const dewrap=x=>x.replace(/\r\n|\r|\n/g,'');
  const seeds=[t,unquote(t),unfence(t),unfence(unquote(t))];
  const cands=[];
  const push=x=>{if(x&&!cands.includes(x))cands.push(x)};
  seeds.forEach(push);seeds.forEach(x=>push(extract(x)));
  // Repairs, least destructive first; each also gets prose extraction.
  for(const f of[x=>smart(invis(x)),x=>dewrap(smart(invis(x))),
      x=>dewrap(smart(invis(x))).replace(/ /g,'')])
    for(const x of[...cands]){push(f(x));push(extract(f(x)))}
  for(const c of cands){try{const o=JSON.parse(c);
    if(o&&typeof o==='object'&&!Array.isArray(o))return o}catch{}}
  return null}
// Manifest time is whatever the signer's device clock said: self-asserted,
// never a trusted timestamp (only an onchain anchor would fix it in time).
// Date.parse rolls impossible dates over (2026-02-30 -> Mar 2, T24:00 -> next
// day), so validate real calendar components; signer emits exactly 3
// fractional digits, so more is not a QuantVault proof.
function parseTime(t){
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$/.exec(typeof t==='string'?t:'');
  if(!m)return null;
  const[y,mo,da,h,mi,se]=m.slice(1,7).map(Number);
  const d=new Date(0);d.setUTCHours(h,mi,se,m[7]?Math.round(parseFloat(m[7])*1000):0);
  d.setUTCFullYear(y,mo-1,da); // setUTCFullYear avoids Date.UTC mapping years 0-99 to 19xx
  if(d.getUTCFullYear()!==y||d.getUTCMonth()!==mo-1||d.getUTCDate()!==da||
     d.getUTCHours()!==h||d.getUTCMinutes()!==mi||d.getUTCSeconds()!==se)return null;
  return d.getTime()}
const timeNote=t=>{const ms=parseTime(t);
  if(ms!==null&&ms>Date.now()+5*60000)return '\nWARNING: signed time is in the future. It is self-asserted by the signer, not a trusted timestamp.';
  if(ms!==null&&ms<Date.UTC(2024,0,1))return '\nWARNING: signed time predates QuantVault and X Layer. It is self-asserted by the signer, not a trusted timestamp.';
  return ' (self-asserted by signer, not a trusted timestamp)'};
// Screen-reader announcements: the status element ships aria-live="polite",
// which overrides role="alert"'s implicit assertive — errors were queued
// politely behind whatever the reader was saying. Set both, every time.
// The announcement is the first line PLUS any warning lines: a bare
// "VERIFIED" / "MAINNET VERIFIED" / "ANCHORED" hid the future-time,
// single-source and conflict warnings on later lines from blind users.
const announce=(st,msg,bad)=>{if(!st)return;
  st.setAttribute('role',bad?'alert':'status');
  st.setAttribute('aria-live',bad?'assertive':'polite');st.textContent=msg};
const shortOf=msg=>{const lines=String(msg).split('\n');
  const warn=lines.slice(1).filter(l=>/^(WARNING|Warning):/.test(l)||/Do not resend/.test(l));
  return [lines[0].slice(0,160),...warn].join(' ').slice(0,600)};
const out=(id,msg,cls,field,short)=>{const e=$(id);e.textContent='';const s=document.createElement('span');if(cls)s.className=cls;s.textContent=msg;e.append(s);
  announce($(id+'Status'),short||shortOf(msg),cls==='bad');
  document.querySelectorAll('[aria-invalid="true"]').forEach(x=>x.removeAttribute('aria-invalid'));
  // Only the invalid field is described by the error: a static describedby
  // on every sibling made screen readers read the last error as the
  // description of unrelated fields sharing the status element.
  document.querySelectorAll('input,textarea,select').forEach(x=>{
    if(/Status$/.test(x.getAttribute('aria-describedby')||''))x.removeAttribute('aria-describedby')});
  if(field&&cls==='bad'){const f=$(field);if(f){f.setAttribute('aria-invalid','true');
    f.setAttribute('aria-describedby',id+'Status')}}};
if(linkParams)out('idOut','Link parameters are ignored: QuantVault never reads a seed, proof or work from a URL, so they were removed from the address bar. Never put a backup seed in a URL; if that link contained your seed, treat it as exposed and move to a new identity.','bad');
// Share-target intake: fill fields for review only. Nothing generates,
// signs, verifies or connects on its own, so a hostile link wearing the
// share shape can at most prefill text the user then chooses to sign.
// Caps refuse rather than truncate the text (truncation would silently
// change the bytes being sealed); the title cap matches the manifest cap
// signing already applies, and shortening it is disclosed. Runs now and
// again after the pageshow field reset below (which would otherwise wipe
// the intake); never on a bfcache restore, where the heap is intact and
// the user may already have edited or signed the shared content.
const applyShared=()=>{if(!shared)return;
  const go=id=>{const e=$(id);if(e&&e.scrollIntoView)e.scrollIntoView({block:'center'})};
  if(!shared.title&&!shared.text&&!shared.url)
    out('signOut','Shared content was empty, so nothing was loaded. Paste the work below, or choose a file.','bad');
  else if(/^(0x)?[0-9a-fA-F]{64}$/.test(shared.text.trim()))
    out('idOut','Shared content looks like a backup seed, so it was not loaded. Never share a seed to any app or put it in a URL; if that share came from a link, treat the seed as exposed and move to a new identity.','bad');
  else if(shared.text.length>20000||shared.url.length>2048)
    out('signOut','Shared content is too large to load from a share link, so nothing was loaded. Paste the work below, or choose it as a file instead.','bad');
  else{
    const t=shared.text.trim();
    const sharedProof=parsePastedJSON(t);
    const proofShare=!!(sharedProof&&sharedProof.manifest&&
      sharedProof.manifest.app==='QuantVault'&&typeof sharedProof.publicKey==='string'&&
      typeof sharedProof.signature==='string');
    if(proofShare){
      $('proofIn').value=JSON.stringify(sharedProof);go('proofIn');
      out('verifyOut','Shared proof loaded. Nothing was verified automatically: check it, then press Verify proof.');
    }else{
      const notes=[];
      if(shared.title){
        const clean=disp(shared.title).trim(),short=trunc(clean,200);
        // Titles are public in every proof copy: a seed-shaped shared
        // title is refused like seed-shaped shared text, never loaded.
        if(/^(0x)?[0-9a-fA-F]{64}$/.test(clean)){
          $('title').value=''; // not the shipped default either: user types their own
          notes.push('The shared title looked like a backup seed (64 hex characters), so it was not loaded: titles are public in a proof. Type a title yourself.')}
        else{
          if(short!==clean)notes.push('The shared title was shortened to 200 characters.');
          if(short)$('title').value=short}}
      let body=shared.text;
      if(shared.url){
        let okUrl=false;
        try{const u=new URL(shared.url);okUrl=u.protocol==='http:'||u.protocol==='https:'}catch{}
        if(!okUrl)notes.push('The shared link was ignored: only http(s) links are loaded.');
        else if(!body.includes(shared.url))body=body?body+'\n'+shared.url:shared.url}
      if(body)$('text').value=body;
      go('title');
      out('signOut','Shared content loaded below for review. Nothing was signed automatically: generate or restore your identity, check the title and text, then press Sign work.'+
        (notes.length?' '+notes.join(' '):''));
    }}};
applyShared();
// File-handler intake: the installed PWA declares file_handlers for .json
// (manifest), so the OS can open a saved proof file with QuantVault. Same
// discipline as the share target: load into the proof field for review
// only, never auto-verify. The result is stashed and reapplied after the
// pageshow field reset below, which would otherwise wipe a cold-launch
// intake delivered before it. protocol_handlers stay undeclared on
// purpose: URL intake is the DL-1 secret surface.
let launchIntake=null;
const applyLaunch=()=>{if(!launchIntake)return;
  if(launchIntake.proof)$('proofIn').value=launchIntake.proof;
  out('verifyOut',launchIntake.msg,launchIntake.bad?'bad':undefined)};
const launchFile=async params=>{
  const files=params&&params.files;
  if(!files||!files.length)return;
  const extra=files.length>1?` Only the first of ${files.length} files was opened; the rest were ignored.`:'';
  const fail=msg=>{launchIntake={msg:msg+extra,bad:true};applyLaunch()};
  // Never swap the proof field under a running operation or an open
  // confirm dialog: stale-preview guards would fail closed, but the
  // user would see a confusing abort instead of their file.
  if(busyOp||confirmResolve)
    return fail('A proof file was opened while QuantVault was busy, so it was not loaded. Finish or cancel the current step, then open the file again.');
  let file;try{file=await files[0].getFile()}catch{
    return fail('QuantVault could not read that file. It may have been moved or deleted; open it again, or paste the proof JSON below.')}
  const name=trunc(disp(file.name||'proof file').trim(),80)||'proof file';
  // Size gate before reading: a proof is ~11KB and the paste cap is
  // 100k chars, so anything far larger is not a proof worth buffering.
  if(file.size>200000)
    return fail(`"${name}" is too large to be a QuantVault proof, so nothing was loaded. Open the proof JSON file (about 11 KB), or paste the proof below.`);
  let text;try{text=await file.text()}catch{
    return fail(`QuantVault could not read "${name}". Open it again, or paste the proof JSON below.`)}
  const t=text.trim();
  if(!t)return fail(`"${name}" is empty, so nothing was loaded. Open a QuantVault proof JSON file, or paste the proof below.`);
  if(/^(0x)?[0-9a-fA-F]{64}$/.test(t))
    return fail(`"${name}" looks like a backup seed, so it was not loaded. Never open a seed with any app; if that file is your seed, keep it offline and secret.`);
  if(t.length>100000)
    return fail(`"${name}" is too large to be a QuantVault proof, so nothing was loaded. Paste only the proof JSON below.`);
  const p=parsePastedJSON(t);
  if(!(p&&p.manifest&&p.manifest.app==='QuantVault'&&
      typeof p.publicKey==='string'&&typeof p.signature==='string'))
    return fail(`"${name}" is not a QuantVault proof, so nothing was loaded. Open a proof JSON saved from QuantVault, or paste the proof below.`);
  const replaced=$('proofIn').value.trim()?' It replaced the proof text that was in the field.':'';
  launchIntake={proof:JSON.stringify(p),msg:`Proof loaded from "${name}". Nothing was verified automatically: check it, then press Verify proof.${replaced}${extra}`};
  applyLaunch();
  const e=$('proofIn');if(e.scrollIntoView)e.scrollIntoView({block:'center'})};

// Async ops lock every button whose state they read/write (coin draft is unrelated and stays live).
// busyOp also guards programmatic dispatchEvent, which bypasses disabled. identitySeq/proof
// snapshots stop a stale completion overwriting newer state if inputs change mid-flight.
let busyOp=null,identitySeq=0;
// Queued-input guard: a second tap/press generated while a synchronous
// op (ML-DSA keygen/sign) blocks the main thread is queued by the
// browser and dispatched after busy() clears its lock, so one intended
// activation ran the op twice (double-tap Generate/Sign popped the
// replace-identity/proof dialog). An activation whose trusted input
// timestamp falls inside the same button's previous busy window was
// generated before the result could be seen, so drop it; a later
// intentional activation runs normally. Synthetic clicks (Enter-key
// shortcuts calling .click()) keep the keydown timestamp.
let lastInputTs=0,lastKeyAt=-1e9;const busyWindow={};
addEventListener('click',e=>{if(e.isTrusted)lastInputTs=e.timeStamp;
  else if(performance.now()-lastKeyAt>100)lastInputTs=0},true); // synthetic: not queued input
addEventListener('keydown',e=>{if(e.isTrusted){lastInputTs=e.timeStamp;lastKeyAt=performance.now()}},true);
const busy=async(op,btn,locks,fn)=>{if(busyOp)return;
  const w=busyWindow[btn];
  if(w&&lastInputTs&&lastInputTs<w[1])return; // queued double-tap
  busyOp=op;const started=performance.now();const b=$(btn);b.setAttribute('aria-busy','true');
  const invoker=document.activeElement;
  const els=[...new Set([...locks,...(typeof STATE!=='undefined'?STATE:[])])].map($).filter(Boolean);els.forEach(e=>e.disabled=true); // lock all: enabled-but-dead buttons mislead
  try{return await fn()}finally{busyOp=null;busyWindow[btn]=[started,performance.now()];
    applyWalletStale();els.forEach(e=>e.disabled=false);b.removeAttribute('aria-busy');
    // Disabling the invoking button drops focus to BODY; keyboard users
    // would restart Tab order from the top. Restore it (field or button).
    const ae=document.activeElement;
    if(ae===document.body||(ae&&$('confirmDlg')&&$('confirmDlg').contains(ae))){
      const t=invoker&&invoker.id&&!invoker.disabled&&document.contains(invoker)?invoker:b;
      // Deferred: dialog close focus-restoration can land after this finally.
      if(t&&t.focus)setTimeout(()=>{const a2=document.activeElement;
        if(a2===document.body||($('confirmDlg')&&$('confirmDlg').contains(a2)))t.focus()},0)}}}; 
// In-app confirm dialog (D1-D3): native confirm() defaults focus to OK, so
// Enter/Space (or a second Enter after Enter-to-submit in a field) sent the
// transaction, with no aria and focus lost to BODY afterwards. This dialog
// defaults focus to Cancel, Esc cancels, and focus returns to the invoker.
let confirmResolve=null,confirmInvoker=null;
function askConfirm(title,body,sendLabel,cancelLabel){
  return new Promise(res=>{
    const d=$('confirmDlg');
    if(confirmResolve||!d||typeof d.showModal!=='function'){res(false);return} // fail closed, never send unconfirmed
    confirmResolve=res;confirmInvoker=document.activeElement;
    $('confirmTitle').textContent=title;
    $('confirmBody').textContent=body;
    $('confirmSend').textContent=sendLabel||'Send transaction';
    $('confirmCancel').textContent=cancelLabel||'Cancel: send nothing';
    // showModal throws if the dialog is already open (or detached): the
    // executor throw would reject this promise but leave confirmResolve
    // set, so every later confirm auto-cancelled for the whole session —
    // no send, no identity replace, reload (identity loss) the only exit.
    try{d.showModal()}catch{confirmResolve=null;confirmInvoker=null;res(false);return}
    // Wheel/touch on the backdrop scrolls the page behind the modal
    // (overscroll-behavior on the dialog cannot stop it: the backdrop is
    // not a scroll container, the root scroller is the target). Lock root
    // scroll while open; scrollbar-gutter:stable prevents layout shift.
    document.documentElement.style.overflow='hidden';
    $('confirmCancel').focus()})}
function closeConfirm(v){
  const d=$('confirmDlg'),r=confirmResolve;confirmResolve=null;
  document.documentElement.style.overflow='';
  if(d&&d.open)d.close();
  // The preview names amounts, recipients and guardians; once decided
  // it has no reason to stay in the page (find/selection/reader already
  // skip a closed dialog, but the text itself should not linger).
  // askConfirm rewrites title and body before every showModal.
  $('confirmTitle').textContent='';$('confirmBody').textContent='';
  if(confirmInvoker&&confirmInvoker.id&&!confirmInvoker.disabled&&document.contains(confirmInvoker))
    confirmInvoker.focus(); // if busy() disabled it, busy's finally restores focus
  confirmInvoker=null;if(r)r(v)}
$('confirmCancel').onclick=()=>closeConfirm(false);
$('confirmSend').onclick=()=>closeConfirm(true);
$('confirmDlg').oncancel=e=>{e.preventDefault();closeConfirm(false)}; // Esc
$('confirmDlg').onkeydown=e=>{ // Tab trap: preview (scrollable, keyboard-readable), Cancel, Send
  if(e.key!=='Tab')return;e.preventDefault();
  const stops=[$('confirmBody'),$('confirmCancel'),$('confirmSend')];
  const i=stops.indexOf(document.activeElement);
  stops[(i+(e.shiftKey?-1:1)+stops.length)%stops.length].focus()};
$('confirmDlg').onclick=e=>{ // backdrop click cancels
  const d=$('confirmDlg'),r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeConfirm(false)};

// ---- Roadmap 2: wallet wiring to the deployed contract (chain 196) ----
// Every send is simulated (eth_call), gas-estimated, shown as a preview and
// confirmed here before the wallet is asked. Nothing is sent on a failed sim.
const CONTRACT='0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a'; // v3: claim-bound anchor, anti-Sybil passport, pull payments
const CONTRACT_V2='0x0D1eE60cD7d639604575207dB46A2464c2DdF430'; // v2 anchors/licenses stay readable
const CONTRACT_V1='0xDD37485655735aC8A87d1f6a9e114F58FF662083'; // v1 anchors/licenses stay readable
const EXPLORER='https://www.oklink.com/xlayer';
let walletAddr=null,walletProvider=null,walletName='',walletPickTouched=false,walletStaleNote='';
// window.ethereum is one slot that competing extensions overwrite: with
// several wallets installed, whichever injected last silently receives every
// request, and swapping the slot after connecting redirected later sends to
// the new provider. EIP-6963 announcements let the user pick; the chosen
// provider object is then pinned for the session. Announcement info is
// attacker-controlled (any extension/script can announce): names are
// disp()-cleaned, icons are never rendered, duplicate uuids keep the first
// provider, and the list is capped so a flood cannot bury the real wallet.
const discoveredWallets=[];
function renderWalletPick(){
  const wrap=$('walletPickWrap'),sel=$('walletPick');if(!wrap||!sel)return;
  wrap.hidden=discoveredWallets.length<2;
  const cur=sel.value;sel.textContent='';
  for(const w of discoveredWallets){const o=document.createElement('option');
    o.value=w.key;o.textContent=w.label;sel.append(o)}
  if(discoveredWallets.some(w=>w.key===cur))sel.value=cur}
function addWallet(key,label,provider){
  if(!provider||typeof provider.request!=='function')return;
  if(discoveredWallets.length>=10)return;
  if(discoveredWallets.some(w=>w.key===key||w.provider===provider))return;
  discoveredWallets.push({key,label,provider});renderWalletPick()}
addEventListener('eip6963:announceProvider',e=>{
  const d=e&&e.detail,info=d&&d.info;
  if(!info||typeof info.uuid!=='string'||!info.uuid||info.uuid.length>128)return;
  const name=(typeof info.name==='string'&&disp(info.name.slice(0,256)).trim().slice(0,64))||'Wallet';
  const rdns=typeof info.rdns==='string'&&/^[a-z0-9][a-z0-9.-]{0,63}$/i.test(info.rdns)?info.rdns:'';
  addWallet('eip6963:'+info.uuid,name+(rdns?' ('+rdns+')':''),d.provider)});
function discoverWallets(){
  try{dispatchEvent(new Event('eip6963:requestProvider'))}catch{}
  const eth=window.ethereum;
  if(eth&&Array.isArray(eth.providers)&&eth.providers.length>1)
    eth.providers.forEach((p,i)=>addWallet('legacy:'+i,
      p&&p.isOKExWallet||p&&p.isOkxWallet?'OKX Wallet':
      p&&p.isMetaMask?'MetaMask':p&&p.isCoinbaseWallet?'Coinbase Wallet':
      p&&p.isRabby?'Rabby Wallet':p&&p.isTrust?'Trust Wallet':'Wallet '+(i+1),p));
  else if(eth)addWallet('window.ethereum','Browser wallet',eth)}
discoverWallets();
if($('walletPick'))$('walletPick').addEventListener('change',()=>{
  walletPickTouched=true;
  if(busyOp)return;
  if(walletAddr||walletProvider){walletAddr=null;walletProvider=null;walletName='';walletStaleNote='';
    out('mintOut','Wallet disconnected. Connect again to use the newly picked wallet.')}});
const sel=sig=>hex(keccak_256(new TextEncoder().encode(sig))).slice(0,8);
const word=v=>{let h=typeof v==='bigint'?v.toString(16):String(v).replace(/^0x/i,'');
  if(!/^[0-9a-fA-F]*$/.test(h)||h.length>64)throw new Error('value too large for a 32-byte word');
  return h.padStart(64,'0')};
const encBytes=b=>word(BigInt(b.length))+hex(b).padEnd(Math.ceil(b.length/32)*64,'0');
const encStr=t=>encBytes(new TextEncoder().encode(t));
function callData(sig,head,tails){ // head: array of 64-hex words or null for tail slots
  let h='',t='',off=head.length*32;
  head.forEach((w,i)=>{if(w===null){h+=word(BigInt(off));const tb=tails.shift();t+=tb;off+=tb.length/2}else h+=w});
  return '0x'+sel(sig)+h+t}
const addrWord=a=>word(a.toLowerCase());
const isAddr=a=>/^0x[0-9a-fA-F]{40}$/.test(a||'');
// EIP-55: a mixed-case address carries a checksum in its casing, so a
// one-character typo almost always breaks it. Shape-only validation let a
// typo'd guardian register silently — recovery then needs an address
// nobody controls. All-lower/all-upper carry no checksum and stay valid.
const checksumAddr=a=>{const h=a.slice(2).toLowerCase(),
  kh=hex(keccak_256(new TextEncoder().encode(h)));
  return '0x'+[...h].map((c,i)=>parseInt(kh[i],16)>=8?c.toUpperCase():c).join('')};
const badChecksum=a=>{const h=a.slice(2);
  return /[a-f]/.test(h)&&/[A-F]/.test(h)&&a!==checksumAddr(a)};
const isZeroAddr=a=>/^0x0{40}$/i.test(a||'');
// Exact decimal OKB -> wei. No float, no exponent, max 18 decimals.
// '.5' is unambiguous and accepted; the preview canonicalises it to 0.5
// before anything is signed. Significant-digit cap BEFORE BigInt():
// decimal conversion is quadratic, so a million-digit paste in an engine
// whose number input retains it would freeze the page only to be rejected
// (>=61 integer digits is always >=2^256 wei). Leading zeros stay exact.
function parseOKB(t){t=String(t).trim().replace(/\s*OKB$/i,''); // "0.5 OKB" paste; preview canonicalises
  if(!/^(\d+(\.\d{0,18})?|\.\d{1,18})$/.test(t))return null;
  const[i0,f='']=t.split('.');const i=i0.replace(/^0+/,'')||'0';
  if(i.length>60)return null;
  const wei=BigInt(i)*BigInt('1000000000000000000')+BigInt(f.padEnd(18,'0')||'0');
  return wei<BigInt(2)**BigInt(256)?wei:null} // >=2^256 wei cannot encode in a uint256 word
function fmtOKB(wei){const s=wei.toString().padStart(19,'0');const i=s.slice(0,-18),f=s.slice(-18).replace(/0+$/,'');
  return f?i+'.'+f:i}
function parseRoyaltyBps(t){t=String(t).trim().replace(/\s*%$/,''); // label says percent: "10%" paste
  if(!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t))return null;
  const[i0,f='']=t.split('.');const i=i0.replace(/^0+/,'')||'0';
  if(i.length>3)return null; // >100% before Number() ever sees a huge string
  const bps=Number(i)*100+Number(f.padEnd(2,'0')||'0');return bps<=10000?bps:null}
const workIdOf=(msg,pk)=>'0x'+hex(keccak_256(new Uint8Array([...keccak_256(msg),...keccak_256(pk)])));
// v2 custom-error selectors -> plain text. RPC error.data carries these;
// discarding it left every v2 revert as a bare "execution reverted".
const REVERTS={'0x846ec056':'Exists: this work is already anchored','0x6e549e59':'BadBps: royalty over 100%',
 '0xb1b7e167':'BadManifest: manifest too large or invalid','0x05312688':'BadSig: signature does not verify',
 '0x9dfde201':'Price: payment does not match the license price','0x81d37b07':'SelfLicense: you cannot license your own work',
 '0x5c78c46f':'NoWork: no such anchored work','0xcb660619':'AlreadyLicensed: you already hold this license',
 '0x607b97d3':'BadGuardian: guardian set is invalid','0x08e6b91d':'BadUrl: coin link is invalid or over 512 bytes',
 '0xc943233a':'BadFingerprint: fingerprint is invalid','0x75af6cba':'BadNewAccount: new account is invalid',
 '0xb0782df7':'Cooldown: guardian proposal cooldown is still running','0x101f817a':'AlreadyApproved: this guardian already approved',
 '0x0f8f908b':'NeedApprovals: rotation needs 2 guardian approvals','0x58f04633':'NoRotation: no pending rotation',
 '0x5d268629':'Refund: excess payment refund failed','0x498e4e2c':'RotatedAway: this account has rotated to a successor',
 '0x537a924c':'Pay: payment failed (pending balance intact on v3)','0xda7557bc':'NoPending: no pending withdrawal balance','0xef6d0f02':'NotGuardian: caller is not a guardian',
 '0xed3ba6a6':'Reentrant: reentrant call blocked','0x085de625':'TooEarly: 48-hour timelock has not passed'};
function decodeRevert(data){ // error.data: v2 custom error, v1 Error(string), or Panic(uint256)
  if(typeof data!=='string'||!/^0x[0-9a-fA-F]{8}/.test(data))return '';
  const sel4=data.slice(0,10).toLowerCase();
  if(REVERTS[sel4])return ' ('+REVERTS[sel4]+')';
  if(sel4==='0x08c379a0'){try{const h=data.slice(10);
      if(/^[0-9a-fA-F]+$/.test(h)&&h.length>=128){
        const len=Number(BigInt('0x'+h.slice(64,128)));
        if(len>=0&&len<=512&&h.length>=128+len*2)
          return ' ('+disp(new TextDecoder().decode(unhex(h.slice(128,128+len*2)))).slice(0,120)+')'}}catch{}}
  if(sel4==='0x4e487b71')return ' (contract panic)';
  return ' (revert '+sel4+')'}
const RPC_URLS=['https://rpc.xlayer.tech','https://xlayerrpc.okx.com'];
// Every legitimate RPC answer here is small (a word, a tuple, a receipt, a
// filtered 100-block log chunk): cap the body while streaming instead of
// buffering/parsing whatever a lying/broken endpoint sends. An uncapped
// r.json() let one endpoint stream gigabytes into the tab holding the
// memory-only identity and OOM it. 1MB is >10x the largest legit answer.
async function rpcJson(r){
  if(r.body&&typeof r.body.getReader==='function'){
    const reader=r.body.getReader(),chunks=[];let total=0;
    for(;;){const{done,value}=await reader.read();if(done)break;
      total+=value.length;
      if(total>1000000){try{await reader.cancel()}catch{}
        throw new Error('RPC response too large')}
      chunks.push(value)}
    const buf=new Uint8Array(total);let off=0;
    for(const c of chunks){buf.set(c,off);off+=c.length}
    try{return JSON.parse(new TextDecoder().decode(buf))}
    catch{throw new Error('malformed RPC response')}}
  if(typeof r.text==='function'){const t=await r.text();
    if(t.length>1000000)throw new Error('RPC response too large');
    try{return JSON.parse(t)}catch{throw new Error('malformed RPC response')}}
  return r.json()} // stubbed/ancient fetch without a readable body
const rpcChainOk=new Set(); // endpoints proven to be chain 196 this session
async function rpcRaw(url,method,params){
  // A hanging RPC must not hold the busy lock (and the unexported identity)
  // hostage forever: 15s abort per endpoint attempt, like the precompile path.
  const ctl=typeof AbortController!=='undefined'?new AbortController():null;
  const t=setTimeout(()=>{if(ctl)ctl.abort()},15000);
  try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
      signal:ctl?ctl.signal:undefined,
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    if(!r.ok)throw new Error('RPC HTTP '+r.status);const j=await rpcJson(r);
    if(!j||typeof j!=='object'||Array.isArray(j)||j.jsonrpc!=='2.0'||j.id!==1)throw new Error('malformed RPC response');
    if(j.error){const m=(typeof j.error.message==='string'&&errText(j.error.message,120))||'unknown';
      const e=new Error('RPC error: '+m+decodeRevert(j.error.data));
      // An execution revert is deterministic: shopping it to the second RPC
      // could turn a reverting simulation into a passing one and waste gas.
      e.revert=j.error.code===3||/execution reverted|revert/i.test(m);throw e}
    return j.result}finally{clearTimeout(t)}}
// Lying-RPC quorum: a well-formed answer from one endpoint used to be
// trusted outright, so a lying primary could forge a verification, an
// anchor, a score or a passing simulation. Every read now asks BOTH
// endpoints in parallel and compares. Agreement is trusted; disagreement
// is retried once (chain state can move between the two answers) and then
// fails closed. One endpoint down degrades to single-source, counted in
// rpcDegraded so callers can say so instead of claiming full verification.
// A revert from one endpoint against success from the other is a
// disagreement, never a reason to shop the simulation to the success.
let rpcDegraded=0;
const rpcNoteSince=n=>rpcDegraded>n?
  '\nWarning: one X Layer RPC was unreachable, so part of this answer is single-source and was not cross-checked against the second RPC.':'';
// Budgeted: a lying endpoint returning a 60k-deep nested array (or a
// 100k-entry log set) used to stack-overflow the recursive comparison and
// leak "Maximum call stack size exceeded" into the verdict. Over-budget
// answers are simply not comparable, so they never agree (fail closed).
const normRpc=(v,depth,budget)=>{
  if(depth>32||--budget.n<0)throw new Error('RPC result too complex');
  if(typeof v==='string'){
    if(v.length>200000)throw new Error('RPC result too complex');
    return /^0x[0-9a-fA-F]*$/.test(v)?v.toLowerCase():v}
  // Order-preserving: eth_getLogs returns canonical chain order from both
  // endpoints, and sorting a huge (lying/broken) log set would freeze the
  // page exactly when the answer is least trustworthy.
  if(Array.isArray(v))return v.map(x=>normRpc(x,depth+1,budget));
  if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,normRpc(v[k],depth+1,budget)]));
  return v};
const normEq=(a,b)=>{try{
  return JSON.stringify(normRpc(a,0,{n:20000}))===
    JSON.stringify(normRpc(b,0,{n:20000}))}catch{return false}};
function rpcAgree(method,a,b){ // returns {ok,value} ; value is the merged answer
  if(method==='eth_blockNumber'){
    const hexOk=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(x);
    if(!hexOk(a)||!hexOk(b))return{ok:false};
    const x=BigInt(a),y=BigInt(b),d=x>y?x-y:y-x;
    // Parallel heads differ by a block or two; a large gap is a stale or
    // lying endpoint. Take the higher head so scans cover both claims.
    return d<=BigInt(120)?{ok:true,value:'0x'+(x>y?x:y).toString(16)}:{ok:false}}
  if(method==='eth_gasPrice'||method==='eth_getBalance'){
    // Advisory fee/balance reads: quantities may legitimately differ a
    // little between endpoints (price moved, a transfer landed), and
    // quantity encoding variants (0x0 vs 0x00) must not read as lies.
    // Merge conservatively: higher gas price, lower balance — never
    // claim a cheaper fee or a richer wallet than both endpoints
    // support. A wild gas-price gap is a stale/lying endpoint: fail
    // so the caller degrades to fee-unavailable.
    const qty=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{1,64}$/.test(x)?BigInt(x):null;
    const x=qty(a),y=qty(b);if(x===null||y===null)return{ok:false};
    if(method==='eth_getBalance')
      return{ok:true,value:'0x'+(x<y?x:y).toString(16)};
    const hi=x>y?x:y,lo=x>y?y:x;
    if(hi>lo*BigInt(4)&&hi-lo>BigInt(1000000000))return{ok:false};
    return{ok:true,value:'0x'+hi.toString(16)}}
  if(method==='eth_getTransactionByHash'){
    // Mempool visibility legitimately differs per node: one endpoint not
    // seeing a pending tx is not degradation or disagreement, take the
    // object. Extra fields (gasPrice, v, accessList) differ by client;
    // only identity fields must agree.
    if(a===null||b===null)return{ok:true,value:a===null?b:a};
    const pick=o=>({hash:o&&o.hash,nonce:o&&o.nonce,from:o&&o.from});
    return normEq(pick(a),pick(b))?{ok:true,value:a}:{ok:false}}
  if(method==='eth_getTransactionReceipt'||method==='eth_getBlockByNumber'){
    if(a===null||b===null)return(a===null&&b===null)?{ok:true,value:null}
      :{ok:true,value:a===null?b:a,degraded:true}; // one endpoint behind the other
    const pick=o=>method==='eth_getTransactionReceipt'?
      {status:o&&o.status,blockNumber:o&&o.blockNumber,transactionHash:o&&o.transactionHash,blockHash:o&&o.blockHash}
      :{number:o&&o.number,hash:o&&o.hash,timestamp:o&&o.timestamp};
    return normEq(pick(a),pick(b))?{ok:true,value:a}:{ok:false}}
  return normEq(a,b)?{ok:true,value:a}:{ok:false}}
// Settle both endpoint promises; if one succeeds and the other is still
// pending after a grace period, treat the pending one as unreachable
// (degraded) instead of holding the busy lock for its full 15s abort.
function settleBoth(promises,graceMs){
  return new Promise(resolve=>{
    const out=new Array(promises.length);let settled=0,grace=null,done=false;
    const finish=()=>{if(!done){done=true;clearTimeout(grace);resolve(out)}};
    promises.forEach((pr,i)=>Promise.resolve(pr).then(
      v=>{out[i]={status:'fulfilled',value:v}},
      e=>{out[i]={status:'rejected',reason:e}}).then(()=>{
        settled++;
        if(settled===promises.length)return finish();
        if(out.some(o=>o&&o.status==='fulfilled')&&!grace)
          grace=setTimeout(()=>{promises.forEach((_,j)=>{
            if(!out[j])out[j]={status:'rejected',reason:new Error('RPC timed out (quorum grace)')}});
            finish()},graceMs||2500)}))})}
async function rpcOnce(url,method,params){
  // Prove chain 196 per endpoint before first use this session: an
  // endpoint answering for another chain must never join the quorum.
  if(method!=='eth_chainId'&&!rpcChainOk.has(url)){
    const c=await rpcRaw(url,'eth_chainId',[]);
    if(typeof c!=='string'||c.toLowerCase()!=='0xc4')throw new Error('RPC endpoint is not chain 196');
    rpcChainOk.add(url)}
  const r=await rpcRaw(url,method,params);
  if(method==='eth_chainId'&&typeof r==='string'&&r.toLowerCase()==='0xc4')rpcChainOk.add(url);
  return r}
async function rpc(method,params){ // read-only quorum over both endpoints
  for(let attempt=0;attempt<2;attempt++){
    const res=await settleBoth(RPC_URLS.map(url=>rpcOnce(url,method,params)));
    const ok=res.filter(r=>r.status==='fulfilled'),bad=res.filter(r=>r.status==='rejected');
    if(ok.length===2){
      const agree=rpcAgree(method,ok[0].value,ok[1].value);
      if(agree.ok){if(agree.degraded)rpcDegraded++;return agree.value}
      if(attempt===0)continue; // state may have moved between answers; ask again
      const e=new Error('X Layer RPCs disagree on '+method+
        '; neither answer was trusted. Retry, and check the explorer if it persists.');
      e.disagreement=true;throw e}
    if(ok.length===1){
      if(bad[0].reason&&bad[0].reason.revert){
        // One endpoint says this call reverts, the other says it succeeds.
        if(attempt===0)continue;
        const e=new Error('X Layer RPCs disagree on '+method+
          ' (one reports a revert); nothing was trusted or sent.');
        e.disagreement=true;e.revert=true;throw e}
      rpcDegraded++;return ok[0].value}
    const revert=bad.find(r=>r.reason&&r.reason.revert);
    if(revert)throw revert.reason;
    throw new Error('could not reach X Layer RPC ('+
      (bad[0]&&bad[0].reason&&bad[0].reason.message||'network')+')')}}

async function ethCall(data,from,value,target){return rpc('eth_call',[{to:target||CONTRACT,data,from:from||undefined,
  value:value?'0x'+value.toString(16):undefined},'latest'])}
const wordsOf=h=>{h=String(h).replace(/^0x/,'');const w=[];for(let i=0;i+64<=h.length;i+=64)w.push(h.slice(i,i+64));return w};
async function requireChain196(){const c=await rpc('eth_chainId',[]);
  if(typeof c!=='string'||c.toLowerCase()!=='0xc4')throw new Error('RPC is not chain 196')}
const chain196=c=>c===196||(typeof c==='string'&&c.toLowerCase()==='0xc4');
// Wallets throw plain {code} objects as often as Errors; e.message alone
// printed "undefined" to the user. Normalise every wallet failure here.
async function wreq(method,params,outId){
  const eth=walletProvider||window.ethereum;
  if(!eth||typeof eth.request!=='function')throw new Error('No wallet found in this browser. Install a wallet extension or open QuantVault in a wallet browser, then connect.');
  // A hanging wallet prompt holds the busy lock by design: releasing it
  // would invite a double-send. What must not happen is silence. After 5s
  // (then 20s, 45s, every 45s) say what is being waited on, where to look,
  // and that the lock is deliberate. No timeout cancels the request: a
  // send the wallet later approves must never look like it never happened.
  const t0=Date.now();let waitTimer=null;
  const remind=()=>{
    const secs=Math.round((Date.now()-t0)/1000);
    const st=$( (outId||'mintOut')+'Status');
    if(st){announce(st,'Still waiting for your wallet ('+method+', '+secs+'s). '+
        'Open your wallet and check for a pending request. QuantVault stays locked '+
        'meanwhile so nothing can be sent twice.'+
        (method==='eth_sendTransaction'?
          ' If you already approved, do not retry: check your wallet activity, the transaction may still submit.':''),false)}
    waitTimer=setTimeout(remind,secs<20?15000:45000)};
  waitTimer=setTimeout(remind,5000);
  try{return await eth.request(params===undefined?{method}:{method,params})}
  catch(e){const code=e&&e.code;
    const cleaned=e&&typeof e.message==='string'?errText(e.message,240):'';
    const msg=cleaned||(code===4001?'User rejected the request in the wallet.'
      :code===-32002?'A wallet request is already pending. Open your wallet to finish it.'
      :'Wallet request failed'+(code!==undefined?' (code '+errText(code,32)+')':'')+'.');
    const err=new Error(msg);err.code=code;throw err}
  finally{clearTimeout(waitTimer)}}
// EIP-1193 events: the wallet pushes account/chain/disconnect changes.
// Without subscribing, the page kept claiming "Wallet connected Account: A"
// after the user switched away — and eth_accounts can still LIST A as
// authorized after the active account became B, so the pre-send re-read
// passed and a send went out from the switched-away account.
// accountsChanged is the only active-account signal. Idle: clear the
// connection at once. Mid-operation: queue the invalidation —
// assertWalletCurrent fails closed on it before any send, and busy()'s
// finally applies it after a verdict that already stands (receipt poll).
const walletEventsBound=new Set();
function walletEventChanged(note){
  if(!walletAddr)return;
  if(busyOp){walletStaleNote=note;return}
  walletAddr=null;out('mintOut',note+' Connect again to continue.','bad')}
function applyWalletStale(){
  if(!walletStaleNote)return;
  const note=walletStaleNote;walletStaleNote='';
  if(walletAddr){walletAddr=null;
    announce($('mintOutStatus'),note+' Connect again to continue.',true)}}
function bindWalletEvents(provider){
  if(!provider||typeof provider.on!=='function'||walletEventsBound.has(provider))return;
  walletEventsBound.add(provider);
  try{
    provider.on('accountsChanged',accts=>{
      if(provider!==walletProvider||!walletAddr)return;
      const next=Array.isArray(accts)&&isAddr(accts[0])?accts[0]:null;
      if(next&&next.toLowerCase()===walletAddr.toLowerCase())return;
      walletEventChanged(next?'Wallet account changed since connecting.':'Wallet disconnected.')});
    provider.on('chainChanged',chain=>{
      if(provider!==walletProvider||!walletAddr||chain196(chain))return;
      walletEventChanged('Wallet left X Layer mainnet (chain 196).')});
    provider.on('disconnect',()=>{
      if(provider!==walletProvider||!walletAddr)return;
      walletEventChanged('Wallet disconnected.')});
  }catch{/* a wedged on() must not break connecting; pre-send re-reads remain */}}
async function connectWallet(outId){
  if(!walletProvider){
    // Re-discover at click time: wallets inject late, and one that only
    // announces when asked must not be missed. With several wallets and no
    // explicit pick yet, connecting to the first listed would be a silent
    // choice (the hijack default): show the picker and stop.
    discoverWallets();
    if(discoveredWallets.length>1&&!walletPickTouched)
      throw new Error('More than one wallet was found in this browser. Pick the wallet to connect above, then connect again.');
    const sel=$('walletPick');
    const chosen=discoveredWallets.find(w=>sel&&w.key===sel.value)||discoveredWallets[0];
    if(chosen){walletProvider=chosen.provider;walletName=chosen.label}
    else if(window.ethereum&&typeof window.ethereum.request==='function'){
      walletProvider=window.ethereum;walletName='Browser wallet'}}
  bindWalletEvents(walletProvider);
  let chain=await wreq('eth_chainId',undefined,outId);
  if(!chain196(chain)){
    try{await wreq('wallet_switchEthereumChain',[{chainId:'0xc4'}],outId)}
    catch(e){if(e&&e.code===4902)await wreq('wallet_addEthereumChain',[{chainId:'0xc4',
      chainName:'X Layer Mainnet',nativeCurrency:{name:'OKB',symbol:'OKB',decimals:18},
      rpcUrls:['https://rpc.xlayer.tech'],blockExplorerUrls:[EXPLORER]}],outId);
      else throw new Error('Wallet is not on X Layer mainnet (chain 196). Switch network in your wallet, then connect again.')}
    // A resolved switch/add does not prove the wallet moved: some wallets
    // add the chain without switching. Re-read before claiming connected,
    // or a later send goes out on whatever chain the wallet is really on.
    chain=await wreq('eth_chainId',undefined,outId);
    if(!chain196(chain))throw new Error('Wallet is still not on X Layer mainnet (chain 196) after switching. Switch network in your wallet, then connect again.')}
  const accts=await wreq('eth_requestAccounts',undefined,outId);
  if(!Array.isArray(accts)||!isAddr(accts[0]))throw new Error('Wallet returned no account.');
  if(!chain196(await wreq('eth_chainId',undefined,outId)))
    throw new Error('Wallet left X Layer mainnet (chain 196) while connecting. Switch network in your wallet, then connect again.');
  walletAddr=accts[0];walletStaleNote=''; // this read is newer than any queued event
  return walletAddr}
// The wallet can change chain or account after connecting (including while
// the in-app confirm dialog is open). Sending then would put value on the
// wrong chain, or from an account the preview never showed. Re-verify both
// immediately before every send.
async function assertWalletCurrent(outId){
  if(walletStaleNote){const note=walletStaleNote;walletStaleNote='';walletAddr=null;
    throw new Error(note+' Nothing was sent. Connect again, then retry.')}
  if(!chain196(await wreq('eth_chainId',undefined,outId)))
    throw new Error('Wallet is no longer on X Layer mainnet (chain 196). Nothing was sent. Switch network in your wallet, then try again.');
  let accts;try{accts=await wreq('eth_accounts',undefined,outId)}
  catch(e){throw new Error('Could not confirm the wallet account ('+e.message+'). Nothing was sent.')}
  if(!Array.isArray(accts)||!accts.some(a=>typeof a==='string'&&a.toLowerCase()===walletAddr.toLowerCase())){
    const old=walletAddr;walletAddr=null;
    throw new Error('Wallet account changed since connecting ('+old+' is no longer the active account). Nothing was sent. Connect again, then retry.')}
  walletStaleNote=''}
// Block time is only trusted when the block is the one asked for and the
// timestamp is a plausible hex quantity. A huge/future/zero/malformed value
// must degrade to "unavailable", never throw after a confirmed send or
// print a forged 1970/2030 "trusted" time.
function blockTimeISO(blk,expectNumber,expectHash){
  if(!blk||typeof blk!=='object'||Array.isArray(blk))return null;
  if(expectNumber&&(typeof blk.number!=='string'||blk.number.toLowerCase()!==String(expectNumber).toLowerCase()))return null;
  if(expectHash&&(typeof blk.hash!=='string'||blk.hash.toLowerCase()!==String(expectHash).toLowerCase()))return null;
  if(typeof blk.timestamp!=='string'||!/^0x[0-9a-fA-F]{1,16}$/.test(blk.timestamp))return null;
  const s=BigInt(blk.timestamp);
  if(s<BigInt(Date.UTC(2024,0,1)/1000)||s>BigInt(Math.floor(Date.now()/1000)+300))return null;
  return new Date(Number(s)*1000).toISOString()}
// True from the moment the user confirms a send until it confirms or
// fails: leaving then loses the hash/status while the wallet may still
// submit, so beforeunload warns (see the guard below) even when the seed
// is backed up. The confirm preview itself is not guarded: nothing has
// been sent yet, reloading there is a safe escape.
let txInFlight=false;
// Fee/balance quote for the confirm preview. Gas units alone told the
// user nothing about cost: the preview never priced the fee in OKB,
// never showed the wallet balance, and a license above the balance
// (or a gas-price spike under the open dialog) was only discovered
// as a wallet rejection. Advisory only: malformed/unreachable reads
// degrade to null fields and never block a send by themselves; the
// one hard block is a successfully-read balance below the value.
async function feeQuote(gasUnits){
  const qty=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{1,64}$/.test(x)?BigInt(x):null;
  let gasPrice=null,balance=null;
  try{gasPrice=qty(await rpc('eth_gasPrice',[]))}catch{}
  try{balance=qty(await rpc('eth_getBalance',[walletAddr,'latest']))}catch{}
  return{gasPrice,balance,
    fee:gasUnits!==null&&gasPrice!==null?gasUnits*gasPrice:null}}
// Multi-tab guard: busyOp locks one tab only. Two tabs could both
// preview the same anchor/license, and while tab A's wallet prompt or
// receipt poll was pending (first tx unmined, simulation still passing)
// tab B could confirm a duplicate payment. A Web Lock held for the
// whole preview->confirm->receipt span makes the second tab fail
// closed with an explanation; closing the holding tab releases it, so
// there is no stale lease. Browsers without Web Locks keep the old
// behaviour (documented residual); the confirm-time re-simulation
// still catches a duplicate that has already mined.
async function sendTx(outId,label,data,value,previewLines,target){
  if(navigator.locks&&navigator.locks.request)
    return navigator.locks.request('quantvault-send',{ifAvailable:true},lock=>{
      if(!lock)throw new Error('Another QuantVault tab is already sending a transaction, or has a send preview open. Finish or cancel it in that tab first, then try again here. Nothing was sent from this tab.');
      return sendTxInner(outId,label,data,value,previewLines,target)});
  return sendTxInner(outId,label,data,value,previewLines,target)}
async function sendTxInner(outId,label,data,value,previewLines,target){target=target||CONTRACT;
  const degradedAtStart=rpcDegraded;
  if(!walletAddr)await connectWallet(outId);
  await assertWalletCurrent(outId);
  await requireChain196();
  // Simulate first: a reverting call never reaches the wallet.
  try{await ethCall(data,walletAddr,value,target)}
  catch(e){throw new Error(label+' would fail onchain ('+e.message+'). Nothing was sent.')}
  let gas=null;try{const g=await wreq('eth_estimateGas',
    [{from:walletAddr,to:target,data,value:'0x'+value.toString(16)}],outId);
    // A malformed estimate must degrade to "unavailable", not kill the send
    // in BigInt() before the preview the user is meant to approve.
    if(typeof g==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(g))gas=g}catch{}
  const gasUnits=gas?BigInt(gas):null;
  const quote=await feeQuote(gasUnits);
  if(quote.balance!==null&&quote.balance<value)
    throw new Error('Insufficient OKB: wallet balance '+fmtOKB(quote.balance)+
      ' OKB is below the '+fmtOKB(value)+' OKB value of this transaction. '+
      'Nothing was sent. Top up the wallet, then try again.');
  const preview=previewLines.concat([
    'Contract: '+target,'From: '+walletAddr,'Value: '+fmtOKB(value)+' OKB',
    gas?'Estimated gas: '+gasUnits.toString()+' units':'Gas estimate unavailable; wallet will estimate.',
    quote.fee!==null?'Estimated network fee: ~'+fmtOKB(quote.fee)+
      ' OKB (gas estimate x current gas price; wallet sets the final fee)'
      :'Estimated network fee: unavailable; check the fee in your wallet before approving.',
    quote.balance!==null?'Wallet balance: '+fmtOKB(quote.balance)+' OKB'
      :'Wallet balance: unavailable; check it in your wallet before approving.',
    ...(quote.fee!==null?['Estimated total: '+fmtOKB(value+quote.fee)+' OKB']:[]),
    ...(quote.balance!==null&&quote.fee!==null&&quote.balance<value+quote.fee?
      ['Warning: your balance may not cover the value plus the estimated fee. '+
       'The wallet may reject this, or the fee may come in lower; top up to be safe.']:[]),
    'Simulation passed, and is re-checked when you confirm in case chain state changed. Your wallet will ask you to confirm.'+
    (rpcDegraded>degradedAtStart?
      '\nWarning: one X Layer RPC was unreachable, so the simulation is single-source and was not cross-checked.':'')]).join('\n');
  out(outId,'Transaction preview\n'+preview);
  if(!await askConfirm('Send this transaction?',preview))throw new Error('Cancelled before sending. Nothing was sent.');
  // Dialog closed and the invoking button is busy-disabled, so focus fell to
  // BODY; land keyboard users on the output region where Sent/confirmation
  // appears instead of restarting Tab order during the receipt poll.
  if($(outId))$(outId).focus();
  txInFlight=true;
  try{
  await assertWalletCurrent(outId); // chain/account may have flipped under the dialog
  // Contract state may have moved under the dialog too: the preview was
  // simulated before it opened, and it can sit open indefinitely — the
  // work gets anchored from another tab, the license already bought,
  // the withdraw pending drained by a third party (anyone may trigger
  // it), a rotation vetoed. Sending then burns gas on a known revert.
  // Re-simulate at confirm time and fail closed: a revert/disagreement
  // means the preview is stale; unreachable RPCs mean it cannot be
  // re-checked. Either way nothing is sent and the user retries with a
  // fresh preview. (State can still move between this check and
  // inclusion; that residual is the mempool's, not the dialog's.)
  try{await ethCall(data,walletAddr,value,target)}
  catch(e){throw new Error((e.revert||e.disagreement)
    ?label+' would fail onchain now ('+e.message+'). Chain state changed '+
     'while the preview was open, so the preview no longer applies. '+
     'Nothing was sent. Check the current state, then try again for a fresh preview.'
    :'Could not re-check this transaction before sending ('+e.message+'). '+
     'Nothing was sent. Retry when the connection is back.')}
  // Economics can move under the dialog too: balance drained below the
  // value, or the gas price spiked so the approved fee estimate no
  // longer applies. Re-quote and fail closed on either; an unreadable
  // re-quote degrades to the wallet's own checks, as at preview time.
  const requote=await feeQuote(gasUnits);
  if(requote.balance!==null&&requote.balance<value)
    throw new Error('Insufficient OKB now: wallet balance '+fmtOKB(requote.balance)+
      ' OKB is below the '+fmtOKB(value)+' OKB value; it changed while the '+
      'preview was open. Nothing was sent. Top up, then try again for a fresh preview.');
  if(quote.fee!==null&&requote.fee!==null&&
     requote.fee>quote.fee*BigInt(2)+BigInt('100000000000000'))
    throw new Error('The estimated network fee rose from ~'+fmtOKB(quote.fee)+
      ' OKB to ~'+fmtOKB(requote.fee)+' OKB while the preview was open, so '+
      'the preview no longer applies. Nothing was sent. Try again for a fresh preview.');
  const hash=await wreq('eth_sendTransaction',
    [{from:walletAddr,to:target,data,value:'0x'+value.toString(16)}],outId);
  if(typeof hash!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw new Error('Wallet returned an invalid transaction hash. Check your wallet activity before retrying: a transaction may still have been submitted.');
  out(outId,'Sent: '+hash+'\n'+EXPLORER+'/tx/'+hash+'\nWaiting for confirmation...');
  let deadline=Date.now()+120000; // wall-clock bound: a slow RPC cannot stretch this past 2 minutes
  // A first-seen receipt is not final: a reorg can remove it, move it to
  // another block, or flip its status, and declaring ANCHORED (or
  // "reverted", inviting a duplicate payment) on one sighting reports a
  // chain state that may not survive. Require the identical receipt
  // (status + block + blockHash) on two consecutive polls; a vanished or
  // changed receipt resets the count and polling continues.
  // Timer throttling: in a hidden tab the 2s poll sleep can be suspended
  // far past the deadline, so the first sighting may land at/after it.
  // Without a grace extension the loop then exited before the confirming
  // poll and reported a seen-in-block tx (success or revert) as generic
  // "not confirmed", inviting a duplicate resend. One bounded 10s
  // extension, granted once, guarantees the confirming poll runs;
  // flapping/vanishing receipts cannot extend it further. A detected
  // suspension gap (>10s for a 2s sleep) earns its own one-time 10s
  // extension even if the wake poll sees no receipt yet: zero polls
  // ran while frozen, so the frozen time was not waiting time.
  let seen=null,poll=0,txNonce=null,txSeen=false,unknownStreak=0,note='',graceUsed=false,gapGraceUsed=false;
  while(Date.now()<deadline){const sleepStart=Date.now();
    await new Promise(r=>setTimeout(r,2000));poll++;
    if(!gapGraceUsed&&Date.now()-sleepStart>10000&&deadline-Date.now()<10000){
      gapGraceUsed=true;deadline=Date.now()+10000}
    const rc=await rpc('eth_getTransactionReceipt',[hash]).catch(()=>null);
    // Only a well-formed receipt for THIS hash counts: a malformed,
    // foreign, or hashless receipt must never read as success.
    if(rc&&typeof rc==='object'&&!Array.isArray(rc)&&(rc.status==='0x0'||rc.status==='0x1')&&
       typeof rc.blockNumber==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(rc.blockNumber)&&
       typeof rc.transactionHash==='string'&&rc.transactionHash.toLowerCase()===hash.toLowerCase()){
      const key=rc.status+'|'+rc.blockNumber.toLowerCase()+'|'+
        (typeof rc.blockHash==='string'?rc.blockHash.toLowerCase():'');
      if(key!==seen){seen=key;
        if(!graceUsed&&deadline-Date.now()<10000){
          graceUsed=true;deadline=Date.now()+10000}
        out(outId,'Sent: '+hash+'\n'+EXPLORER+'/tx/'+hash+
          '\nSeen in block '+BigInt(rc.blockNumber).toString()+
          '; waiting for it to stick (reorg check)...');continue}
      if(rc.status==='0x0')throw new Error('Transaction reverted onchain: '+EXPLORER+'/tx/'+hash);
      const blk=await rpc('eth_getBlockByNumber',[rc.blockNumber,false]).catch(()=>null);
      // The block at that height may have been replaced since the
      // receipt; its time is only the anchor time if it is the
      // receipt's block.
      return{hash,block:rc.blockNumber,timestamp:blockTimeISO(blk,rc.blockNumber,
        typeof rc.blockHash==='string'&&/^0x[0-9a-fA-F]{64}$/.test(rc.blockHash)?rc.blockHash:undefined)}}
    if(seen!==null){seen=null;note='';
      out(outId,'Sent: '+hash+'\n'+EXPLORER+'/tx/'+hash+
        '\nReceipt disappeared (possible reorg); waiting for it to reappear...')}
    // Mempool lifecycle, checked on alternate polls: a hash that never
    // gets a receipt is not one thing. Speed-up/cancel in the wallet
    // replaces it (same nonce, new hash — the original will NEVER
    // confirm, and the replacement may already have completed the
    // action, so a generic "not confirmed" invites a duplicate resend);
    // an earlier pending tx can block its nonce; it can be dropped; or
    // the RPCs may never have seen it. Advisory only: malformed,
    // foreign or disagreeing answers change nothing, and only a
    // nonce proven consumed by a different tx stops the wait early.
    if(poll%2===1){
      const[tx,countRaw]=await Promise.all([
        rpc('eth_getTransactionByHash',[hash]).catch(()=>undefined),
        rpc('eth_getTransactionCount',[walletAddr,'latest']).catch(()=>undefined)]);
      const count=typeof countRaw==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(countRaw)?
        BigInt(countRaw):null;
      const validTx=tx&&typeof tx==='object'&&!Array.isArray(tx)&&
        typeof tx.hash==='string'&&tx.hash.toLowerCase()===hash.toLowerCase()&&
        typeof tx.from==='string'&&tx.from.toLowerCase()===walletAddr.toLowerCase()&&
        typeof tx.nonce==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(tx.nonce);
      let next=note;
      if(validTx){txSeen=true;txNonce=BigInt(tx.nonce);unknownStreak=0;
        next=count!==null&&count<txNonce&&tx.blockNumber===null?
          'This transaction is queued behind an earlier pending transaction from your account (its nonce is '+
          txNonce+', your account is at nonce '+count+'). Do not resend: both could mine and duplicate this action. '+
          'Speed up or cancel the earlier transaction in your wallet, then keep waiting here.':''}
      else if(tx===null){unknownStreak++;
        if(txSeen&&unknownStreak>=2&&count!==null&&txNonce!==null&&count>txNonce)
          throw new Error('Transaction was replaced or cancelled in your wallet: nonce '+txNonce+
            ' was used by a different transaction, so the original hash will never confirm. '+
            'Check your wallet activity before doing anything else: a speed-up replacement may already have '+
            'completed this action, and resending could duplicate it. Original transaction: '+EXPLORER+'/tx/'+hash);
        if(unknownStreak>=2&&!txSeen)
          next='X Layer RPCs do not see this transaction yet. It may still be propagating, or it may only exist in your '+
          'wallet. Do not resend: check your wallet activity. Still waiting...';
        else if(unknownStreak>=2&&count!==null&&count===txNonce)
          next='X Layer RPCs no longer see this transaction and its nonce ('+txNonce+') is still unused, so it may have '+
          'been dropped from the mempool. Your wallet may still resubmit it, so do not resend yet: check your '+
          'wallet activity first. Still waiting in case it reappears...'}
      if(next!==note){note=next;

        out(outId,'Sent: '+hash+'\n'+EXPLORER+'/tx/'+hash+'\n'+(note||'Waiting for confirmation...'))}}}
  throw new Error('Sent but not confirmed within 2 minutes. '+
    (seen?'It was seen in a block but the receipt did not stick (possible reorg); do not resend until you check. ':'')+
    (note?note+' ':'')+'Check '+EXPLORER+'/tx/'+hash)
  }finally{txInFlight=false}}

const STATE=['gen','exportSeed','copySeed','restore','sign','copyProof','shareProof','verify','tamper','onchain','mint','passport','clearFile','connectWallet','anchorBtn','buyLicense','checkAnchor','exportEnc','copyEnc','restoreEnc','readPassport','withdrawBtn','coinBtn','rotPropose','rotApprove','rotCancel','rotExecute','rotRead'];
// Status line only, without overwriting the output region (copying the seed/proof
// must not erase the seed/proof being copied). On a phone, long-press selection of
// 64 hex chars or ~10.5k of proof JSON inside a scrollable div is not a save path.
// Progress updates (anchor event scan: one per 10-chunk wave, hundreds of
// waves on a full scan) update the visible text every wave but announce at
// most once per 10% bucket — otherwise the live region floods the reader
// and the final verdict queues behind hundreds of progress messages.
const progressBucket={};
const status=(id,msg,bad)=>{const st=$(id+'Status');if(!st)return;
  const m=!bad&&/^Searching anchor events \([^)]*\): (\d+) of (\d+)/.exec(msg);
  if(m){const bucket=Math.floor(10*Number(m[1])/Math.max(1,Number(m[2])));
    if(progressBucket[id]===bucket){st.setAttribute('aria-live','off');st.textContent=msg;return}
    progressBucket[id]=bucket}
  else delete progressBucket[id];
  announce(st,msg,bad)};
// Copy/share are async but hold no busy lock, so a slow clipboard write or
// share sheet can complete after the identity/proof was replaced or another
// copy started. One copy/share at a time (out-of-order completions left the
// seed in the clipboard under a "proof copied" status), and every handler
// snapshots what it copied: a stale completion must never mark the NEW
// identity backed up or claim the NEW proof was copied/shared.
let copyBusy=false;
const copyStart=outId=>{if(copyBusy){status(outId,'Wait for the current copy or share to finish, then try again.',true);return false}
  copyBusy=true;return true};
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch{}
  // Fallback: a temporary textarea holding the seed/proof. Keep it out of
  // the accessibility tree and restore the focus/selection it steals.
  const prev=document.activeElement;
  const sel=prev&&typeof prev.selectionStart==='number'?[prev.selectionStart,prev.selectionEnd]:null;
  const ta=document.createElement('textarea');ta.value=t;ta.readOnly=true;ta.tabIndex=-1;
  ta.setAttribute('aria-hidden','true');
  ta.style.position='fixed';ta.style.opacity='0';
  document.body.append(ta);ta.select();let ok=false;try{ok=document.execCommand('copy')}catch{}ta.remove();
  if(prev&&prev!==document.body&&document.contains(prev)&&prev.focus){prev.focus();
    if(sel&&prev.setSelectionRange)try{prev.setSelectionRange(sel[0],sel[1])}catch{}}
  return ok}
async function readBytes(f){ // name the escape: the broken file stays selected
  const fail=()=>new Error('could not read the selected file. Choose the file again, or clear the file and paste text instead.');
  if(f.arrayBuffer){try{return new Uint8Array(await f.arrayBuffer())}catch{throw fail()}}
  return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(new Uint8Array(r.result));
    r.onerror=()=>rej(fail());r.readAsArrayBuffer(f)})} // Blob.arrayBuffer is Safari 14+
let seed,keys,proof,works=0,seedSaved=true,proofSaved=true,pendingFile=null,lastEncBlob=null,seedHideTimer=null; // dropped file held directly when DataTransfer ctor is unavailable (older Safari) // nothing exists only in this page until a seed is generated
// Field-confusion guard: the backup seed (64 hex) looks exactly like the
// public values around it (fingerprint, work ID, hash title), so a paste
// or drag of the displayed seed into a public field is a plausible slip
// with permanent consequences (proof copies, onchain coin/fingerprint,
// RPC work-ID lookup). The exact current seed is refused in every
// public-bound field, however it is dressed up (0x, uppercase, embedded
// in a URL or sentence, spaced bytes): stripping non-hex and looking
// for the seed sequence catches all of those, and a match can only be
// the seed itself. Text/file CONTENT is hash-only and is not checked.
const seedIn=value=>{if(!seed||typeof value!=='string')return false;
  return value.toLowerCase().replace(/[^0-9a-f]/g,'').includes(hex(seed))};
const seedShaped=value=>/^(0x)?[0-9a-fA-F]{64}$/.test(String(value||'').trim());
// Ctrl/Cmd+A is scoped to the output region (selection-scope round),
// but the native context menu / long-press "Select all" is not: it
// selects the whole page, so copying or dragging that selection to
// share a proof silently carries the displayed backup seed with it.
// Guard the exit, not the menu (long-press Paste into fields must
// keep working): a copy/cut/drag whose selection contains the seed
// but is not confined to the seed's own region is redacted and
// warned about. A selection confined to #idOut is the deliberate
// manual-backup path and stays exact, as do copies from fields
// (including the copyText fallback textarea) and the Copy buttons,
// which write state directly and never pass through here.
const seedExitGuard=verb=>e=>{
  if(!seed)return;
  const t=e.target;
  if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'))return;
  const sel=getSelection();
  if(!sel||sel.isCollapsed)return;
  const text=String(sel);
  if(!seedIn(text))return;
  const idOut=$('idOut');
  const inside=n=>{const el=n&&(n.nodeType===1?n:n.parentElement);
    return !!(el&&idOut&&idOut.contains(el))};
  if(inside(sel.anchorNode)&&inside(sel.focusNode))return;
  const redacted=text.replace(new RegExp(hex(seed),'gi'),'[backup seed removed]');
  const dt=e.clipboardData||e.dataTransfer;
  if(dt&&redacted!==text){dt.setData('text/plain',redacted);
    if(verb==='dragged')dt.setData('text/html',
      redacted.replace(/&/g,'&amp;').replace(/</g,'&lt;'));
    // preventDefault on dragstart would cancel the drag outright;
    // setting the data already replaces the default drag payload.
    else e.preventDefault()}
  // redacted===text means a dressed-up form (spaced bytes): fail
  // closed, the clipboard/drag keeps its previous content.
  else e.preventDefault();
  status('idOut','Your selection included the backup seed, so it was '+
    'removed from what you '+verb+'. Copying a proof must never carry '+
    'the seed: use "Copy proof" for the proof, and copy the seed only '+
    'from its own box in Step 1 when you mean to back it up.',true)};
document.addEventListener('copy',seedExitGuard('copied'));
document.addEventListener('cut',seedExitGuard('copied'));
document.addEventListener('dragstart',seedExitGuard('dragged'));
async function identity(s,restored){
  if(!(s instanceof Uint8Array)||s.length!==32)throw new Error('Seed must be 32 bytes (64 hex chars)');
  const seq=++identitySeq;
  const newKeys=ml_dsa65.keygen(s); // keygen first: a throw must not pair a new seed with old keys
  if(seed&&seed!==s)seed.fill(0);
  if(keys&&keys.secretKey)keys.secretKey.fill(0);
  seed=s;keys=newKeys;proof=undefined;works=0;seedSaved=!!restored;proofSaved=true;lastEncBlob=null;
  clearTimeout(seedHideTimer);
  // Outputs from the previous identity are stale the moment it is replaced: a displayed
  // proof/passport the app no longer holds would mislead (verify/mint already refuse).
  for(const[id,msg]of[['signOut','Nothing signed yet.'],['verifyOut','Sign something first.'],
    ['mintOut','No license record yet.'],['passOut','No passport yet.']]){
    $(id).textContent=msg;const st=$(id+'Status');if(st)st.textContent=''}
  const fp='qv1_'+(await sha(keys.publicKey)).slice(0,32);
  if(seq!==identitySeq)return fp; // a newer identity superseded this one while hashing
  out('idOut',`Identity ready\nFingerprint: ${fp}\nContract fingerprint: 0x${hex(keccak_256(keys.publicKey))}\nPublic key: ${keys.publicKey.length} bytes (ML-DSA-65)`,'ok');return fp}
// Identity/proof live only in memory (no web storage by design), so replacing or
// leaving the page destroys anything not backed up. Guard both exits.
const confirmOverwrite=async()=>!seed||(seedSaved&&!works)||await askConfirm(
  'Replace the current identity?',
  (!seedSaved?'Its backup seed was never exported, so it cannot be recovered. ':'')+
  (works?`${works} signed work(s) and the current proof will be cleared.`:'The current identity will be replaced.'),
  'Replace identity','Cancel: keep current identity');
// Leave guard (Back/swipe-back, reload, tab close, same-tab link):
// prompt exactly when leaving destroys something that exists only in
// this page -- an unexported seed, a proof never copied/shared (the
// re-sign dialog already treats it as must-not-lose, but Back used to
// discard it silently once the seed was backed up), an in-flight
// send, or a pending confirm decision (desktop history-Back does not
// close a modal dialog, it abandons the app under it; Stay must
// leave the dialog open). Clean/saved state leaves with no prompt.
addEventListener('beforeunload',e=>{if((seed&&!seedSaved)||(proof&&!proofSaved)||txInFlight||confirmResolve){e.preventDefault();e.returnValue=''}});
// Browser form restoration resurrects typed field values on back/forward
// navigation even though identity/proof are memory-only and gone: guardian
// addresses and sealed text reappeared on a fresh page. Reset every control
// to its shipped default on a fresh pageshow (initial load included;
// nothing legit is typed before it). A bfcache restore (persisted) is the
// opposite state: the frozen heap returns with identity/proof/seed display
// intact, so resetting only the fields protects nothing and silently
// reverted the anchor price/royalty to defaults under a retained proof —
// keep the fields there, clearing only the secret entry fields.
// autocomplete="off" + password-manager ignore hints in the markup cover
// form-history suggestions and manager cross-filling.
addEventListener('pageshow',e=>{
  if(e.persisted){for(const id of['importSeed','encPass']){
    clearField(id)}return}
  const d={title:'My work',price:'0.01',royalty:'10'};
  for(const id of['importSeed','encPass','encBackup','title','text','proofIn','price',
    'royalty','workId','coin','guardians','rotOld','rotNew','rotOldFp','rotNewFp']){
    clearField(id,d[id]||'')}
  applyShared();applyLaunch()}); // share/file intakes survive the reset; autofill does not
$('gen').onclick=()=>busy('identity','gen',STATE,async()=>{try{
  if(!globalThis.crypto?.getRandomValues)
    return out('idOut','Secure random is unavailable in this browser, so no identity can be generated here. Use a current browser over https.','bad');
  if(!await confirmOverwrite())return;
  await identity(crypto.getRandomValues(new Uint8Array(32)),false)}catch(e){out('idOut','Failed: '+e.message,'bad')}});
// Displaying the seed is not saving it (same rule as the encrypted
// path): seedSaved stays false until Copy actually completes, so the
// leave/overwrite warnings stay armed for a user who only looked.
// The display auto-hides after 60s and when the tab is hidden/left:
// a seed left in the output indefinitely leaks to screen-share, a
// later print, or a bfcache restore long after export.
function hideSeedDisplay(){
  clearTimeout(seedHideTimer);
  const el=$('idOut');
  if(el&&el.textContent.startsWith('BACKUP SEED'))
    out('idOut','Backup seed hidden for safety. The identity is still loaded; use Export backup to view the seed again.')}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hideSeedDisplay()});
addEventListener('pagehide',hideSeedDisplay);
$('exportSeed').onclick=()=>{if(!seed)return out('idOut','Generate identity first.','bad');
  out('idOut','BACKUP SEED (keep secret, anyone with it owns this identity): '+hex(seed)+
    '\nThis display hides itself after 60 seconds or when you leave this tab. '+
    'Showing the seed is not saving it: until you copy it with "Copy backup seed" '+
    '(or store an encrypted backup), this page will keep warning before you leave or replace the identity.',
    undefined,undefined,'Backup seed shown in identity output. Keep it secret.');
  clearTimeout(seedHideTimer);seedHideTimer=setTimeout(hideSeedDisplay,60000)};
$('copySeed').onclick=async()=>{if(busyOp)return status('idOut','Wait for the current operation to finish, then copy.',true);
  if(!seed)return out('idOut','Generate identity first.','bad');
  if(!copyStart('idOut'))return;
  const seq=identitySeq,s=seed;
  try{if(await copyText(hex(s))){
      if(seq===identitySeq&&seed===s){seedSaved=true;
        status('idOut','Backup seed copied. Paste it somewhere safe, then clear your clipboard: anything copied can be read by other apps.')}
      else status('idOut','Copied the previous identity\'s backup seed. That does not back up the current identity: copy its seed too.',true)}
    else status('idOut','Copy failed. Use Export backup and save the seed shown.',true)}
  finally{copyBusy=false}};
$('restore').onclick=()=>{let s;try{s=unhex($('importSeed').value.trim().replace(/-/g,'')); // hyphen-grouped transcription
    if(s.length!==32)throw new Error('Seed must be 32 bytes (64 hex chars)')}
  catch(e){return out('idOut','Restore failed: '+(e.message==='invalid hex'
    ?'that is not a backup seed. Paste the 64 hex characters from Export backup (32 bytes); spaces and hyphens between groups are fine, extra text is not.'
    :e.message),'bad','importSeed')}
  busy('identity','restore',STATE,async()=>{try{
    if(!await confirmOverwrite()){clearField('importSeed');return out('idOut','Restore cancelled. Current identity kept. The pasted seed was cleared from the field.')}
    await identity(s,true);clearField('importSeed')}
    catch(e){out('idOut','Restore failed: '+e.message,'bad','importSeed')}})};

// Encrypted seed backup: scrypt (N=2^17,r=8,p=1) + AES-256-GCM via WebCrypto.
// The passphrase never leaves the page; a weak passphrase is the weak point.
const b64=b=>btoa(String.fromCharCode(...b));
const unb64=t=>new Uint8Array([...atob(t)].map(c=>c.charCodeAt(0)));
const isCanonB64=t=>typeof t==='string'&&t.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(t)&&
  (()=>{try{return b64(unb64(t))===t}catch{return false}})();
// Passphrase bytes: NFC-normalised so the same passphrase typed on an OS that
// decomposes accents still restores. Lone surrogates are encoded as their own
// 3-byte sequences instead of TextEncoder's U+FFFD, so distinct passphrases
// cannot collide. Normal text encodes exactly as UTF-8.
function passBytes(pass){
  const t=pass.normalize('NFC'),out=[];
  for(let i=0;i<t.length;i++){let cp=t.codePointAt(i);
    if(cp>0xFFFF)i++;
    else if(cp>=0xD800&&cp<=0xDFFF){/* lone surrogate: keep distinct */}
    if(cp<0x80)out.push(cp);
    else if(cp<0x800)out.push(0xC0|(cp>>6),0x80|(cp&63));
    else if(cp<0x10000)out.push(0xE0|(cp>>12),0x80|((cp>>6)&63),0x80|(cp&63));
    else out.push(0xF0|(cp>>18),0x80|((cp>>12)&63),0x80|((cp>>6)&63),0x80|(cp&63))}
  return new Uint8Array(out)}
// scrypt runs in a same-origin worker (scrypt-worker.js, CSP worker-src
// 'self') so export/restore do not freeze the page for seconds. Any
// worker failure (file://, old deploy without the file, CSP) falls back
// to main-thread scryptAsync permanently for the session: same KDF,
// same parameters, only responsiveness differs. The seed never enters
// the worker; passphrase bytes + salt go in, the derived key returns.
let scryptWorker=null,scryptWorkerDead=false,scryptSeq=0;
const scryptPending=new Map();
function workerKey(bytes,salt){
  return new Promise((resolve,reject)=>{
    if(scryptWorkerDead||typeof Worker==='undefined'||
       (location.protocol!=='https:'&&location.protocol!=='http:'))
      return reject(new Error('worker unavailable'));
    if(!scryptWorker){
      try{scryptWorker=new Worker('scrypt-worker.js')}
      catch(e){scryptWorkerDead=true;return reject(e)}
      scryptWorker.onmessage=e=>{
        const{id,key,error}=e.data||{};const p=scryptPending.get(id);
        if(!p)return;scryptPending.delete(id);clearTimeout(p.timer);
        if(error)p.reject(new Error(error));else p.resolve(new Uint8Array(key))};
      scryptWorker.onerror=()=>{
        scryptWorkerDead=true;
        for(const p of scryptPending.values()){clearTimeout(p.timer);
          p.reject(new Error('scrypt worker failed'))}
        scryptPending.clear();
        try{scryptWorker.terminate()}catch{} scryptWorker=null}}
    const id=++scryptSeq;
    const timer=setTimeout(()=>{ // a wedged worker must not hang restore
      scryptPending.delete(id);scryptWorkerDead=true;
      try{scryptWorker&&scryptWorker.terminate()}catch{} scryptWorker=null;
      reject(new Error('scrypt worker timed out'))},90000);
    scryptPending.set(id,{resolve,reject,timer});
    const passCopy=bytes.slice(),saltCopy=salt.slice();
    scryptWorker.postMessage({id,pass:passCopy.buffer,salt:saltCopy.buffer},
      [passCopy.buffer,saltCopy.buffer])})}
async function encKey(pass,salt,rawForm){
  const bytes=rawForm?new TextEncoder().encode(pass):passBytes(pass);
  let raw;
  try{raw=await workerKey(bytes,salt)}
  catch{raw=await scryptAsync(bytes,salt,
    {N:131072,r:8,p:1,dkLen:32,maxmem:512*1024*1024,asyncTick:5})}
  finally{bytes.fill(0)}
  try{return await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])}
  finally{raw.fill(0)}}
// Timing equalisation: a malformed backup used to reject in milliseconds
// while a wrong passphrase took a full scrypt, so response time alone
// told an attacker whether a blob was well-formed. Every blob-shape
// rejection now burns one dummy scrypt first. (The message still names
// the problem for the owner; timing no longer leaks it to a bystander.)
async function dummyScrypt(pass){
  try{await encKey(pass||'quantvault timing dummy',new Uint8Array(16))}catch{}}
function graphemes(t){
  try{return[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(t)].map(x=>x.segment)}
  catch{return[...t]}}
function weakPass(pass){ // length in graphemes, not UTF-16 units (6 emoji is not 12 characters)
  // Cap before segmenting: grapheme-splitting a megabyte paste froze the
  // page for seconds only to reject it as too long.
  if(pass.length>1024)return 'Passphrase too long (max 1024 characters).';
  const g=graphemes(pass);
  // Non-ASCII graphemes (emoji, CJK) carry more entropy than one ASCII char.
  const effective=g.length+g.filter(x=>/[^\x00-\x7F]/.test(x)).length;
  if(effective<12)return 'Use a passphrase of at least 12 characters. Longer is stronger; there is no reset if you forget it.';
  if(!pass.trim())return 'That passphrase is only whitespace. Use a passphrase of at least 12 characters with real words or symbols.';
  if(new Set(g).size===1)return 'That passphrase is one repeated character. Use a longer, varied passphrase; there is no reset if you forget it.';
  if(new Set(g).size<4)return 'That passphrase uses too few different characters. Use a longer, varied passphrase; there is no reset if you forget it.';
  return null}
$('exportEnc').onclick=()=>busy('enc','exportEnc',[...STATE,'encPass','encBackup'],async()=>{try{
  const pass=$('encPass').value;clearField('encPass'); // cleared on every exit path
  if(!seed)return out('idOut','Generate identity first.','bad');
  const weak=weakPass(pass);
  if(weak)return out('idOut',weak,'bad','encPass');
  if(!crypto.subtle)return out('idOut','Encrypted backup needs a secure context (https). Reopen QuantVault over https to use it.','bad');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await encKey(pass,salt);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,seed));
  const blob=JSON.stringify({app:'QuantVault',kind:'encrypted-seed',version:1,kdf:'scrypt',N:131072,r:8,p:1,
    salt:b64(salt),iv:b64(iv),ciphertext:b64(ct)});
  lastEncBlob=blob; // displaying is not saving: seedSaved stays as it was until copied
  out('idOut','ENCRYPTED BACKUP (safe to store; useless without your passphrase). '+
    'Copy it with "Copy encrypted backup" and store it somewhere safe. Until you do, this page still warns before replacing the identity.\n'+blob,
    undefined,undefined,'Encrypted backup shown in identity output. Copy and store it.');
}catch(e){clearField('encPass');out('idOut','Encrypted export failed: '+e.message,'bad')}});
$('copyEnc').onclick=async()=>{if(busyOp)return status('idOut','Wait for the current operation to finish, then copy.',true);
  if(!lastEncBlob)return out('idOut','Export an encrypted backup first, then copy it.','bad');
  if(!copyStart('idOut'))return;
  const seq=identitySeq,blob=lastEncBlob;
  try{if(await copyText(blob)){
      if(seq===identitySeq&&lastEncBlob===blob){seedSaved=true;
        status('idOut','Encrypted backup copied. Paste it somewhere safe; it is useless without your passphrase.')}
      else status('idOut','Copied the previous identity\'s encrypted backup. That does not back up the current identity.',true)}
    else status('idOut','Copy failed. Select the encrypted backup shown and save it manually.',true)}
  finally{copyBusy=false}};
$('restoreEnc').onclick=()=>busy('enc','restoreEnc',[...STATE,'encPass','encBackup'],async()=>{try{
  const pass=$('encPass').value;let blob;
  // Blob-shape rejections burn one dummy scrypt (see dummyScrypt) so their
  // timing matches a wrong-passphrase rejection. Passphrase-shape errors
  // (empty/too long) stay fast: they reveal nothing about the blob.
  const rejectBlob=async(msg,field)=>{
    // Oversize pastes reject fast: their length is known to whoever sent
    // them, so timing leaks nothing, and a size cap must stay a size cap.
    if(pass&&pass.length<=1024&&$('encBackup').value.length<=10000)await dummyScrypt(pass);
    clearField('encPass');return out('idOut',msg,'bad',field)};
  if($('encBackup').value.length>10000)
    return rejectBlob('Encrypted backup too long. Paste only the backup JSON.','encBackup');
  blob=parsePastedJSON($('encBackup').value);
  if(!blob)return rejectBlob('Paste the encrypted backup JSON first.','encBackup')
  // Exact shape: KDF parameters are part of the format, not decoration. A blob
  // claiming weaker (or absurd) parameters, or carrying extra fields, is not
  // a QuantVault backup, whatever it decrypts to.
  const keysOk=blob&&typeof blob==='object'&&!Array.isArray(blob)&&
    Object.keys(blob).sort().join(',')==='N,app,ciphertext,iv,kdf,kind,p,r,salt,version';
  if(!keysOk||blob.app!=='QuantVault'||blob.kind!=='encrypted-seed'||blob.version!==1||
     blob.kdf!=='scrypt'||blob.N!==131072||blob.r!==8||blob.p!==1)
    return rejectBlob('That is not a QuantVault encrypted backup.','encBackup');
  if(!pass)return out('idOut','Enter the passphrase for this backup.','bad','encPass');
  if(pass.length>1024){clearField('encPass');
    return out('idOut','Passphrase too long (max 1024 characters).','bad','encPass')}
  if(!crypto.subtle){clearField('encPass');
    return out('idOut','Encrypted restore needs a secure context (https). Reopen QuantVault over https to use it.','bad')}
  let salt,iv,ct;
  try{if(!isCanonB64(blob.salt)||!isCanonB64(blob.iv)||!isCanonB64(blob.ciphertext))throw 0;
    salt=unb64(blob.salt);iv=unb64(blob.iv);ct=unb64(blob.ciphertext)}catch{
    return rejectBlob('Restore failed: wrong passphrase or damaged backup.','encBackup')}
  // Canonical lengths only: a crafted 1-byte salt/iv weakens every passphrase
  // ever used with that blob, and a real backup is always 16/12/48 bytes.
  if(salt.length!==16||iv.length!==12||ct.length!==48)
    return rejectBlob('Restore failed: wrong passphrase or damaged backup (did not contain a 32-byte seed).','encBackup');
  // Decrypt first, ask about replacing second: a wrong passphrase must not
  // prompt to destroy the current identity, and cancelling must say so.
  let pt=null;
  for(const rawForm of[false,true]){ // rawForm: blobs made before NFC normalisation
    if(rawForm&&pass.normalize('NFC')===pass)break;
    try{const key=await encKey(pass,salt,rawForm);
      pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ct));break}catch{}}
  clearField('encPass');
  if(!pt)return out('idOut','Restore failed: wrong passphrase or damaged backup.','bad','encPass');
  if(pt.length!==32){pt.fill(0);
    return out('idOut','Restore failed: backup did not contain a 32-byte seed.','bad','encBackup')}
  if(!await confirmOverwrite()){pt.fill(0);
    return out('idOut','Restore cancelled. Current identity kept.')}
  lastEncBlob=null;
  await identity(pt,true);clearField('encBackup');
}catch(e){clearField('encPass');out('idOut','Encrypted restore failed: '+e.message,'bad')}});
$('sign').onclick=()=>busy('sign','sign',STATE,async()=>{try{
  if(!keys)return out('signOut','Generate identity first.','bad');
  const k=keys,seq=identitySeq;
  let bytes,name=trunc($('title').value.trim()||'Untitled',200);
  const selFile=$('file').files[0]||pendingFile;
  if(selFile){const f=selFile;if(!f.size)return out('signOut','File is empty. Choose a non-empty file.','bad','file');
    if(f.size>50*1024*1024)return out('signOut','File over 50MB limit.','bad','file');
    bytes=await readBytes(f);
    // The size check above read metadata; if the bytes actually read differ,
    // the file changed under us (or metadata lied) and signing could mint a
    // proof check() itself rejects (empty, or over the 50MB cap).
    if(bytes.length!==f.size)return out('signOut','File changed while reading it. Choose the file again, then sign.','bad','file');
    // Title field wins: selecting a file copies its (cleaned) name there, so
    // what the user sees and edits is what the manifest carries.
    name=trunc($('title').value.trim()||disp(f.name).trim()||'Untitled',200)}
  else{const t=$('text').value;if(!t)return out('signOut','Choose a file or paste text first.','bad','text');
    // UTF-8 bytes >= UTF-16 code units, so length alone proves oversize before encoding.
    // Cap matches check(): signing more would mint a proof this app itself rejects.
    if(t.length>50*1024*1024)return out('signOut','Text over 50MB limit.','bad','text');
    bytes=new TextEncoder().encode(t);
    if(bytes.length>50*1024*1024)return out('signOut','Text over 50MB limit.','bad','text')}
  if(seedIn(name))return out('signOut','That title contains your backup seed. Titles are public: the title is signed into the manifest and shared in every copy of the proof, so signing it would give away this identity. Remove the seed from the title, then sign. Nothing was signed.','bad','title');
  // A seed-shaped title that is not the current seed may be an old or
  // paper seed (identity not loaded) or a legitimate public hash.
  if(seedShaped(name)&&!await askConfirm('Title looks like a secret?',
    'This title is exactly 64 hex characters, the shape of a backup seed. Titles are public in every copy of the proof. If this is a backup seed, cancel and never sign it. Only continue if it is a public hash or fingerprint.',
    'Sign with this title','Cancel: do not sign'))
    return out('signOut','Signing cancelled. The seed-shaped title was not signed.','bad','title');
  const now=new Date();
  // A grossly wrong device clock mints a backdated proof, or (year 10000+)
  // a "+010000-..." stamp this app's own verifier rejects. Refuse both;
  // a merely future clock cannot be detected from inside, so warn past 2035.
  if(Number.isNaN(now.getTime())||now.getTime()<Date.UTC(2024,0,1)||now.getUTCFullYear()>9999)
    return out('signOut',`Device clock looks wrong (shows ${Number.isNaN(now.getTime())?'an invalid date':now.toISOString()}). Fix the device date and time, then sign: the proof time comes from this clock.`,'bad');
  const clockWarn=now.getUTCFullYear()>2035?`\nWARNING: device clock shows year ${now.getUTCFullYear()}. If that is wrong, fix it and sign again.`:'';
  const manifest={app:'QuantVault',version:1,title:name,sha256:await sha(bytes),size:bytes.length,chain:196,alg:'ML-DSA-65',time:now.toISOString()};
  if(seq!==identitySeq||keys!==k)return out('signOut','Identity changed during signing. Sign again.','bad');
  // Only one proof lives in memory: signing again silently destroyed the
  // previous proof if it was never copied/shared. Ask first (after input
  // validation, so an invalid re-sign never prompts); Cancel keeps it.
  if(proof&&!proofSaved&&!await askConfirm('Replace the current proof?',
    `The current proof for "${disp(proof.manifest.title)}" was never copied or shared. Signing "${disp(name)}" replaces it and it cannot be recovered. Copy the current proof first if you still need it.`,
    'Replace proof','Cancel: keep current proof'))
    return out('signOut','Signing cancelled. Current proof kept. Copy it with "Copy proof" before signing something else.');
  if(seq!==identitySeq||keys!==k)return out('signOut','Identity changed during signing. Sign again.','bad');
  const msg=new TextEncoder().encode(canon(manifest));
  const sig=ml_dsa65.sign(msg,k.secretKey);
  proof={manifest,publicKey:hex(k.publicKey),signature:hex(sig)};works++;proofSaved=false;
  out('signOut',`Signed${clockWarn}\n${JSON.stringify(manifest,null,1)}\nSignature: ${sig.length} bytes\nProof JSON (save to verify anywhere):\n${JSON.stringify(proof)}`,'ok',undefined,'Signed. Proof ready in signed proof output.'+(clockWarn?' '+clockWarn.trim():''));
}catch(e){out('signOut','Sign failed: '+e.message,'bad')}});
// Returns the exact signed bytes that verified ({msg,legacy,pk}), or null.
// Legacy proofs signed JSON.stringify(manifest) in construction order; the
// mainnet check must send those bytes, not canon, or a locally VERIFIED
// legacy proof is rejected onchain. Never throws: malformed = failed proof.
function verifiedMsg(p){
  if(!p||typeof p!=='object'||Array.isArray(p)||!p.manifest||typeof p.manifest!=='object'||Array.isArray(p.manifest))return null;
  const m=p.manifest;
  if(m.app!=='QuantVault'||m.version!==1||m.chain!==196||m.alg!=='ML-DSA-65')return null;
  if(Object.keys(m).length!==8)return null;
  if(typeof m.title!=='string'||!m.title||[...m.title].length>200||!/^[0-9a-f]{64}$/.test(m.sha256||''))return null;
  if(!Number.isSafeInteger(m.size)||m.size<0||m.size>50*1024*1024)return null;
  if(parseTime(m.time)===null)return null;
  let pk,sig;try{pk=unhex(p.publicKey);sig=unhex(p.signature)}catch{return null}
  if(pk.length!==1952||sig.length!==3309)return null;
  const enc=new TextEncoder();
  try{
    const c=enc.encode(canon(m));
    if(ml_dsa65.verify(sig,c,pk))return{msg:c,legacy:false,pk};
    const l=enc.encode(JSON.stringify(m));
    if(ml_dsa65.verify(sig,l,pk))return{msg:l,legacy:true,pk};
  }catch{return null}
  return null}
$('copyProof').onclick=async()=>{if(busyOp==='sign'||busyOp==='identity')return status('signOut','Wait for the current operation to finish, then copy.',true);
  if(!proof)return out('signOut','Sign something first.','bad');
  if(!copyStart('signOut'))return;
  const p=proof;
  try{const ok=await copyText(JSON.stringify(p));
    if(ok&&proof===p)proofSaved=true;
    status('signOut',!ok?'Copy failed. The proof JSON is in the signed proof output below.'
      :proof===p?'Proof JSON copied. Paste it anywhere to verify.'
      :'Copied the previous proof. The current proof was not copied.',!ok||proof!==p)}
  finally{copyBusy=false}};
// Share the proof (public) via the OS share sheet; the seed is never offered
// to a share sheet. No share API (most desktops) falls back to clipboard.
$('shareProof').onclick=async()=>{if(busyOp==='sign'||busyOp==='identity')return status('signOut','Wait for the current operation to finish, then share.',true);
  if(!proof)return out('signOut','Sign something first.','bad');
  if(!copyStart('signOut'))return;
  const p=proof,text=JSON.stringify(p);
  try{
    if(navigator.share){try{await navigator.share({title:'QuantVault proof',text});
        if(proof===p)proofSaved=true;
        status('signOut',proof===p?'Proof shared. Anyone can paste it here to verify.'
          :'Shared the previous proof. The current proof was not shared.',proof!==p);return}
      catch(e){if(e&&e.name==='AbortError')return status('signOut','Share cancelled. Proof not sent.');
        /* other share failures fall through to copy */}}
    const ok=await copyText(text);
    if(ok&&proof===p)proofSaved=true;
    status('signOut',!ok?'Share and copy both failed. The proof JSON is in the signed proof output below.'
      :proof===p?'No share sheet here, so the proof JSON was copied instead. Paste it anywhere to verify.'
      :'Copied the previous proof. The current proof was not copied.',!ok||proof!==p)}
  finally{copyBusy=false}};
const check=p=>!!verifiedMsg(p);
function currentProof(){const raw=$('proofIn')?.value.trim();
  if(raw&&raw.length>100000)throw new Error('pasted proof too large. Paste only the proof JSON, or clear the paste to use the proof signed above.');
  if(!raw)return proof;
  // Raw JSON.parse errors ("Unexpected token...") name no recovery, and a
  // stale bad paste silently overrides the held proof on every check.
  const p=parsePastedJSON(raw);
  if(!p)throw new Error('the pasted proof is not valid JSON, even after removing markdown fences, email quoting and smart quotes. Paste only the proof JSON, or clear the paste to use the proof signed above.');
  return p}
$('verify').onclick=()=>{if(busyOp)return out('verifyOut','Wait for the current operation to finish, then verify.','bad');try{
  const p=currentProof();
  if(!p)return out('verifyOut','Sign something or paste a proof JSON first.','bad');
  const v=verifiedMsg(p);
  // Name the signer and work: a bare VERIFIED lets anyone's signature pass as yours.
  out('verifyOut',v?`VERIFIED: signature matches manifest.\nSigner: ${fpOf(v.pk)}${v.legacy?' (legacy encoding)':''}\nWork: ${disp(p.manifest.title)}\nSHA-256: ${p.manifest.sha256}\nSize: ${p.manifest.size} bytes, Signed: ${p.manifest.time}${timeNote(p.manifest.time)}`:'FAILED: proof does not match.',v?'ok':'bad');
}catch(e){out('verifyOut','Verify failed: '+e.message,'bad','proofIn')}};
$('tamper').onclick=()=>{if(busyOp)return out('verifyOut','Wait for the current operation to finish, then test tampering.','bad');let src;try{src=currentProof()}catch(e){return out('verifyOut','Tamper failed: '+e.message,'bad')}if(!src)return out('verifyOut','Sign something first.','bad');
  const p=JSON.parse(JSON.stringify(src));if(typeof p.manifest?.title!=='string')return out('verifyOut','Invalid proof.','bad');p.manifest.title+=' (edited)';
  let ok=false;try{ok=check(p)}catch{}
  out('verifyOut',ok?'TAMPER PASSED: BUG':'TAMPER REJECTED: edited manifest fails verification.',ok?'bad':'ok')};
$('onchain').onclick=()=>busy('onchain','onchain',['gen','restore','sign','verify','tamper','onchain'],async()=>{try{
  const rawAtStart=$('proofIn').value,proofAtStart=proof;
  if(!navigator.onLine)return out('verifyOut','You are offline. Local verify still works; reconnect to check X Layer mainnet.','bad');
  const p=currentProof();if(!p)return out('verifyOut','Sign something first.','bad');
  const v=verifiedMsg(p);if(!v)return out('verifyOut','FAILED: proof does not match locally.','bad');
  out('verifyOut','Calling X Layer mainnet precompile...');
  const msg=v.msg; // exact bytes that verified locally (legacy proofs differ from canon)
  const input='0x'+hex(unhex(p.publicKey))+hex(unhex(p.signature))+hex(msg);
  // Quorum: ask BOTH RPCs. A single well-formed "1" used to verify, so a
  // lying primary could forge MAINNET VERIFIED. Both valid and agreeing
  // is trusted; 1-vs-0 disagreement fails closed; one endpoint malformed
  // or down degrades to single-source and says so in the verdict.
  const askOne=async url=>{
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const t=setTimeout(()=>{if(ctl)ctl.abort()},15000);
    try{
      const call=async body=>{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},signal:ctl?ctl.signal:undefined,body:JSON.stringify(body)});
        if(!r.ok)throw new Error('RPC HTTP '+r.status);const jj=await rpcJson(r);
        if(!jj||typeof jj!=='object'||Array.isArray(jj)||jj.jsonrpc!=='2.0'||jj.id!==body.id)throw new Error('malformed RPC response');
        if(jj.error)throw new Error('RPC error: '+((typeof jj.error.message==='string'&&errText(jj.error.message,120))||'unknown'));return jj};
      const cj=await call({jsonrpc:'2.0',id:0,method:'eth_chainId',params:[]});
      if(typeof cj.result!=='string'||cj.result.toLowerCase()!=='0xc4')throw new Error('RPC is not chain 196');
      rpcChainOk.add(url);
      const j=await call({jsonrpc:'2.0',id:1,method:'eth_call',params:[{to:'0x786c617965720000000000000000000000000100',data:input},'latest']});
      // Precompile always returns exactly 32 bytes: 0...0 or 0...1.
      // Anything else is a broken/lying endpoint: it does not vote.
      if(typeof j.result!=='string'||!/^0x0{63}[01]$/i.test(j.result))throw new Error('malformed RPC result');
      return j.result.toLowerCase()}finally{clearTimeout(t)}};
  const res=await settleBoth(RPC_URLS.map(askOne));
  const votes=res.filter(r=>r.status==='fulfilled').map(r=>r.value);
  const errs=res.filter(r=>r.status==='rejected');
  if(!votes.length)throw new Error('could not reach X Layer RPC ('+
    (errs[0]&&errs[0].reason&&errs[0].reason.message||'network')+'). Check connection and retry.');
  if(votes.length===2&&votes[0]!==votes[1])
    throw new Error('X Layer RPCs disagree on the precompile result (one returned 1, the other 0); '+
      'the proof was not verified. Retry, and check the explorer if it persists.');
  const singleSource=votes.length===1;
  if(singleSource)rpcDegraded++;
  if($('proofIn').value!==rawAtStart||proof!==proofAtStart)return out('verifyOut','Proof changed during mainnet check. Run the check again for the current proof.','bad');
  const ok=votes[0].endsWith('1');
  const quorumNote=singleSource?
    '\nWarning: only one X Layer RPC answered, so this verdict is single-source and was not cross-checked.':
    '\nBoth X Layer RPCs agreed.';
  out('verifyOut',ok?`MAINNET VERIFIED: X Layer chain 196 ML-DSA-65 precompile returned 1.${quorumNote}\nSigner: ${fpOf(v.pk)}${v.legacy?' (legacy encoding)':''}\nWork: ${disp(p.manifest.title)}\nSigned: ${p.manifest.time}${timeNote(p.manifest.time)}`:'Mainnet precompile returned 0: proof rejected.'+quorumNote,ok?'ok':'bad');
}catch(e){out('verifyOut','Mainnet check failed: '+e.message,'bad')}});
$('connectWallet').onclick=()=>busy('wallet','connectWallet',['connectWallet','anchorBtn','buyLicense','coinBtn'],async()=>{
  try{const a=await connectWallet('mintOut');
    out('mintOut','Wallet connected on X Layer mainnet (chain 196)'+(walletName?'\nWallet: '+walletName:'')+'\nAccount: '+a+'\nContract: '+CONTRACT,'ok')}
  catch(e){out('mintOut','Connect failed: '+e.message,'bad')}});
$('mint').onclick=()=>{ // local preview of the anchor terms (no wallet, no send)
  if(busyOp)return out('mintOut','Wait for the current operation to finish, then preview.','bad');
  if(!proof)return out('mintOut','Sign first.','bad');
  const wei=parseOKB($('price').value),bps=parseRoyaltyBps($('royalty').value);
  if(wei===null)return out('mintOut','Price must be an exact decimal amount of OKB, up to 18 decimal places.','bad','price');
  if(bps===null)return out('mintOut','Royalty must be 0-100%, up to 2 decimal places.','bad','royalty');
  const v=verifiedMsg(proof);if(!v)return out('mintOut','Current proof does not verify. Sign again.','bad');
  out('mintOut','Anchor preview (nothing sent yet)\nWork: '+disp(proof.manifest.title)+
    '\nWork ID: '+workIdOf(v.msg,v.pk)+'\nLicense price: '+fmtOKB(wei)+' OKB, Royalty: '+(bps/100)+'%'+
    '\nAnchoring on v3 records this work onchain and gives a trusted timestamp. Only the seed holder can anchor: the app signs a claim binding your wallet, this work and these terms, so a proof-sharer cannot front-run you.'+
    '\nLicense split on v3: creator receives 95% as a withdrawable balance, 5% stays locked backing passport points. Anchoring itself earns no score.','ok')};
$('anchorBtn').onclick=()=>busy('anchor','anchorBtn',STATE,async()=>{try{
  if(!proof)return out('mintOut','Sign first.','bad');
  const wei=parseOKB($('price').value),bps=parseRoyaltyBps($('royalty').value);
  if(wei===null)return out('mintOut','Price must be an exact decimal amount of OKB, up to 18 decimal places.','bad','price');
  if(bps===null)return out('mintOut','Royalty must be 0-100%, up to 2 decimal places.','bad','royalty');
  const p=proof,v=verifiedMsg(p);if(!v)return out('mintOut','Current proof does not verify. Sign again.','bad');
  if(!keys||hex(keys.publicKey)!==p.publicKey.toLowerCase())
    return out('mintOut','Restore your seed to anchor on v3: anchoring needs the identity secret key to sign the claim binding your wallet to this work. An imported proof alone can verify, but cannot anchor. Nothing was sent.','bad');
  if(!walletAddr)await connectWallet('mintOut');
  const id=workIdOf(v.msg,v.pk);
  const claim=new Uint8Array([...keccak_256(new TextEncoder().encode('QuantVaultV3 anchor claim')),
    ...unhex(word(BigInt(196))),...unhex(CONTRACT.slice(2)),...unhex(walletAddr.slice(2)),
    ...keccak_256(v.msg),...keccak_256(v.pk),...unhex(word(wei)),...unhex(word(BigInt(bps)).slice(60))]);
  const claimSig=ml_dsa65.sign(claim,keys.secretKey);
  const data=callData('anchor(uint256,uint16,bytes,bytes,bytes,bytes)',
    [word(wei),word(BigInt(bps)),null,null,null,null],
    [encBytes(unhex(p.publicKey)),encBytes(unhex(p.signature)),encBytes(v.msg),encBytes(claimSig)]);
  const r=await sendTx('mintOut','Anchor',data,BigInt(0),
    ['Action: anchor work "'+disp(p.manifest.title)+'" on v3','Work ID: '+id,
     'License price: '+fmtOKB(wei)+' OKB, Royalty: '+(bps/100)+'%',
     'Creator receives 95% of each license as a withdrawable balance; 5% stays locked backing passport points. Anchoring earns no score.']);
  out('mintOut','ANCHORED on X Layer mainnet\nWork ID: '+id+'\nTx: '+EXPLORER+'/tx/'+r.hash+
    (r.timestamp?'\nTrusted timestamp (block time): '+r.timestamp:
      '\nBlock: '+r.block+' (block time unavailable from RPC; the anchor itself is confirmed)')+
    '\nAnyone can license this work with the work ID.','ok');
}catch(e){out('mintOut','Anchor failed: '+e.message,'bad')}});
// v2 works tuple: creator, royaltyBps, fingerprint, price (creator 0 = absent).
// v1 tuple: creator, manifestHash, fingerprint, price, royaltyBps, exists.
// Both contracts are always queried: anchoring is permissionless and the
// proof is public, so a copier can anchor the same work on the other contract
// under their own account. Silent v2-wins would report the copier's later
// timestamp as trusted and route license money to them. Earliest anchor wins,
// with the conflict shown. Tuples are parsed strictly: a malformed return is
// a lookup failure, never "not anchored".
const DEPLOY_BLOCK={v3:79986992,v2:79935974,v1:79929572};
async function workAt(version,id,ctx){
  const target=version==='v3'?CONTRACT:version==='v2'?CONTRACT_V2:CONTRACT_V1;
  let r;
  try{r=await ethCall(callData('works(bytes32)',[id.slice(2)],[]),undefined,undefined,target)}
  catch(e){return{state:'error',version,error:e.message}}
  const malformed={state:'malformed',version,error:'malformed works() data from RPC'};
  const want=version==='v1'?386:258; // 0x + 4 (v3/v2) / 6 (v1) exact words
  if(typeof r!=='string'||r.length!==want||!/^0x[0-9a-fA-F]+$/.test(r))return malformed;
  const w=wordsOf(r.toLowerCase());
  if(w[0].slice(0,24)!=='0'.repeat(24))return malformed; // address top bytes must be zero
  const creator='0x'+w[0].slice(24);
  const bpsW=version==='v1'?w[4]:w[1],fpW=w[2],
        priceW=w[3],mhW=version==='v1'?w[1]:null;
  const bps=BigInt('0x'+bpsW);
  if(bps>BigInt(10000))return malformed;
  const zero=a=>BigInt('0x'+a)===BigInt(0);
  if(version==='v1'){
    if(w[5]!=='0'.repeat(64)&&w[5]!=='0'.repeat(63)+'1')return malformed; // exists is exactly 0 or 1
    if(zero(w[5]))return w.every(zero)?{state:'absent',version}:malformed;
    if(zero(w[0]))return malformed;
  }else if(zero(w[0])){
    return w.every(zero)?{state:'absent',version}:malformed}
  if(ctx&&ctx.fp&&fpW!==ctx.fp)return malformed;
  if(ctx&&ctx.mh&&mhW&&mhW!==ctx.mh)return malformed;
  return{state:'found',version,target,creator,bps:Number(bps),price:BigInt('0x'+priceW),
    fingerprint:fpW,manifestHash:mhW}}
async function findWork(id,ctx){
  const all=await Promise.all([workAt('v3',id,ctx),workAt('v2',id,ctx),workAt('v1',id,ctx)]);
  return{found:all.filter(x=>x.state==='found'),
    problems:all.filter(x=>x.state==='error'||x.state==='malformed')
      .map(x=>x.version+' lookup '+(x.state==='malformed'?'returned malformed data':'failed')+': '+x.error)}}
// Anchored event lookup. Both RPCs cap eth_getLogs at a 100-block range, so
// scan in 100-block chunks from the deployment block and from the chain head
// (old anchors sit near deployment, new ones near the head), capped so a
// missing event cannot scan forever. Every returned log is identity-checked
// before its block time is trusted.
function validAnchorLog(l,wk,id,ctx,topic0){
  return l&&typeof l==='object'&&!Array.isArray(l)&&l.removed!==true&&
    typeof l.address==='string'&&l.address.toLowerCase()===wk.target.toLowerCase()&&
    Array.isArray(l.topics)&&l.topics.length===2&&
    typeof l.topics[0]==='string'&&l.topics[0].toLowerCase()===topic0&&
    typeof l.topics[1]==='string'&&l.topics[1].toLowerCase()===id.toLowerCase()&&
    typeof l.data==='string'&&/^0x[0-9a-fA-F]{128}$/.test(l.data)&&
    l.data.slice(26,66).toLowerCase()===wk.creator.slice(2).toLowerCase()&&
    (!ctx||!ctx.mh||l.data.slice(66).toLowerCase()===ctx.mh)&&
    typeof l.blockNumber==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(l.blockNumber)&&
    typeof l.transactionHash==='string'&&/^0x[0-9a-fA-F]{64}$/.test(l.transactionHash)&&
    typeof l.blockHash==='string'&&/^0x[0-9a-fA-F]{64}$/.test(l.blockHash)&&
    (l.logIndex===undefined||(typeof l.logIndex==='string'&&/^0x[0-9a-fA-F]{1,16}$/.test(l.logIndex)))}
async function anchorEvent(wk,id,ctx,onProgress){
  const topic0='0x'+hex(keccak_256(new TextEncoder().encode('Anchored(bytes32,address,bytes32)')));
  let head;
  try{const bn=await rpc('eth_blockNumber',[]);
    if(typeof bn!=='string'||!/^0x[0-9a-fA-F]{1,16}$/.test(bn))throw new Error('malformed block number from RPC');
    head=Number(BigInt(bn))}catch(e){return{state:'error',error:e.message}}
  const from=DEPLOY_BLOCK[wk.version];
  if(head<from)return{state:'error',error:'RPC head is before the contract deployment block'};
  // Interleaved chunk starts: deployment-forward and head-backward, so
  // old and new anchors are found in the first waves. The scan is NOT
  // capped: the old 2000-chunk cap silently skipped the middle range
  // once head-deployment passed 200,000 blocks, and a middle anchor's
  // timestamp fell back to the explorer. Both RPCs cap eth_getLogs at a
  // 100-block range (verified live), so a full scan is the only complete
  // answer; progress is reported per wave instead of hiding the cost.
  // Early exit on the first valid log is sound: anchor() reverts Exists
  // on a second anchor of the same work, so one Anchored event per work
  // per contract exists on an honest chain, and quorum comparison of
  // every chunk catches an endpoint inventing or omitting logs.
  const starts=[];const seen=new Set();
  for(let i=0;;i++){
    const f=from+i*100,b=head-99-i*100;let added=false;
    if(f<=head&&!seen.has(f)){seen.add(f);starts.push(f);added=true}
    if(b>=from-99&&!seen.has(Math.max(b,from))){const s0=Math.max(b,from);
      if(!seen.has(s0)){seen.add(s0);starts.push(s0);added=true}}
    if(!added)break}
  const degradedAtStart=rpcDegraded;
  let sawMalformed=false,sawError=null,sawAny=false,sawDisagree=false;
  for(let i=0;i<starts.length;i+=10){
    const batch=starts.slice(i,i+10);
    if(onProgress)onProgress(Math.min(i+batch.length,starts.length),starts.length);
    const results=await Promise.all(batch.map(async s0=>{
      try{return{logs:await rpc('eth_getLogs',[{address:wk.target,topics:[topic0,id],
        fromBlock:'0x'+s0.toString(16),toBlock:'0x'+Math.min(s0+99,head).toString(16)}])}}
      catch(e){return{error:e.message,disagreement:!!e.disagreement}}}));
    let best=null,validCount=0; // track earliest only: a huge log set must not be sorted whole
    for(const r of results){
      if(r.error){sawError=r.error;if(r.disagreement)sawDisagree=true;continue}
      if(!Array.isArray(r.logs)){sawMalformed=true;continue}
      if(r.logs.length)sawAny=true;
      for(const l of r.logs){
        if(!validAnchorLog(l,wk,id,ctx,topic0)){sawMalformed=true;continue}
        validCount++;
        if(!best||BigInt(l.blockNumber)<BigInt(best.blockNumber)||
           (BigInt(l.blockNumber)===BigInt(best.blockNumber)&&
            BigInt(l.logIndex||'0x0')<BigInt(best.logIndex||'0x0')))best=l}}
    if(best){
      const log=best;
      const blk=await rpc('eth_getBlockByNumber',[log.blockNumber,false]).catch(()=>null);
      const iso=blockTimeISO(blk,log.blockNumber,log.blockHash);
      const future=!iso&&blk&&typeof blk.timestamp==='string'&&
        /^0x[0-9a-fA-F]{1,16}$/.test(blk.timestamp)&&
        BigInt(blk.timestamp)>BigInt(Math.floor(Date.now()/1000)+300);
      return{state:'found',log,blockNum:Number(BigInt(log.blockNumber)),iso,future:!!future,
        anomalous:validCount>1}}
  }
  if(sawDisagree)return{state:'disagree',error:sawError};
  if(sawAny||sawMalformed)return{state:'malformed'};
  if(sawError)return{state:'error',error:sawError};
  // Single-source emptiness proves nothing: the unreachable endpoint
  // might hold the log the reachable one omitted.
  if(rpcDegraded>degradedAtStart)
    return{state:'error',error:'one X Layer RPC was unreachable during the event scan, so absence of the event was not cross-checked'};
  return{state:'empty'}}
function eventLine(wk,ev){
  const link='\nContract: '+EXPLORER+'/address/'+wk.target;
  if(ev.state==='found'){
    const tx='\nAnchor tx ('+wk.version+'): '+EXPLORER+'/tx/'+ev.log.transactionHash;
    if(ev.iso)return{iso:ev.iso,text:'Anchor block time ('+wk.version+'): '+ev.iso+tx};
    if(ev.future)return{text:'Anchor block time ('+wk.version+') is in the future, so it is not trusted as a timestamp.'+tx};
    return{text:'Anchor block time ('+wk.version+') unavailable: the RPC block data was invalid or implausible.'+tx}}
  if(ev.state==='empty')return{text:'No Anchored event returned by the RPC for the '+wk.version+
    ' contract; timestamp unavailable.'+link};
  if(ev.state==='disagree')return{text:'The X Layer RPCs disagree about the Anchored event for the '+
    wk.version+' contract, so its timestamp is not trusted. Check the contract on the explorer.'+link};
  if(ev.state==='malformed')return{text:'Event lookup returned malformed data for the '+wk.version+
    ' contract; timestamp unavailable.'+link};
  return{text:'Event lookup failed for the '+wk.version+' contract ('+(ev.error||'network')+
    '); timestamp unavailable.'+link}}
$('buyLicense').onclick=()=>busy('license','buyLicense',STATE,async()=>{try{
  const degradedAtStart=rpcDegraded;
  const id=$('workId').value.replace(/\s+/g,'').toLowerCase(); // PDF/email wrap inserts spaces
  if(seedIn($('workId').value))return out('mintOut','That work ID is your backup seed. A work ID is public and is sent to the X Layer RPCs to look the work up; your seed must never be pasted here. Nothing was sent.','bad','workId');
  if(!/^0x[0-9a-f]{64}$/.test(id))return out('mintOut','Paste a work ID (0x plus 64 hex chars) first.','bad','workId');
  await requireChain196();
  const{found,problems}=await findWork(id);
  if(!found.length){
    if(problems.length)return out('mintOut','License failed: could not verify this work ('+
      problems.join('; ')+'). Nothing was sent.','bad','workId');
    return out('mintOut','No anchored work with that ID on the v3, v2 or v1 contract.','bad','workId')}
  let wk=found[0];const notes=[];
  if(problems.length)notes.push('Warning: '+problems.join('; ')+
    '. An earlier anchor on another contract could not be ruled out.');
  if(found.length>1){
    // Several contracts hold this work: pay the earliest anchor, never silently
    // a later one, and refuse to choose if earliest cannot be verified.
    const evs=await Promise.all(found.map(w=>anchorEvent(w,id,null,
      (done,total)=>status('mintOut','Searching anchor events ('+w.version+'): '+done+' of '+total+' block ranges checked...'))));
    if(evs.some(e=>e.state!=='found'))
      return out('mintOut','License failed: multiple contracts hold an anchor for this work (conflict): '+
        found.map(w=>w.version+' by '+w.creator).join(', ')+'. The earliest anchor could not be '+
        'verified from event logs, so no license was bought and nothing was sent. '+
        'Check the contracts on the explorer before paying any creator.\n'+
        found.map(w=>EXPLORER+'/address/'+w.target).join('\n'),'bad','workId');
    const earliest=evs.reduce((m,e,i)=>e.blockNum<evs[m].blockNum?i:m,0);
    wk=found[earliest];
    notes.push('Warning: multiple contracts hold an anchor for this work (conflict). '+
      'Paying the earliest anchor ('+wk.version+', block '+evs[earliest].blockNum+'); '+
      'a later anchor may be a copy.')}
  if(rpcNoteSince(degradedAtStart))notes.push(rpcNoteSince(degradedAtStart).trim());
  const data=callData('license(bytes32)',[id.slice(2)],[]);
  const r=await sendTx('mintOut','License',data,wk.price,
    ['Action: buy license for work '+id+' ('+wk.version+' contract)','Creator: '+wk.creator,
     'Price: '+fmtOKB(wk.price)+' OKB, recorded royalty: '+(wk.bps/100)+'%'+
     (wk.version==='v3'?'\nCreator receives 95% as a withdrawable balance; 5% stays locked backing passport points. Any excess you send becomes your own withdrawable balance, not an instant refund.':wk.version==='v2'?'\nPaid to the creator current account if they rotated.':'')].concat(notes),wk.target);
  out('mintOut','LICENSED\nWork ID: '+id+'\nPaid: '+fmtOKB(wk.price)+' OKB (creator '+wk.creator+
    ', '+wk.version+' contract)\nTx: '+EXPLORER+'/tx/'+r.hash+
    (notes.length?'\n'+notes.join('\n'):''),'ok');
}catch(e){out('mintOut','License failed: '+e.message,'bad')}});
// Trusted timestamp: the Anchored event's block time, not the signer's clock.
$('checkAnchor').onclick=()=>busy('anchorcheck','checkAnchor',['checkAnchor','verify','tamper','onchain','gen','restore','sign'],async()=>{try{
  const rawAtStart=$('proofIn').value,proofAtStart=proof;
  if(!navigator.onLine)return out('verifyOut','You are offline. Reconnect to check the onchain anchor.','bad');
  const p=currentProof();if(!p)return out('verifyOut','Sign something or paste a proof JSON first.','bad');
  const v=verifiedMsg(p);if(!v)return out('verifyOut','FAILED: proof does not match locally.','bad');
  const id=workIdOf(v.msg,v.pk);const degradedAtStart=rpcDegraded;await requireChain196();
  const ctx={fp:hex(keccak_256(v.pk)),mh:hex(keccak_256(v.msg))};
  const{found,problems}=await findWork(id,ctx);
  const stale=()=>$('proofIn').value!==rawAtStart||proof!==proofAtStart;
  if(!found.length){
    if(stale())return out('verifyOut','Proof changed during anchor check. Run the check again for the current proof.','bad');
    if(problems.length)return out('verifyOut','Anchor check failed: could not verify the anchor ('+
      problems.join('; ')+'). This is not proof the work is unanchored.','bad');
    return out('verifyOut','NOT ANCHORED: this proof verifies, but no anchor for work '+id+' exists on the v3, v2 or v1 contract. Its signed time is self-asserted only.','bad')}
  const evs=await Promise.all(found.map(w=>anchorEvent(w,id,ctx,
    (done,total)=>status('verifyOut','Searching anchor events ('+w.version+'): '+done+' of '+total+' block ranges checked...'))));
  if(stale())return out('verifyOut','Proof changed during anchor check. Run the check again for the current proof.','bad');
  const lines=['ANCHORED on X Layer mainnet','Work: '+disp(p.manifest.title),'Work ID: '+id];
  found.forEach((wk,i)=>{lines.push('Anchored by: '+wk.creator+' ('+wk.version+' contract)');
    lines.push(eventLine(wk,evs[i]).text)});
  if(found.length>1){
    lines.push('WARNING: multiple contracts hold an anchor for this work (conflict). '+
      'On v1/v2 anyone holding the proof could anchor it under their own account; on v3 only the seed holder can. The earliest anchor is the trusted one.');
    if(evs.every(e=>e.state==='found'&&e.iso)){
      const earliest=evs.reduce((m,e,i)=>e.blockNum<evs[m].blockNum?i:m,0);
      lines.push('Trusted timestamp (earliest anchor block time): '+evs[earliest].iso);
    }else lines.push('Earliest anchor cannot be established from the event data returned, so no single trusted timestamp is claimed.');
  }else if(evs[0].state==='found'&&evs[0].iso){
    lines.push('Trusted timestamp (anchor block time): '+evs[0].iso)}
  if(problems.length)lines.push('Warning: '+problems.join('; ')+
    '. An anchor on another contract could not be ruled out.');
  if(rpcNoteSince(degradedAtStart))lines.push(rpcNoteSince(degradedAtStart).trim());
  lines.push('Signed time in proof: '+p.manifest.time+' (self-asserted)');
  out('verifyOut',lines.join('\n'),'ok');
}catch(e){out('verifyOut','Anchor check failed: '+e.message,'bad')}});
$('passport').onclick=()=>busyOp?out('passOut','Wait for the current operation to finish, then preview.','bad'):
  out('passOut','Local passport preview (illustrative only, not your onchain score)\nSigned works this session: '+works+', Transferable: NO'+
    '\nOn v3 anchoring earns no score: points come only from paid licenses (5% locked, capped, diminishing per buyer). Use Read onchain score with a connected wallet.','ok');
$('readPassport').onclick=()=>busy('passport','readPassport',['readPassport','connectWallet'],async()=>{try{
  if(!walletAddr)await connectWallet('passOut');
  else await assertWalletCurrent('passOut'); // never label a stale account's score as current
  const degradedAtStart=rpcDegraded;await requireChain196();
  const acct=walletAddr;
  const scoreWord=async target=>{const r=await ethCall(
      callData('passportScore(address)',[addrWord(acct)],[]),undefined,undefined,target);
    if(typeof r!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(r))
      throw new Error('malformed score response from RPC');
    return BigInt(r)};
  const[v3,v2,v1]=await Promise.allSettled([scoreWord(undefined),scoreWord(CONTRACT_V2),scoreWord(CONTRACT_V1)]);
  if([v3,v2,v1].every(r=>r.status==='rejected'))
    throw new Error('all score lookups failed ('+[v3,v2,v1].map(r=>r.reason.message).join('; ')+')');
  const line=(label,r)=>r.status==='fulfilled'?label+r.value.toString():
    label+'unavailable (lookup failed: '+r.reason.message+')';
  const pendR=await ethCall(callData('pendingWithdrawals(address)',[addrWord(acct)],[])).catch(()=>null);
  const pend=typeof pendR==='string'&&/^0x[0-9a-fA-F]{64}$/.test(pendR)?BigInt(pendR):null;
  out('passOut','Onchain passport\nAccount: '+acct+'\n'+
    line('Score (v3, paid licenses only): ',v3)+'\n'+line('Score (v2): ',v2)+'\n'+line('Score (v1, pre-rotation contract): ',v1)+
    ([v3,v2,v1].every(r=>r.status==='fulfilled')?
      '\nTotal: '+(v3.value+v2.value+v1.value).toString():'')+
    (pend!==null?'\nPending withdrawal (v3): '+fmtOKB(pend)+' OKB':'')+
    rpcNoteSince(degradedAtStart)+
    '\nSoulbound: no transfer function exists. Score is a signal, not proof of identity.','ok');
}catch(e){out('passOut','Passport read failed: '+e.message,'bad')}});
$('withdrawBtn').onclick=()=>busy('withdraw','withdrawBtn',STATE,async()=>{try{
  if(!walletAddr)await connectWallet('passOut');
  else await assertWalletCurrent('passOut');
  await requireChain196();
  const r0=await ethCall(callData('pendingWithdrawals(address)',[addrWord(walletAddr)],[]));
  if(typeof r0!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(r0))throw new Error('malformed pending balance response from RPC');
  const pend=BigInt(r0);
  if(pend===BigInt(0))return out('passOut','No pending withdrawal balance on v3 for '+walletAddr+'. License proceeds (95%) and excess payments appear here.','bad');
  const data=callData('withdraw(address)',[addrWord(walletAddr)],[]);
  const r=await sendTx('passOut','Withdraw',data,BigInt(0),
    ['Action: withdraw pending v3 balance','Account: '+walletAddr,'Amount: '+fmtOKB(pend)+' OKB',
     'Paid to this account current rotation successor.']);
  out('passOut','WITHDRAWN\nAmount: '+fmtOKB(pend)+' OKB\nTx: '+EXPLORER+'/tx/'+r.hash,'ok');
}catch(e){out('passOut','Withdraw failed: '+e.message,'bad')}});
$('coinBtn').onclick=()=>busy('coin','coinBtn',STATE,async()=>{const done=[];try{
  let coin=$('coin').value.trim();const g=$('guardians').value.trim();
  // Pasted coin links arrive dressed: markdown [text](url), <angle>
  // links, and sentence punctuation that would otherwise be registered
  // onchain as part of the URL forever. Unwrap/strip only what cannot
  // be part of the intended link (balanced parens stay); the confirm
  // preview shows the exact final URL before anything is sent.
  const md=/^\[[^\]]*\]\((https:\/\/[^\s)]+)\)$/.exec(coin);
  if(md)coin=md[1];
  if(/^<https:\/\/[^\s>]+>$/.test(coin))coin=coin.slice(1,-1);
  coin=coin.replace(/[.,;:!?]+$/,'');
  for(const[open,close]of[['(',')'],['[',']'],['{','}']])
    while(coin.endsWith(close)&&coin.split(close).length>coin.split(open).length)
      coin=coin.slice(0,-1).replace(/[.,;:!?]+$/,'');
  if(coin.length>2048)return out('coinOut','Coin link too long (max 2048 chars).','bad','coin');
  if(g.length>1024)return out('coinOut','Guardians list too long (max 1024 chars).','bad','guardians');
  if(seedIn(coin))return out('coinOut','That coin link contains your backup seed. The link is stored onchain forever, readable by anyone, so saving it would give away this identity. Remove the seed from the link. Nothing was sent.','bad','coin');
  if(seedIn(g))return out('coinOut','That guardians list contains your backup seed. Guardians are public wallet addresses (0x plus 40 hex chars); the seed must never be entered here. Nothing was sent.','bad','guardians');
  if(coin){let u;try{u=new URL(coin)}catch{u=null}
    if(!u||u.protocol!=='https:'||!u.hostname.includes('.'))
      return out('coinOut','Coin link must be a valid https:// URL','bad','coin');
    // Embedded credentials (https://name:password@host) would be stored
    // onchain forever, password included, and the name before @ reads as
    // the trusted site while the real host follows it.
    if(u.username||u.password)
      return out('coinOut','Coin link must not contain a username or password (the part before @): it would be published onchain forever. Use the plain https:// link.','bad','coin');
    coin=u.href
    // Contract cap is 512 bytes after URL encoding, not 2048 chars typed.
    if(new TextEncoder().encode(coin).length>512)
      return out('coinOut','Coin link too long onchain (max 512 bytes after URL encoding). Shorten it.','bad','coin')}
  // Guardians arrive comma-, semicolon-, tab- or space-separated, and
  // a spreadsheet column paste loses its newlines in this single-line
  // field, concatenating the three addresses with no separator at all.
  let parts=g?g.split(/[,;\s]+/).map(x=>x.trim()
    .replace(/^[<"']+|[>"'.]+$/g,'')).filter(Boolean):[];
  if(parts.length===1&&/^(0x[0-9a-fA-F]{40}){3}$/.test(parts[0]))
    parts=parts[0].match(/0x[0-9a-fA-F]{40}/g);
  if(!coin&&!parts.length)return out('coinOut','Enter a coin link, three guardian addresses, or both.','bad','coin');
  if(parts.length&&parts.length!==3)return out('coinOut','Enter exactly 3 guardian wallet addresses, or leave blank.','bad','guardians');
  if(parts.some(a=>!isAddr(a)))return out('coinOut','Guardians must be wallet addresses (0x plus 40 hex chars), not names: the contract registers addresses.','bad','guardians');
  if(parts.some(badChecksum))return out('coinOut','A guardian address fails its EIP-55 checksum, which usually means a typing error. Copy it again exactly as the wallet shows it, or paste it all-lowercase. Nothing was sent.','bad','guardians');
  if(parts.some(isZeroAddr))return out('coinOut','A guardian cannot be the zero address (0x000...000): it can never approve a recovery. Nothing was sent.','bad','guardians');
  if(new Set(parts.map(a=>a.toLowerCase())).size!==parts.length)return out('coinOut','Guardians must be distinct.','bad','guardians');
  parts=parts.map(checksumAddr); // preview/output in checksummed form, comparable to the source wallet
  if(!walletAddr)await connectWallet('coinOut');
  if(parts.some(a=>a.toLowerCase()===walletAddr.toLowerCase()))
    return out('coinOut','You cannot be your own guardian.','bad','guardians');
  if(coin){const data=callData('setCoin(string)',[null],[encStr(coin)]);
    const r=await sendTx('coinOut','Set creator coin',data,BigInt(0),['Action: set creator coin link','Coin: '+coin]);
    done.push('Coin set onchain: '+coin+'\nTx: '+EXPLORER+'/tx/'+r.hash)}
  if(parts.length){const data=callData('setGuardians(address[3])',parts.map(addrWord),[]);
    const r=await sendTx('coinOut','Set guardians',data,BigInt(0),
      ['Action: register 3 guardians','Guardians: '+parts.join(', '),
       'Note: 2 of these 3 guardians can rotate your account after a 48-hour timelock. You can veto any time before it executes. Pick people you trust.']);
    done.push('Guardians registered onchain: '+parts.join(', ')+'\nTx: '+EXPLORER+'/tx/'+r.hash+
      '\nRecovery rotation is live on v3: 2-of-3 guardians, 48-hour timelock, owner veto.')}
  out('coinOut',done.join('\n'),'ok');
}catch(e){out('coinOut',(done.length?'Partially saved:\n'+done.join('\n')+'\n':'')+'Save failed: '+e.message+(done.length?'\nDo not resend the completed step above; retry only the failed part.':''),'bad')}});
// Guardian recovery rotation (v3; v2 state stays readable): 2-of-3 propose/approve, 48h timelock,
// owner veto, permissionless execute. Fingerprint link is guardian-asserted.
const ZERO32='0'.repeat(64);
function rotInputs(needNew){
  const oldA=$('rotOld').value.trim(),newA=$('rotNew').value.trim();
  const ofp=$('rotOldFp').value.trim().toLowerCase(),nfp=$('rotNewFp').value.trim().toLowerCase();
  if(!isAddr(oldA))throw new Error('Enter the old account address (the account being recovered).');
  if(needNew&&!isAddr(newA))throw new Error('Enter the new account address.');
  if(badChecksum(oldA))throw new Error('The old account address fails its EIP-55 checksum, which usually means a typing error. Copy it again exactly as the wallet shows it, or paste it all-lowercase. Nothing was sent.');
  if(needNew&&badChecksum(newA))throw new Error('The new account address fails its EIP-55 checksum, which usually means a typing error. Copy it again exactly as the wallet shows it, or paste it all-lowercase. Nothing was sent.');
  if(isZeroAddr(oldA))throw new Error('The old account cannot be the zero address (0x000...000).');
  if(needNew&&isZeroAddr(newA))throw new Error('The new account cannot be the zero address (0x000...000): score, coin and guardians would move to an account nobody controls. Nothing was sent.');
  if(needNew&&oldA.toLowerCase()===newA.toLowerCase())throw new Error('The new account is the same account as the old one. Enter the different account recovery should move to. Nothing was sent.');
  const fpOk=s=>!s||/^0x[0-9a-f]{64}$/.test(s);
  if(!fpOk(ofp)||!fpOk(nfp))throw new Error('Fingerprints must be 0x plus 64 hex chars (contract fingerprint from Step 1), or both blank.');
  if(!!ofp!==!!nfp)throw new Error('Give both old and new fingerprints, or leave both blank.');
  if(seedIn(ofp)||seedIn(nfp))throw new Error('That fingerprint is your backup seed. Fingerprints are public (from Step 1) and are recorded onchain in the rotation transaction; the seed must never be entered here. Clear it and paste the contract fingerprint instead. Nothing was sent.');
  return{oldA:checksumAddr(oldA),newA:isAddr(newA)?checksumAddr(newA):newA,
    ofp:ofp?ofp.slice(2):ZERO32,nfp:nfp?nfp.slice(2):ZERO32}}
$('rotPropose').onclick=()=>busy('rotation','rotPropose',STATE,async()=>{try{
  const{oldA,newA,ofp,nfp}=rotInputs(true);
  const data=callData('proposeRotation(address,address,bytes32,bytes32)',[addrWord(oldA),addrWord(newA),ofp,nfp],[]);
  const r=await sendTx('coinOut','Propose rotation',data,BigInt(0),
    ['Action: propose guardian recovery rotation','Old account: '+oldA,'New account: '+newA,
     'You must be one of its 3 guardians. This is approval 1 of 2.',
     '48-hour timelock: the old account can veto any time before execution.',
     ofp!==ZERO32?'Fingerprint successor link will be recorded as guardian-asserted, not proof.':'No fingerprint link.']);
  out('coinOut','ROTATION PROPOSED\nOld: '+oldA+'\nNew: '+newA+'\nTx: '+EXPLORER+'/tx/'+r.hash+
    '\nA second guardian must approve, then anyone can execute after 48 hours.','ok');
}catch(e){out('coinOut','Propose failed: '+e.message,'bad')}});
$('rotApprove').onclick=()=>busy('rotation','rotApprove',STATE,async()=>{try{
  const{oldA}=rotInputs(false);
  const data=callData('approveRotation(address)',[addrWord(oldA)],[]);
  const r=await sendTx('coinOut','Approve rotation',data,BigInt(0),
    ['Action: approve guardian recovery rotation','Old account: '+oldA,
     'You must be a guardian who has not approved yet.']);
  out('coinOut','ROTATION APPROVED\nOld: '+oldA+'\nTx: '+EXPLORER+'/tx/'+r.hash,'ok');
}catch(e){out('coinOut','Approve failed: '+e.message,'bad')}});
$('rotCancel').onclick=()=>busy('rotation','rotCancel',STATE,async()=>{try{
  if(!walletAddr)await connectWallet('coinOut');
  const data=callData('cancelRotation()',[],[]);
  const r=await sendTx('coinOut','Cancel rotation',data,BigInt(0),
    ['Action: veto pending rotation for your connected account','Account: '+walletAddr]);
  out('coinOut','ROTATION CANCELLED\nAccount: '+walletAddr+'\nTx: '+EXPLORER+'/tx/'+r.hash,'ok');
}catch(e){out('coinOut','Cancel failed: '+e.message,'bad')}});
$('rotExecute').onclick=()=>busy('rotation','rotExecute',STATE,async()=>{try{
  const{oldA}=rotInputs(false);
  const data=callData('executeRotation(address)',[addrWord(oldA)],[]);
  const r=await sendTx('coinOut','Execute rotation',data,BigInt(0),
    ['Action: execute guardian recovery rotation','Old account: '+oldA,
     'Needs 2 guardian approvals and the 48-hour timelock passed.',
     'Score, coin and guardians move to the new account. Old works then pay the new account.']);
  out('coinOut','ROTATION EXECUTED\nOld: '+oldA+'\nTx: '+EXPLORER+'/tx/'+r.hash+
    '\nRotate guardians again from the new account if any guardian is no longer trusted.','ok');
}catch(e){out('coinOut','Execute failed: '+e.message,'bad')}});
$('rotRead').onclick=()=>busy('rotation','rotRead',['rotRead'],async()=>{try{
  const{oldA}=rotInputs(false);await requireChain196();
  const pendRaw=await ethCall(callData('pendingRotation(address)',[addrWord(oldA)],[]));
  const succRaw=await ethCall(callData('successorAccount(address)',[addrWord(oldA)],[]));
  if(typeof pendRaw!=='string'||pendRaw.length>450||typeof succRaw!=='string'||succRaw.length>66)
    throw new Error('malformed rotation data from RPC');
  const w=wordsOf(pendRaw),succ=wordsOf(succRaw);
  const succAddr=succ.length?'0x'+succ[0].slice(24):null;
  if(w.length<7||BigInt('0x'+w[0])===BigInt(0))
    return out('coinOut','No pending rotation for '+oldA+
      (succAddr&&BigInt(succAddr)!==BigInt(0)?'\nAlready rotated to: '+succAddr:''),'ok');
  const eta=Number(BigInt('0x'+w[1]));
  out('coinOut','Pending rotation\nOld: '+oldA+'\nNew: '+'0x'+w[0].slice(24)+
    '\nApprovals: '+Number(BigInt('0x'+w[2]))+' of 2 needed'+
    '\nProposer: '+'0x'+w[3].slice(24)+(BigInt('0x'+w[4])!==BigInt(0)?'\nApprover: '+'0x'+w[4].slice(24):'')+
    '\nExecutable after: '+new Date(eta*1000).toISOString()+
    (Date.now()>=eta*1000?' (timelock passed)':' (timelock running; owner can still veto)'),'ok');
}catch(e){out('coinOut','Read failed: '+e.message,'bad')}});
// File selection lifecycle. Without this, dropping a file on the page
// navigated the browser to that file (destroying the memory-only identity),
// a chosen file silently beat pasted text forever with no way to clear it,
// and the filename silently overrode an edited title.
const fileInput=$('file');
// Selecting a file overwrites the title field with the filename; remember
// the pre-file title so Clear file can undo it. Replacing one file with
// another keeps the original pre-file title, and a title the user edited
// after selection is theirs: Clear never reverts an edit.
let titleBeforeFile=null,fileTitle=null;
function setFileTitle(name){
  if(fileTitle===null||$('title').value!==fileTitle)titleBeforeFile=$('title').value;
  fileTitle=name;$('title').value=name}
function showFile(extra=''){const f=fileInput.files[0]||pendingFile;
  // Name the title-field copy in the announcement: it happens silently
  // otherwise, and a screen-reader user never sees the field change.
  $('fileInfo').textContent=f?`Selected: ${disp(f.name)} (${f.size} bytes). Signing seals this file, not the pasted text. Title field set to "${disp($('title').value)}".${extra}`
    :'No file selected. Signing seals the pasted text.';
  $('clearFile').hidden=!f}
function loadFile(f,extra){try{const dt=new DataTransfer();dt.items.add(f);fileInput.files=dt.files;pendingFile=null}
  catch{pendingFile=f} // no DataTransfer constructor (older Safari): hold the file directly, signing reads it
  setFileTitle(trunc(disp(f.name).trim()||'Untitled',200));showFile(extra)}
fileInput.addEventListener('change',()=>{pendingFile=null;const f=fileInput.files[0];
  if(f)setFileTitle(trunc(disp(f.name).trim()||'Untitled',200));showFile()});
$('clearFile').onclick=()=>{if(busyOp)return;pendingFile=null;fileInput.value='';
  if(fileTitle!==null&&$('title').value===fileTitle&&titleBeforeFile!==null)
    $('title').value=titleBeforeFile;
  fileTitle=null;titleBeforeFile=null;showFile();
  status('signOut','File cleared. Signing will seal the pasted text.');fileInput.focus()};
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{
  const files=e.dataTransfer?.files;
  // Text dragged into a field is the browser's own insert (dragging a
  // title or work text in from another app): do not preventDefault it
  // away as a failed file drop. The seed guards above still catch a
  // dragged seed at sign/save time. Drops anywhere else stay prevented
  // so the page never navigates to the dropped content.
  if((!files||!files.length)&&e.target&&/^(INPUT|TEXTAREA)$/.test(e.target.tagName||'')&&
     e.dataTransfer&&[...(e.dataTransfer.types||[])].includes('text/plain'))return;
  e.preventDefault();
  if(busyOp)return status('signOut','Wait for the current operation to finish, then drop the file.',true);
  if(!files||!files.length)return status('signOut','That drop had no file (folders cannot be sealed). Drop a single file, or choose one above.',true);
  loadFile(files[0],files.length>1?` Only the first of ${files.length} dropped files was loaded.`:'');
  status('signOut',`Loaded ${disp(files[0].name)}. Review the title, then Sign work.`)});
addEventListener('paste',e=>{const files=e.clipboardData?.files;
  if(!files||!files.length||e.clipboardData.getData('text'))return; // text paste into a field wins
  e.preventDefault();
  if(busyOp)return status('signOut','Wait for the current operation to finish, then paste the file.',true);
  loadFile(files[0],files.length>1?` Only the first of ${files.length} pasted files was loaded.`:'');
  status('signOut',`Loaded ${disp(files[0].name)}. Review the title, then Sign work.`)});
showFile();
// No <form>, so Enter (the mobile keyboard's Go/return key) was a dead end in every
// single-line field. Map safe fields to their action; fields that trigger a
// send or a destructive restore only advance focus to the button, so Enter
// in a field can never start (or, repeated, confirm) a transaction.
// IME guard: with a CJK input method, Enter confirms the composition
// candidate, it is not a shortcut. Chrome flags that keydown
// isComposing=true; Safari reports keyCode 229 with isComposing=false.
const isEnter=e=>e.key==='Enter'&&!e.isComposing&&e.keyCode!==229;
for(const[field,btn]of[['importSeed','restore'],
  ['price','mint'],['royalty','mint'],['rotOld','rotRead'],['rotNew','rotRead'],['rotOldFp','rotRead'],['rotNewFp','rotRead']])
  $(field).addEventListener('keydown',e=>{if(isEnter(e)){e.preventDefault();$(btn).click()}});
for(const[field,btn]of[['coin','coinBtn'],['guardians','coinBtn'],['workId','buyLicense']])
  $(field).addEventListener('keydown',e=>{if(isEnter(e)){e.preventDefault();$(btn).focus()}});
$('encPass').addEventListener('keydown',e=>{if(isEnter(e)){e.preventDefault();
  $($('encBackup').value.trim()?'restoreEnc':'exportEnc').focus()}});
$('title').addEventListener('keydown',e=>{if(isEnter(e)){e.preventDefault();$('text').focus()}});
// Select-all inside an output region must stay inside it: the regions are
// focusable divs, so the browser's Ctrl/Cmd+A selects the whole document
// — a user hand-copying their proof would also copy a backup seed shown
// in the identity output and paste it wherever the proof was going.
// Scope the selection to the region (fields keep native select-all).
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.key.toLowerCase()!=='a')return;
  const el=e.target&&e.target.closest?e.target.closest('.out,#confirmBody'):null;
  if(!el)return;
  e.preventDefault();
  const sel=getSelection();if(!sel)return;
  const range=document.createRange();range.selectNodeContents(el);
  sel.removeAllRanges();sel.addRange(range)});
// Find-in-page inside an output region: the proof output is a 180px
// box holding ~11k chars, and selection-based find (window.find, the
// find embedded webviews use) selects a deep match without scrolling
// the box or the page to it -- the match exists but sits thousands of
// pixels below the fold, so searching the proof for a fingerprint or
// the preview for an amount appears to find nothing. When a selection
// lands entirely outside its output box's visible slice, scroll the
// box (and the page, if the box itself is off-screen) to reveal it.
// Selections intersecting the visible slice -- region select-all,
// drag-select, keyboard extension -- are never touched, and an active
// pointer drag is left to the browser's own auto-scroll.
let pointerHeld=false;
addEventListener('pointerdown',()=>{pointerHeld=true},true);
addEventListener('pointerup',()=>{pointerHeld=false},true);
addEventListener('pointercancel',()=>{pointerHeld=false},true);
document.addEventListener('selectionchange',()=>{
  if(pointerHeld)return;
  const sel=getSelection();
  if(!sel||!sel.rangeCount||sel.isCollapsed)return;
  const node=sel.anchorNode;
  const el=node?(node.nodeType===1?node:node.parentElement):null;
  const box=el&&el.closest?el.closest('.out,#confirmBody'):null;
  if(!box)return;
  const r=sel.getRangeAt(0).getBoundingClientRect(),b=box.getBoundingClientRect();
  if(r.bottom>=b.top&&r.top<=b.bottom)return; // already in the visible slice
  box.scrollTop+=r.top-b.top-12;
  const b2=box.getBoundingClientRect();
  if(b2.bottom<0||b2.top>innerHeight)box.scrollIntoView({block:'nearest'})});
// In-app install: Chromium fires beforeinstallprompt only when the app is
// installable and not yet installed; capture it (preventDefault stops the
// browser mini-infobar) and offer our own button instead. The event is
// single-use: hide the button before awaiting prompt() so a double click
// cannot prompt twice, and stay hidden after a dismissal until the browser
// chooses to fire again. iOS Safari never fires this; the apple-touch-icon
// + capable metas cover Add to Home Screen there.
let deferredInstall=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;
  const b=$('installBtn');if(b)b.hidden=false});
$('installBtn').onclick=async()=>{const b=$('installBtn');
  if(!deferredInstall){b.hidden=true;return}
  const promptEvent=deferredInstall;deferredInstall=null;b.hidden=true;
  try{await promptEvent.prompt();await promptEvent.userChoice}catch{}};
addEventListener('appinstalled',()=>{deferredInstall=null;
  const b=$('installBtn');if(b)b.hidden=true});
// File-handler consumer, registered last so every state it checks
// (busyOp, confirmResolve) exists before any delivery can fire.
if(window.launchQueue&&typeof window.launchQueue.setConsumer==='function')
  try{window.launchQueue.setConsumer(launchFile)}catch{}
// OFF-1/3: offline shell + honest mainnet button label when offline.
const netLabel=()=>{$('onchain').textContent=navigator.onLine?'Verify on mainnet':'Verify on mainnet (offline)'};
addEventListener('online',netLabel);addEventListener('offline',netLabel);netLabel();
if(navigator.serviceWorker&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
  let hadController=!!navigator.serviceWorker.controller,updateShown=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    // A new shell claimed this tab. Never force-reload: the seed/proof live
    // only in memory. Offer the reload and let the user save first.
    if(!hadController){hadController=true;return} // first install claim
    if(updateShown)return;updateShown=true;
    const bar=document.createElement('div');bar.className='updatebar';bar.setAttribute('role','status');
    const btn=document.createElement('button');btn.type='button';btn.textContent='Reload now';
    btn.onclick=()=>location.reload();document.body.prepend(bar);
    // Insert the live region empty, fill it a tick later: a role=status
    // element inserted already carrying its text is not announced.
    setTimeout(()=>{bar.textContent='A new QuantVault version is ready. Save your seed backup and proof first, then reload. ';
      bar.append(btn)},50)});
  navigator.serviceWorker.register('sw.js').then(reg=>{
    setInterval(()=>{reg.update().catch(()=>{})},60*60*1000); // long-lived tabs poll hourly
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='visible')reg.update().catch(()=>{})});
  }).catch(err=>console.warn('QuantVault offline shell unavailable:',err&&err.message||err));}
// Degraded mode: every control ships disabled and #jsWarn ships visible,
// so with JavaScript off, the bundle blocked (script blocker, CSP hash
// mismatch, corrupt partial upload), or init throwing partway, the page
// is honestly dead instead of accepting a seed into fields that do
// nothing. Reaching this last init step is the proof the app is live:
// only now enable the controls and hide the warning.
for(const el of document.querySelectorAll('button,input,textarea,select'))
  el.disabled=false;
const jsWarn=$('jsWarn');if(jsWarn)jsWarn.hidden=true;
}
