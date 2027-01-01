// Level: exact-decimal money parsing (price OKB -> wei, royalty % -> bps).
// Prior rounds spot-checked price/royalty validation inside all-buttons;
// the conversion itself was never property-tested against a BigInt model,
// and its adversarial-length behaviour was never measured: parseOKB ran
// BigInt() on the whole digit string BEFORE the <2^256 range check, so a
// pasted 2,000,000-digit price froze the page ~8.6s (quadratic decimal
// conversion) only to be rejected. Local preview only; no wallet, no send.
import {chromium} from 'playwright-core';import fs from 'fs';import http from 'http';
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n,String(x).slice(0,260))};
const html=fs.readFileSync(new URL('../index.html',import.meta.url));
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html)});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}/`;
const exe=fs.readdirSync(process.env.HOME+'/.cache/ms-playwright').find(d=>d.startsWith('chromium-'));
const b=await chromium.launch({executablePath:`${process.env.HOME}/.cache/ms-playwright/${exe}/chrome-linux64/chrome`,args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1000,height:900}});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(base);await p.waitForTimeout(300);
await p.click('#gen');await p.fill('#text','money parsing work');await p.click('#sign');
await p.waitForFunction(()=>/Signed/.test(document.getElementById('signOut').textContent),null,{timeout:8000});

// Drive the local anchor preview in bulk: set fields, click, read output.
const preview=(price,royalty)=>p.evaluate(([pr,ro])=>{
  document.getElementById('price').value=pr;
  document.getElementById('royalty').value=ro;
  const t0=performance.now();
  document.getElementById('mint').click();
  return {out:document.getElementById('mintOut').textContent,ms:performance.now()-t0};
},[price,royalty]);

// BigInt model, independent of the app code.
const fmtWei=wei=>{const s=wei.toString().padStart(19,'0');
  const i=s.slice(0,-18),f=s.slice(-18).replace(/0+$/,'');return f?i+'.'+f:i};
const MAXWEI=2n**256n-1n;
// Seeded PRNG so the run is reproducible.
let seed=0x51ab3;const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
const randWei=()=>{let v=0n;const bytes=1+Math.floor(rnd()*32);
  for(let i=0;i<bytes;i++)v=(v<<8n)|BigInt(Math.floor(rnd()*256));return v};

// 1. Round-trip: 200 random wei values + edges, preview shows exact amount.
{
  const cases=[0n,1n,9n,10n**18n-1n,10n**18n,10n**18n+1n,123456789012345678n,MAXWEI,MAXWEI-1n];
  for(let i=0;i<200;i++)cases.push(randWei());
  let bad='';
  for(const wei of cases){
    const {out}=await preview(fmtWei(wei),'10');
    if(!out.includes('License price: '+fmtWei(wei)+' OKB')){bad=wei+' -> '+out.split('\n')[3];break}
  }
  ok('price round-trip exact for 209 wei values incl 0, 1 wei, 2^256-1',!bad,bad);
}
// 2. Boundary: 2^256 wei (one over max) and a 61-digit integer part reject.
{
  const over=await preview(fmtWei(MAXWEI+1n),'10');
  const big61=await preview('1'+'0'.repeat(60),'10');
  ok('price >=2^256 wei rejected',/Price must be/.test(over.out)&&/Price must be/.test(big61.out),
    over.out.split('\n')[0]+' / '+big61.out.split('\n')[0]);
}
// 3. Royalty: every sampled bps value round-trips to the exact percent.
{
  let bad='';
  const samples=[];for(let bps=0;bps<=10000;bps+=137)samples.push(bps);
  samples.push(1,99,101,3333,9999,10000);
  for(const bps of samples){
    const pct=(bps/100).toFixed(2).replace(/\.?0+$/,'')||'0';
    const {out}=await preview('0.01',pct);
    if(!out.includes('Royalty: '+(bps/100)+'%')){bad=bps+' ('+pct+') -> '+out.split('\n')[3];break}
  }
  ok('royalty round-trip exact for sampled bps 0..10000',!bad,bad);
}
// 4. Invalid forms reject with the field message, never a preview.
{
  const badPrices=['','+1','-1','-0','1e3','1,5','1_000','0x10','1 0','NaN',
    'Infinity','1..0','١٢','１２','0.1234567890123456789','1.0000000000000000000','  ','.'];
  let bad='';
  for(const v of badPrices){const {out}=await preview(v,'10');
    if(!/Price must be/.test(out)){bad=JSON.stringify(v)+' -> '+out.split('\n')[0];break}}
  ok('invalid price forms rejected (17 forms)',!bad,bad);
  const badRoy=['','-1','100.01','101','10.001','1e2','+10','١٠'];
  bad='';
  for(const v of badRoy){const {out}=await preview('0.01',v);
    if(!/Royalty must be/.test(out)){bad=JSON.stringify(v)+' -> '+out.split('\n')[0];break}}
  ok('invalid royalty forms rejected (8 forms)',!bad,bad);
}
// 5. Accepted normalisation: outer whitespace trimmed, leading zeros and
//    trailing fractional zeros canonicalised in the preview.
{
  // Note: type=number sanitises programmatic whitespace/'5.' to '' in
  // Chromium before the app sees it; parser trim/trailing-dot handling is
  // cross-engine defence. Leading zeros do reach the parser.
  const a=await preview('0001.500','0010.50');
  ok('leading/trailing zeros canonicalised',
    a.out.includes('License price: 1.5 OKB')&&a.out.includes('Royalty: 10.5%'),
    a.out.split('\n')[3]);
  const dot=await preview('.5','.5');
  ok('leading-dot decimals accepted exactly (.5 OKB, 0.5%)',
    dot.out.includes('License price: 0.5 OKB')&&dot.out.includes('Royalty: 0.5%'),
    dot.out.split('\n')[3]);
  const modes=await p.evaluate(()=>({price:document.getElementById('price').inputMode,
    royalty:document.getElementById('royalty').inputMode}));
  ok('both money fields offer a decimal keypad (inputmode=decimal)',
    modes.price==='decimal'&&modes.royalty==='decimal',JSON.stringify(modes));
  const z=await preview('0'.repeat(100000)+'1','0'.repeat(100000)+'10');
  ok('100k leading zeros still exact (1 OKB, 10%) and fast',
    z.out.includes('License price: 1 OKB')&&z.out.includes('Royalty: 10%')&&z.ms<1000,
    'ms='+Math.round(z.ms)+' '+z.out.split('\n')[3]);
}
// 6. Adversarial length: Chromium's type=number empties overflow values
//    (>~1e308) before the app sees them, so the BigInt freeze is not
//    reachable here; the parser still rejects >60 significant digits
//    before BigInt() as cross-engine defence. Assert fast rejection.
{
  const huge=await preview('9'.repeat(2000000),'10');
  ok('2M-digit price rejected in <1000ms (no BigInt freeze)',
    /Price must be/.test(huge.out)&&huge.ms<1000,'ms='+Math.round(huge.ms));
  const hugeRoy=await preview('0.01','9'.repeat(2000000));
  ok('2M-digit royalty rejected in <1000ms',
    /Royalty must be/.test(hugeRoy.out)&&hugeRoy.ms<1000,'ms='+Math.round(hugeRoy.ms));
}
ok('no pageerrors',!errs.length,errs.join(';'));
console.log(`\nPASS ${pass} FAIL ${fail}`);
await b.close();srv.close();
process.exit(fail?1:0);
