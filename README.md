# QuantVault

**Own your work in the quantum era.**

![QuantVault logo](assets/logo-256.png)

QuantVault is a post-quantum creator vault for X Layer mainnet (chain 196).
You generate an ML-DSA-65 identity in your browser, seal a file or text into a
signed proof, and anyone can check that proof — locally, or against X Layer
mainnet's post-quantum precompile. No account, no server, no seed ever leaves
your device.

- **Live app:** https://gunpyr.github.io/quantvault/
- **Repo:** https://github.com/Gunpyr/quantvault
- **Demo video:** [54.9s walkthrough](demo/quantvault-demo.mp4) (1280x720)
- **Logo:** [`assets/logo-256.png`](assets/logo-256.png) (256x256)
- **Contract v2 (X Layer mainnet, chain 196):** [`0x0D1eE60cD7d639604575207dB46A2464c2DdF430`](https://www.oklink.com/xlayer/address/0x0D1eE60cD7d639604575207dB46A2464c2DdF430)
  (guardian recovery rotation live; app points here)
- **Contract v1:** [`0xDD37485655735aC8A87d1f6a9e114F58FF662083`](https://www.oklink.com/xlayer/address/0xDD37485655735aC8A87d1f6a9e114F58FF662083)
  (v1 anchors/licenses remain readable and licensable; state did not migrate)

Built for the X Layer x Pump.fun Post-Quantum Season hackathon
(deadline 2027-01-06 23:59 UTC).

## Why post-quantum?

Ordinary signatures (ECDSA, RSA) rest on maths a large quantum computer can
break. ML-DSA (FIPS 204, the standardised form of Dilithium) is designed to
resist quantum attacks. X Layer mainnet exposes ML-DSA-65 verification as a
precompile, so a contract — or a plain `eth_call` — can check a post-quantum
signature onchain today. QuantVault uses that to bind creative work to a
quantum-resistant identity.

## What works today (live app)

1. **PQ identity** — generate an ML-DSA-65 keypair in-browser
   (public key 1,952 bytes, signature 3,309 bytes), with fingerprint
   (`qv1_...`), seed backup export, copy, print, and restore.
2. **Sign work** — seal text or a file (up to 50 MB; drag-drop and paste a
   file work too). The app hashes the content (SHA-256) and signs a manifest
   (title, hash, size, time) into a portable proof JSON you can
   copy, share, or print.
3. **Verify provenance** — paste anyone's proof JSON and verify it locally.
   The result names the signer fingerprint and the exact work sealed.
   A tamper test shows a changed proof being rejected.
4. **Verify on mainnet** — the same proof is checked by X Layer mainnet's
   ML-DSA-65 precompile via a read-only `eth_call` (no wallet, no gas, no
   transaction). A valid proof returns `1`; a tampered one returns `0`.
5. **Wallet wiring to the deployed contract** — connect a wallet on chain
   196, anchor a sealed work (`anchor`, trusted block timestamp), buy a
   license by work ID (`license`, exact price read from the contract), read
   your onchain passport score, and register creator coin + three guardian
   addresses (`setCoin` / `setGuardians`). License/anchor lookups check v2
   first, then v1. Every send is simulated with
   `eth_call`, gas-estimated, shown as a preview and confirmed in the app
   before the wallet is asked; a reverting call never reaches the wallet.
6. **Encrypted seed backup** — scrypt (N=2^17) + AES-256-GCM passphrase
   backup export/restore, alongside the plaintext export. No reset if the
   passphrase is forgotten.
7. **Guardian recovery rotation (v2)** — 2 of 3 guardians propose/approve
   moving your account bindings (passport score, creator coin, guardians)
   to a new account, with a 48-hour timelock, owner veto any time before
   execution, per-guardian 7-day proposal cooldown, and an optional
   guardian-asserted fingerprint successor link. Old anchored works then
   pay the new account. It cannot recover a lost PQ seed.
8. **Trusted anchor timestamp** — check any proof against the contract: if
   anchored, the app reports the `Anchored` event's block time, clearly
   separated from the proof's self-asserted signed time.

The app is installable and works offline after first load (service worker
precaches the app shell only — your seed and proofs are never networked or
cached). Identity and proofs live in memory only: nothing is written to
localStorage, cookies, or IndexedDB, and the app warns you before you close
the tab with an unexported seed.

## How to verify a proof yourself

1. Open https://gunpyr.github.io/quantvault/
2. Click **Generate identity**, then **Sign work** on any text or file.
3. Click **Verify proof** — it should report VERIFIED with your fingerprint.
4. Click **Tamper test** — the altered proof must be rejected.
5. Click **Verify on mainnet** — X Layer chain 196's ML-DSA-65 precompile
   should return `1` for your proof.
6. To check someone else's work, paste their proof JSON into the import box
   and repeat steps 3 and 5. You do not need their seed — only the proof.

## Architecture

```
Browser (single-file app, no backend)
  index.html            shipped app: markup + styles + inlined bundle,
                        hash-pinned CSP, PWA manifest + service worker
  app/main.js           source of the app logic
  @noble/post-quantum   ML-DSA-65 keygen/sign/verify (pinned 0.8.2)
  @noble/hashes         SHA-256 (pinned 2.5.1)
        |
        |  read-only eth_call (chain 196 verified before every call)
        v
X Layer mainnet (196)
  ML-DSA-65 precompile  0x786C617965720000000000000000000000000100
  RPCs                  rpc.xlayer.tech, xlayerrpc.okx.com (fallback)
        |
        |  deployed contract below
        v
contracts/QuantVaultV2.sol   (v1: contracts/QuantVault.sol)
  verifyPQ()   length-checked staticcall to the ML-DSA-65 precompile (internal in v2)
  anchor()     records a work; id/manifest hash/fingerprint are derived
               onchain from the signed manifest, never caller-chosen,
               so a signature cannot be replayed onto another work
  license()    buyer pays the creator exactly the anchored price,
               excess refunded, nothing trapped; royalty bps recorded
               for resale; double-license and self-license revert
  passport     soulbound score (no transfer function exists)
  setCoin() / setGuardians()   creator coin URL + 2-of-3 guardians
  propose/approve/cancel/executeRotation()
               2-of-3 guardian recovery, 48h timelock, owner veto;
               license() pays the creator's current (rotated) account
```

### Post-quantum precompile (verified live, 2026-12-30)

Read-only probes against mainnet and testnet are recorded in
[`PQ-VERIFY.md`](PQ-VERIFY.md). Summary:

| Item | Value |
|---|---|
| Chain | X Layer mainnet, chain ID 196 (`0xc4`) |
| ML-DSA-65 precompile | `0x786c617965720000000000000000000000000100` |
| Input | `publicKey (1952B) \|\| signature (3309B) \|\| message` |
| Output | always 32 bytes: `1` valid, `0` invalid |
| Tampered / empty input | returns `0` |
| Direct-call gas estimate | ~234,867 (mostly calldata), ~0.000005 OKB at 0.02 gwei |

The app only trusts a mainnet verdict after strict checks: chain ID exactly
196, well-formed JSON-RPC envelope, and a result that is exactly the 32-byte
`0` or `1` the precompile returns. Anything malformed falls back to the
second RPC instead of being reported as a verdict.

## Honest status

- **The contract IS deployed on X Layer mainnet (chain 196)**,
  2026-12-31, owner-approved:
  - Contract: [`0xDD37485655735aC8A87d1f6a9e114F58FF662083`](https://www.oklink.com/xlayer/address/0xDD37485655735aC8A87d1f6a9e114F58FF662083)
  - Deploy tx: [`0xadebb1440e93460a1cedc268e948112e32ed8a27c312266f6f0e008ea20e2dd3`](https://www.oklink.com/xlayer/tx/0xadebb1440e93460a1cedc268e948112e32ed8a27c312266f6f0e008ea20e2dd3)
    (block 79929572, 1,337,914 gas, onchain code byte-identical to the
    solc 0.8.39 / optimizer-200 build of `contracts/QuantVault.sol`)
  - Genesis anchor tx: [`0x1d3241e3c80483e28a384733ffcd08d307bfbe52f915b6d87fa62be0cf76e115`](https://www.oklink.com/xlayer/tx/0x1d3241e3c80483e28a384733ffcd08d307bfbe52f915b6d87fa62be0cf76e115)
    (block 79929585; `verifyPQ` returned true for a real ML-DSA-65
    signature and false for a tampered manifest; anchored work id
    `0x91d5861bdec4d4e34e825fa9aaa3cfc085978143905886219fe2174e67e6164a`,
    passport score 25)
  - The app now sends real transactions to it (anchor / license / setCoin /
    setGuardians) through the user's own wallet, each simulated and
    previewed first. No transaction has been sent from the app yet in
    testing — wiring is verified against a stubbed wallet/RPC.
- **Guardian recovery rotation IS live on v2**, deployed 2026-12-31,
  owner-approved:
  - Contract v2: [`0x0D1eE60cD7d639604575207dB46A2464c2DdF430`](https://www.oklink.com/xlayer/address/0x0D1eE60cD7d639604575207dB46A2464c2DdF430)
  - Deploy tx: [`0xc180aba33d7c6d60c685a8a26f33bd68e438fd053839023073b507b8a0254049`](https://www.oklink.com/xlayer/tx/0xc180aba33d7c6d60c685a8a26f33bd68e438fd053839023073b507b8a0254049)
    (block 79935974, 1,348,217 gas, onchain code byte-identical to the
    solc 0.8.39 / optimizer-runs-1 / viaIR build of
    `contracts/QuantVaultV2.sol`, 5,988 deployed bytes)
  - Post-deploy `eth_call` checks: zero pending/score/successor state, a
    real ML-DSA-65 anchor simulation returns a work id, tampered signature
    reverts, non-guardian propose reverts. No v2 anchor transaction yet:
    the deployer balance after deployment covers no further transaction,
    so the first v2 anchor will be a user's.
  - V1 state did not migrate. V1 anchors/licenses/scores stay on v1; the
    app checks v2 first, then v1, for license and anchor-timestamp lookups,
    and shows both passport scores. New anchors, coin and guardians go to v2.
  - Two colluding/compromised guardians can rotate an account whose owner
    never vetoes within 48 hours. That is inherent to social recovery:
    pick guardians you trust. The fingerprint successor link is
    guardian-asserted, not proof, and a later conflicting claim under the
    successor account does not overwrite the original link.
  - To fit deployment gas, v2 keeps `creatorCoin`/`guardians`/`licensedBy`
    internal (read them from `CoinSet`/`GuardiansSet`/`Licensed` events),
    has no approval event (read `pendingRotation`), and `setCoin` enforces
    https prefix + length onchain while the app validates the full URL.
- **Passport score is gameable.** It is a v1 reputation signal, not proof of
  identity; anchoring proves a signature, not authorship, truth, or
  originality, and a copier could anchor a stolen manifest first.
- **Seed backup:** plaintext export still exists (whoever holds it holds
  the identity); encrypted passphrase backup (scrypt + AES-256-GCM) is now
  offered and preferred. A weak passphrase is the weak point; no passkey yet.
- **Unaudited dependencies.** `@noble/post-quantum` and the X Layer PQ
  precompile are used as-is; neither has had a formal audit for this project.

## Audit and testing

QuantVault has been through 23 recorded audit/test rounds (2026-12-30 to
2026-12-31), each a different level, never repeating a test. Full detail in
[`AUDIT.md`](AUDIT.md); exact tests in [`TEST-LEDGER.md`](TEST-LEDGER.md).
Highlights:

- Round 1-2: full-file audit + deep fuzz — XSS via `innerHTML`, contract
  anchor replay, trapped royalty, fake onchain success claims, and missing
  proof import all found and fixed.
- Round 3: WCAG 2.2 AA accessibility (contrast, live regions, focus, alerts).
- Round 4: property-based manifest/proof fuzz, 600/600.
- Round 5: RPC failure injection — malformed RPC replies could previously
  fake a "MAINNET VERIFIED"; now strict envelope/result checks, 22/22.
- Round 6: concurrency races — identity switching mid-sign, stale verdicts.
- Round 7: performance/large-file — oversize text minting unverifiable proofs.
- Round 8: storage/persistence — seed-loss warning, seed cleared on restore.
- Round 9: contract formal invariants — 3,217 checks against a model,
  double-license double-pay fixed.
- Round 10: ML-DSA-65 known-answer tests (Wycheproof) — 210/210 verify,
  101/101 sign, 39/39 keygen exact.
- Round 11: mobile device lab, 7 emulated devices, 37/37.
- Round 12: CSP/security headers — hash-pinned CSP, frame refusal, exfil
  channels blocked, 20/20.
- Round 13: dependency supply-chain — exact pins, reproducible bundle, 40/40.
- Round 14: i18n/RTL/Unicode spoofing — forged signer lines, homoglyph
  guardians.
- Round 15: file-input adversarial — drop destroying identity, clear-file.
- Round 16: print/share — printable seed/proof backup, share-proof.
- Round 17: offline/PWA — installable shell, insecure-context hashing,
  offline signal, build stamp.
- Round 18: browser-engine compat — older Safari parse/API gaps, 18/18.
- Round 19: clock skew — impossible dates, self-asserted time warnings, 18/18.
- Round 20: license payment path simulation (adversarial creator/buyer
  contracts: rejecting, reentrant, gas-griefing, return/revert-bomb) 34/34,
  plus registration field audit; stale pre-deploy app copy fixed.
- Round 21: roadmap wiring — stubbed wallet/RPC anchor/license/passport/
  coin/guardians with simulation + preview + cancel paths, exact decimal
  price parsing, encrypted backup roundtrip, anchor timestamp lookup, 22/22.
- Round 22: forced-colors / zoom reflow / text-spacing, 19/19.
- Round 23: guardian rotation v2 — local-EVM adversarial suite 86/86
  (timelock boundary, owner veto, replacement reset, cooldown, guardian-set
  veto, third-approval cap, fingerprint squatting, rotation cycle,
  non-fresh new account, reentrant execute during license payment), app
  rotation UI stubbed-wallet checks, mainnet deploy + `eth_call` checks.

Every button and feature has also been click-tested valid and invalid
(38/39 first pass; the one failure was the VM's proxy blocking the live RPC
fetch, since verified live in a real browser: Generate, Sign, then
"MAINNET VERIFIED: X Layer chain 196 ML-DSA-65 precompile returned 1").

## Run the checks

```bash
npm install        # exact-pinned deps; lockfile is authoritative
node scripts/verify-all.mjs      # compile + local verify + mainnet probe
node scripts/fuzz-deep.mjs       # deep fuzz regression
node scripts/crypto-kat.mjs      # ML-DSA-65 Wycheproof vectors
node scripts/contract-invariants.mjs  # local-EVM contract invariants
```

More suites live in `scripts/` (accessibility, concurrency, RPC injection,
mobile, CSP, supply-chain, i18n, file-input, print/share, offline).
Note: any bundle/style edit changes the CSP hash in `index.html` — rerun
`node scripts/csp-embedding.mjs` after rebuilding, and bump the service
worker version + footer build stamp, or the cached shell serves a stale build.

## Roadmap

1. ~~Deploy `QuantVault.sol` to X Layer mainnet~~ — done 2026-12-31;
   contract, deploy tx and genesis anchor are linked in Honest status above.
2. ~~Wire the app's license/passport/coin/guardian sections to the deployed
   contract (wallet connect, real transactions)~~ — done 2026-12-31;
   simulated + previewed sends, stubbed-wallet verified (22/22).
3. ~~Guardian key-rotation execution (2-of-3 recovery that actually
   rotates)~~ — done 2026-12-31; v2 deployed, app wired, design and
   residuals in `GUARDIAN-ROTATION.md`.
4. ~~Encrypted seed backup (passphrase) and a trusted timestamp via the
   anchor transaction~~ — done 2026-12-31 (scrypt + AES-256-GCM; anchor
   event block time). Passkey backup remains future work.

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Festus Sunday Onoruoyiza.
