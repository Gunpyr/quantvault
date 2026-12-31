# QuantVault Audit — 2026-12-30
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
