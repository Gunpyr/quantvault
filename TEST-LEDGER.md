# QuantVault Test Ledger
Rule: every 15-min run a different level/technique, never repeat a test. Append exact tests.

## Prior levels (from AUDIT.md, pre-ledger)
- Round 1 2026-12-30: headless Chromium fuzz/XSS (innerHTML, img onerror), contract anchor-replay/royalty/reentrancy/bps, fake-success copy, proof import, seed/coin/price validation, RPC timeout, solc compile, mainnet eth_call, unslop detector, secrets grep.
- Round 2 2026-12-30: deep fuzz — imported-proof routing, canonical key-order, proof schema tamper per field, empty/unicode/oversize, mobile 375 overflow, RPC chainId check, contract free/repeat-license + anchor-score-once + manifest cap + setCoin https.

## 2026-12-30 15:14 WAT — Level: Accessibility (WCAG 2.2 AA) STATIC review
Method constraint: an execution-risk system notice on this directory barred running/importing/testing/opening-in-editor its content this run. Plain-text reading only (index.html head/body markup+CSS, app/main.js, contracts/QuantVault.sol) + independent contrast arithmetic. No browser render, no code execution, NO fixes applied, AUDIT.md not edited. Fixes below are exact and ready pending Festus approving processing of this content.

### Exact tests (static)
1. Contrast ratios computed from CSS vars (relative luminance): step amber #b7791f on panel #fffdf6 = 3.58:1; muted/paper 5.29, muted/panel 5.87, kicker 8.52, white/seal button 6.53, ghost 9.46, ok/out-bg 9.99, bad/out-bg 8.26, out text 13.78, amber focus/paper 3.22, input border line #c9c2ae/panel 1.75, logo seal/paper 5.78.
2. Label association: every input/textarea (importSeed,title,file,text,proofIn,price,royalty,coin,guardians) has label[for]. PASS.
3. Landmarks/headings/lang/viewport: lang=en, viewport no user-scalable=no, header/main/footer, single h1 then h2 per card. PASS (minor: sections have no aria-labelledby/h2 ids; logo is a div).
4. Keyboard/focus: :focus-visible 3px amber outline (3.22:1 vs paper, passes 3:1 non-text), skip link present, buttons/inputs min-height 44px, touch-action manipulation. PARTIAL FAIL: skip target #main has no tabindex=-1 (focus may not move, Safari); .out regions are scrollable (max-height:180px;overflow:auto) with no tabindex=0/role/aria-label, so keyboard users cannot scroll the proof output and SR users get unlabelled regions.
5. Live regions: all six .out divs aria-live=polite. FAIL x3: (a) Export backup writes the secret seed into #idOut, so a screen reader announces the seed aloud; (b) Sign writes full proof JSON (~10.5k hex chars) into #signOut live region — SR attempts to announce the whole proof; (c) validation errors are polite-only, not role=alert, and inputs never get aria-invalid/aria-describedby, so errors are not programmatically tied to fields.
6. Input semantics: FAIL — seed field type=text (visible secret, no autocomplete=off/spellcheck=false); coin type=text not url; price/royalty inputmode only, no type/min/max/step; no aria-describedby format hints (guardians/proof/seed format only in label/placeholder).
7. Async state: FAIL — shipped CSS has button[disabled]/.spin/.done but app/main.js never sets disabled/aria-busy; double-activation possible during sign/onchain, busy state not announced (only polite "Calling..." text).
8. Motion/color-only: prefers-reduced-motion disables transitions/animations PASS; VERIFIED/FAILED conveyed in text, not color alone PASS.
9. Reflow (static): max-640px single column, grid minmax(320px,1fr) above that — no obvious 320px overflow. PASS statically; 200% zoom/text-spacing NOT verified (needs render).

### New bugs (unfixed, exact fixes ready)
- A11Y-1 (AA fail 1.4.3): .step 12px amber #b7791f on #fffdf6 = 3.58:1 < 4.5:1. Fix: step color #8a5a12 (5.81:1) or #96660f (4.91:1); keep amber only for focus outline.
- A11Y-2 (AA fail 1.4.11): input/textarea border #c9c2ae on panel = 1.75:1 < 3:1; white input on near-white panel, border is sole delineation. Fix: input border #8a8268 (3.77:1) or darker.
- A11Y-3 (security/a11y): seed announced via aria-live + visible type=text seed input. Fix: remove aria-live from seed display (separate non-live region), seed input type=password autocomplete=off spellcheck=false.
- A11Y-4: full proof JSON in aria-live region. Fix: live region announces short status only ("Signed. Proof ready below."); proof in non-live focusable region.
- A11Y-5: scrollable .out not keyboard-focusable/labelled. Fix: tabindex=0 role=region aria-label per output.
- A11Y-6: skip-link target focus. Fix: main tabindex=-1.
- A11Y-7: errors not role=alert / aria-invalid / aria-describedby. Fix on validation paths in main.js.
- A11Y-8: no disabled/aria-busy during async sign/onchain/identity. Fix: disable triggering button + aria-busy=true until settle (also closes double-click race).
- A11Y-9 (minor): coin type=url; price type=number min=0 step=any; royalty min=0 max=100; sections aria-labelledby + h2 ids.

### Not done / next levels not yet used
Fix application + browser render verification blocked by execution-risk notice (needs Festus go-ahead). Unused levels for future runs: property-based manifest fuzz, contract formal invariants, RPC failure injection, storage/persistence, concurrency races, performance/large-file, crypto test vectors (ML-DSA KAT), mobile device lab.

### Fixes applied 2026-12-30 (Festus approved)
A11Y-1..9 applied in index.html + app/main.js, bundle rebuilt. Verified scripts/a11y-check.mjs + fuzz-deep + unslop 0. Parent upload index.html/AUDIT.md/TEST-LEDGER.md.

## 2026-12-30 — Level: every button/feature click-through (scripts/all-buttons-check.mjs)
All 10 buttons local headless Chromium, valid+invalid each: gen, exportSeed, restore, sign (text+file+empty), verify (local/imported/bad-JSON/tampered), tamper, onchain, mint (neg/royalty>100/empty price/empty royalty/valid), passport (0/1/2 works), coinBtn (http/2-guardians/dup/valid/blank), XSS title, double-gen. Local 38/39 PASS; sole fail onchain fetch blocked by headless proxy (ERR_TUNNEL) — same app-format eth_call via Node both RPCs returned 1, CORS * verified. Live Pages: curl 200, md5 identical to local pre-fix index; headless live load proxy-blocked, parent browser verify after upload.
Bugs fixed: empty price/royalty silently Number('')=0 draft -> now rejected; onchain single-RPC generic fail -> fallback rpc.xlayer.tech + xlayerrpc.okx.com, chain196 check each, clear retry message. Bundle rebuilt, unslop detector 0.

## 2026-12-30 16:14 WAT — Level: property-based manifest/proof fuzz (scripts/property-fuzz.mjs)
Seeded RNG (mulberry32 0x51ab3), 24 random manifests (titles: NFC/NFD café, emoji, RTL override U+202E, quote/backslash/newline/tab, __proto__, constructor, lone surrogate U+D800, 200-char, NUL, Japanese, combining-repeat; random content hash/size/time), exact canon/check/unhex replicated from app/main.js.
Exact tests: sign->verify roundtrip 24/24; key-order permutation verifies 24/24; 19 single-field mutations x24 all reject (title/size±1/sha-flip/time+1s/chain/version/app-case/alg/extra-field/delete-title/size-string/version-string/title-number/sha-uppercase/bad-time/size-1/size>50MB/title-201); sig byte-flip, pk byte-flip, sig truncate, sig extend x24 all reject. Total PASS 600 FAIL 0.
Encoding malleability: 0x-prefix/uppercase/inner-spaces/newlines/outer-space in pk+sig all verify locally. BUG FOUND: whitespace forms produced INVALID hex in onchain eth_call data (main.js built input by raw string concat, only stripping 0x) — valid proof verified locally but mainnet check would fail generically. FIXED: input now hex(unhex(pk))+hex(unhex(sig))+hex(msg); all 5 forms now valid hex, re-ran PASS 600.
Schema strictness: time=0/123/"2026"/"Jan 1 2026" passed old Date.parse schema (rejected only by sig); empty title and extra manifest keys also schema-passed. FIXED check(): exactly 8 manifest keys, non-empty title, time must be ISO-8601 UTC string. Re-ran PASS 600; fuzz-deep regression pass (reordered VERIFIED, tampers FAILED, errors []).
Not bugs / noted: duplicate JSON keys parse last-wins (forged-last rejects, genuine-last verifies — no forgery); __proto__ extra key rejects, no prototype pollution, canon includes it; NFC vs NFD titles are distinct manifests (visual collision possible, both verify own proof); title truncation at 200 codepoints collides titles differing only after 200 (content hash still binds). Feb-30 ISO time still Date.parse-rolls to Mar 2 (signer never emits; sig still required).
Bundle rebuilt (esbuild) + inlined into index.html (43,283B). Parent: upload index.html, app/main.js, app/bundle.js, scripts/property-fuzz.mjs, AUDIT.md, TEST-LEDGER.md.
Unused levels remaining: contract formal invariants, RPC failure injection, storage/persistence, concurrency races, performance/large-file, crypto test vectors (ML-DSA KAT), mobile device lab.

## 2026-12-30 17:14 WAT — Level: RPC failure injection (scripts/rpc-failure-injection.mjs)
Stubbed window.fetch in headless Chromium, real #onchain handler, signed proof, no network/spend. 22 scenarios. Pre-fix PASS 9 FAIL 13.
Exact tests: primary eth_call result missing/{}/true/"1"/"0x01"/32B-value-2/huge-hex-1/null, body null, id mismatch, jsonrpc missing, chainId "0xc4garbage"/"c4"/wrong-chain, HTTP 500, RPC error object, bad JSON, network throw, hang (15s abort), both-malformed, both-throw, valid 1, valid 0; secondary-call counts asserted (fallback vs no fallback-shopping on valid answer).
BUGS FOUND+FIXED: (1) BigInt(result)===1n accepted true/"1"/"0x01"/5000-digit hex as MAINNET VERIFIED; id/jsonrpc unchecked; parseInt chainId accepted "0xc4garbage" and "c4". (2) Missing/null/value-2 result misreported "precompile returned 0" with NO fallback to second RPC. Fix app/main.js: strict envelope (object, jsonrpc 2.0, id match), chainId exactly 0xc4, result exactly 32-byte 0...0/0...1 (per PQ-VERIFY always-32B), malformed throws -> fallback, error message string-only capped, clearTimeout in finally. Bundle rebuilt+inlined index.html 43,596B.
Post-fix PASS 22 FAIL 0 pageerrors []; hang fell back at 15,042ms; both-malformed now "could not reach X Layer RPC (malformed RPC result)". fuzz-deep regression pass.
Noted (not fixed, inherent): a well-formed lying primary RPC returning valid 32B 1/0 is trusted, no cross-RPC quorum; valid 0 does not fallback-shop.
Parent: upload index.html, app/main.js, app/bundle.js, scripts/rpc-failure-injection.mjs, AUDIT.md, TEST-LEDGER.md.
Unused levels remaining: contract formal invariants, storage/persistence, concurrency races, performance/large-file, crypto test vectors (ML-DSA KAT), mobile device lab.

## 2026-12-30 18:14 WAT — Level: concurrency races (scripts/concurrency-races.mjs)
Deterministic delays: stubbed crypto.subtle.digest (identity fp + sign manifest hash) and stubbed fetch (onchain); clicks via el.click() (disabled = no-op, as for a user), one dispatchEvent bypass scenario. 12 scenarios / 15 assertions. Pre-fix PASS 5 FAIL 10.
Exact tests: sign-vs-gen, gen-vs-restore (known seed, fp vs exported-seed fp via noble keygen in Node), onchain-vs-gen, onchain-vs-verify+tampered-proofIn edit, onchain-vs-proofIn-edit-only, sign-vs-mint/passport (sentinel outputs), gen-vs-exportSeed, double-sign, double-onchain (fetch-pair count), dispatchEvent sign/sign/gen bypass, sign-vs-invalid-restore, coin-during-onchain (over-lock check), sign-vs-verify (sentinel).
BUGS FOUND+FIXED (busy() only disabled the triggering button): (1) Generate during sign silently switched identity — proof signed by new identity, works reset then 1, prior work orphaned. (2) Restore during gen: gen's late fingerprint overwrote restore's, displayed fp != exported seed's identity. (3) Generate during onchain: MAINNET VERIFIED displayed for cleared/replaced identity. (4) Editing proofIn / Verify during onchain: late MAINNET VERIFIED overwrote FAILED over a tampered pasted proof. (5) Mint/passport/verify during sign emitted stale draft/score/VERIFIED for previous proof. (6) Export seed during gen: seed display overwritten by late identity output.
Fix app/main.js: busy(op,btn,locks,fn) — identity/sign lock all state buttons (gen/exportSeed/restore/sign/verify/tamper/onchain/mint/passport), onchain locks gen/restore/sign/verify/tamper/onchain; coin draft stays live (verified during onchain). busyOp guard vs dispatchEvent bypass; sync verify/tamper/mint/passport guards. identitySeq: stale identity completion cannot overwrite newer fp. Sign snapshots keys+seq, aborts if identity changed mid-sign. Onchain snapshots proofIn value + proof ref, withholds verdict with rerun prompt if either changed mid-check.
Post-fix PASS 15 FAIL 0 pageerrors []; fuzz-deep regression pass. Bundle rebuilt+inlined index.html 44,587B.
Noted: title/text/file snapshot at sign click (edits during hashing do not alter signed bytes — consistent); dispatch-bypass already passed pre-fix in Chromium (onclick on disabled not re-invoked), guard is defence-in-depth.
Parent: upload index.html, app/main.js, app/bundle.js, scripts/concurrency-races.mjs, AUDIT.md, TEST-LEDGER.md.
Unused levels remaining: contract formal invariants, storage/persistence, performance/large-file, crypto test vectors (ML-DSA KAT), mobile device lab.

## 2026-12-30 19:14 WAT — Level: performance / large-file (scripts/performance-large-file.mjs)
Sparse files on disk (0 / 1MB / exactly 50MB / 50MB+1), headless Chromium, precise heap. Pre-fix PASS 13 FAIL 4 (+ empty-file assertion initially false-passed on filename, corrected to require rejection wording, then failed pre-fix behaviour: it signed).
Exact tests: empty file; 1MB sign+verify; 50MB exact sign+verify+time; 50MB+1 reject-fast; 51MB ASCII text; 26M-char U+00E9 text (52MB UTF-8 bytes); 5M-char title truncation/output bound/time; 100k coin URL; 300k guardians (3x100k); 1M-char seed; 5MB proof paste; tamper double-verify timing; pageerrors.
BUGS FOUND+FIXED: (1) Pasted text had NO size cap (file path capped at 50MB): 51MB text signed in ~21s, heap ~103MB, producing a proof check() itself rejects (size>50MB) — unverifiable proof + works farm; unicode text under char count but over byte limit same. Fix: reject text.length>50MB before encoding (UTF-8 bytes >= UTF-16 units), reject encoded bytes>50MB after. (2) 0-byte file signed (empty text already rejected) — now rejected. (3) Coin/guardians uncapped: 100k URL / 300k guardians echoed whole into DOM output (100,109 / 300,086 chars). Fix: coin max 2048 chars, guardians max 1024 chars, rejected before parse/split. (4) trunc() spread-materialised every codepoint of a huge title before slicing 200 (5M-char title heap +25MB); now iterates only first n codepoints.
Post-fix PASS 17 FAIL 0 pageerrors []: 50MB exact signs 281ms heap 54MB and verifies (cap inclusive), 50MB+1 rejected 103ms from metadata, oversize text/unicode rejected, huge coin/guardians output <50 chars, seed/proof caps fast, tamper 104ms. fuzz-deep regression pass. unslop detector 0 findings. Bundle rebuilt+inlined index.html 44,995B.
Noted (not fixed): rendering a 52MB textarea value itself blocks the browser ~12s before the click handler runs (browser cost, app rejects instantly once handler runs); no maxlength added since silent paste truncation would sign different bytes than the user pasted. 50MB file still held whole in memory for one-shot subtle.digest (heap ~54MB, acceptable).
Parent: upload index.html, app/main.js, app/bundle.js, scripts/performance-large-file.mjs, AUDIT.md, TEST-LEDGER.md.
Unused levels remaining: contract formal invariants, storage/persistence, crypto test vectors (ML-DSA KAT), mobile device lab.
