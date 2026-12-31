# Guardian key rotation — v2 deployed 2026-12-31

Status: **deployed and app-wired.** Festus approved the v2 redeploy on
2026-12-31. V2 contract `0x0D1eE60cD7d639604575207dB46A2464c2DdF430`,
deploy tx `0xc180aba33d7c6d60c685a8a26f33bd68e438fd053839023073b507b8a0254049`
(block 79935974, 1,348,217 gas, solc 0.8.39 optimizer-runs-1 viaIR,
5,988 deployed bytes, onchain code byte-identical). The app points at v2
for new anchors/coin/guardians/rotation and checks v2 then v1 for license
and anchor-timestamp lookups. V1 state (anchors, licenses, scores) did not
migrate and stays readable on v1
(`0xDD37485655735aC8A87d1f6a9e114F58FF662083`).

Deviations from the design below, all to fit deployment gas in the
deployer balance (0.0000273 OKB; deploy estimate 1,360,084 gas):
`creatorCoin`/`guardians`/`licensedBy`/`fingerprintAnchored` are internal
(read via events), `verifyPQ`/`currentAccountOf` are internal, there is no
`RotationApproved` event (read `pendingRotation`), no
`rotationApprovedBy` mapping (proposer/approver fields in
`pendingRotation` show who approved; approvals cap at 3 so a third
guardian cannot inflate/wrap the count), and `setCoin` enforces https
prefix + length onchain while the app validates the full URL.
`fingerprintSuccessorOf` is keyed by old account as well as old
fingerprint, so a stranger's guardians cannot squat a victim fingerprint
link or block the legit one; a later conflicting claim under the
successor account does not overwrite the original link. Both claims are
public and guardian-asserted, never proof.

## What rotation must mean here

QuantVault has two identities that can be lost independently:

1. The **PQ identity** (ML-DSA-65 seed in the browser). Losing it means new
   signatures come from a new fingerprint; old proofs still verify forever.
2. The **EVM account** that anchors/licenses/registers. Losing it means the
   creator address on anchored works, passport score, coin and guardians are
   stranded.

Rotation should let 2-of-3 guardians move the *account-level* bindings
(creator address for future anchors, coin, guardians, passport score) to a
new EVM account, and record a guardian-asserted link from the old PQ
fingerprint to a new one. It cannot recover the old PQ seed — nobody can —
and must never claim to.

## Shipped v2 surface (as deployed; deviations above apply)

```solidity
struct Rotation { address newAccount; uint64 eta; uint8 approvals;
    address proposer; address approver; bytes32 oldFingerprint; bytes32 newFingerprint; }
mapping(address => Rotation) public pendingRotation; // keyed by old account
// no rotationApprovedBy mapping and no RotationApproved event in shipped v2

event RotationProposed(address indexed oldAccount, address newAccount, bytes32 newFingerprint, uint64 eta);
event RotationCancelled(address indexed oldAccount);
event RotationExecuted(address indexed oldAccount, address newAccount, bytes32 newFingerprint);

function proposeRotation(address oldAccount, address newAccount,
    bytes32 oldFingerprint, bytes32 newFingerprint) external; // guardian only
function approveRotation(address oldAccount) external;   // other guardians
function cancelRotation() external;                       // old account itself, any time before eta
function executeRotation(address oldAccount) external;    // anyone, after eta + 2 approvals
```

Rules:

- Only a registered guardian of `oldAccount` can propose/approve; the
  proposer counts as approval 1. Two distinct guardians required.
- **Timelock 48h** from proposal (`eta`). The old account can cancel any
  time before execution — a live owner always beats guardians. This is the
  defence against two colluding/compromised guardians: the owner has two
  days to veto, and the proposal is public onchain the moment it lands.
- `newAccount` cannot be zero, a guardian, or the old account.
- One pending rotation per old account; a new proposal replaces (and resets
  approvals and eta).
- Execution moves `passportScore`, `creatorCoin`, `guardians` to
  `newAccount`, zeroes the old, and records
  `fingerprintSuccessor[oldFingerprint] = newFingerprint` if provided.
  Anchored works keep their original creator address (history is not
  rewritten); future license payments for old works still go to the old
  address — a known limitation, or v2 pays `currentAccountOf[creator]`.
  Prefer the latter: `license()` resolves the payee through rotation.
- Guardians of the new account start as the same three; owner should rotate
  them immediately after recovery.

## Threats considered

- **Two guardians collude / are compromised:** timelock + owner veto +
  public event. If the owner is truly gone, that is exactly the recovery
  case; the residual risk is inherent to social recovery and must be stated
  to users when they pick guardians.
- **Guardian griefing:** repeated proposals reset eta; owner cancel is one
  cheap tx. Rate-limit proposals per guardian (e.g. one per 7 days per old
  account) in v2.
- **Fake successor fingerprint:** rotation records a claim, not proof. The
  app must label successor links "guardian-asserted", and the new identity
  should countersign the old fingerprint in a proof for a stronger link.
- **Front-running execution:** execution is permissionless after eta by
  design; outcome is identical whoever calls it.

## Migration decision (taken)

Option (a) was taken on Festus's approval: v2 fresh contract, v1 anchors
stay readable, app points at v2 for new anchors and checks both contracts
for anchor timestamps/licenses. Work IDs are split across two contracts;
the app hides that for license and timestamp lookups and shows both
passport scores.
