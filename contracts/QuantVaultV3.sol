// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// QuantVault V3 — fixes the V2 residuals. NOT YET DEPLOYED (see V3.md):
/// deployment is gated on burner balance; the app stays wired to V2 until
/// V3 is live, and V1/V2 anchors/licenses/scores remain readable there.
///
/// 1. Anchor binding. anchor() requires TWO ML-DSA-65 signatures from the
///    same PQ key: the manifest signature (the shareable proof) and a claim
///    signature over
///      CLAIM_DOMAIN || chainid || address(this) || msg.sender
///                   || keccak256(manifest) || keccak256(pk)
///                   || price (uint256) || royaltyBps (uint16)
///    (abi.encodePacked; 32+32+20+20+32+32+32+2 = 202 bytes), so the
///    license terms are bound too, not just the account. A proof-sharer
///    holds only the manifest signature, so they cannot anchor under their
///    own account, and copying the creator's whole calldata fails because
///    the claim message is rebuilt with the caller's address. The first
///    anchor also binds the PQ fingerprint to that account
///    (fingerprintAccount): later anchors with the same fingerprint must
///    come from that account's current rotation successor, so a shared or
///    leaked claim cannot rebind the identity to a stranger's wallet.
///    App flow: connect wallet first, then the app signs the claim locally
///    with the in-memory PQ seed; an imported proof without the seed
///    cannot anchor on V3 (by design — only the key holder can).
///
/// 2. Passport anti-Sybil. Anchoring earns NO score (no free anchor farm).
///    Score comes only from paid licenses and is backed by a real,
///    non-recoverable cost: 5% of every paid license price is locked in
///    this contract forever (no withdrawal path exists for it; it is
///    accounted in the Licensed event). Points are proportional to that
///    locked fee (1 point per 0.0001 OKB locked), capped at 10 points per
///    license, halved for each prior score-earning license from the same
///    buyer to the same PQ fingerprint (10,5,2,1,0 — distinct buyers are
///    what count), and capped at 200 points per work. Farming 1000 points
///    therefore costs at least 0.1 OKB locked forever, 100+ distinct
///    buyer accounts and 5+ works, plus gas. Free licenses earn nothing.
///
/// 3. Pull payments. license() makes NO external call: the creator's
///    current account is credited price-minus-fee in pendingWithdrawals
///    and any buyer excess is credited back to the buyer there too. A
///    payee contract that rejects payment cannot brick a license or trap
///    the buyer's funds. withdraw(account) pays account's pending balance
///    to account's current rotation successor; anyone may trigger it, the
///    funds can only ever go to that successor.
///
/// 4. Rotation edges. proposeRotation/executeRotation reject an
///    already-rotated old account and an already-rotated new account, so
///    bindings can never be stranded on a rotated-away account and a
///    cycle can never form (every edge goes from a never-rotated account
///    to a never-rotated account; a rotated account can never be a target
///    again). executeRotation re-checks at execution time: if the new
///    account rotated away during the timelock, execution reverts instead
///    of redirecting to its successor (guardians approved a specific
///    account). A rotated-away account is locked out of anchor(),
///    setCoin() and setGuardians(). Pending withdrawals move with the
///    rotation. currentAccountOf walks the (acyclic) successor chain
///    without a hop cap, so long legitimate chains still resolve to the
///    terminal account instead of stranding score/payments mid-chain.
///
/// Carried from V2: 2-of-3 guardian rotation, 48h timelock, owner veto,
/// per-guardian 7-day proposal cooldown, setGuardians cancels a pending
/// rotation, guardian-asserted fingerprint successor link, license pays
/// the creator's current account, works tuple layout identical to V2,
/// setCoin https prefix + length onchain (app validates the full URL).
/// creatorCoin/guardians/licensedBy are internal to fit deployment gas;
/// read them from CoinSet/GuardiansSet/Licensed events.
contract QuantVaultV3 {
    address constant ML_DSA = 0x786C617965720000000000000000000000000100;
    uint64 constant TIMELOCK = 48 hours;
    uint64 constant PROPOSAL_COOLDOWN = 7 days;
    bytes32 constant CLAIM_DOMAIN = keccak256("QuantVaultV3 anchor claim");
    uint256 constant SCORE_FEE_DIVISOR = 20; // 5% of paid price locked forever
    uint256 constant WEI_PER_POINT = 1e14; // 0.0001 OKB locked per point
    uint256 constant MAX_POINTS_PER_LICENSE = 10;
    uint256 constant MAX_POINTS_PER_WORK = 200;

    error BadBps(); error BadManifest(); error BadSig(); error Exists();
    error NoWork(); error SelfLicense(); error AlreadyLicensed(); error Price();
    error Pay(); error BadUrl(); error BadGuardian();
    error NotGuardian(); error NoRotation(); error BadNewAccount();
    error Cooldown(); error AlreadyApproved(); error TooEarly();
    error NeedApprovals(); error RotatedAway(); error BadFingerprint();
    error Reentrant(); error NoPending();

    struct Work { address creator; uint16 royaltyBps; bytes32 fingerprint; uint256 price; }
    struct Rotation { address newAccount; uint64 eta; uint8 approvals;
        address proposer; address approver; bytes32 oldFingerprint; bytes32 newFingerprint; }

    mapping(bytes32 => Work) public works;
    mapping(address => uint256) public passportScore;
    mapping(address => uint256) public pendingWithdrawals;
    mapping(bytes32 => address) public fingerprintAccount; // fingerprint => first anchoring account
    mapping(address => string) internal creatorCoin;
    mapping(address => address[3]) internal guardians;
    mapping(bytes32 => mapping(address => bool)) internal licensedBy;
    mapping(bytes32 => uint256) internal workScoreEarned;
    mapping(address => mapping(bytes32 => uint256)) internal buyerScoreCount; // buyer => fingerprint => earning licenses
    mapping(address => Rotation) public pendingRotation; // keyed by old account
    mapping(address => mapping(address => uint64)) internal lastProposalAt;
    mapping(address => address) public successorAccount; // old => new after rotation
    mapping(address => mapping(bytes32 => bytes32)) public fingerprintSuccessorOf; // per old account, guardian-asserted
    uint256 private _lock;

    event Anchored(bytes32 indexed id, address creator, bytes32 manifestHash);
    event Licensed(bytes32 indexed id, address buyer, uint256 paid, uint256 royalty, uint256 feeLocked, uint256 points);
    event Withdrawn(address indexed account, address payee, uint256 amount);
    event CoinSet(address indexed creator, string url);
    event GuardiansSet(address indexed creator, address[3] guardians);
    event RotationProposed(address indexed oldAccount, address newAccount, bytes32 newFingerprint, uint64 eta);
    event RotationCancelled(address indexed oldAccount);
    event RotationExecuted(address indexed oldAccount, address newAccount, bytes32 newFingerprint);

    modifier nonReentrant() { if (_lock != 0) revert Reentrant(); _lock = 1; _; _lock = 0; }

    function verifyPQ(bytes calldata pk, bytes calldata sig, bytes memory msg_) internal view returns (bool) {
        if (pk.length != 1952 || sig.length != 3309 || msg_.length == 0) return false;
        (bool ok, bytes memory out) = ML_DSA.staticcall(abi.encodePacked(pk, sig, msg_));
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }

    /// Terminal account of a rotation chain. Acyclic by construction (see
    /// header), so the walk always terminates; no hop cap, so a chain of
    /// any length resolves to the true terminal account.
    function currentAccountOf(address account) public view returns (address cur) {
        cur = account;
        while (true) {
            address nxt = successorAccount[cur];
            if (nxt == address(0)) return cur;
            cur = nxt;
        }
    }

    function anchor(uint256 price, uint16 royaltyBps,
        bytes calldata pk, bytes calldata sig, bytes calldata manifest,
        bytes calldata claimSig) external returns (bytes32 id) {
        if (successorAccount[msg.sender] != address(0)) revert RotatedAway();
        if (royaltyBps > 10000) revert BadBps();
        if (manifest.length == 0 || manifest.length > 4096) revert BadManifest();
        bytes32 manifestHash = keccak256(manifest);
        bytes32 fingerprint = keccak256(pk);
        id = keccak256(abi.encodePacked(manifestHash, fingerprint));
        if (works[id].creator != address(0)) revert Exists();
        address bound = fingerprintAccount[fingerprint];
        if (bound != address(0) && currentAccountOf(bound) != msg.sender) revert BadFingerprint();
        if (!verifyPQ(pk, sig, manifest)) revert BadSig();
        bytes memory claim = abi.encodePacked(CLAIM_DOMAIN, block.chainid,
            address(this), msg.sender, manifestHash, fingerprint, price, royaltyBps);
        if (!verifyPQ(pk, claimSig, claim)) revert BadSig();
        works[id] = Work(msg.sender, royaltyBps, fingerprint, price);
        if (bound == address(0)) fingerprintAccount[fingerprint] = msg.sender;
        emit Anchored(id, msg.sender, manifestHash);
    }

    /// Buyer pays at least price. No external call is made: the creator's
    /// current account is credited price - 5% fee in pendingWithdrawals
    /// (the fee stays locked in this contract forever, backing the
    /// passport points), and any excess is credited back to the buyer.
    /// A rejecting payee or buyer contract therefore cannot brick this.
    function license(bytes32 id) external payable {
        Work storage w = works[id];
        if (w.creator == address(0)) revert NoWork();
        // Self-license check across the whole rotation chain: the creator,
        // every intermediate successor and the terminal payee are all the
        // same identity for score purposes.
        address payee = w.creator;
        while (true) {
            if (msg.sender == payee) revert SelfLicense();
            address nxt = successorAccount[payee];
            if (nxt == address(0)) break;
            payee = nxt;
        }
        if (licensedBy[id][msg.sender]) revert AlreadyLicensed();
        if (msg.value < w.price) revert Price();
        licensedBy[id][msg.sender] = true;
        uint256 royalty = (w.price / 10000) * w.royaltyBps + ((w.price % 10000) * w.royaltyBps) / 10000;
        uint256 fee = w.price / SCORE_FEE_DIVISOR;
        uint256 points = 0;
        if (w.price > 0) {
            pendingWithdrawals[payee] += w.price - fee;
            points = fee / WEI_PER_POINT;
            if (points > MAX_POINTS_PER_LICENSE) points = MAX_POINTS_PER_LICENSE;
            uint256 prior = buyerScoreCount[msg.sender][w.fingerprint];
            points = prior >= 4 ? 0 : points >> prior;
            uint256 earned = workScoreEarned[id];
            if (points > 0 && earned < MAX_POINTS_PER_WORK) {
                if (points > MAX_POINTS_PER_WORK - earned) points = MAX_POINTS_PER_WORK - earned;
                workScoreEarned[id] = earned + points;
                buyerScoreCount[msg.sender][w.fingerprint] = prior + 1;
                passportScore[payee] += points;
            } else {
                points = 0;
            }
        }
        if (msg.value > w.price) pendingWithdrawals[msg.sender] += msg.value - w.price;
        emit Licensed(id, msg.sender, w.price, royalty, fee, points);
    }

    /// Pay out account's pending balance to its current rotation
    /// successor. Anyone may trigger it; funds only ever go to that
    /// successor. Reverts (pending intact) if the successor rejects
    /// payment, so the balance waits instead of being lost or bricking
    /// licenses.
    function withdraw(address account) external nonReentrant {
        uint256 amount = pendingWithdrawals[account];
        if (amount == 0) revert NoPending();
        address payee = currentAccountOf(account);
        pendingWithdrawals[account] = 0;
        (bool ok,) = payee.call{value: amount}("");
        if (!ok) revert Pay();
        emit Withdrawn(account, payee, amount);
    }

    function setCoin(string calldata url) external {
        if (successorAccount[msg.sender] != address(0)) revert RotatedAway();
        bytes calldata u = bytes(url);
        if (u.length > 512) revert BadUrl();
        if (u.length != 0) {
            if (u.length <= 8 || bytes8(u[0:8]) != bytes8("https://")) revert BadUrl();
        }
        creatorCoin[msg.sender] = url;
        emit CoinSet(msg.sender, url);
    }

    function setGuardians(address[3] calldata g) external {
        if (successorAccount[msg.sender] != address(0)) revert RotatedAway();
        if (g[0] == address(0) || g[1] == address(0) || g[2] == address(0)) revert BadGuardian();
        if (g[0] == g[1] || g[0] == g[2] || g[1] == g[2]) revert BadGuardian();
        if (g[0] == msg.sender || g[1] == msg.sender || g[2] == msg.sender) revert BadGuardian();
        guardians[msg.sender] = g;
        // A live owner changing guardians vetoes any pending rotation: the
        // approvals came from the old guardian set.
        if (pendingRotation[msg.sender].newAccount != address(0)) {
            _clearRotation(msg.sender);
            emit RotationCancelled(msg.sender);
        }
        emit GuardiansSet(msg.sender, g);
    }

    // ---- Guardian recovery rotation: 2-of-3, 48h timelock, owner veto ----

    function _isGuardian(address account, address who) internal view returns (bool) {
        address[3] storage g = guardians[account];
        return who != address(0) && (who == g[0] || who == g[1] || who == g[2]);
    }

    function _clearRotation(address oldAccount) internal {
        delete pendingRotation[oldAccount];
    }

    /// Guardian proposes moving oldAccount's bindings to newAccount.
    /// Proposer is approval 1. A new proposal replaces any pending one
    /// (approvals and eta reset); each guardian may propose once per 7 days
    /// per old account, so griefing cannot keep the timelock resetting cheaply.
    /// oldFingerprint/newFingerprint: both zero (no PQ link) or both set.
    /// Neither account may already be rotated away: an already-rotated
    /// target would strand the bindings, and allowing one is also the
    /// only way a cycle could form.
    function proposeRotation(address oldAccount, address newAccount,
        bytes32 oldFingerprint, bytes32 newFingerprint) external {
        if (!_isGuardian(oldAccount, msg.sender)) revert NotGuardian();
        if (successorAccount[oldAccount] != address(0)) revert RotatedAway();
        if (newAccount == address(0) || newAccount == oldAccount || _isGuardian(oldAccount, newAccount)
            || successorAccount[newAccount] != address(0)) revert BadNewAccount();
        if ((oldFingerprint == bytes32(0)) != (newFingerprint == bytes32(0))) revert BadFingerprint();
        if (oldFingerprint != bytes32(0)) {
            bytes32 existing = fingerprintSuccessorOf[oldAccount][oldFingerprint];
            if (existing != bytes32(0) && existing != newFingerprint) revert BadFingerprint();
        }
        if (block.timestamp < uint256(lastProposalAt[oldAccount][msg.sender]) + PROPOSAL_COOLDOWN) revert Cooldown();
        lastProposalAt[oldAccount][msg.sender] = uint64(block.timestamp);
        _clearRotation(oldAccount);
        uint64 eta; unchecked { eta = uint64(block.timestamp) + TIMELOCK; }
        pendingRotation[oldAccount] = Rotation(newAccount, eta, 1, msg.sender, address(0),
            oldFingerprint, newFingerprint);
        emit RotationProposed(oldAccount, newAccount, newFingerprint, eta);
    }

    function approveRotation(address oldAccount) external {
        Rotation storage r = pendingRotation[oldAccount];
        if (r.newAccount == address(0)) revert NoRotation();
        if (!_isGuardian(oldAccount, msg.sender)) revert NotGuardian();
        if (r.approvals >= 3 || msg.sender == r.proposer || msg.sender == r.approver) revert AlreadyApproved();
        unchecked { r.approvals += 1; }
        if (r.approver == address(0)) r.approver = msg.sender;
    }

    /// Owner veto: the old account itself can cancel any time before execution.
    function cancelRotation() external {
        if (pendingRotation[msg.sender].newAccount == address(0)) revert NoRotation();
        _clearRotation(msg.sender);
        emit RotationCancelled(msg.sender);
    }

    /// Anyone may execute after eta with 2 distinct guardian approvals.
    /// Moves score/pending/coin/guardians to newAccount (existing
    /// bindings on a non-fresh newAccount are kept, not overwritten),
    /// zeroes the old, locks the old account out of
    /// anchor/setCoin/setGuardians, and records the guardian-asserted
    /// fingerprint successor link if provided. Re-checks rotation state
    /// at execution: if either account has rotated away since the
    /// proposal, execution reverts rather than stranding bindings or
    /// redirecting them to an unapproved successor.
    function executeRotation(address oldAccount) external {
        Rotation memory r = pendingRotation[oldAccount];
        if (r.newAccount == address(0)) revert NoRotation();
        if (r.approvals < 2) revert NeedApprovals();
        if (block.timestamp < r.eta) revert TooEarly();
        if (successorAccount[oldAccount] != address(0)) revert RotatedAway();
        if (r.newAccount == oldAccount || _isGuardian(oldAccount, r.newAccount)
            || successorAccount[r.newAccount] != address(0)) revert BadNewAccount();
        if (r.oldFingerprint != bytes32(0)) {
            bytes32 existing = fingerprintSuccessorOf[oldAccount][r.oldFingerprint];
            if (existing != bytes32(0) && existing != r.newFingerprint) revert BadFingerprint();
            fingerprintSuccessorOf[oldAccount][r.oldFingerprint] = r.newFingerprint;
        }
        address newAccount = r.newAccount;
        _clearRotation(oldAccount);
        passportScore[newAccount] += passportScore[oldAccount];
        passportScore[oldAccount] = 0;
        pendingWithdrawals[newAccount] += pendingWithdrawals[oldAccount];
        pendingWithdrawals[oldAccount] = 0;
        if (bytes(creatorCoin[newAccount]).length == 0) creatorCoin[newAccount] = creatorCoin[oldAccount];
        creatorCoin[oldAccount] = "";
        if (guardians[newAccount][0] == address(0)) guardians[newAccount] = guardians[oldAccount];
        delete guardians[oldAccount];
        successorAccount[oldAccount] = newAccount;
        emit RotationExecuted(oldAccount, newAccount, r.newFingerprint);
    }
    // Passport is score-only, soulbound: no transfer function exists.
}
