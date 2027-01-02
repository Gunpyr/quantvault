// Level: undo/redo edit-history resurrection of cleared fields.
// Never used before: autofill/form-history (round 31) covered browser
// restoration of typed values on reload/back-nav, and storage (round 8)
// covered the seed field being cleared after restore -- but nobody
// pressed Ctrl+Z afterwards. The app clears secret fields
// programmatically (importSeed after restore, encPass on every exit,
// encBackup after encrypted restore, every field on a fresh pageshow).
// If the browser's per-field undo stack survives that programmatic
// clear, one Ctrl+Z (or Edit > Undo, or a mobile keyboard undo) brings
// the seed/passphrase back into a field the app believes is empty --
// visible to screen-share/print, and re-submittable. Real keyboard
// input only (typed + pasted), real Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,220))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1000,height:900},permissions:['clipboard-read','clipboard-write']});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(base);await p.waitForTimeout(250);
const val=id=>p.evaluate(i=>document.getElementById(i).value,id);
// Undo alone looks clean (the programmatic clear is not an undoable
// edit, so Ctrl+Z silently rewinds the typing); REDO then replays the
// typing into the cleared field. Exercise the full cycle.
const undo=async id=>{await p.focus('#'+id);
  for(const k of['Control+z','Control+z','Control+Shift+z','Control+Shift+z','Control+y']){
    await p.keyboard.press(k);await p.waitForTimeout(60)}
  return val(id)};
const SEED='11'.repeat(32),PASS='correct horse battery staple';

// 1. Typed seed -> Restore succeeds -> field cleared -> Ctrl+Z.
await p.click('#importSeed');await p.keyboard.type(SEED);
ok('seed typed into restore field',(await val('importSeed'))===SEED);
await p.click('#restore');await p.waitForTimeout(500);
ok('restore cleared the seed field',(await val('importSeed'))==='');
const afterUndo1=await undo('importSeed');
ok('undo/redo cycle after restore does not resurrect the seed',afterUndo1==='',JSON.stringify(afterUndo1.slice(0,20))+' len='+afterUndo1.length);

// 2. Pasted seed (clipboard paste is the real restore path) -> restore
//    again (same identity, overwrite confirm: seed restored = saved,
//    works=0, so no dialog) -> Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
await p.evaluate(s=>navigator.clipboard.writeText(s),SEED);
await p.focus('#importSeed');await p.keyboard.press('Control+v');await p.waitForTimeout(120);
ok('seed pasted into restore field',(await val('importSeed'))===SEED);
await p.click('#restore');await p.waitForTimeout(500);
ok('second restore cleared the seed field',(await val('importSeed'))==='');
const afterUndo2=await undo('importSeed');
ok('undo/redo after pasted-seed restore does not resurrect',afterUndo2==='', 'len='+afterUndo2.length);
await p.keyboard.press('Control+Shift+z');await p.waitForTimeout(80);
await p.keyboard.press('Control+y');await p.waitForTimeout(80);
ok('redo keys do not resurrect the seed either',(await val('importSeed'))==='');

// 3. Typed passphrase -> encrypted export (identity loaded) -> field
//    cleared on exit -> Ctrl+Z must not bring the passphrase back.
await p.click('#encPass');await p.keyboard.type(PASS);
await p.click('#exportEnc');await p.waitForTimeout(2500);
const idOut=await p.evaluate(()=>document.getElementById('idOut').textContent);
ok('encrypted export produced a blob',/ENCRYPTED BACKUP/.test(idOut),idOut.slice(0,60));
ok('export cleared the passphrase field',(await val('encPass'))==='');
const afterUndo3=await undo('encPass');
ok('undo/redo after export does not resurrect the passphrase',afterUndo3==='', 'len='+afterUndo3.length);

// 4. Wrong-passphrase encrypted restore: passphrase cleared on the
//    failure path too; undo must not restore it for a retry leak.
const blob=idOut.slice(idOut.indexOf('{'));
await p.fill('#encBackup',blob);
await p.click('#encPass');await p.keyboard.type('wrong passphrase entirely');
await p.click('#restoreEnc');await p.waitForTimeout(2500);
ok('failed restore cleared the passphrase field',(await val('encPass'))==='');
const afterUndo4=await undo('encPass');
ok('undo/redo after failed restore does not resurrect passphrase',afterUndo4==='', 'len='+afterUndo4.length);

// 5. Successful encrypted restore clears encBackup + encPass; undo in
//    either field must not resurrect blob or passphrase.
await p.fill('#encBackup',blob);
await p.click('#encPass');await p.keyboard.type(PASS);
await p.click('#restoreEnc');await p.waitForTimeout(2500);
ok('encrypted restore cleared blob field',(await val('encBackup'))==='');
ok('encrypted restore cleared passphrase field',(await val('encPass'))==='');
ok('undo/redo in blob field does not resurrect the blob',(await undo('encBackup'))==='');
ok('undo/redo in passphrase field does not resurrect it',(await undo('encPass'))==='');

// 6. Non-secret fields: undo still works normally for the user's own
//    editing (the fix must not break ordinary text undo), and a
//    pageshow-style reset is not undone into existence. Type in title,
//    undo removes it (native behaviour preserved).
await p.click('#title');await p.keyboard.press('Control+a');await p.keyboard.type('My draft title');
await p.keyboard.press('Control+z');await p.waitForTimeout(80);
const titleAfterUndo=await val('title');
ok('ordinary undo in a text field still works',titleAfterUndo!=='My draft title',JSON.stringify(titleAfterUndo));

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`PASS ${pass} FAIL ${fail}`);
await b.close();srv.close();process.exit(fail?1:0);
