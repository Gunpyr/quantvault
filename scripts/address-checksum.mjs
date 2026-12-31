// Level: destination confusion — EIP-55 checksum typos in guardian /
// rotation addresses, zero/self rotation targets, coin URLs carrying
// embedded credentials. Prior rounds validated address SHAPE (0x+40hex)
// and coin URL scheme/host, but a single-character typo in a checksummed
// guardian address still registered silently (recovery then depends on an
// address nobody controls), and a coin URL like
// https://user:password@host/ would be stored onchain forever, password
// included, with the authority reading as the trusted name before the @.
// Stubbed wallet/RPC only; no network, no spend. Checksums computed
// independently with ethers getAddress.
import {chromium} from 'playwright-core';import fs from 'fs';
import {getAddress} from 'ethers';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,200))};
// Three letter-rich addresses; checksummed forms via ethers (independent).
const lower=['0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae',
  '0x5aaeb6053f3e63c6a2f2ee53c1b2ffc1a2b3c4d5e'.slice(0,42),
  '0xfedcba9876543210fedcba9876543210fedcba98'];
const cs=lower.map(a=>getAddress(a));
// Digit typo preserving case: change one hex letter to another letter.
const typo=a=>{const i=a.search(/[a-fA-F]/);const c=a[i]==='a'||a[i]==='A'?'b':'a';
  return a.slice(0,i)+(a[i]===a[i].toUpperCase()?c.toUpperCase():c)+a.slice(i+1)};
const bad=typo(cs[0]);
let badIsBad=false;try{getAddress(bad)}catch{badIsBad=true}
ok('fixture: typo address really fails EIP-55',badIsBad&&bad.toLowerCase()!==cs[0].toLowerCase(),bad+' vs '+cs[0]);
ok('fixture: checksummed forms are mixed-case',cs.every(a=>/[a-f]/.test(a)&&/[A-F]/.test(a)),cs.join(','));

const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{
  window.__txs=[];
  new MutationObserver(()=>{const d=document.getElementById('confirmDlg');
    if(d&&d.open)document.getElementById('confirmSend').click()})
    .observe(document,{subtree:true,attributes:true,attributeFilter:['open']});
  const acct='0x2222222222222222222222222222222222222222';
  window.ethereum={request:async({method,params})=>{
    if(method==='eth_chainId')return '0xc4';
    if(method==='eth_requestAccounts'||method==='eth_accounts')return [acct];
    if(method==='eth_estimateGas')return '0x493e0';
    if(method==='eth_sendTransaction'){window.__txs.push(params[0]);return '0x'+'ab'.repeat(32)}
    throw new Error('unexpected '+method)}};
  window.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);let result;
    if(body.method==='eth_chainId')result='0xc4';
    else if(body.method==='eth_call')result='0x'+'0'.repeat(64);
    else if(body.method==='eth_getTransactionReceipt')
      result={status:'0x1',blockNumber:'0x4c4b40',transactionHash:'0x'+'ab'.repeat(32)};
    else if(body.method==='eth_blockNumber')result='0x'+(79940000).toString(16);
    else if(body.method==='eth_getBlockByNumber')
      result={number:body.params[0],hash:'0x'+'ef'.repeat(32),
        timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)};
    else throw new Error('unexpected rpc '+body.method);
    return {ok:true,json:async()=>({jsonrpc:'2.0',id:body.id,result})}};
});
await p.goto('file:///home/hatch/workspace/quantvault/index.html');
await p.waitForTimeout(300);
const txt=async()=>p.textContent('#coinOut');
const txCount=()=>p.evaluate(()=>window.__txs.length);
const waitOut=re=>p.waitForFunction(r=>new RegExp(r).test(
  document.getElementById('coinOut').textContent),re.source,{timeout:20000});

// 1. Valid checksummed guardians (one typed lowercase) register, and the
// output shows the checksummed form the user can compare against source.
await p.fill('#guardians',[cs[0],lower[1],cs[2]].join(', '));
await p.click('#coinBtn');await waitOut(/Guardians registered/);
ok('valid checksummed guardians sent',await txCount()===1);
ok('output shows checksummed form for lowercase-typed guardian',
  (await txt()).includes(cs[1]),await txt());

// 2. One-digit typo in a checksummed guardian: rejected, nothing sent.
await p.fill('#guardians',[bad,cs[1],cs[2]].join(', '));
await p.click('#coinBtn');await p.waitForTimeout(500);
let t=await txt();
ok('guardian checksum typo rejected',/checksum/i.test(t),t);
ok('guardian checksum typo: nothing sent',await txCount()===1);

// 3. All-lowercase and all-uppercase carry no checksum: still accepted.
await p.fill('#guardians',lower.join(', '));
await p.click('#coinBtn');await waitOut(/Guardians registered/);
ok('all-lowercase guardians accepted',await txCount()===2);
await p.fill('#guardians',lower.map(a=>'0x'+a.slice(2).toUpperCase()).join(', '));
await p.click('#coinBtn');await waitOut(/Guardians registered/);
ok('all-uppercase guardians accepted',await txCount()===3);

// 4. Zero-address guardian rejected in plain words before any send.
await p.fill('#guardians',['0x'+'0'.repeat(40),cs[1],cs[2]].join(', '));
await p.click('#coinBtn');await p.waitForTimeout(500);
t=await txt();
ok('zero guardian rejected plainly',/zero address/i.test(t),t);
ok('zero guardian: nothing sent',await txCount()===3);
await p.fill('#guardians','');

// 5. Coin URL with embedded credentials: authority confusion + the
// password would be published onchain. Rejected, secret never echoed.
await p.fill('#coin','https://user:s3cr3tpass@example.com/coin');
await p.click('#coinBtn');await p.waitForTimeout(500);
t=await txt();
ok('coin URL with password rejected',/credential|password|username/i.test(t),t);
ok('coin password never echoed in output',!t.includes('s3cr3tpass'),t);
ok('coin credential URL: nothing sent',await txCount()===3);
await p.fill('#coin','https://pump.fun@evil.example/coin');
await p.click('#coinBtn');await p.waitForTimeout(500);
t=await txt();
ok('coin URL with username authority rejected',/credential|password|username/i.test(t),t);
ok('coin username URL: nothing sent',await txCount()===3);

// 6. @ in path/query is not credentials: accepted.
await p.fill('#coin','https://example.com/@festus?ref=a@b');
await p.click('#coinBtn');await waitOut(/Coin set onchain/);
ok('coin URL with @ in path/query accepted',await txCount()===4);
await p.fill('#coin','');

// 7. Rotation targets: checksum typo, zero, and self (case variant).
await p.fill('#rotOld',cs[0]);await p.fill('#rotNew',bad);
await p.click('#rotPropose');await p.waitForTimeout(500);
t=await txt();
ok('rotation new-account checksum typo rejected',/checksum/i.test(t),t);
ok('rotation typo: nothing sent',await txCount()===4);
await p.fill('#rotNew','0x'+'0'.repeat(40));
await p.click('#rotPropose');await p.waitForTimeout(500);
t=await txt();
ok('rotation to zero address rejected plainly',/zero address/i.test(t),t);
await p.fill('#rotNew',lower[0]); // same account as rotOld, lowercase
await p.click('#rotPropose');await p.waitForTimeout(500);
t=await txt();
ok('rotation to same account rejected plainly',/same account/i.test(t),t);
ok('rotation invalid targets: nothing sent',await txCount()===4);

// 8. Bad-checksum old account on a read is rejected too (typo'd reads
// would report "no pending rotation" for the wrong account).
await p.fill('#rotOld',bad);await p.fill('#rotNew','');
await p.click('#rotRead');await p.waitForTimeout(500);
t=await txt();
ok('rotation read bad-checksum old rejected',/checksum/i.test(t),t);

// 9. Valid checksummed rotation proposal still goes through.
await p.fill('#rotOld',cs[0]);await p.fill('#rotNew',cs[1]);
await p.click('#rotPropose');await waitOut(/ROTATION PROPOSED/);
ok('valid checksummed rotation proposed',await txCount()===5);
ok('rotation output shows checksummed addresses',
  (await txt()).includes(cs[0])&&(await txt()).includes(cs[1]),await txt());

ok('pageerrors []',errs.length===0,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();process.exit(fail?1:0);
