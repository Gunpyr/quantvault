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
- **Contract v3 (X Layer mainnet, chain 196):** [`0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a`](https://www.oklink.com/xlayer/address/0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a)
  (claim-bound anchor, anti-Sybil passport, pull payments, guardian rotation; app points here)
- **Contract v2:** [`0x0D1eE60cD7d639604575207dB46A2464c2DdF430`](https://www.oklink.com/xlayer/address/0x0D1eE60cD7d639604575207dB46A2464c2DdF430)
  (v2 anchors/licenses remain readable and licensable; state did not migrate)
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
   (`qv1_...`), seed backup export, copy, browser-printable output, and restore.
2. **Sign work** — seal text or a file (up to 50 MB; drag-drop and paste a
   file work too). The app hashes the content (SHA-256) and signs a manifest
   (title, hash, size, time) into a portable proof JSON you can
   copy, share, or browser-print.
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
   addresses (`setCoin` / `setGuardians`). License/anchor lookups check v3, v2 and v1:
   if a work was anchored on more than one, the conflict is shown and the
   earliest anchor wins. On v3 only the seed holder can anchor (claim
   signature binds wallet, work and terms), so a shared proof cannot be
   front-run; v1/v2 anchoring was permissionless. Every send is simulated with
   `eth_call`, gas-estimated, shown as a preview and confirmed in the app
   before the wallet is asked; a reverting call never reaches the wallet.
6. **Encrypted seed backup** — scrypt (N=2^17) + AES-256-GCM passphrase
   backup export/restore, alongside the plaintext export. The KDF runs in
   a same-origin worker (`scrypt-worker.js`, main-thread fallback) so the
   page does not freeze, and malformed-backup rejections burn a dummy
   scrypt so their timing matches a wrong passphrase. No reset if the
   passphrase is forgotten.
7. **Guardian recovery rotation (v3)** — 2 of 3 guardians propose/approve
   moving your account bindings (passport score, creator coin, guardians)
   to a new account, with a 48-hour timelock, owner veto any time before
   execution, per-guardian 7-day proposal cooldown, and an optional
   guardian-asserted fingerprint successor link. Old v3-anchored works then
   pay the new account (v2/v1 works still pay under their own contracts). It cannot recover a lost PQ seed.
8. **Trusted anchor timestamp** — check any proof against v3, v2 and v1: if
   anchored, the app reports the earliest `Anchored` event's block time
   (event logs are identity-checked and scanned in 100-block chunks from the
   deployment blocks, the RPC range cap, with no scan cap — the full range
   is searched, ends first, with progress shown), clearly separated from the proof's
   self-asserted signed time. A work anchored on several contracts shows all
   anchors with a conflict warning.

The app is installable and works offline after first load: Chromium
shows an in-app **Install app** button when it offers installation, and
iOS uses Add to Home Screen (apple-touch-icon + capable metas). The
installed app also receives shares and can open a saved proof `.json`
file directly (loaded for review, never auto-verified). The
service worker precaches the app shell only — your seed is never networked or cached;
a proof is sent to the X Layer RPC only when you click Verify on
mainnet, and anchoring publishes it onchain). Identity and proofs live in memory only: nothing is written to
localStorage, cookies, or IndexedDB, and the app warns you before you close
the tab with an unexported seed.

## How to verify a proof yourself

1. Open https://gunpyr.github.io/quantvault/
2. Click **Generate identity**, then **Sign work** on any text or file.
3. Click **Verify proof** — it should report VERIFIED with your fingerprint.
4. Click **Run tamper test** — the altered proof must be rejected.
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
  RPCs                  rpc.xlayer.tech + xlayerrpc.okx.com (quorum: both
                        asked, disagreement fails closed, single-source
                        answers are labelled as such)
        |
        |  deployed contract below
        v
contracts/QuantVaultV3.sol   (v2/v1 kept readable)
  verifyPQ()   length-checked staticcall to the ML-DSA-65 precompile (internal)
  anchor()     records a work; a second PQ claim signature binds wallet,
               chain, contract, manifest, fingerprint, price and royalty,
               so only the seed holder can anchor and proofs cannot be
               front-run; fingerprint binds to its first account
  license()    buyer pays at least the anchored price; creator current
               account is credited 95% as a pull balance, 5% stays locked
               backing passport points, excess credited back to buyer;
               royalty bps recorded; double/self-license revert
  withdraw()   pays pending pull balance to current rotation successor
  passport     soulbound score from paid licenses only (anchoring earns
               nothing; capped, diminishing per buyer, cost-backed)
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
  - The app sends real transactions to v3 (below), and reads/licenses v2/v1 works (anchor / license / setCoin /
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
  - V1 state did not migrate; v2 state likewise stays on v2 (see v3 below).
  - Two colluding/compromised guardians can rotate an account whose owner
    never vetoes within 48 hours. That is inherent to social recovery:
    pick guardians you trust. The fingerprint successor link is
    guardian-asserted, not proof, and a later conflicting claim under the
    successor account does not overwrite the original link.
  - To fit deployment gas, v2 keeps `creatorCoin`/`guardians`/`licensedBy`
    internal (read them from `CoinSet`/`GuardiansSet`/`Licensed` events),
    has no approval event (read `pendingRotation`), and `setCoin` enforces
    https prefix + length onchain while the app validates the full URL.
- **V3 contract IS deployed on X Layer mainnet**, 2026-12-31, app wired to it:
  - Contract v3: [`0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a`](https://www.oklink.com/xlayer/address/0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a)
  - Deploy tx: [`0xbea471e7402fd4aa2068e79fff56a2b21d0542647399c929768b5ad936e38d77`](https://www.oklink.com/xlayer/tx/0xbea471e7402fd4aa2068e79fff56a2b21d0542647399c929768b5ad936e38d77)
    (block 79986992, 1,588,902 gas, onchain code byte-identical, 7,101 bytes)
  - Genesis anchor tx: [`0x8f183bbea7873e24d74c899cca6fb7e4bc957a83fb72afa9d0ea8bd31ee0651c`](https://www.oklink.com/xlayer/tx/0x8f183bbea7873e24d74c899cca6fb7e4bc957a83fb72afa9d0ea8bd31ee0651c)
    (block 79987068, work id `0xbf01690a4f8c12a586f52fb48d2719f46a1dbd181d45c68345ea0bb7914b6504`; anchor simulation verified a real
    ML-DSA-65 manifest + claim signature, tampered manifest/claim reverted,
    fingerprint bound to deployer, zero score/pending/successor state;
    `scripts/post-deploy-v3-check.mjs` 11/11)
  - Fixes v2 residuals: PQ-signed anchor claim binding account + fingerprint
    + terms (proof-sharer cannot front-run), passport score only from paid
    licenses backed by a 5% locked fee with diminishing per-buyer points and
    caps (anchoring earns nothing), pull payments with withdraw UI (rejecting
    payee cannot brick a license), rotation guards against already-rotated
    accounts, cycles and old-account anchoring. Local-EVM suite 93/93.
  - V1/V2 state did not migrate. Lookups check v3+v2+v1, earliest anchor
    wins, conflicts shown; passport shows v3+v2+v1 and total. New anchors,
    coin, guardians and rotation go to v3. Design in [`V3.md`](V3.md).
- **Anchor before sharing a proof widely (v1/v2).** The signature binds the
  manifest, not the anchoring EVM account: anyone holding a proof could
  anchor it first under their own account, and the creator's later anchor
  would revert. Anchoring proves this PQ key signed this manifest, not
  that the anchoring account is the creator. V3 closes this for new anchors.
- **Passport score is gameable (v1/v2).** It is a reputation signal, not
  proof of identity; anchoring proves a signature, not authorship, truth,
  or originality, and a copier could anchor a stolen manifest first on v1/v2.
  V3 score is cost-backed (5% locked, capped, diminishing).
- **Seed backup:** plaintext export still exists (whoever holds it holds
  the identity); encrypted passphrase backup (scrypt + AES-256-GCM) is now
  offered and preferred. A weak passphrase is the weak point; no passkey yet.
- **Unaudited dependencies.** `@noble/post-quantum` and the X Layer PQ
  precompile are used as-is; neither has had a formal audit for this project.

## Audit and testing

QuantVault has been through 65 recorded audit/test rounds (2026-12-30 to
2027-01-02), each a different level, never repeating a test. Full detail in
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
  price parsing, encrypted backup roundtrip, anchor timestamp lookup, 26/26.
- Round 22: forced-colors / zoom reflow / text-spacing, 19/19.
- Round 23: guardian rotation v2 — local-EVM adversarial suite 86/86
  (timelock boundary, owner veto, replacement reset, cooldown, guardian-set
  veto, third-approval cap, fingerprint squatting, rotation cycle,
  non-fresh new account, reentrant execute during license payment), app
  rotation UI stubbed-wallet checks, mainnet deploy + `eth_call` checks.
- Round 24: wallet-provider failure injection, 23/23 — chain/account flips,
  malformed hash/receipt/estimate, revert fallback-shopping all fixed.
- Round 25: audit everything — every file, all 26 buttons, v1/v2 contracts
  (onchain bytecode byte-identical, live precompile true/false), docs/links,
  registration draft, demo/logo, live repo/Pages vs reality. Fixed Step 4
  v1-address copy, silently-dead buttons during async ops, coin+guardians
  partial-success reporting, stale docs. Residuals: anchor claim is
  front-runnable if a proof is shared before anchoring (signature binds the
  manifest, not the anchoring account); passport score is Sybil-farmable;
  demo video (Dec 30) predates wallet/rotation UI.

- Round 26: swarm overload — six parallel adversarial levels (anchor
  timestamp/getLogs, contract gas/ABI, docs/links, encrypted backup,
  soak/memory, service-worker/dialog) then a fix pass. Both-contract anchor
  lookup with earliest-wins and conflict warning, strict log/block/tuple
  validation, 100-block chunked event scan, RPC timeouts and revert
  decoding, in-app Cancel-default confirm dialog, SW cache scoping and
  network-first navigation, encrypted-backup strict shape/lengths and
  passphrase strength. Exact counts in `TEST-LEDGER.md` Round 26.
- Round 27: cross-implementation proof interop, 23/23 — `PROOF-FORMAT.md`
  spec + independent CLI verifier (`scripts/verify-proof.mjs`); Python
  canonicalisation pitfalls documented.
- Round 28: V3 contract residuals, 93/93 local EVM — claim-signature anchor
  binding, cost-backed passport, pull payments, rotation edges. Built and
  tested, then deployed + app wired 2026-12-31 (see Honest status).
- Round 29: keyboard-only full journey, 41/41 — skip link, full Tab order,
  Space/Enter activation, dialog trap; confirm preview made
  keyboard-scrollable and post-send focus lands on the output region.
- Round 30: install gaps, 23/23 — apple-touch-icon (180x180) and
  apple-mobile-web-app-capable metas for iOS Add to Home Screen, in-app
  Install button driven by `beforeinstallprompt` (single-use event,
  dismissal/appinstalled handled), maskable + touch icons in the service
  worker precache. Chromium CDP reports no installability errors and a
  real `beforeinstallprompt` fires; Firefox/WebKitGTK verified too.
- Round 31: autofill / password-manager / form-history, 41/41 — every
  control `autocomplete="off"`, password-manager ignore hints on the seed
  and passphrase fields, and browser-restored field values cleared on
  `pageshow` (back-navigation was resurrecting guardian addresses and
  sealed text on a fresh, identity-less page).
- Round 32: mutation testing, 72/72 mutants killed — a 47-assertion
  oracle over 24 shipped pure functions (extracted verbatim) kills every
  single-token operator/boundary/constant flip; the 2 first-pass
  survivors were oracle gaps (wordsOf content, 16-digit block timestamp),
  now pinned. Baseline passed: no app bug found, no code changed.
- Round 33: selector collision / storage layout, 153/153 — every v1/v2/v3
  function/error/event selector cross-checked against independent keccak,
  no collisions or function/error overlap, app `callData` signatures and
  the 22-entry revert-selector map match the deployed v2 ABI exactly,
  slots sequential with no packing overlap, and live dispatch probes
  (unknown/truncated/value-bearing calldata) all revert. Clean: no code
  changed. Note v3 shifts storage slots vs v2 — safe only as a fresh
  deploy (no proxy/delegatecall exists in any version).
- Round 34: EIP-6963 multi-wallet discovery, 26/26 — the app read only
  `window.ethereum`, the single slot competing extensions overwrite, so
  with several wallets installed whichever injected last silently got
  every request, and swapping the slot after connecting redirected a
  later anchor send to the new provider (both reproduced). Now announced
  wallets (and legacy `providers` arrays) populate a picker, connecting
  with several wallets requires an explicit pick, the chosen provider is
  pinned for the session, and hostile announcements (duplicate uuid,
  forged names, floods, malformed details) cannot replace or bury a real
  wallet. Single-wallet and legacy-only behaviour unchanged.

- Round 27: cross-implementation proof interop, 23/23 — the proof format
  was undocumented, so "verify anywhere" only meant "in this app". Now
  [`PROOF-FORMAT.md`](PROOF-FORMAT.md) specifies the manifest, canonical
  signed bytes, and legacy encoding, and
  `node scripts/verify-proof.mjs proof.json [file]` verifies a proof
  (and content match) without the app. Python canonicalisation is
  byte-identical to the app's for hostile titles (with `ensure_ascii=False`;
  the Python default silently breaks non-ASCII titles).

- Round 28: V3 residuals fix — anchor claim binding, anti-Sybil passport,
  pull payments, rotation edges; local-EVM adversarial 93/93 with a toy
  PQ verifier etching the precompile so binding failures are real
  reverts. Not deployed: burner shortfall measured live at exactly
  0.0000316727 OKB; see [`V3.md`](V3.md).

- Round 29: non-contract residuals — lying-RPC quorum (both endpoints
  compared on every read and on the precompile verdict; disagreement
  fails closed, one-down degrades to labelled single-source), uncapped
  getLogs anchor scan (middle-range anchors found, progress shown),
  scrypt worker + timing-equalised backup rejection, hanging-wallet
  wait explanation (lock held, no double-send), all-buttons check
  rewritten (29/29 buttons, offline stubs, nonzero exit on failure),
  property-fuzz now extracts shipped `parseTime`/`verifiedMsg` instead
  of a drifted replica. Build is `node scripts/build.mjs`.

Every button and feature has also been click-tested valid and invalid
(28 app buttons + 2 dialog buttons wired in the current UI; live Generate, Sign, then
"MAINNET VERIFIED: X Layer chain 196 ML-DSA-65 precompile returned 1"
verified in a real browser).

## Run the checks

```bash
npm install        # exact-pinned deps; lockfile is authoritative
node scripts/verify-all.mjs      # compile + local verify + mainnet probe
node scripts/fuzz-deep.mjs       # deep fuzz regression
node scripts/crypto-kat.mjs      # ML-DSA-65 Wycheproof vectors
node scripts/contract-invariants.mjs  # local-EVM contract invariants
node scripts/quantvault-v3.mjs        # V3 adversarial suite, 93/93 (deployed, see deployment.json)
node scripts/post-deploy-v3-check.mjs # V3 live checks (eth_call; --genesis anchors genesis)
```

More suites live in `scripts/` (accessibility, concurrency, RPC injection,
mobile, CSP, supply-chain, i18n, file-input, print/share, offline).
Note: rebuild with `node scripts/build.mjs [stamp]` — it rebundles,
reinlines, regenerates the CSP hashes, and keeps the service-worker
version + footer build stamp in step. Then rerun
`node scripts/csp-embedding.mjs`.

## Roadmap

1. ~~Deploy `QuantVault.sol` to X Layer mainnet~~ — done 2026-12-31;
   contract, deploy tx and genesis anchor are linked in Honest status above.
2. ~~Wire the app's license/passport/coin/guardian sections to the deployed
   contract (wallet connect, real transactions)~~ — done 2026-12-31;
   simulated + previewed sends, stubbed-wallet verified (26/26).
3. ~~Guardian key-rotation execution (2-of-3 recovery that actually
   rotates)~~ — done 2026-12-31; v2 deployed, app wired, design and
   residuals in `GUARDIAN-ROTATION.md`.
4. ~~Encrypted seed backup (passphrase) and a trusted timestamp via the
   anchor transaction~~ — done 2026-12-31 (scrypt + AES-256-GCM; anchor
   event block time). Passkey backup remains future work.

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Festus Sunday Onoruoyiza.
- Round 35: screen-reader simulation, 21/21 — Chromium accessibility tree
  plus live-region announcement capture. Errors were announced politely
  (a static `aria-live="polite"` overrode `role="alert"`), warning lines
  (future signed time, single-source RPC, anchor conflict) never reached
  the announcement, sibling fields read the last error as their
  description, output regions flooded landmark navigation (15 landmarks),
  and anchor-scan progress announced every wave (41 messages in the test
  scan). Now alerts are assertive, announcements carry warning lines,
  only the invalid field is described by its error, outputs are labelled
  groups (9 landmarks), progress announces once per 10%, file selection
  announces the title it copies, and the update bar is inserted empty so
  it is actually announced. Real NVDA/VoiceOver still untested.
- Round 36: IME composition, 33/33 — the Enter that confirms a CJK
  input-method candidate also ran every Enter shortcut: focus jumped
  out of title/coin/guardians/workId/passphrase mid-composition, and
  composing Enter clicked Restore, the license draft, and the rotation
  network read. Enter handlers now ignore composing keydowns
  (isComposing / keyCode 229); plain Enter unchanged. No real IME in
  the VM — synthetic composition events only.
- Round 37: hostile error-message injection, 22/22 — wallet/RPC error
  text was echoed raw into the verdict output regions: a lying RPC
  forged MAINNET VERIFIED/Signer lines under a failed check, a hostile
  wallet forged ANCHORED/Tx lines under "Connect failed:", bidi
  controls survived, and wallet message/code were uncapped. External
  error text is now cleaned and capped where it enters (errText).
- Round 64: PWA file_handlers / launchQueue, 28/28 — opening a saved proof
  .json with the installed app loads it for review (never auto-verifies),
  seed-shaped/oversize/non-proof files refused without echo.
- Round 65: display_override / window-controls-overlay, 43/43 — desktop
  installs get the overlay title bar with the header as drag region,
  content inset past OS controls on either side (Windows right, macOS
  left), skip link clear of the control strip; standalone fallback kept.
