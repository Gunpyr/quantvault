# QuantVault Audit — 2026-12-30

> Note 2026-12-31: the Dec 30 scope/unfixed section below is historical and superseded by Rounds 17-25 appended below (contracts deployed, rotation live, encrypted backup shipped).
Scope: every file in ~/workspace/quantvault (excl node_modules/.git binaries), live https://gunpyr.github.io/quantvault/ fetched, repo index/README only on GitHub (contract/docs not yet uploaded — parent browser step).
Tools: bb-local-toolkit/bug-bounty methodology (prove harm), unslop detector, solc compile, headless Chromium fuzz (scripts/fuzz-audit.mjs), mainnet eth_call. cbh/slither/semgrep not installed/applicable; npm audit blocked 403 policy.

## Critical — FIXED
1. XSS via innerHTML: title/file name/coin/guardians/RPC JSON injected into DOM; seed in page = identity theft chain. Fixed textContent everywhere; fuzz `<img onerror>` creates no element, no dialog.
2. Contract anchor replay: any valid PQ sig anchored arbitrary id/manifest/price as caller. Fixed: id/manifestHash/fingerprint derived onchain from signed manifest+pk.
3. Royalty trapped: license sent price-royalty, royalty locked forever, no withdraw. Fixed: creator full price, excess refunded, royalty recorded for resale.
4. royaltyBps>10000 underflow; fixed cap. Reentrancy on license call; fixed lock + state before call. Self-license score farm; fixed no score self-buy.
5. Fake success: buttons showed loading/done check even on failure; mint/passport/coin claimed created/issued/saved locally. Fixed press effect only, honest local draft/preview copy in UI+README.
6. No proof import: "anyone can verify" false. Fixed paste proof JSON + export in sign output. Length checks pk1952/sig3309.

## High/Medium — FIXED
Invalid seed hex/length crashed silently; now validated errors. Coin javascript: URL accepted; now https only, guardians exactly 3 distinct. Negative price/royalty>100; validated. Mainnet fetch no timeout/error; now 15s abort, HTTP/RPC errors. File size cap 50MB. Guardian zero/dup/self onchain validated. verifyPQ length checks. @noble/post-quantum "latest" pinned 0.8.2. LICENSE + .gitignore added. README stale 6,422B/claims corrected.

## Unfixed / risks
- Contract NOT deployed; license/passport/coin/recovery not onchain yet. Guardian rotation execution absent (registry only).
- Passport score Sybil/junk-work farmable; anchor proves signing, not authorship/truth/originality. First-anchor race: copier can anchor stolen manifest first (creator = msg.sender, not bound to PQ identity owner proof beyond sig possession).
- Seed backup plaintext in DOM, no encryption/passkey; XSS elsewhere = total loss. Noble + X Layer PQ precompile unaudited.
- Manifest JSON.stringify canonicalisation fragile across implementations; time is self-asserted, no trusted timestamp until anchor tx.
- index.template.html stale dark pre-unslop version — do not rebuild from it. app/bundle.js regenerated from app/main.js; index.html is shipped artifact.
- GitHub repo lacks contract/docs/AUDIT; live Pages still pre-audit build until parent uploads fixed index.html.
- RESEARCH/PLAN contain aspirational components (C2PA, AA, bonding) not built; PQ-VERIFY gas/claims verified live earlier.

## Tool outputs
verify-all: compile errors [], bytecode 9224, local verify true, tamper false, mainnet precompile 0x...01.
fuzz-audit: img element false, VERIFIED, TAMPER REJECTED, bad/short seed rejected, bad proof FAILED, javascript: coin rejected, negative price rejected, pageerrors/dialogs [].
unslop detect index.html: found nothing, exit 0. Secrets grep: no keys/mnemonics; .env.example empty deployer key.

## Round 2 — 2026-12-30 deep test
Fixed: imported proof ignored by mainnet/tamper (used local proof) — now currentProof everywhere; manifest key-order fragility — canonical sorted signing, legacy verify retained; proof schema not validated (app/chain/alg/sha/size/time/title) — strict; empty text signed title hash — rejected; unicode surrogate slice — codepoint trunc; stale proof after identity change — cleared; seed 0x/whitespace; proof >100k rejected; coin bare https:// rejected; price >1e9 rejected; RPC chainId 196 verified before eth_call.
Contract fixed: free/repeat license passport farm (price>0 + once per buyer/work), anchor score once per fingerprint, manifest >4096 rejected, setCoin https-only onchain. Compile 10,985B.
Tests: fuzz-deep mobile 375 no overflow, unicode, reordered proof VERIFIED, tamper each field FAILED, malformed/oversize rejected, empty/coin/price rejected, pageerrors []. unslop 0. Live Pages 200 (pre-round2 until upload).
Unfixed: creator contract rejecting payment locks license (no pull-payment), passport still Sybil-farmable across identities, seed plaintext, noble/precompile unaudited, large file 50MB in-memory hash.

## Round 3 — Accessibility WCAG 2.2 AA fixes (approved)
Fixed A11Y-1 step contrast #8a5a12, A11Y-2 input border #8a8268, A11Y-3 seed non-live + password input, A11Y-4 proof non-live short status, A11Y-5 focusable labelled outputs, A11Y-6 main tabindex=-1, A11Y-7 role=alert + aria-invalid/describedby, A11Y-8 disabled/aria-busy async, A11Y-9 input types + section aria-labelledby.
Verified headless 375px: seed/sign status short, VERIFIED, TAMPER REJECTED, price aria-invalid+alert, no overflow/errors. fuzz-deep pass. unslop detector 0 findings. Screenshot app-screenshot-a11y.png.

## Round 4 — 2026-12-30 16:14 WAT property-based manifest/proof fuzz
600/600 pass (24 random manifests x roundtrip/key-order/19 mutations/sig+pk flips/truncate/extend). Fixed: whitespace-malleable proof hex verified locally but built invalid onchain eth_call data (now normalized via unhex/hex); check() schema now exactly-8-keys, non-empty title, ISO-UTC time string only. Noted: NFC/NFD title visual collision, 200-codepoint title truncation collision (hash still binds), duplicate-key last-wins safe, no __proto__ pollution. Bundle rebuilt+inlined; fuzz-deep regression pass. Parent upload index.html/app/property script/AUDIT/ledger.

## Round 5 — 2026-12-30 17:14 WAT RPC failure injection
22 stubbed-fetch scenarios vs real onchain handler. Fixed: malformed RPC result (true/"1"/"0x01"/huge hex/id mismatch/no jsonrpc/malleable chainId) previously claimed MAINNET VERIFIED; missing/null/value-2 result misreported "returned 0" without fallback. Now strict envelope+chainId 0xc4+exact 32B 0/1 result, malformed falls back to second RPC, timeout cleared in finally. 22/22 pass, fuzz-deep regression pass. Residual: well-formed lying primary RPC trusted (no quorum).

## Round 6 — 2026-12-30 18:14 WAT concurrency races
12 scenarios/15 assertions, deterministic digest+fetch delays. Fixed: busy() only disabled triggering button — gen during sign silently re-signed under new identity (works reset), restore during gen left displayed fp != exported seed identity, gen/edit/verify during onchain left MAINNET VERIFIED over cleared identity or tampered pasted proof, mint/passport/verify during sign emitted stale results, export-seed display overwritten by late identity output. Now selective state-button locks (coin stays live), busyOp dispatch guard, identitySeq stale-completion guard, sign keys snapshot+abort, onchain proof-snapshot verdict withholding. 15/15 pass, fuzz-deep regression pass.

## Round 7 — 2026-12-30 19:14 WAT performance/large-file
17 assertions, sparse 0/1MB/50MB/50MB+1 files + huge text/title/coin/guardians/seed/proof inputs. Fixed: pasted text had no 50MB cap — oversize ASCII/unicode text signed (~21s, ~103MB heap) into a proof check() itself rejects; now length+byte caps matching verifier. 0-byte file signed; now rejected. Coin/guardians uncapped echoed 100k/300k chars into DOM; now 2048/1024-char caps. trunc() materialised all codepoints of huge titles; now first-n iteration. 50MB exact signs 281ms/verifies, 50MB+1 rejected from metadata. fuzz-deep regression pass, unslop 0.

## Round 8 — 2026-12-30 20:14 WAT storage/persistence
26 assertions over http://127.0.0.1. Clean: zero web storage/cookies/IndexedDB/Cache writes, seed absent from storage/history/URL, reload/back-nav resurrect nothing, poisoned storage ignored, storage-throwing and second-tab isolation fine. Fixed: no beforeunload warning before losing an unexported generated seed (memory-only identity destroyed silently on close/reload); restore left seed in #importSeed (now cleared on success); Generate/Restore silently overwrote identity+proof+works (now confirm when unexported or works>0, cancel keeps all); stale proof/passport displays after identity replacement (outputs reset). 26/26 pass, fuzz-deep + concurrency 15/15 regression pass, unslop 0.

## Round 9 — 2026-12-30 21:14 WAT contract formal invariants
Local EVM (ethereumjs, mock PQ precompile returning 1), 300-op seeded sequence vs model + targeted edges, invariants checked after every op (contract balance 0, score/balances == model, royalty exact, works immutable). Fixed: double license double-paid (now reverts), free license unrecorded in licensedBy (now recorded; 0-price payment call skipped), self-license succeeded (now reverts), royalty price*bps overflow panic on huge prices (overflow-safe exact), setCoin bare https:///space/newline URLs accepted + short-string panic 0x32 (now length>8, no control/space bytes, reasoned revert), setCoin/setGuardians emitted no events (CoinSet/GuardiansSet added). 3217/3217 pass, fuzz-deep regression pass. Contract still not deployed; index.html unchanged.

## Round 10 — 2026-12-30 22:14 WAT crypto KAT (Wycheproof ML-DSA-65)
210/210 verify, 101/101 sign exact, 39 keygen pk exact vs noble 0.8.2. Fixed: legacy-encoded proof verified locally but onchain sent canon bytes (mainnet would reject) — verifiedMsg() now returns exact verified bytes for the precompile; VERIFIED named no signer/work (anyone's sig read as yours) — verify/mainnet outputs now show signer fp + title/sha/size/time (@noble/hashes sync sha256, direct dep); check() threw on malformed pk/sig instead of FAILED. 15/15 pass, fuzz-deep + concurrency 15/15 + rpc 22/22 regression, unslop 0. Noted: empty ctx (domain sep via manifest fields, matches precompile), no seed wipe, weak restored seeds accepted.

## Round 11 — 2026-12-30 23:14 WAT mobile device lab
7 emulated devices 280-844px wide, touch tap flow, 4x CPU throttle. Clean: no h-overflow even at 280px fold, tap targets >=44px, input font 16px (no iOS focus zoom), rotation preserves session, throttled gen+sign+verify 406ms. Fixed: no copy path for seed/proof on a phone (Copy seed/Copy proof buttons, clipboard+fallback, clipboard-risk warning), Enter key dead end in all single-line fields (now runs the field's action), autocapitalize/autocorrect could rewrite seed/proof/coin/guardians (now off), no viewport-fit/safe-area (now cover + insets). 37/37 pass, fuzz-deep + concurrency 15/15 + storage 26/26 regression, unslop 0. Real WebKit/Android Chrome not available here — emulation only.

## Round 12 — 2026-12-31 00:14 WAT CSP / security headers / embedding
Pre-fix PASS 6 FAIL 14: no CSP/referrer policy, all simulated-XSS exfil channels (script/img/fetch/beacon/form/object/frame/ws) reached an evil origin, injected form navigated away, cross-origin frame got full clickjackable UI. Fixed: hash-pinned meta CSP (script/style sha256 exact, default-src 'none', connect-src only the two X Layer RPCs, base-uri/form-action/frame/worker/manifest/object 'none'), referrer no-referrer, in-page frame refusal (Pages cannot send frame headers; meta frame-ancestors ignored). 20/20 pass, fuzz-deep + concurrency 15/15 + storage 26/26 + rpc 22/22 + mobile 37/37 regression, unslop 0. Residual: CSP hash must regenerate on any bundle/style edit (test enforces); allowed RPC endpoints remain a theoretical exfil sink for executed code, but injected execution is blocked.

## Round 13 — 2026-12-31 01:14 WAT dependency supply-chain
40 assertions, offline. Clean: 63/63 locked packages registry+sha512, bundle byte-reproducible from locked deps and CSP-hash-equal, no eval/sourcemap/external hosts beyond RPCs, only install script dev esbuild. Fixed: 7 caret-range direct deps pinned exact (solc had drifted 0.8.28->0.8.39, contract bytecode irreproducible from package.json); ethers (test-only) moved runtime->devDependencies, lock regenerated (dev flags only). 40/40 pass, fuzz-deep regression pass. Residual: no CVE scan (npm audit 403 policy).

## Round 14 — 2026-12-31 02:14 WAT i18n/RTL/Unicode display spoofing
17 assertions, crafted signed proofs with hostile titles. Fixed: imported title newlines forged Signer/SHA-256 lines in verify output and bidi controls reordered the verdict — display-only disp() strips controls/bidi/ZWSP (ZWJ kept, signed bytes untouched) in verify/mainnet/mint/guardians; guardian distinctness was lowercase-only so NFC/NFD/ZWSP variants and Cyrillic homoglyphs counted as distinct 2-of-3 guardians — now NFKC + invisible-strip + lookalike skeleton; coin draft echoed raw IDN lookalike host — now parsed punycode href. Legit Arabic/Hebrew/CJK/emoji titles and guardians intact. 17/17 pass, fuzz-deep/csp 20/20/supply 40/40 regression, unslop 0.

## Round 15 — 2026-12-31 04:14 WAT file-input adversarial / drag-drop lifecycle
16 assertions, headless Chromium. Fixed: dropping a file navigated the browser to it, destroying the memory-only identity (now dragover/drop prevented, file loads); chosen file silently beat pasted text forever with no clear path (selected name/size shown, Clear file button); filename silently overrode edited title (cleaned filename copied into title field, title field is what signs); 50MB/empty caps checked metadata only so changed-under-read bytes minted proofs check() rejects (byte-length mismatch now rejects); paste-a-file now loads, multi-drop first-only with warning, folder drop explained, hostile filename cleaned. 16/16 pass, fuzz-deep/csp 20/20/supply 40/40/concurrency 15/15 regression, unslop 0. Offline OFF-1..4 (03:14 static round) still unfixed.

## Round 16 — 2026-12-31 05:14 WAT print / share-target
13 assertions, print-media emulation + PDF backgrounds-off, stubbed share sheet. Fixed: printed seed/proof was pale-on-white invisible (backgrounds dropped) and proof truncated to 180px scroll box — @media print black-on-white, fully expanded, controls hidden; no share path/preview metadata — Share proof button (navigator.share, cancel-honest, copy fallback, seed never shareable) + meta description/og tags. 13/13 pass, fuzz-deep/csp 20/20/supply 40/40/concurrency 15/15/mobile 37/37/file-input 16/16 regression, unslop 0. Offline OFF-1..4 still unfixed.

## Round 17 — OFF-1..4 offline fixes (2026-12-31, Festus approved)
Installable offline shell (manifest + 192/512 icons + sw.js precaching shell only, CSP worker/manifest/img 'self'); hashing moved to bundled noble sha256 so insecure contexts no longer half-initialise identity; offline pre-check + button label on mainnet verify; footer build stamp. Verified scripts/offline-pwa.mjs 11/11 incl. offline reload + gen, csp-embedding 20/20, fuzz-deep clean, unslop 0. Residual: SW cache-first shell can serve stale build until VERSION bumped; real-device install prompt not tested (emulation/localhost only).

## Round 18 — 2026-12-31 06:14 WAT browser-engine compat
18 assertions, API-removal simulation (no Firefox/WebKit binaries in VM) + static syntax/CSS audit. Fixed: bundle ?. / ||= parse-failed older Safari (esbuild --target=es2019); Clear-file always visible (button display beat [hidden]); drop/paste uncaught throw without DataTransfer ctor (pendingFile fallback); file sign required Blob.arrayBuffer (FileReader fallback); mainnet required AbortController (now optional); missing getRandomValues cryptic error (plain message, no half identity); SW guard threw on undefined serviceWorker. 18/18 pass, fuzz-deep/csp 20/20/supply 40/40/file-input 16/16/offline 11/11/rpc 22/22 regression, concurrency harness re-pointed from removed subtle.digest delay to file-read delay 15/15, unslop 0. Residual: real Firefox/WebKit untested; BigInt floors Safari 14.

## Round 19 — 2026-12-31 07:14 WAT clock skew / timestamp integrity
18 assertions, crafted signed proofs + overridden device Date. Fixed: impossible calendar dates (Feb 30, non-leap Feb 29, Apr 31, 24:00) verified via Date.parse rollover — real-component validation, fractional seconds capped at 3; future/backdated signed times presented as fact — verify/mainnet now label time self-asserted with future/pre-2024 warnings; signing at 1970 clock minted backdated proof and at year-10000 clock an unverifiable "+010000" proof — both refused, post-2035 clock warns. 18/18 pass, fuzz-deep/csp 20/20/supply 40/40/rpc 22/22 regression, unslop 0. Residual: moderately future clock undetectable in-page; only onchain anchor is a trusted timestamp.

## Deployment — 2026-12-31 07:30 WAT X Layer mainnet (Festus approved)
Pre-check live: burner 0.000059307493493499 OKB, agent 0 OKB, gasPrice 0.020000001 gwei, deploy estimate 1,349,700 gas = 0.000026994 OKB (2.20x cover). First attempt rejected pre-broadcast: ethers default EIP-1559 maxFee wanted 0.000070184 OKB > balance, no funds spent. Redeployed legacy type-0 explicit gasPrice: contract 0xDD37485655735aC8A87d1f6a9e114F58FF662083, tx 0xadebb1440e93460a1cedc268e948112e32ed8a27c312266f6f0e008ea20e2dd3, block 79929572, gasUsed 1,337,914, status 1, onchain code 5,942B byte-identical to compiled deployed bytecode. Post-deploy: verifyPQ true (real ML-DSA-65) / false (tampered) via eth_call; anchor(0, 1000bps) tx 0x1d3241e3c80483e28a384733ffcd08d307bfbe52f915b6d87fa62be0cf76e115 block 79929585 gasUsed 260,196, work id 0x91d5861bdec4d4e34e825fa9aaa3cfc085978143905886219fe2174e67e6164a exists=true, passportScore(deployer)=25. Burner final 0.000027345291895389 OKB. Scripts: scripts/deploy-mainnet.mjs, scripts/post-deploy-check.mjs, deployment.json. README updated; parent upload README/AUDIT/deployment.json/scripts needed. Registration not done.

## Round 20 — 2026-12-31 08:14 WAT license payment path + registration audit
Adversarial creator/buyer contracts on local EVM: rejecting, reentrant (nested license blocked, paid once), gas-griefing, return/revert-bomb receivers, refund-rejecting buyer (exact price works), force-sent ETH (accounting clean, 777 wei trapped, no sweep), underpay/nonexistent/huge-excess edges. 34/34 pass, no trapped user funds, no double-pay. Residual v1: ETH-rejecting creator contract = paid work unlicensable (revert, buyer keeps funds; pull-payment needs v2), griefing creator burns buyer gas. Registration draft audited read-only (form sign-in gated, nothing submitted) and saved as REGISTRATION.md: logo 256x256, demo 54.9s, Telegram @Gunpyr, X @1Quantvault, pitch qualified (passport/coin/guardians contract-side, app wiring next, NFT claim dropped). Fixed stale pre-deploy app copy (Steps 4-6 + mint output now state contract deployed, app sends no transactions), README rounds 17->20 + manifest fingerprint claim removed. Registration audit 17/17, csp 20/20, supply 40/40, fuzz-deep clean, unslop 0.

## Round 21 — 2026-12-31 roadmap 2-4 wiring (Festus directed)
Roadmap 2: app wired to deployed contract via EIP-1193 wallet (chain 196 switch/add), anchor/license/setCoin/setGuardians sends simulated via eth_call + gas estimate + in-app preview/confirm before wallet; exact decimal OKB->wei and royalty->bps parsing (floats/exponents/>18dp rejected); work ID derived client-side matching contract; passport score read onchain; guardians now wallet addresses (names rejected, self-guardian rejected). Roadmap 4: encrypted seed backup scrypt N=2^17 + AES-256-GCM (12+ char passphrase, wrong-pass/damaged rejected, roundtrip same fingerprint), trusted timestamp from Anchored event block time (check-anchor: anchored/not-anchored honest, self-asserted time labelled separately). Roadmap 3: v1 contract has no rotation execution; GUARDIAN-ROTATION.md v2 design (2-of-3, 48h timelock, owner veto, successor fingerprint, migration cost) — NOT redeployed, needs Festus approval. Verified scripts/roadmap-wiring.mjs 22/22 (stubbed wallet/RPC, no spend), fuzz-deep errors [], csp 20/20, supply 40/40 (oklink explorer link host allowlisted, never fetched), offline 11/11, unslop detector 0, screenshot 375px no overflow, ledger identity retained. Residual: no real-wallet/mainnet send from app yet; eth_getLogs full-range may be RPC-limited for old anchors (falls back to explorer wording); encrypted backup needs secure context.

## Round 22 — 2026-12-31 08:20 WAT forced-colors / zoom / text-spacing
19 assertions: emulated Windows High Contrast (gen/sign/verify, text/border/focus/skip/disabled colour separation), 320px 400%-zoom reflow, WCAG text-spacing override. Fixed: .out seed/proof regions had no border, so forced-colors (backgrounds stripped) left them boundary-less — 1px border + forced-colors block (CanvasText border, Highlight focus outline, disabled opacity reset). 19/19 pass, csp 20/20, supply 40/40, print 13/13, fuzz-deep clean, unslop 0. Residual: real Windows HC untested (emulation only).

## Round 23 — 2026-12-31 09:07 WAT guardian rotation v2 deploy (Festus approved)
Built contracts/QuantVaultV2.sol per GUARDIAN-ROTATION.md: 2-of-3 propose/approve, 48h timelock, owner veto any time before execution, per-guardian 7-day proposal cooldown, replacement proposal resets approvals+eta, setGuardians cancels pending (approvals were from old set), successor fingerprint link, license() pays creator's current account (bounded 16-hop resolve, cycle cannot brick), old account locked out of setCoin/setGuardians after rotation, score adds / coin+guardians kept on non-fresh new account. Adversarial findings fixed pre-deploy: (1) third guardian could approve repeatedly (approver slot holds only second guardian) inflating/wrapping uint8 approvals — capped at 3; (2) fingerprintSuccessor keyed only by old fingerprint let a stranger's guardians squat a victim link and block the legit one — now keyed by old account + fingerprint. Residual: later conflicting fingerprint claim under successor account does not overwrite original (both public, guardian-asserted); two colluding guardians + owner absent 48h = rotation executes (inherent social-recovery risk, stated in app/README); ETH-rejecting payee contract still makes paid license revert (buyer keeps funds, as v1). Size engineering to fit burner 0.000027345 OKB: viaIR + optimizer runs=1 + metadata none + custom errors + internal creatorCoin/guardians/licensedBy/fingerprintAnchored + internal verifyPQ/currentAccountOf + no RotationApproved event + bytes8 https check (app validates full URL) = 5,988 deployed bytes, deploy estimate 1,360,084 gas, margin 7,180 gas. Verified scripts/guardian-rotation-v2.mjs 86/86 local EVM (timelock boundary eta-1/eta, veto, replacement, cooldown expiry, guardian-set veto, approval cap, squatting, cycle A->B->A license + exit to C, non-fresh bindings, reentrant execute in license callback paid once score moved, old lockout, license payee/score after rotation), roadmap-wiring 26/26 (v2 tuple, dual v1/v2 lookup stub, rotation UI selectors/target, one-sided fingerprint rejected), csp 20/20, supply 40/40, fuzz-deep clean, offline 11/11, unslop detector 0, 375px screenshot no overflow. Deployed mainnet: contract 0x0D1eE60cD7d639604575207dB46A2464c2DdF430, tx 0xc180aba33d7c6d60c685a8a26f33bd68e438fd053839023073b507b8a0254049, block 79935974, gasUsed 1,348,217, status 1, onchain code byte-identical. Burner after 0.000000381 OKB — no v2 anchor tx sent (balance covers none); post-deploy eth_call only: zero state, real ML-DSA anchor sim returns id, tampered reverts, non-guardian propose reverts, setGuardians sim ok (scripts/post-deploy-v2-check.mjs). App wired to v2 (rotation controls Step 6, contract fingerprint in Step 1, dual-contract license/anchor/passport), deployment.json v2 recorded, README/REGISTRATION/GUARDIAN-ROTATION updated. Registration NOT done.

## Round 24 — 2026-12-31 09:14 WAT wallet-provider failure injection
23 stubbed-wallet scenarios vs the v2 build. Fixed: connect claimed X Layer without re-reading chain after switch/add (value could send on the wallet's real chain); chain/account flips after connect or under the confirm dialog not detected (assertWalletCurrent before sim + before send); malformed estimateGas killed send in BigInt; malformed tx hash echoed as Sent + 2-min poll; malformed/foreign receipt read as ANCHORED; simulation execution-revert fallback-shopped to second RPC; code-only wallet throws printed "undefined"; passport score accepted numeric/huge-hex fabricated values. 23/23 pass, roadmap 26/26, csp 20/20, supply 40/40, fuzz-deep clean, offline 11/11, unslop 0. Residual: hanging wallet prompt holds busy lock (no send timeout by design, double-send risk); well-formed lying wallet/RPC trusted.

## Round 25 — 2026-12-31 audit everything (Festus)
Every file (excl node_modules/.git), all 26 buttons, v1/v2 contracts, docs/links, registration draft, demo/logo, live repo/Pages vs reality. Verified: 26/26 buttons wired, CSP hashes exact, bundle byte-reproducible, no XSS sinks/secrets; v1+v2 compile clean and onchain code byte-identical (5,942/5,988B), receipts/blocks/gas match deployment.json, live precompile valid true / tampered false; logo 256, icons 192/512, banner 1500x500, demo 54.87s 1280x720; registration fields exact (@Gunpyr, x.com/1Quantvault, team 1, dev background no BD/em dash). Fixed: Step 4 copy named v1 while anchors go v2; enabled buttons silently dead during partial-lock async ops (busy now locks all); coin+guardians partial success swallowed (completed legs reported, do-not-resend); encrypted-backup paste uncapped + passphrase not cleared on failure; Enter dead in encPass/rotation fields; passport preview invented score labelled illustrative; dead SKEL/nameKey; README 23->25 rounds + stale counts + "proofs never networked" false claim + v1-works-pay exception; GUARDIAN shipped-surface struct/ABI wrong; AUDIT/PLAN/RESEARCH superseded banners; template do-not-rebuild warning; PQ-VERIFY SLH address truncated; LICENSE abbreviated MIT completed; footer "proves when" overclaim; og:image added; deployment.json v1 compiler recorded; registration-audit script stale pre-v2 (crashed) updated 18/18. Regression: supply 40/40, csp 20/20, roadmap 26/26, wallet-failure 23/23, offline 11/11, fuzz-deep clean, guardian 86/86, license-path 34/34, invariants 3217/3217. Residuals: anchor front-runnable if proof shared before anchoring (sig binds manifest not anchoring account; app+README now warn anchor first); passport Sybil-farmable; rotation to already-rotated account strands bindings, cycles parity payee, old account can still anchor (v2 design, redeploy-only); demo Dec 30 predates wallet/rotation UI; live repo/Pages lag local until parent uploads (missing LICENSE/package/app/scripts on GitHub breaks README run-checks from clone); all-buttons-check stale/false-green; real Firefox/WebKit/device install untested; OKLink/X ownership not verified from VM.

## Round 27 — 2026-12-31 10:14 WAT cross-implementation proof interop
23 assertions. Bug: "verify anywhere" was app-only in practice — proof format/canonical bytes undocumented, and Python's default ensure_ascii=True canonicalisation silently breaks non-ASCII titles. Fixed: PROOF-FORMAT.md spec (manifest schema, canonical signed bytes with exact escaping, Python/Go pitfalls, legacy encoding, fingerprint) + independent CLI verifier scripts/verify-proof.mjs (exit 0/1/2, optional content SHA/size match, terminal-safe title). Verified: Python ensure_ascii=False canonicalisation byte-identical to JS for 12 hostile titles, Python-canonicalised proof VERIFIED in app, app proof verified by CLI + content match, tamper/mismatch/malformed/unreadable exit codes, forged-line title cannot forge CLI output. 23/23 pass, fuzz-deep regression clean. App/index unchanged.

## Round 26 — 2026-12-31 swarm overload fix pass (Festus: audit everything, overload/swarm, continue testing)
Six swarm levels (reports in swarm-2026-12-31/): anchor-timestamp, contract-gas-abi, docs-links, encrypted-backup, soak-memory, sw-dialog. Fixed: both-contract anchor lookup (earliest wins, conflict warning, license pays earliest or refuses), strict works()/log/block validation, 100-block chunked getLogs from deployment blocks interleaved with head, passport both+total with partial failure and current-account assert; rpc 15s timeout per endpoint, fallback chain rechecked on use, revert error.data decoded (22 v2 selectors + Error(string)); coin 512-byte cap, parseOKB/word 2^256 bound; SW cache:'reload' install, scoped cache delete/match, exact-path runtime caching, navigation-only offline fallback + network-first navigation, hourly/visibility update poll + controllerchange banner (no forced reload); in-app Cancel-default confirm dialog (Esc, Tab trap, focus return, aria) replacing native confirm, Enter-in-send-field only advances focus; encrypted backup exact header/KDF params, canonical lengths/base64, grapheme passphrase strength, NFC, copy-to-save seedSaved, decrypt-before-confirm; manifest id/purpose/maskable icon/screenshot; README both-contract/both-scores wording, 26 rounds, 27 buttons. No contract change/redeploy, no deploy/spend/register.
Verified: swarm-anchor 52/52, swarm-contract-gas-abi 192/192, swarm-sw-dialog 76/76, swarm-soak 27/27 (rpc-hang recovers ~30s, identity intact; SW cache bounded 5 entries on fallback host), swarm-encrypted 135/137 (residual lows: malformed-input fast-reject timing, scrypt main-thread heartbeat under load; Worker deferred), docs-links local + live in TEST-LEDGER. Regressions: supply 40/40, csp 20/20, roadmap 26/26, wallet-failure 23/23, offline 11/11, fuzz-deep errors [], guardian 86/86, license-path 34/34, unslop 0. Bundle rebuilt+inlined, CSP hashes regenerated, sw VERSION + footer swarm-overload.
Residuals: well-formed lying RPC trusted (validation is consistency, not proof); anchor event scan capped at 2000 chunks from deployment/head ends (middle-range anchors fall back to explorer link); hanging wallet prompt holds busy lock by design (double-send risk); live repo/Pages lag local until parent uploads.

## Round 28 — 2026-12-31 V3 residuals fix (built + tested, NOT deployed)
Built contracts/QuantVaultV3.sol fixing the Round 25 residuals. (1) Anchor
binding: anchor() requires a second ML-DSA-65 claim signature over
domain||chainid||contract||msg.sender||manifestHash||fingerprint||price||
royaltyBps (202 packed bytes); proof-sharer cannot anchor, copied calldata
fails on caller mismatch, claim replay across account/manifest/contract/
chain/terms fails, first anchor binds fingerprint->account and later anchors
must come from its current successor. Proof format unchanged; app flow is
connect-wallet-first then sign claim locally with the in-memory seed
(imported proof without seed cannot anchor, by design). (2) Passport
anti-Sybil: anchoring earns 0; points only from paid licenses, backed by 5%
of price locked forever (no withdrawal path), 1pt/0.0001 OKB locked, cap
10/license, halving per prior earning license from same buyer to same
fingerprint (10,5,2,1,0, rotation does not reset), cap 200/work; 1000 pts
costs >=0.1 OKB locked + 100 distinct buyers + 5 works. Self-license rejected
across whole rotation chain. (3) Pull payments: license() makes no external
call; price-minus-fee credited to pendingWithdrawals[payee], excess credited
to buyer; withdraw(account) pays current successor, anyone may trigger,
rejecting successor reverts with pending intact. (4) Rotation edges:
propose/execute reject already-rotated old and new accounts (no stranded
bindings, cycles impossible), execute rechecks new account state (rotated
during timelock => revert, no redirect), old account locked out of
anchor/setCoin/setGuardians, pending moves with rotation, currentAccountOf
public and uncapped (acyclic by construction).
Verified scripts/quantvault-v3.mjs 93/93 local EVM with toy PQ verifier
etched at the precompile (sig[0:32]==keccak256(pk||msg), so binding failures
are real reverts; real ML-DSA validity is the precompile's, verified live
v1/v2): front-run/copied calldata, claim replay x6, fingerprint rebind,
anchor farm 0, Licensed event fee/points exact, diminishing, per-work cap
25 buyers, rejecting payee/buyer, excess pull, reentrant withdraw once,
third-party withdraw, cycle/already-rotated/execute-recheck/20-chain,
timelock eta-1, veto, cooldown, huge-price royalty. Compile clean, 0
warnings, 7,101 deployed bytes (solc 0.8.39 runs=1 viaIR metadata none).
NOT DEPLOYED: live check rpc.xlayer.tech chain 196, burner
0xb4744F4335cb3C38b683814f98c15ff616cA06de balance 0.000000380950547172 OKB
nonce 3, gasPrice 20,000,001 wei, deploy estimate (eth_estimateGas with
balance override, read-only) 1,602,680 gas = 0.00003205360160268 OKB, exact
shortfall 0.000031672651055508 OKB, suggested top-up 0.0000477 OKB. Nothing
sent. App deliberately NOT wired to V3 (undeployed address would break
anchoring); deploy-time wiring specified in V3.md, deployment.json
unchanged. scripts/deploy-v3-mainnet.mjs check-only by default (no key
read), --deploy refuses if insufficient. Residuals: v1/v2 state does not
migrate (earliest-anchor lookup mitigates), score is cost-backed not
identity proof, 5% locked fee is a real creator cost, guardian collusion
inherent, noble/precompile unaudited.

## Round 29 — 2026-12-31 non-contract residuals
Fixed: lying-RPC quorum (both endpoints compared in parallel on every
read and on the precompile verdict; disagreement retried once then fails
closed, revert-vs-success is disagreement, one endpoint down/hanging
degrades to labelled single-source after a 2.5s grace, block-number
tolerance 120, receipt/block subset compare); getLogs anchor scan cap
removed (full deployment-to-head range, ends-first interleaved, progress
in status line; both RPCs verified live to cap eth_getLogs at 100 blocks
and batch at ~10, so chunked scan is the complete route); encrypted
backup scrypt in same-origin worker (scrypt-worker.js, SW-cached,
main-thread fallback, seed never enters worker) plus dummy-scrypt
timing equalisation for blob-shape rejections (oversize pastes still
reject fast); hanging wallet prompt explains the wait at 5s/20s/45s
with no-retry warning for sends, lock still held (no double-send);
all-buttons-check rewritten (29/29 buttons, offline stubbed RPC/wallet,
coverage gate, nonzero exit); property-fuzz extracts shipped
parseTime/verifiedMsg/canon/unhex instead of a drifted replica;
scripts/build.mjs reproducible build (bundle+worker+CSP hashes+stamp).
Residuals: both RPCs lying identically, or one lying while the other is
down, is still trusted (labelled single-source only in the second case);
log inclusion is not merkle-proven; full getLogs scan cost grows with
chain length (progress shown, early exit on the unique Anchored event);
worker needs scrypt-worker.js deployed beside index.html or it falls
back to main-thread scrypt. No contract change, no deploy/register.

## Round 29 — 2026-12-31 11:14 WAT keyboard-only full journey
41 assertions, Playwright keyboard only (evaluate reads state/installs stubs; stubbed wallet/RPC, no spend). Clean: skip link first + visible + Enter to main, full 47-stop Tab order == DOM order (hidden clearFile skipped), focus outline on every stop, Shift+Tab reverse, Space/Enter gen/export/sign/verify/tamper with focus retained after busy, PageDown scrolls proof output, Enter-in-guardians focuses (not activates) coinBtn, dialog Cancel-default + Esc cancels with focus return, overwrite Esc keeps identity, Space on file input opens chooser. Fixed: (1) confirm preview #confirmBody was a scrollable region with no keyboard stop (tabIndex -1, unlabelled) — keyboard users could not scroll the full transaction preview before Send; now tabindex=0 role=region aria-label, dialog Tab trap cycles preview/Cancel/Send in both directions. (2) After confirming Send, focus fell to BODY for the whole send + receipt poll (up to 2 min; invoker busy-disabled, dialog closed) — sendTx now focuses the output region where Sent/confirmation appears. 41/41 pass, fuzz-deep clean, csp 20/20, supply 43/43, swarm-sw-dialog 51/51 (1 skip), roadmap 26/26, unslop 0. Bundle rebuilt+inlined, CSP hashes regenerated, sw VERSION + footer stamp keyboard-journey. Residual: during other long busy ops (e.g. encrypted backup) focus rests on BODY until completion restore; real screen-reader pass untested.

## Round 30 — 2026-12-31 install gaps (apple-touch-icon, capable meta, in-app Install, maskable precache)
Fixed the four install gaps engine-real.mjs flagged as WARN: (1) assets/apple-touch-icon.png 180x180 (from icon-512) + link rel=apple-touch-icon, so iOS Add to Home Screen gets the real icon instead of a page screenshot; (2) apple-mobile-web-app-capable + mobile-web-app-capable + apple title + status-bar-style default metas, so older iOS home-screen launches drop Safari chrome without translucent-status overlap; (3) in-app Install app button (header, ghost, hidden until Chromium fires beforeinstallprompt; handler preventDefaults the mini-infobar, captures the single-use event, hides before awaiting prompt() so a double click cannot re-prompt, stays hidden after dismissal until the browser re-fires, appinstalled hides it, prompt() throw swallowed); (4) maskable icon + apple-touch-icon added to the SW SHELL precache (6 -> 8 entries), so install icons need no network. all-buttons-check updated to 30 DOM buttons (28 app + 2 dialog) and drives installBtn via a synthetic prompt; swarm-sw-dialog shell count 6 -> 8.
Verified: scripts/installability.mjs 23/23 (static metas/icon dims/precache, synthetic accept/dismiss/appinstalled/prompt-throw, offline icons from SW via img), offline-pwa 11/11, engine-compat 18/18, engine-real 54 PASS 0 FAIL 3 WARN (Chromium CDP Page.getInstallabilityErrors [], real beforeinstallprompt fired, Firefox 162 + WebKitGTK appleIcon true, SW cache 8 shell entries, offline reload both; WARNs are Firefox/WebKit no-beforeinstallprompt by design + burner balance), all-buttons 73/73, swarm-sw-dialog 51/51 + 1 skip, csp-embedding 20/20, supply-chain 43/43, fuzz-deep errors [], unslop detector 0 findings, screenshots app-screenshot-install.png + app-screenshot-install-mobile.png judged clean (ghost button matches paper-ledger header, 44px, no overflow). Rebuilt via scripts/build.mjs install-gaps, CSP hashes regenerated, sw VERSION + footer stamp in step. No deploy/register/spend. Residual: real iOS Safari Add to Home Screen untested (no iOS device in VM; metas/icon are the documented route), install prompt timing remains Chromium's engagement heuristics.

## Round 31 — 2026-12-31 12:14 WAT autofill / password-manager / form-history
41 assertions, static markup audit + live Chromium reload/back-nav/manager-style injection. Fixed: 13/15 controls lacked autocomplete="off" (form-history persistence of guardian addresses, proof JSON, sealed text on shared devices); back-navigation form restoration resurrected typed guardians/text on a fresh identity-less page (pageshow now resets all controls to shipped defaults); seed/passphrase fields gained 1Password/LastPass/Bitwarden ignore hints (autocomplete=off alone is ignored by managers); sealed-text field spellcheck/autocorrect off. 41/41 pass, fuzz-deep clean, csp 20/20, supply 43/43, all-buttons 73/73, storage harness updated for in-app dialog 26/26, unslop 0. Residual: real manager extensions untested in VM; hints are documented vendor attributes.

## Round 32 — 2026-12-31 13:14 WAT mutation testing
New level (ledger-listed unused). scripts/mutation-testing.mjs extracts 24
shipped pure functions verbatim from app/main.js (hex/unhex, canon, trunc,
fpOf, disp, parseTime, ABI sel/word/encBytes/encStr/callData/addrWord/
isAddr, parseOKB/fmtOKB/parseRoyaltyBps, workIdOf, decodeRevert,
normRpc/rpcAgree, wordsOf, chain196, blockTimeISO, verifiedMsg), runs a
47-assertion characterization oracle (independent vectors/fixtures;
schema-violating proofs are validly signed so only the schema check can
reject them; fixed clock for the blockTime now+300 boundary), then flips
one operator/boundary/constant/selector per mutant (72 mutants, anchors
must occur exactly once so drift fails loudly). Baseline oracle PASS -- no
app bug found. First pass 70/72 killed; 2 survivors were oracle gaps, not
app bugs: wordsOf stride 64->63 (oracle checked word count, not content --
now distinct-word content) and blockTimeISO timestamp {1,16}->{1,15} (no
16-digit case -- now a leading-zero 16-digit timestamp). Post-fix 72/72
killed, 0 survived, 0 invalid. Regression: property-fuzz 674/674,
supply-chain 43/43, csp-embedding 20/20. No app code changed, so no
rebuild; bundle/index/sw stamp unchanged (autofill-guard). Residual:
mutation coverage is the pure-function layer only -- DOM/async paths
(busy, settleBoth timing, wallet/RPC flows) are covered by their own
browser rounds, not mutated here; equivalent mutants beyond the 72
hand-picked sites are unexplored.

## Round 33 — 2026-12-31 14:14 WAT selector collision / storage layout
153 assertions, solc abi+storageLayout+methodIdentifiers for v1/v2/v3 vs independent noble keccak, plus local-EVM dispatch probes on a v2 deploy. Clean, no bug, no code changed: no function/error/event selector collisions or function/error overlap in any version (11/13/17 functions, 0/22/22 errors, 4/7/8 events); all 11 app callData signatures exist in deployed v2 ABI; REVERTS map covers all 22 v2 errors exactly once with correct selectors; Error(string)/Panic selectors correct; Anchored topic identical v1/v2/v3, Licensed v3 differs as designed; works()/pendingRotation() tuple shapes match app parsers; slots sequential from 0 (v1 0-6, v2 0-10, v3 0-13), _lock last, constants slotless, Work/Rotation packing non-overlapping (creator+royaltyBps and newAccount+eta+approvals share slot 0 by design). Dispatch: empty/3-byte/unknown-selector/v3-only-withdraw/v1-only-verifyPQ+creatorCoin/truncated-license/value-to-nonpayable+view all revert; trailing garbage after view args tolerated by Solidity dispatcher (documented, harmless). Residual: v3 layout shifts creatorCoin slot 2->4 vs v2 — safe only as fresh deploy; no proxy/delegatecall/fallback/receive in any version (asserted), so no in-place upgrade path exists to misuse it.

## Round 34 — 2026-12-31 15:14 WAT EIP-6963 multi-wallet discovery / provider pinning
26 assertions, stubbed wallets/RPC. Pre-fix PASS 11 FAIL 15. Fixed: app read only window.ethereum — with several wallets installed whichever extension injected last silently received every request (picked wallet never asked), a wallet announcing only via EIP-6963 (no window.ethereum) was invisible ("No wallet found"), legacy providers arrays were ignored, and swapping window.ethereum after connecting redirected the anchor eth_sendTransaction to the swapped-in provider. Now: eip6963:announceProvider listener + requestProvider re-discovery at connect (late injection), legacy providers[] labels from isMetaMask/isOKExWallet/etc flags, picker shown when >1 wallet and connecting requires an explicit pick, chosen provider object pinned for the session (wreq never re-reads window.ethereum once pinned), picker change disconnects, connect output names the wallet. Hostile announcements contained: duplicate uuid keeps first provider, names disp()-cleaned/truncated, icons never rendered, malformed details ignored, list capped at 10. 26/26 pass, wallet-failure 27/27, roadmap 26/26, all-buttons 73/73, autofill 41/41, keyboard 41/41, csp 20/20, supply 43/43, fuzz-deep clean, unslop 0, 375px picker screenshot no overflow. Bundle rebuilt+inlined index.html 119,623B, CSP hashes regenerated, sw VERSION + footer stamp wallet-discovery. Residual: announcement name/rdns are self-asserted — a malicious extension can announce itself as a trusted wallet name; the picker shows rdns and forces a conscious choice, but cannot authenticate an extension. Real multi-extension browser untested (stubbed announcements).

## Round 35 — 2026-12-31 19:39 WAT screen-reader simulation
21 assertions, CDP Accessibility.getFullAXTree + MutationObserver live-region capture, stubbed RPC (no spend). Pre-fix PASS 12 FAIL 9. Fixed: (1) status elements shipped aria-live="polite", overriding role="alert" implicit assertive — every error was queued politely; announce() now sets role+aria-live together (alert/assertive, status/polite) in out()/status()/wallet-wait. (2) Announcements were first-line-only, so VERIFIED hid the future-time warning, MAINNET VERIFIED hid the single-source warning, ANCHORED hid conflict/rpc warnings, partial-save hid do-not-resend, and Signed hid the device-clock warning — shortOf() appends WARNING/Warning/do-not-resend lines, sign short carries clockWarn. (3) Static aria-describedby pointed 14 fields at shared status elements, so sibling fields read the last error as their description — describedby now set only on the invalid field, cleared elsewhere. (4) Six .out role=region + confirmBody region made 15 landmarks — now labelled role=group, 9 landmarks (banner/main/contentinfo + 6 steps). (5) Anchor event scan progress announced every 10-chunk wave (41 announcements in a 401-range stub scan) — visible text still updates per wave, announcements throttled to 10% buckets (11). (6) File selection silently copied the filename into the title field — fileInfo announcement now names the title set. (7) SW update bar was a role=status inserted already carrying text (not announced) — inserted empty, filled after 50ms. Clean: headings h1+6xh2, all button/field AX names present and button names unique, seed/proof never in announcements, identical repeat re-announces (node replacement), dialog alertdialog/Cancel focus. 21/21 pass, fuzz-deep errors [], csp 20/20, supply 43/43, keyboard 41/41, all-buttons 73/73, autofill 41/41, file-input 16/16, wallet-discovery 26/26, unslop 0. Bundle rebuilt+inlined index.html 119,804B, CSP hashes regenerated, sw VERSION + footer stamp screen-reader. Residual: real NVDA/VoiceOver/JAWS untested (no SR in VM; AX tree + live-region semantics only); install-button appearance is not announced; busy-disabled focused button still drops SR virtual cursor during long ops (focus restored after).

## Round 36 — 2026-12-31 20:14 WAT IME composition (CJK input)
33 assertions, synthetic IME-confirm Enter in Chrome (isComposing=true) and Safari (keyCode 229, isComposing=false) forms across all 12 Enter-shortcut fields. Pre-fix PASS 9 FAIL 24. Fixed: Enter handlers checked only e.key, so confirming an IME candidate also ran the shortcut — focus jumped out of title/coin/guardians/workId/encPass mid-composition, composing Enter in importSeed clicked Restore, in price/royalty clicked the license draft, in rotation fields fired a network read. Now isEnter() requires !isComposing && keyCode!==229 everywhere; plain Enter unchanged, committed CJK title signs/verifies. 33/33 pass, keyboard 41/41, csp 20/20, supply 43/43, fuzz-deep clean, unslop 0. Bundle rebuilt+inlined index.html 119,825B, CSP hashes regenerated, sw VERSION + footer stamp ime-composition. Residual: no real IME in VM (synthetic composition events only).

## Round 37 — 2026-12-31 21:14 WAT hostile error-message injection
22 assertions, stubbed wallet/RPC. Pre-fix PASS 13 FAIL 9. Fixed: wallet/RPC error text was echoed raw into verdict output regions — a lying RPC forged MAINNET VERIFIED/Signer lines under a failed check, a hostile wallet forged ANCHORED/Tx lines under Connect failed, bidi controls survived, and wallet message/code were uncapped (5k flood). errText() (disp + whitespace-collapse + cap: wallet msg 240, code 32, RPC msg 120 both paths) now cleans external error text where it enters; revert Error(string) was already clean. 22/22 pass, fuzz-deep/csp 20/20/supply 43/43/wallet-failure 27/27/rpc-failure 25/25/ime 33/33 regression, unslop 0. Bundle rebuilt+inlined index.html 119,877B, CSP hashes regenerated, sw VERSION + footer stamp hostile-errors. Residual: cleaned error text can still contain verdict words inline after the failure prefix; line forgery/bidi/flood are prevented.

## Round 38 — 2026-12-31 22:14 WAT destination confusion / EIP-55 checksum
25 assertions, stubbed wallet/RPC, ethers-computed checksums. Pre-fix PASS 6 FAIL 19. Fixed: address validation was shape-only, so a one-digit typo in a checksummed guardian or rotation address registered/proposed silently (recovery depending on an address nobody controls); mixed-case addresses now must match their EIP-55 casing checksum (all-lower/all-upper accepted, no checksum carried), guardians and rotation addresses display checksummed. Zero-address guardian and zero/self rotation targets now plain pre-send rejections instead of generic simulation reverts. Coin URL accepted embedded credentials — https://user:password@host would publish the password onchain forever and https://pump.fun@evil.example reads as the trusted name — now rejected, @ in path/query still fine, password never echoed. 25/25 pass, fuzz-deep/csp 20/20/supply 43/43/roadmap 26/26/hostile-errors 22/22 regression, unslop 0. Bundle rebuilt+inlined index.html 121,617B, CSP hashes regenerated, sw VERSION + footer stamp address-checksum. Residual: all-lowercase typo undetectable (inherent), checksum proves transcription not ownership.

## Round 39 — 2026-12-31 23:14 WAT clipboard / share-sheet async races
17 assertions, delayed stubbed clipboard/share with controlled completion order. Pre-fix PASS 8 FAIL 9. Fixed: copy/share handlers held no busy lock and no snapshot, so a slow copySeed/copyEnc completing after identity replacement set seedSaved=true for the new identity (beforeunload disarmed, overwrite-confirm skipped — silent identity loss), stale copyProof/shareProof claimed the cleared proof was copied/shared, and two copies completing out of order left the seed in the clipboard under a "Proof JSON copied" status. Now one copy/share at a time, identitySeq/seed/blob/proof snapshots on completion ("previous identity/proof" wording, seedSaved only for the identity actually copied), execCommand fallback textarea aria-hidden with focus/selection restored. 17/17 pass, fuzz-deep/csp 20/20/supply 43/43/print-share 13/13 regression, unslop 0. Bundle rebuilt+inlined index.html 122,724B, CSP hashes regenerated, sw VERSION + footer stamp clipboard-races. Residual: resolved clipboard write trusted (no read-back permission prompt); hanging clipboard/share holds the copy guard until it settles. No deploy/spend/register; parent upload index.html/sw.js/app/scripts/AUDIT/ledger.

## V3 deployment (2026-12-31 23:27 WAT)

Burner topped up on X Layer (bridge done by Festus): live balance before
deploy 0.000096922553821111 OKB, gasPrice 20,000,001 wei, deploy estimate
1,602,680 gas = 0.0000320536 OKB. Deployed v3
0xe4a9780D5dFAbd2Ae5D6fE80f41Ed28ee53BCD5a, tx
0xbea471e7402fd4aa2068e79fff56a2b21d0542647399c929768b5ad936e38d77,
block 79986992, gasUsed 1,588,902, onchain code byte-identical (7,101 B).
Genesis anchor tx 0x8f183bbea7873e24d74c899cca6fb7e4bc957a83fb72afa9d0ea8bd31ee0651c
block 79987068, work id 0xbf01690a4f8c12a586f52fb48d2719f46a1dbd181d45c68345ea0bb7914b6504.
Post-deploy check 11/11 (real ML-DSA manifest+claim sim, tampered
manifest/claim revert, fingerprint bound, zero score/pending/successor).
Burner after genesis 0.000057744511862209 OKB.
App wired v3 first: claim-bound anchor (seed required), v3+v2+v1 lookups
earliest wins, license 95/5 preview, withdraw UI, passport v3+v2+v1+total
+pending, coin/guardians/rotation to v3. Bundle rebuilt stamp v3-live,
CSP hashes regenerated. Regressions: quantvault-v3 93/93, roadmap-wiring
26/26 (updated to v3 selector/target), fuzz-deep errors [], csp-embedding
20/20, supply-chain 43/43, hostile-errors 22/22, address-checksum 25/25,
clipboard-share-races 17/17, unslop detector 0. Registration draft updated
v3 first, demo v2, NOT submitted, awaiting Festus exact-field approval.

## Round 40 — 2027-01-01 00:14 WAT page lifecycle / bfcache + navigation during send
16 assertions, stubbed wallet/RPC, no spend (scripts/page-lifecycle-bfcache.mjs).
Pre-fix 10/16. Fixed: (1) bfcache restore (pageshow persisted) reset every
field while identity/proof/seed display survive in the frozen heap —
privacy gain nil, anchor price/royalty silently back to 0.01/10% under a
retained proof. Persisted restore now keeps fields, clears only the seed/
passphrase entry fields; fresh-load pageshow still resets everything
(autofill-round protection intact, 41/41). (2) beforeunload only guarded
an unexported seed: leaving during eth_sendTransaction or the receipt
poll (seed backed up) lost the hash/status while the tx could still
submit, inviting duplicate license/withdraw payment. txInFlight in
sendTx (confirm -> confirmed/failed, try/finally; all sends route
through it) now arms the warning; confirm preview stays unguarded
(nothing sent). Regressions: storage 26/26, wallet-failure 27/27,
clipboard 17/17, csp 20/20, supply 43/43, fuzz-deep [], unslop 0.
Rebuilt stamp lifecycle-bfcache. Residual: headless Chromium did not
engage real bfcache (fresh load verified; persisted handler covered
synthetically — Safari/Firefox restore with beforeunload listeners);
leaving despite the warning still loses the hash; brief unguarded gap
between the coin and guardians sends. No deploy/spend/register.

## Round 41 — 2027-01-01 01:14 WAT chain reorg / receipt finality
7 assertions, stubbed wallet/RPC receipt sequences. Pre-fix 0/7. Fixed: first-seen receipt was final (reorged-out anchor read ANCHORED, reorged-out revert read "reverted" inviting duplicate payment, status flips unseen) — sendTx now requires the identical receipt (status+block+blockHash) on two consecutive polls, vanished/changed resets with honest reorg wording; trusted timestamp now checked against receipt blockHash (replacement block at same height drops it); hashless receipt no longer counts as this tx. 7/7 pass, wallet-failure 27/27, csp 20/20, supply 43/43, fuzz-deep [], lifecycle 16/16, roadmap 26/26, unslop 0. Rebuilt stamp receipt-reorg. Residual: two sightings is reorg resistance, not finality; deeper reorg still overturns the report. No deploy/spend/register.

## Round 42 — 2027-01-01 02:14 WAT tx replacement / cancellation / nonce-gap
7 assertions, stubbed wallet/RPC mempool sequences. Pre-fix 2/7. Fixed: a sent hash that never got a receipt (wallet speed-up/cancel replacing it, earlier pending tx blocking its nonce, mempool drop, RPCs never seeing it) read as a generic 2-minute "not confirmed" inviting duplicate resend — sendTx now checks tx-by-hash + account nonce on alternate polls: replaced/cancelled (seen pending, then unknown twice, nonce consumed by a different tx) stops early with do-not-resend wording; gap/dropped/never-seen warn in place and keep polling; foreign/malformed tx objects and count disagreement are advisory-only no-ops; tx quorum compares identity subset, single-endpoint mempool invisibility is not degradation. 7/7 pass, receipt-reorg 7/7, wallet-failure 27/27, csp 20/20, supply 43/43, lifecycle 16/16, fuzz-deep []. Rebuilt stamp tx-replacement. Residual: replacement hash not identified (check wallet activity); dropped/never-seen poll to deadline by design. No deploy/spend/register.

## Round 43 — 2027-01-01 03:14 WAT stale preview / state change under confirm dialog
6 assertions, stubbed wallet/RPC, chain state flipped while the confirm dialog was open. Pre-fix 2/6: sendTx simulated only before the dialog, so a preview true when shown sent a now-reverting tx (work anchored elsewhere, license already bought, withdraw pending drained by a third party, rotation vetoed) and burned gas. Fixed: re-simulation (eth_call quorum) after confirm, before send, failing closed with stale-preview wording on revert/disagreement and could-not-re-check wording when RPCs are unreachable; preview copy states the re-check. 6/6 pass, wallet-failure 27/27, receipt-reorg 7/7, tx-replacement 7/7, csp 20/20, supply 43/43, fuzz-deep [], unslop 0. Rebuilt stamp stale-preview. Residual: state moving between re-check and inclusion, and non-reverting amount/payee changes, are not re-previewed. No deploy/spend/register.

## Round 44 — 2027-01-01 04:14 WAT EIP-1193 wallet events
12 assertions, stubbed wallet/RPC. Pre-fix 2/12: no accountsChanged/chainChanged/disconnect subscription, so idle switches left a stale "Wallet connected Account: A" claim, and eth_accounts still listing A as authorized after the active account switched to B let assertWalletCurrent pass — an anchor confirmed after a dialog-time switch sent from the switched-away account. Fixed: bind once per pinned provider (throwing on() tolerated, foreign-provider events ignored, same-account/196 no-ops, malformed payloads disconnect); idle events clear the connection immediately, mid-operation events queue an invalidation assertWalletCurrent fails closed on and busy() applies after a standing verdict (receipt-poll switch keeps ANCHORED, next anchor reconnects as the new account). 12/12 pass, wallet-failure 27/27, wallet-discovery 26/26 (stale fixed-delay harness wait repaired), stale-preview 6/6, csp 20/20, supply 43/43, fuzz-deep [], unslop 0. Rebuilt stamp wallet-events. Residual: event between final assert and send relies on wallet rejection; eventless wallets keep re-read checks only. No deploy/spend/register.

## Round 45 — 2027-01-01 05:14 WAT exact-decimal money parsing
12 assertions vs a BigInt model through the local anchor preview. Conversion was exact (209 wei round-trips incl. 0, 1 wei, 2^256-1; royalty bps sampled 0..10000; exponent/comma/hex/non-ASCII-digit forms rejected). Fixed: royalty inputmode numeric->decimal (mobile keypad had no decimal point for a valid 10.5%); leading-dot '.5' now accepted and canonicalised in preview; parseOKB rejects >60 significant digits before BigInt() (quadratic decimal conversion froze 1.2-8.6s on 2M digits in engines retaining the string; Chromium number-input sanitisation made it unreachable here). 12/12, csp 20/20, supply 43/43, fuzz-deep clean, wallet-events 12/12, unslop 0. all-buttons harness stale since v3 withdrawBtn (3 fails, pre-existing). Stamp money-parsing. No deploy/spend/register.

## Round 46 — 2027-01-01 06:14 WAT fee + balance affordability
15 assertions, stubbed wallet/RPC per-endpoint. Pre-fix 0/15: confirm preview showed gas units only — no fee in OKB, no wallet balance, no total; a license priced above the balance reached the dialog and failed only in the wallet, and balance/gas-price moves under the open dialog sent on a stale preview. Fixed: feeQuote() quorum-reads eth_gasPrice + eth_getBalance (rpcAgree merges quantities conservatively: higher gas price with wild-gap disagreement, lower balance), preview shows estimated fee/balance/total + shortfall warning, balance<value blocks pre-dialog naming both amounts, confirm-time re-quote fails closed on drain or fee >2x+0.0001 OKB. Malformed/down fee reads degrade to unavailable, never block alone. 15/15, fuzz-deep [], csp 20/20, supply 43/43, roadmap 26/26, wallet-events 12/12, wallet-failure 27/27, stale-preview 6/6, unslop 0, 375px screenshot clean. Stamp fee-affordability. Residual: legacy gasPrice suggestion vs wallet EIP-1559 final fee; advisory quorum values. No deploy/spend/register.

## Round 47 — 2027-01-01 07:14 WAT secret taint / data-flow (static)
See TEST-LEDGER.md Round 47: TAINT-1 display-only export disarmed the
seed-loss guard, TAINT-2 displayed seed never auto-hid, TAINT-3 restore
cancel left the pasted seed in the field, TAINT-4 half-identity on keygen
throw + no secret wiping. Fixes applied in Round 48.

## Round 48 — 2027-01-01 08:14 WAT multi-tab simultaneous send
10 assertions, two same-origin tabs, stubbed wallet/RPC. Pre-fix tab B
opened a duplicate preview while tab A's was open; a duplicate license
payment could confirm while A's send was pending unmined. Fixed: Web Lock
held across preview->confirm->receipt in sendTx, second tab fails closed
naming the other tab, closing the holder releases it; no-Web-Locks
fallback unchanged (residual). TAINT-1..4 also fixed (seedSaved only on
copy, seed display auto-hide 60s/hide/pagehide, restore-cancel clears
field, keygen-into-locals + secret wiping). 10/10, fee 15/15,
wallet-events 12/12, csp 20/20, supply 43/43. Stamp multi-tab-send.
No deploy/spend/register.

## Round 49 — 2027-01-01 09:14 WAT deep-link / URL-state injection (static)
See TEST-LEDGER.md Round 49: no URL state is read (injection clean), but
DL-1 secret-in-URL never scrubbed/warned, DL-2 frame-refusal echoed raw
href, DL-3 SW offline shell served for deep paths. Fixes applied Round 50.

## Round 50 — 2027-01-01 10:14 WAT undo / destructive-action recovery
17 assertions, headless Chromium, stubbed clipboard, no spend. Pre-fix
9 pass / 8 fail. Fixed: signing a second work silently destroyed the
previous proof if never copied/shared — proofSaved tracked, re-sign over
an unsaved proof confirms first (after validation; Cancel keeps it,
copy/share disarms); file selection overwrote the title with no undo —
Clear file now restores the pre-file title, never reverting a user edit;
DL-1..3 applied (URL params scrubbed + exposed-seed warning, frame link
origin+path only, SW offline fallback shell-paths only). 17/17 pass,
fuzz-deep errors [], csp 20/20, supply 43/43, file-input 16/16,
offline 11/11, multi-tab 10/10, unslop 0. Stamp undo-destructive.
No deploy/spend/register.

## Round 51 — 2027-01-01 11:14 WAT error-recovery dead-end audit
25 assertions, headless Chromium, stubbed wallet/RPC/clipboard, no spend.
Clean: bad-seed/empty-sign/bad-proof/RPC-down/wallet-reject/clipboard-fail/
wrong-passphrase/file-read failures all preserve inputs and state, release
locks, and recover on retry in-session. Fixed: (1) askConfirm showModal
throw left confirmResolve set — every later confirm auto-cancelled all
session (no sends/identity replace; reload = identity loss was the only
exit), now fails closed and clears; (2) restore "invalid hex" now names
64-hex format; (3) bad proof paste raw JSON.parse error now says fix or
clear paste to use held proof; (4) file-read failure now names
choose-again/clear-and-paste. 25/25 pass, fuzz-deep/csp 20/20/supply
43/43/undo 17/17/file-input 16/16/keyboard 41/41 regression, unslop 0.
Stamp error-recovery. Residual: never-settling clipboard/share/wallet
prompt holds its guard by design (Rounds 39/24).

## Round 52 — 2027-01-01 12:14 WAT user-preference media queries
42 assertions, emulated dark/contrast-more/print/reduced-data. Pre-fix
15 fails: no dark scheme at all (light paper, white fields, no
color-scheme, single light theme-color), contrast-more inert, print
muted 5.97, and .card p specificity silently overrode .step (labels
15px muted, never 12px amber). Fixed CSS-only: dark variable palette
keeping the ledger identity, color-scheme: light dark, theme-color by
media, contrast-more strengthening in both schemes, print variable
reset (no light ink on white when printing from dark), .card p.step.
Reduced-data clean (index+icon only, 135,679B, no CSS imagery; media
not emulatable here, verified by request log). 42/42, csp 20/20,
supply 43/43, print-share 13/13, forced-colors 19/19 (stale tab-start
harness repaired), keyboard 41/41, error-recovery 25/25, fuzz-deep [],
unslop 0, dark/light screenshots judged. Stamp preference-media.
Residual: manifest splash colours cannot vary by scheme.
No deploy/spend/register.

## Round 53 — 2027-01-01 14:14 WAT Web Share Target (receiving shares)
40 assertions, headless Chromium, no spend. Pre-fix the manifest had no
share_target, so the installed PWA could not receive shares and a genuine
share-shaped URL got the DL-1 seed-exposure warning with nothing loaded.
Fixed: share_target GET title/text/url in the manifest; intake accepts
only that exact shape (no unknown/duplicate params, no fragment but
#main — DL-1 otherwise), scrubs the URL either way, fills fields for
review only (nothing auto-generates/signs/verifies/connects), title
disp-cleaned/capped 200 with disclosure, oversize text refused whole
never truncated, non-http(s) url dropped disclosed, seed-shaped text
refused with exposure warning and never echoed, proof JSON routed to the
verify field unverified. Harness caught the autofill pageshow reset
wiping intake: applyShared() reapplies after the reset, never on bfcache
restore. 40/40, csp 20/20, supply 43/43, offline 11/11, installability
23/23, autofill 41/41, undo 17/17, fuzz-deep [], unslop 0;
page-lifecycle harness stale since TAINT-1 repaired (16/16). Stamp
share-target. Residual: GET share length limits (OS/browser/host);
share-shape links can prefill fields, review-before-sign is the guard;
registers only after parent upload + PWA refresh.
No deploy/spend/register.

## Round 54 — 2027-01-01 15:14 WAT overscroll / pull-to-refresh / scroll-chaining
26 assertions, headless Chromium, no spend. Pre-fix 11 pass / 14 fail: no
overscroll-behavior anywhere, so pull-to-refresh reloads and horizontal
overscroll swipe-navigates away from the memory-only identity/proof;
wheeling past the proof box end chained into page scroll (751->1351);
wheel on the confirm backdrop scrolled the page behind the modal.
Fixed: html,body overscroll-behavior:contain; .out/fields/#confirmBody
contain; root scroll locked while confirm dialog open (released on
close, scrollbar-gutter:stable prevents shift); dialog max-height
100dvh-32px + overflow auto for short/zoomed viewports. Pinch-zoom and
normal scroll verified intact. 26/26, fuzz-deep [], csp 20/20, supply
43/43, keyboard 41/41, undo 17/17, share-target 40/40, unslop 0.
Stamp overscroll-gestures. Residual: real-device gestures untested
(computed style + live wheel only); iOS root overscroll support varies.
No deploy/spend/register.

## Round 55 — 2027-01-01 16:14 WAT text selection / select-all scope
22 assertions, headless Chromium, seed displayed + signed proof, no spend. Pre-fix 7 pass / 15 fail: Ctrl/Cmd+A inside a focusable output div selected the whole document (14,137 chars), so hand-copying the proof also copied the backup seed shown in the identity output — pasting the proof anywhere would leak the seed; confirm preview had the same scope leak. Fixed: keydown handler scopes Ctrl/Cmd+A to the containing .out/#confirmBody region; fields keep native select-all, IME/Alt untouched, ::selection highlight verified. 22/22, fuzz-deep [], csp 20/20, supply 43/43, keyboard 41/41, overscroll 26/26, clipboard 17/17, unslop 0. Stamp selection-scope. Residual: deliberate cross-region drag-selection and some mobile long-press select-all remain browser-controlled; Copy buttons are the exact path. No deploy/spend/register.

## Round 56 — 2027-01-01 17:14 WAT browser translation / writing-assistance (fixes applied 17:22 WAT, Festus approved)
Static review found zero translate protection: page translation could rewrite seed/proof/addresses/amounts/confirm preview for reading, transcribing and selection-copy (button copies read state, exact); #title unguarded though signed verbatim (mobile autocorrect + cloud spellcheck), #text missing autocapitalize, #encPass unguarded unlike #importSeed, #walletPick names translatable. Fixed in index.html markup: translate="no" on 6 .out + #confirmBody + #walletPick; autocapitalize/autocorrect/spellcheck guards on #title, #text, #encPass; status prose stays translatable. Verified translation-guards 17/17, selection-scope 22/22, csp 20/20, keyboard 41/41, autofill 41/41, unslop 0. Stamp translate-guards. Residual: real Chrome Translate render untested headless; .out verdict prose stays English under translation by design. No deploy/spend/register.

## Round 57 — 2027-01-01 18:14 WAT wheel/spinner/arrow mutation of money fields
25 assertions, headless Chromium, no spend. Pre-fix: price/royalty type=number let the browser rewrite immutable anchor terms without typing — wheel-down over focused price 0.01 -> 0 (free license, page scroll trapped), wheel-up 0.01 -> 1, ArrowUp 0.01 -> 1.01, royalty stepped 10 -> 9/11. Fixed: type=text + inputmode=decimal + writing-assistance guards; exact parsers validate, typed exponent/comma now rejected in plain words instead of browser-sanitised. 25/25 pass, money-parsing 12/12, fuzz-deep [], csp 20/20, supply 43/43, keyboard 41/41, autofill 41/41, translation 17/17, selection 22/22, unslop 0. Stamp wheel-mutation. Residual: invalid characters accepted until Preview/Anchor validation (nothing sent); no spinner affordance by design. No deploy/spend/register.

## Round 58 — 2027-01-01 19:14 WAT seed re-entry / field confusion
28 assertions, headless Chromium, known seed, RPC intercepted, no spend. Pre-fix: title = backup seed signed, proof JSON carried the seed as title. Fixed: seedIn() refuses the exact current seed (0x/uppercase/embedded/spaced-bytes forms) in title, coin URL, guardians, workId and rotation fingerprints before any signing/RPC/wallet step — all public or permanent surfaces the 64-hex seed is easily confused with; seed-shaped non-current title gets a Cancel-default confirm (hash titles still sign on explicit confirm); share-target seed-shaped title dropped+disclosed with field cleared; text drag-drop into fields no longer blocked as a failed file drop. Seed as work text still signs hash-only, proof contains no seed. 28/28 pass, fuzz-deep [], csp 20/20, supply 43/43, share-target 40/40, file-input 16/16, keyboard 41/41, wheel 25/25, unslop 0. Stamp seed-field-confusion, index 140,887B. Residual: unloaded-identity seed pasted as workId/fingerprint/coin segment is shape-identical to a legit public 64-hex value and cannot be refused (title excepted). No deploy/spend/register; parent upload index.html/sw.js/app/scripts/AUDIT/ledger.

## Round 59 — 2027-01-01 20:14 WAT layout shift / scroll anchoring (static)
See TEST-LEDGER.md Round 59: execution-risk notice barred running/testing
this directory, so plain-text static review only, no code fixes applied.
Clean: no webfont/body-image CLS, scrollbar-gutter stable, dialog top-layer
immune to shifts behind it. Found CLS-1 SW update bar in-flow at page top
(two-step ≈110-150px mobile shift on controllerchange, can fire mid-tap),
CLS-2 .out no reserved height (async verdicts grow ≈137px; 60s seed
auto-hide shrinks and pulls controls up under the finger), CLS-3 .status
reserves 1 line for up to 13 lines of visible text, CLS-4 wallet-picker
insertion pushes Anchor ≈78px, CLS-5 install-button appearance shifts
header, CLS-6 offline label swap widens #onchain. Exact fixes in ledger,
pending Festus approval to process this content. No deploy/spend/register.

## Round 60 — 2027-01-01 21:14 WAT wake-lock / screen-sleep during long waits (static)
See TEST-LEDGER.md Round 60: execution-risk notice barred running/testing
this directory, so plain-text static review only, no code fixes applied.
Clean: seed hides on lock/hide (60s timer is backstop), wallet reminders
report true elapsed after sleep, slept-on confirm previews re-validate
before send, anchor-scan absence never claimed from errored waves. Found
WAKE-1 receipt-poll 120s deadline is wall-clock, so phone auto-lock or
switching to the wallet app consumes it with zero polls run; on wake it
throws not-confirmed, discards a first-seen receipt without its confirming
poll, and releases the lock — duplicate-send invitation for a possibly
final tx. WAKE-2 no wake lock on anchor scan/scrypt/wallet waits (scan
restarts from zero after sleep), WAKE-3 scrypt 90s worker timeout kills a
healthy worker after sleep and forces main-thread fallback, WAKE-4 RPC
15s aborts/2.5s quorum grace turn local suspension into false
could-not-reach/single-source degradation, WAKE-5 wake lock must never
cover seed display, WAKE-6 no completion signal on return from wallet app.
Exact fixes in ledger, pending Festus approval to process this content.
No deploy/spend/register.

## Round 61 — 2027-01-01 22:14 WAT colour-vision deficiency / colour-only signals
27 assertions, Machado CVD simulation on shipped colours + live Chromium computed styles (screen/print/dark). Pre-fix 16 pass / 10 fail. Fixed: ok/bad verdicts were colour-only and near-identical under deuteranopia (sim distance 0.040) and achromatopsia (0.057) — bad now #ffb3c2 (luminance-separated, deut 0.183 / prot 0.193 / trit 0.765 / achroma 0.221, contrast 10.57) plus solid-vs-dashed left rule in the output padding (no text shift, survives forced-colors/print); aria-invalid fields had no visual style at all (--bad defined, never used) — now --bad border + inset ring, dashed CanvasText outline in forced-colors, --bad defined for dark (#ff8fa8, 7.49:1; light value leaking into dark was 2.19:1); printed ok/bad spans kept screen colours on white (Signed proof 1.78:1, FAILED 2.15:1) — print forces black, rule style still distinguishes. 27/27 pass, print-share 13/13, preference-media 42/42, csp 20/20, supply 43/43, fuzz-deep clean, forced-colors 19/19, unslop 0, screenshot judged clean. CSS only, rebuilt colour-vision, index 141,262B. Residual: simulation is a population model, not a real CVD user; CLS-1..6 + WAKE-1..6 still pending approval.

## Round 59 fix pass — 2027-01-01 22:45 WAT CLS-1..6 (Festus approved)
scripts/layout-shift.mjs live geometry 375px: pre-fix 2 pass / 11 fail (updatebar +99px, .out +140px, status 18->56, wallet +90px, install +54px, #onchain 161->219px). CSS-only fixes: updatebar fixed bottom overlay; .out height:180px + print height:auto; .status min-height:56px (measured 3 lines, ledger's 54 left 2px); wallet picker + install button reserve space via [hidden]{visibility:hidden} display overrides (JS unchanged); #onchain min-width:29ch; print display:none specificity fixed for reserved-hidden elements. Post-fix 13/13, all shifts 0px; regressions colour-vision 27/27, print-share 13/13, installability 23/23, wallet-discovery 26/26, preference-media 42/42, csp 20/20, supply 43/43, forced-colors 19/19; screenshot judged clean. Rebuilt layout-shift, index 141,610B. WAKE-1..6 not included, still pending separate approval.

## Round 62 — 2027-01-01 23:14 WAT background-tab timer throttling / sleep overshoot
8 assertions, stubbed wallet/RPC, wall clock leapt +119.5s during the first 2s receipt-poll sleep (live execution of Round 60 WAKE-1, static-only then). Pre-fix 3/7, then 7/8 after first fix. Fixed: receipt first sighted at/after the 2-minute deadline never got its confirming second poll — seen-in-block success/revert reported as generic "not confirmed", inviting duplicate resend; now one-time 10s first-sighting grace when <10s remain. Wake poll with no receipt yet also exited after one poll (zero polls ran while frozen); detected suspension gap (>10s for a 2s sleep) earns its own one-time 10s extension. Both once-only, worst case +20s; flapping/vanishing receipts terminate unanchored; final message names seen-but-did-not-stick with do-not-resend. Clean: seed hides on tab-hide immediately, wallet reminder reports true wall-clock elapsed after jump. 8/8 pass, receipt-reorg 7/7, tx-replacement 7/7, fuzz-deep clean, csp 20/20, supply 43/43, unslop 0. Rebuilt timer-throttling, index 141,876B. Residual: WAKE-1 wake-lock half + WAKE-2..6 still open; real-device auto-lock untested.

## Round 63 — 2027-01-02 00:14 WAT algorithmic complexity / hostile-size inputs
22 assertions, stubbed fetch with real Response streams. Pre-fix: two 8MB hostile RPC bodies fully downloaded (16.7MB pulled) via uncapped r.json(); 60k-deep nested RPC result stack-overflowed recursive normRpc and leaked "Maximum call stack size exceeded" into the anchor verdict; 5M-char passphrase froze 6.6s in grapheme segmentation before the length cap. Fixed: rpcJson() streaming 1MB body cap on both RPC paths (cancel over-cap, fail closed), normRpc depth/node/string budget via normEq() (over-budget never agrees), weakPass cap before segmentation, errText/wallet-name slice-before-clean, {1,16} caps before BigInt() on RPC quantities, rotRead wordsOf input bound. Clean: 40k-deep proof paste already safe, 1M-char ReDoS battery on price/royalty/workId/seed/coin/guardians all linear, legit mainnet verify passes through capped reader. 22/22 pass, fuzz-deep/csp 20/20/supply 43/43/rpc 25/25/roadmap 26/26/wallet-failure 27/27/hostile-errors 22/22/offline 11/11 regression, all-buttons harness un-staled (31 buttons, Total 17, withdrawBtn) 74/74, unslop 0. Rebuilt algorithmic-complexity, index 142,902B. Residual: per-response cap only (retries bounded); identically-hostile over-budget answers labelled disagreement, never trusted; WAKE-1..6 still open. No deploy/spend/register.

## Round 64 — 2027-01-02 01:14 WAT PWA file_handlers / launchQueue intake
28 assertions, headless Chromium, stubbed launchQueue, genuine proof, no spend. Pre-fix 13/28: manifest had no file_handlers and no launchQueue consumer, so opening a saved proof .json with the installed app did nothing. Fixed: manifest declares a single-client .json file handler; intake loads proof-shaped files into the proof field for review only (never auto-verify/generate), survives the pageshow reset via stash+reapply, refuses seed-shaped/oversize/non-proof/empty/unreadable files with plain explanations and no seed echo, cleans hostile filenames so they cannot forge verdict lines, discloses extra files and field replacement, and never swaps the field mid-operation or under a confirm dialog. protocol_handlers remain undeclared by design. 28/28 pass, share-target 40/40, installability 23/23, offline 11/11, csp 20/20, supply 43/43, fuzz-deep clean, all-buttons 74/74, unslop 0. Rebuilt file-handler-launch, index 145,027B. Residual: real OS association/installed launch untested headless; WAKE-1..6 still open. No deploy/spend/register.

## Round 65 — 2027-01-02 02:14 WAT display_override / window-controls-overlay
43 assertions, headless Chromium (real WCO unenterable headless: CDP
display-mode emulation does not flip the mq; simulated pages unwrap the
shipped WCO block with env(titlebar-area-*) replaced by OS geometry, CSP
stripped for those pages only). Pre-fix 23/43: no display_override, so
desktop installs kept the browser title bar, and the header geometry
collided with overlay controls — badge/install right 925px vs Windows
controls from 862px, logo left 60px vs macOS lights to 78px, focused
skip link 12/12px under either, no drag region. Fixed: manifest
display_override ["window-controls-overlay","standalone"], standalone
retained; screen-only WCO media block makes the header the drag region
with env(titlebar-area-x/width) insets past controls on either side,
headside/skip no-drag, skip-focus offset by titlebar x+height; print and
normal tab untouched (padding 6vw, app-region none). 43/43 across
Windows/macOS/toggled-off/narrow geometries; installability 23/23, csp
20/20, supply 43/43, offline 11/11, file-handler 28/28, share-target
40/40, print-share 13/13, layout-shift 13/13, fuzz-deep clean,
all-buttons 74/74, unslop 0. Rebuilt window-controls-overlay, index
145,443B. Residual: real installed WCO + light theme-color strip
unverified headless; WAKE-1..6 still open. No deploy/spend/register.

## Round 66 — 2027-01-02 04:14 WAT virtual keyboard / bottom occlusion
27 assertions, headless Chromium, simulated keyboard (no real keyboard in VM): overlay geometry 390x844 with fixed SW update bar present, plus resizes-content geometry 390x508 (844-336 keyboard). Pre-fix 21/27: viewport had no interactive-widget, so Chrome Android's default resizes-visual overlays the keyboard over the layout viewport, burying the fixed update bar and the action button under the field being typed in; footer end could not scroll clear of the fixed bar (bottom 844 vs bar top 745, bar 99px tall at 390px); focus-scroll left text/rotOld fields partly under the bar (bottoms 546/495 vs bar top 428 at 508 height); confirm preview capped in vh not dvh. Fixed: viewport interactive-widget=resizes-content (zoom/viewport-fit retained; unsupported browsers ignore it), html scroll-padding-bottom:160px, body:has(.updatebar) padding-bottom:160px so page end scrolls clear only when the bar exists, #confirmBody max-height 46dvh fallback. 27/27 pass (all 13 fields focus fully above bar, dialog fits 508 height with Cancel/Send visible, generate works), fuzz-deep clean, csp 20/20, supply 43/43, layout-shift 13/13, print-share 13/13, keyboard-journey 41/41, unslop 0. Rebuilt virtual-keyboard, index 145,558B. Residual: real Android/iOS keyboard untested (geometry simulation only; iOS ignores interactive-widget and still overlays, dvh/scroll-padding are the mitigation there); mobile-device-lab harness is stale pre-v2 (name guardians, no overwrite-dialog handling) and fails unrelated to this change; WAKE-1..6 still open. No deploy/spend/register.

## Round 67 — 2027-01-02 05:14 WAT double-tap / queued-input re-activation
15 assertions, real mouse/keyboard input at 4x CPU throttle. Pre-fix 13/15: a second tap generated while synchronous ML-DSA keygen/sign blocked the main thread was queued by the browser and dispatched after busy() cleared its lock, so one intended activation ran twice — double-tap Generate popped replace-identity, double-tap Sign popped replace-proof (confirming double-counts works). Round 6 concurrency missed this because el.click() on a disabled button is suppressed, unlike queued real input. Fixed in busy(): per-button busy window + trusted input timestamp (click/keydown capture, Enter-shortcut synthetic clicks keep keydown stamp, other synthetic clicks reset); activations timestamped before the window ended are dropped, intentional later activations run normally. 15/15 pass, fuzz-deep/csp 20/20/supply 43/43/concurrency 15/15/keyboard 41/41/all-buttons 74/74 regression, unslop 0. Bundle rebuilt+inlined index.html 145,867B, CSP hashes regenerated, sw VERSION + footer stamp double-tap-queue. Residual: same-button only; different-button tap during a sync op still runs after (confirm dialog protects sends).

## Round 68 — 2027-01-02 06:14 WAT undo/redo edit-history resurrection
18 assertions, real typed/pasted input + Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y cycles, headless Chromium. Pre-fix 11/18: programmatic el.value='' clears (importSeed after restore, encPass on every exit, encBackup, pageshow resets) left the browser per-field undo stack intact — Ctrl+Z looked clean because the clear is not an undoable edit, but redo replayed the typing, resurrecting the restored seed into #importSeed (128 chars, doubled) and the export passphrase into #encPass, in fields the app believed empty (screen-share/print exposure, re-submittable; mobile keyboard undo/redo shares the stack). Fixed: clearField() removes+reinserts the same node (kills undo stack, keeps listeners/attributes/disabled, restores focus) for all secret clears and pageshow resets; isolated probe showed value-only/disabled-toggle/blur resurrect, remove/reinsert does not. 18/18 pass, fuzz-deep clean, csp 20/20, supply 43/43, keyboard 41/41, autofill 41/41, unslop 0. Rebuilt undo-history, index 145,956B, CSP hashes + sw VERSION + footer stamp in step. Residual: user-deleted secret text remains in the field undo stack until an app clear/page leave (inherent); failed-validation restore keeps the seed for correction by design. No deploy/spend/register.

## Round 69 — 2027-01-02 07:14 WAT degraded mode (JS-off / script-blocked / no-CSS)
18 assertions, JS-disabled context + CSP-hash-corrupted copy + layout-shift observer + stylesheet-stripped copy. Pre-fix 6/18: no noscript/warning and all 48 controls shipped enabled, so a JS-off or script-blocked page looked live and accepted a backup seed typed into a dead field while every button silently did nothing. Fixed: controls ship disabled, #jsWarn bar ships visible (do-not-enter-seed wording + repo CLI verifier link, fixed overlay so removal is CLS-free, print-hidden, first in DOM, no live role), main.js enables controls and hides the bar only as its last init step — JS-off, script-blocker, CSP mismatch, corrupt partial upload, or init throw all leave an honest dead page. csp-embedding check refined to subresources vs navigation anchors (sole external anchor = repo). 18/18 pass, fuzz-deep clean, csp 20/20, supply 43/43, layout-shift 13/13, print-share 13/13, keyboard 41/41, all-buttons 74/74, unslop 0, JS-off screenshot judged clean. Rebuilt degraded-mode, index 147,254B, CSP hashes + sw VERSION + footer stamp in step. Residual: bar/muted controls may paint briefly on slow loads before the end-of-body bundle runs (overlay only, CLS 0); real script-blocker extensions untested. No deploy/spend/register.

## Round 70 — 2027-01-02 08:14 WAT history / back-gesture with dialog open
17 assertions, headless Chromium, real history.back()/forward() from an arrived-from page with a beforeunload prompt recorder. Pre-fix: with the seed backed up, Back discarded a never-copied proof silently (the re-sign dialog treats it as must-not-lose, the leave guard ignored it), and desktop history-Back does not close a modal dialog — it abandons the app under it, prompt-free, for both replace-proof and identity-replace dialogs. Fixed in app/main.js: beforeunload prompts exactly when leaving destroys something that exists only in this page — unexported seed, proof never copied/shared, tx in flight, or a pending confirm decision; Stay leaves the dialog open, clean/saved state leaves prompt-free, no history trap added. Skip-link fragment entry, scrubbed secret link Back/Forward, reload and navigate-away all verified. 17/17 pass, page-lifecycle-bfcache 17/17 (3 expectations updated to the new guard), undo-destructive 17/17, degraded-mode 18/18, clipboard 17/17, csp 20/20, supply 43/43, fuzz-deep clean, unslop 0. Rebuilt history-back, index 147,265B, CSP hashes + sw VERSION + footer stamp in step. Residual: unsigned draft text not guarded (deliberate anti-nag); Android native back-closes-dialog untested on device; WAKE-1..6 still open. No deploy/spend/register.

## Round 71 — 2027-01-02 09:14 WAT long-press / context-menu
17 assertions, headless Chromium, seed displayed + proof signed. Closes the Round 55 residual: Ctrl/Cmd+A was region-scoped, but native context-menu/long-press "Select all" selects the whole page (14,139 chars incl. the displayed seed), so Copy/Ctrl+C/drag-out of that selection to share a proof silently carried the seed (clipboard and both drag payloads confirmed pre-fix, 12/17). user-select:contain is ignored by Chromium, so the fix guards the exit in app/main.js: copy/cut/dragstart redact the seed to "[backup seed removed]" + assertive warning when the selection contains the current seed but is not confined to #idOut; confined manual-backup copy/drag, field copies, proof-only copy and Copy buttons stay exact; dressed forms fail closed; the context menu itself is never suppressed (long-press Paste is a restore path), right-click activates nothing, touch hold + slide-off cancels. 17/17 pass, selection-scope 22/22, clipboard 17/17, seed-field 28/28, csp 20/20, supply 43/43, keyboard 41/41, fuzz-deep clean, unslop 0. Rebuilt longpress-context-menu, index 148,248B. Residual: native Share/Search/Translate reading a selection directly cannot be intercepted (deliberate-action class); real-device menu rendering untested headless; WAKE-1..6 still open. No deploy/spend/register.

## Round 72 — 2027-01-02 10:14 WAT reader-mode / text extraction
13 assertions, Mozilla Readability 0.6.0 (pinned, sha256-checked, dummy seed) against the real page with bypassCSP (Reader View is privileged browser chrome). Page is readerable; pre-fix the snapshot carried the displayed backup seed, full proof JSON, verify verdict and encrypted-backup blob (13,865 chars) — a saveable/shareable copy the seed's 60s auto-hide cannot retract (8/13). Typed field values were already excluded. Fixed in index.html: all .out/.status regions carry the "supplemental" class (live app state, not article content; the exclusion vocabulary Readability-based extractors honour, commented in markup), so the snapshot is instructions-only (1,924 chars) in fresh/seed-shown/signed/verified/encrypted/dialog states. 13/13 pass, fuzz-deep clean, csp 20/20, supply 43/43, selection 22/22, longpress 17/17, screen-reader 21/21, print 13/13, unslop 0. Rebuilt reader-extraction, index 148,870B, main.js/CSP script hash unchanged. Residual: Safari/Edge reader heuristics closed and unverified; naive innerText scrapers still see visibly displayed text during the seed's 60s window (print/screenshot class); WAKE-1..6 still open. No deploy/spend/register.

## Round 73 — 2027-01-02 11:14 WAT find-in-page / text-fragment navigation
22 assertions, headless Chromium, known seed, no spend. Real find bar is browser chrome (undrivable headless), so window.find() + #:~:text= fragments were driven. Clean: hidden surfaces unfindable (JS warning, install, reserved wallet space, clear-file, closed dialog), password values unfindable, VERIFIED absent fresh (no false verdict match, fragment cannot forge one), seed unfindable after auto-hide, footer match lands above the fixed update bar, fragment URLs scrubbed. Pre-fix 18/22: selection-based find selected a deep proof match (11k chars in a 180px box) without scrolling box or page — match at top 4848px in a 900px viewport — and likewise a long confirm preview's tail; the closed confirm dialog also retained its decided preview text in the DOM. Fixed in app/main.js: selectionchange assist scrolls the .out/#confirmBody box (and page if the box is off-screen) only when the selection lies entirely outside the visible slice, never touching intersecting selections or active pointer drags; closeConfirm clears preview title+body. 22/22 pass, selection 22/22, longpress 17/17, keyboard 41/41, history-back 17/17, reader 13/13, csp 20/20, supply 43/43, all-buttons 74/74, fuzz-deep clean, unslop 0. Rebuilt find-in-page, index 149,580B. Residual: real find-bar UI untested headless; skip link findable offscreen (standard quirk, fixing it would break focus); WAKE-1..6 still open. No deploy/spend/register.

## Round 74 — 2027-01-02 12:14 WAT paste-from-the-wild mangling
42 assertions, headless Chromium, known seed, stubbed wallet/RPC previews, no spend. Pre-fix 16/42. Fixed: strict JSON.parse rejected proofs/backups arriving via markdown fences, email quoting/72-col hard wrap inside hex/base64, Word smart quotes, NBSP/ZWSP, chat prose, and BOM+fenced proof files — parsePastedJSON() tries least-destructive repairs only after exact parse fails (unquote/unfence/extract/smart-quote+invisible/dewrap/despace), wired into proof paste, encrypted-backup restore, share/file intake and the CLI verifier; repairs cannot forge (ML-DSA/AES-GCM still decide, verdict names signer; two objects, single-quote literals, trailing commas stay rejected; tampered fenced/smart-quoted pastes still fail). Coin links pasted from sentences registered trailing punctuation onchain (".../coin.") and markdown/angle links were rejected — now unwrapped/stripped (balanced parens kept), preview shows final URL. Guardians were comma-only: semicolon/tab/concatenated-spreadsheet-column/angle-bracketed forms rejected — now split and undressed. "0.5 OKB"/"10%" money pastes accepted with canonical preview ("1,000"/"$0.5" still rejected); hyphen-grouped seed accepted and its error message corrected (spaces were always allowed); work-ID internal wrap space accepted and a bare seed there now gets the seed warning before the format check. 42/42 pass, fuzz-deep clean, csp 20/20, supply 43/43, money 12/12, address-checksum 25/25, all-buttons 74/74, file-handler 28/28, share-target 40/40, proof-interop 23/23, unslop 0. Rebuilt paste-mangling, index 150,906B. Residual: brace-containing prose around a proof still rejects; mangled paste + smart-quote/NBSP title may fail closed; coin URL genuinely ending in sentence punctuation would be stripped, visible in preview. WAKE-1..6 still open. No deploy/spend/register.
