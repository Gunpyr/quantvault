# Guardian key rotation — v2 design (not deployed)

Status: **design only.** The deployed v1 contract
(`0xDD37485655735aC8A87d1f6a9e114F58FF662083`) registers three guardian
addresses via `setGuardians(address[3])` and nothing more. No rotation
execution exists, and the app says so. Shipping rotation needs a v2 contract
and Festus's approval to redeploy; v1 state (anchors, licenses, scores)
would not migrate automatically, which is the main cost to weigh.

## What rotation must mean here

QuantVault has two identities that can be lost independently:

1. The **PQ identity** (ML-DSA-65 seed in the browser). Losing it means new
   signatures come from a new fingerprint; old proofs still verify forever.
2. The **EVM account** that anchors/licenses/registers. Losing it means the
   creator address on anchored works, passport score, coin and guardians are
   stranded.

Rotation should let 2-of-3 guardians move the *account-level* bindings
(creator address for future anchors, coin, guardians, passport score) to a
new EVM account, and record a signed-by-guardians link from the old PQ
fingerprint to a new one. It cannot recover the old PQ seed — nobody can —
and must never claim to.

## Proposed v2 surface

```solidity
struct Rotation { address newAccount; bytes32 newFingerprint; uint64 eta; uint8 approvals; bool done; }
mapping(address => Rotation) public pendingRotation; // keyed by old account
mapping(address => mapping(address => bool)) public rotationApprovedBy;

event RotationProposed(address indexed oldAccount, address newAccount, bytes32 newFingerprint, uint64 eta);
event RotationApproved(address indexed oldAccount, address guardian, uint8 approvals);
event RotationCancelled(address indexed oldAccount);
event RotationExecuted(address indexed oldAccount, address newAccount, bytes32 newFingerprint);

function proposeRotation(address oldAccount, address newAccount, bytes32 newFingerprint) external; // guardian only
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

## Migration question for approval

Options: (a) v2 fresh contract, v1 anchors stay readable, app points at v2
for new anchors; (b) stay on v1, registry-only guardians, no recovery.
(a) splits work IDs across two contracts (app must check both for anchor
timestamps/licenses). Recommendation: only redeploy if recovery is a
headline feature for judging; otherwise keep v1 and this design on record.
