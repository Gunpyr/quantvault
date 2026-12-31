// Post-deploy V3 checks. Default eth_call only; --genesis anchors one
// genesis work from burner (small gas) if not already anchored.
import { ethers } from 'ethers';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import fs from 'fs';
const depPath=new URL('../deployment.json',import.meta.url);
const dep=JSON.parse(fs.readFileSync(depPath,'utf8'));
const p=new ethers.JsonRpcProvider('https://rpc.xlayer.tech',196);
const abi=['function anchor(uint256,uint16,bytes,bytes,bytes,bytes) returns (bytes32)',
 'function works(bytes32) view returns (address,uint16,bytes32,uint256)',
 'function pendingRotation(address) view returns (address,uint64,uint8,address,address,bytes32,bytes32)',
 'function passportScore(address) view returns (uint256)',
 'function pendingWithdrawals(address) view returns (uint256)',
 'function successorAccount(address) view returns (address)',
 'function fingerprintAccount(bytes32) view returns (address)',
 'function setGuardians(address[3])','function proposeRotation(address,address,bytes32,bytes32)'];
const c=new ethers.Contract(dep.v3.contract,abi,p);
const burner=dep.v3.deployer;
let pass=0,fail=0;const check=(n,ok)=>{console.log(ok?'PASS':'FAIL',n);ok?pass++:fail++};
check('code present',(await p.getCode(dep.v3.contract)).length>2);
check('pendingRotation zero',(await c.pendingRotation(burner))[0]===ethers.ZeroAddress);
check('passportScore zero',(await c.passportScore(burner))===0n);
check('pendingWithdrawals zero',(await c.pendingWithdrawals(burner))===0n);
check('successor zero',(await c.successorAccount(burner))===ethers.ZeroAddress);
const keys=ml_dsa65.keygen(new Uint8Array(32).fill(11));
const manifest=new TextEncoder().encode(JSON.stringify({app:'QuantVault',version:1,title:'QuantVault V3 genesis',chain:196,alg:'ML-DSA-65'}));
const sig=ml_dsa65.sign(manifest,keys.secretKey);
const domain=ethers.keccak256(ethers.toUtf8Bytes('QuantVaultV3 anchor claim'));
const claim=ethers.getBytes(ethers.solidityPacked(
 ['bytes32','uint256','address','address','bytes32','bytes32','uint256','uint16'],
 [domain,196n,dep.v3.contract,burner,ethers.keccak256(manifest),ethers.keccak256(keys.publicKey),0n,1000]));
const claimSig=ml_dsa65.sign(claim,keys.secretKey);
const id=ethers.keccak256(ethers.solidityPacked(['bytes32','bytes32'],
 [ethers.keccak256(manifest),ethers.keccak256(keys.publicKey)]));
const existing=await c.works(id);
if(existing[0]===ethers.ZeroAddress){
 const sim=await c.anchor.staticCall(0,1000,keys.publicKey,sig,manifest,claimSig,{from:burner});
 check('anchor sim (verifyPQ true) returns id '+sim,sim===id);
 const bad=Uint8Array.from(sig);bad[0]^=1;let rev=false;
 try{await c.anchor.staticCall(0,1000,keys.publicKey,bad,manifest,claimSig,{from:burner})}catch{rev=true}
 check('tampered manifest sig reverts',rev);
 const badC=Uint8Array.from(claimSig);badC[0]^=1;rev=false;
 try{await c.anchor.staticCall(0,1000,keys.publicKey,sig,manifest,badC,{from:burner})}catch{rev=true}
 check('tampered claim sig reverts',rev);
 if(process.argv.includes('--genesis')){
  const b=JSON.parse(fs.readFileSync('/home/hatch/workspace/agent-wallet/burner.json','utf8'));
  if(b.address.toLowerCase()!==burner.toLowerCase())throw new Error('burner mismatch');
  const wallet=new ethers.Wallet(b.private_key,p);
  const bal=await p.getBalance(burner);console.log('burner before',ethers.formatEther(bal));
  const tx=await c.connect(wallet).anchor(0,1000,keys.publicKey,sig,manifest,claimSig);
  const rc=await tx.wait();console.log('genesis tx',tx.hash,'block',rc.blockNumber,'gasUsed',rc.gasUsed.toString());
  dep.v3.anchorTx=tx.hash;dep.v3.anchorId=id;dep.v3.anchorBlock=rc.blockNumber;
  fs.writeFileSync(depPath,JSON.stringify(dep,null,2)+'\n');
  check('genesis anchored',(await c.works(id))[0].toLowerCase()===burner.toLowerCase());
  check('fingerprint bound',(await c.fingerprintAccount(ethers.keccak256(keys.publicKey))).toLowerCase()===burner.toLowerCase());
  console.log('burner after',ethers.formatEther(await p.getBalance(burner)));
 }
}else{console.log('genesis already anchored by',existing[0],'id',id);check('genesis exists',true)}
let rev=false;
try{await c.proposeRotation.staticCall(burner,'0x1111111111111111111111111111111111111111',ethers.ZeroHash,ethers.ZeroHash,{from:burner})}catch{rev=true}
check('non-guardian propose reverts',rev);
console.log(`PASS ${pass} FAIL ${fail}`);process.exit(fail?1:0);
