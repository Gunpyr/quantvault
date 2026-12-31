# QuantVault proof format (v1)

A QuantVault proof is detached JSON anyone can verify without the app.
`scripts/verify-proof.mjs` is a reference verifier written from this spec:

```
node scripts/verify-proof.mjs proof.json [original-file]
```

Exit 0 = verified (and the file matches, if given), 1 = invalid/mismatch,
2 = usage/unreadable input.

## 1. Proof object

```json
{
  "manifest": { "...": "see §2" },
  "publicKey": "<3904 hex chars: 1952-byte ML-DSA-65 public key>",
  "signature": "<6618 hex chars: 3309-byte ML-DSA-65 signature>"
}
```

Canonical form is lowercase hex with no `0x` prefix. Verifiers may also
accept a `0x` prefix, uppercase, and embedded whitespace (the app does).
Unknown top-level fields are ignored; a proof over 100,000 chars is rejected.

## 2. Manifest — exactly 8 fields

| field | value |
|---|---|
| `app` | `"QuantVault"` |
| `version` | `1` (number) |
| `title` | non-empty string, at most 200 Unicode code points |
| `sha256` | 64 lowercase hex chars: SHA-256 of the sealed content bytes |
| `size` | content length in bytes, integer 0–52,428,800 (50 MiB). The app never signs empty content, so app proofs have `size >= 1` |
| `chain` | `196` (number, X Layer mainnet) |
| `alg` | `"ML-DSA-65"` |
| `time` | see §3 |

No other manifest fields are allowed.

## 3. Time

ISO-8601 UTC, e.g. `2026-12-31T09:14:09.123Z`: four-digit year, real
calendar date (2026-02-30 is invalid, not rolled over), at most 3
fractional-second digits, `Z` suffix only. The time is **self-asserted by
the signer's device clock** — it is not a trusted timestamp. Trusted time
comes only from the onchain anchor's block time.

## 4. Signed bytes (canonical encoding)

The signature covers the UTF-8 encoding of the manifest serialized as:

- keys sorted ascending (`alg, app, chain, sha256, size, time, title, version`),
- no whitespace (`{"alg":"ML-DSA-65","app":"QuantVault",...}`),
- numbers in plain decimal (no exponent, no trailing `.0`),
- strings escaped exactly as JavaScript `JSON.stringify` escapes them:
  `"` and `\` backslash-escaped; U+0008/09/0A/0C/0D as `\b \t \n \f \r`;
  other C0 controls as `\u00XX` (lowercase hex); **everything else raw**,
  including non-ASCII, U+007F, U+2028/U+2029, and `/`. Lone surrogates
  (which cannot occur in well-formed Unicode text) are emitted as
  `\uXXXX` escapes.

Cross-language notes, verified in `scripts/proof-interop.mjs`:

- Python: `json.dumps(m, sort_keys=True, separators=(',', ':'),
  ensure_ascii=False).encode('utf-8')` produces identical bytes.
  With the default `ensure_ascii=True` it does **not** — non-ASCII titles
  become `\uXXXX` escapes and verification fails.
- Go: `encoding/json` HTML-escapes `<`, `>`, `&` by default and escapes
  U+2028/U+2029 — disable HTML escaping (`SetEscapeHTML(false)`) and
  handle U+2028/U+2029, or titles containing them will not verify.

## 5. Signature

Pure ML-DSA-65 (FIPS 204 parameter set 65), empty context string, over the
§4 bytes — not pre-hashed (not HashML-DSA). The same bytes verify against
the X Layer ML-DSA precompile (see PQ-VERIFY.md). Key generation is from a
32-byte seed; the seed never appears in a proof.

Signer fingerprint shown by the app/verifier:
`qv1_` + first 32 hex chars of `SHA-256(publicKey)`.

## 6. Legacy encoding

Proofs issued before canonicalisation signed `JSON.stringify(manifest)` in
construction order (`app, version, title, sha256, size, chain, alg, time`).
Verifiers should try §4 first, then the legacy order, and label legacy
proofs as such. New proofs must use §4.

## 7. What verification does and does not prove

Verified = this ML-DSA-65 key signed this manifest (title + content hash +
size + self-asserted time). It does not prove authorship, originality, or
when the work was made. For the content itself, hash the original file and
compare `sha256`/`size`; for trusted time and creator binding, check the
onchain anchor (work ID = `keccak256(keccak256(signedBytes) ‖
keccak256(publicKey))`, see README).

## 8. Anchor claim (V3 contract, not yet deployed)

The proof format above does not change for V3. Anchoring on the V3
contract additionally requires a claim signature from the same ML-DSA-65
key over `keccak256("QuantVaultV3 anchor claim") || chainid || contract
address || anchoring account || keccak256(signedBytes) ||
keccak256(publicKey) || price (uint256) || royaltyBps (uint16)`,
`abi.encodePacked` (202 bytes). The claim is not part of the proof and is
never shared: it binds the anchor to the creator's account and terms so
holding a proof is not enough to anchor it. See `V3.md` for status
(built/tested, deployment gated on burner balance).
