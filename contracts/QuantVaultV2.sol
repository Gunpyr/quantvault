// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// QuantVault V2 — PQ provenance anchor, license registry, soulbound passport,
/// 2-of-3 guardian recovery rotation (48h timelock, owner veto).
/// X Layer mainnet (196) ML-DSA-65 precompile.
/// V1 state does not migrate: v1 anchors/licenses/scores stay readable on v1.
/// Rotation moves account-level bindings (score, coin, guardians) to a new
/// account and records a guardian-asserted PQ fingerprint successor link.
/// It cannot recover a lost PQ seed. Anchored works keep their original
/// creator; license() pays the creator's current account after rotation.
/// creatorCoin/guardians/licensedBy are internal to fit deployment gas;
/// read them from CoinSet/GuardiansSet/Licensed events. Approvals are
/// read from pendingRotation (proposer/approver/count), no approval event.
/// setCoin enforces
/// https prefix + length onchain; the app validates the full URL.
contract QuantVaultV2 {
    address constant ML_DSA = 0x786C617965720000000000000000000000000100;
    uint64 constant TIMELOCK = 48 hours;
    uint64 constant PROPOSAL_COOLDOWN = 7 days;

    error BadBps(); error BadManifest(); error BadSig(); error Exists();
    error NoWork(); error SelfLicense(); error AlreadyLicensed(); error Price();
    error Pay(); error Refund(); error BadUrl(); error BadGuardian();
    error NotGuardian(); error NoRotation(); error BadNewAccount();
    error Cooldown(); error AlreadyApproved(); error TooEarly();
    error NeedApprovals(); error RotatedAway(); error BadFingerprint();
    error Reentrant();

    struct Work { address creator; uint16 royaltyBps; bytes32 fingerprint; uint256 price; }
    struct Rotation { address newAccount; uint64 eta; uint8 approvals;
        address proposer; address approver; bytes32 oldFingerprint; bytes32 newFingerprint; }

    mapping(bytes32 => Work) public works;
    mapping(address => uint256) public passportScore;
    mapping(address => string) internal creatorCoin;
    mapping(address => address[3]) internal guardians;
    mapping(bytes32 => mapping(address => bool)) internal licensedBy;
    mapping(bytes32 => bool) internal fingerprintAnchored;
    mapping(address => Rotation) public pendingRotation; // keyed by old account
    mapping(address => mapping(address => uint64)) internal lastProposalAt;
    mapping(address => address) public successorAccount; // old => new after rotation
    mapping(address => mapping(bytes32 => bytes32)) public fingerprintSuccessorOf; // per old account, guardian-asserted
    uint256 private _lock;

    event Anchored(bytes32 indexed id, address creator, bytes32 manifestHash);
    event Licensed(bytes32 indexed id, address buyer, uint256 paid, uint256 royalty);
    event CoinSet(address indexed creator, string url);
    event GuardiansSet(address indexed creator, address[3] guardians);
    event RotationProposed(address indexed oldAccount, address newAccount, bytes32 newFingerprint, uint64 eta);
    event RotationCancelled(address indexed oldAccount);
    event RotationExecuted(address indexed oldAccount, address newAccount, bytes32 newFingerprint);

    modifier nonReentrant() { if (_lock != 0) revert Reentrant(); _lock = 1; _; _lock = 0; }

    function verifyPQ(bytes calldata pk, bytes calldata sig, bytes calldata msg_) internal view returns (bool) {
        if (pk.length != 1952 || sig.length != 3309 || msg_.length == 0) return false;
        (bool ok, bytes memory out) = ML_DSA.staticcall(abi.encodePacked(pk, sig, msg_));
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }

    /// Follow rotation successors (bounded: a cycle can never brick license()).
    function currentAccountOf(address account) internal view returns (address) {
        address cur = account;
        for (uint256 i = 0; i < 16;) { unchecked { i++; }
            address nxt = successorAccount[cur];
            if (nxt == address(0)) return cur;
            cur = nxt;
        }
        return cur;
    }

    function anchor(uint256 price, uint16 royaltyBps,
        bytes calldata pk, bytes calldata sig, bytes calldata manifest) external returns (bytes32 id) {
        if (royaltyBps > 10000) revert BadBps();
        if (manifest.length == 0 || manifest.length > 4096) revert BadManifest();
        if (!verifyPQ(pk, sig, manifest)) revert BadSig();
        bytes32 manifestHash = keccak256(manifest);
        bytes32 fingerprint = keccak256(pk);
        id = keccak256(abi.encodePacked(manifestHash, fingerprint));
        if (works[id].creator != address(0)) revert Exists();
        works[id] = Work(msg.sender, royaltyBps, fingerprint, price);
        if (!fingerprintAnchored[fingerprint]) {
            fingerprintAnchored[fingerprint] = true;
            unchecked { passportScore[currentAccountOf(msg.sender)] += 25; }
        }
        emit Anchored(id, msg.sender, manifestHash);
    }

    /// Buyer pays exactly price to the creator's current account (rotation
    /// successor if rotated); excess refunded; nothing trapped.
    function license(bytes32 id) external payable nonReentrant {
        Work storage w = works[id];
        if (w.creator == address(0)) revert NoWork();
        address payee = currentAccountOf(w.creator);
        if (msg.sender == w.creator || msg.sender == payee) revert SelfLicense();
        if (licensedBy[id][msg.sender]) revert AlreadyLicensed();
        if (msg.value < w.price) revert Price();
        uint256 royalty = (w.price / 10000) * w.royaltyBps + ((w.price % 10000) * w.royaltyBps) / 10000;
        licensedBy[id][msg.sender] = true;
        if (w.price > 0) {
            unchecked { passportScore[payee] += 10; }
            (bool a,) = payee.call{value: w.price}("");
            if (!a) revert Pay();
        }
        if (msg.value > w.price) {
            (bool b,) = msg.sender.call{value: msg.value - w.price}("");
            if (!b) revert Refund();
        }
        emit Licensed(id, msg.sender, w.price, royalty);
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
    function proposeRotation(address oldAccount, address newAccount,
        bytes32 oldFingerprint, bytes32 newFingerprint) external {
        if (!_isGuardian(oldAccount, msg.sender)) revert NotGuardian();
        if (newAccount == address(0) || newAccount == oldAccount || _isGuardian(oldAccount, newAccount))
            revert BadNewAccount();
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
    /// Moves score/coin/guardians to newAccount (existing bindings on a
    /// non-fresh newAccount are kept, not overwritten), zeroes the old,
    /// locks the old account out of setCoin/setGuardians, and records the
    /// guardian-asserted fingerprint successor link if provided.
    function executeRotation(address oldAccount) external {
        Rotation memory r = pendingRotation[oldAccount];
        if (r.newAccount == address(0)) revert NoRotation();
        if (r.approvals < 2) revert NeedApprovals();
        if (block.timestamp < r.eta) revert TooEarly();
        if (r.newAccount == oldAccount || _isGuardian(oldAccount, r.newAccount)) revert BadNewAccount();
        if (r.oldFingerprint != bytes32(0)) {
            bytes32 existing = fingerprintSuccessorOf[oldAccount][r.oldFingerprint];
            if (existing != bytes32(0) && existing != r.newFingerprint) revert BadFingerprint();
            fingerprintSuccessorOf[oldAccount][r.oldFingerprint] = r.newFingerprint;
        }
        address newAccount = r.newAccount;
        _clearRotation(oldAccount);
        passportScore[newAccount] += passportScore[oldAccount];
        passportScore[oldAccount] = 0;
        if (bytes(creatorCoin[newAccount]).length == 0) creatorCoin[newAccount] = creatorCoin[oldAccount];
        creatorCoin[oldAccount] = "";
        if (guardians[newAccount][0] == address(0)) guardians[newAccount] = guardians[oldAccount];
        delete guardians[oldAccount];
        successorAccount[oldAccount] = newAccount;
        emit RotationExecuted(oldAccount, newAccount, r.newFingerprint);
    }
    // Passport is score-only, soulbound: no transfer function exists.
}
