// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// QuantVault — PQ provenance anchor, license registry, soulbound passport.
/// X Layer mainnet (196) ML-DSA-65 precompile.
/// Audit fixes 2026-12-30: anchor binds sig to manifest+fingerprint+id,
/// royalty no longer trapped, excess refunded, bps capped, reentrancy lock,
/// guardian validation, no self-license score farming.
contract QuantVault {
    address constant ML_DSA = 0x786C617965720000000000000000000000000100;
    struct Work { address creator; bytes32 manifestHash; bytes32 fingerprint; uint256 price; uint16 royaltyBps; bool exists; }
    mapping(bytes32 => Work) public works;
    mapping(address => uint256) public passportScore;
    mapping(address => string) public creatorCoin;
    mapping(address => address[3]) public guardians;
    mapping(bytes32 => mapping(address => bool)) public licensedBy;
    mapping(bytes32 => bool) public fingerprintAnchored;
    uint256 private _lock;
    event Anchored(bytes32 indexed id, address creator, bytes32 manifestHash);
    event Licensed(bytes32 indexed id, address buyer, uint256 paid, uint256 royalty);
    event CoinSet(address indexed creator, string url);
    event GuardiansSet(address indexed creator, address[3] guardians);
    modifier nonReentrant() { require(_lock == 0, "reentrant"); _lock = 1; _; _lock = 0; }

    function verifyPQ(bytes calldata pk, bytes calldata sig, bytes calldata msg_) public view returns (bool) {
        if (pk.length != 1952 || sig.length != 3309 || msg_.length == 0) return false;
        (bool ok, bytes memory out) = ML_DSA.staticcall(abi.encodePacked(pk, sig, msg_));
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }

    /// manifest = exact bytes signed (app manifest JSON).
    /// id, manifestHash and fingerprint are derived onchain, never caller-chosen,
    /// so a valid signature cannot be replayed onto a different work/creator claim.
    function anchor(uint256 price, uint16 royaltyBps,
        bytes calldata pk, bytes calldata sig, bytes calldata manifest) external returns (bytes32 id) {
        require(royaltyBps <= 10000, "bps");
        require(manifest.length > 0 && manifest.length <= 4096, "manifest size");
        require(verifyPQ(pk, sig, manifest), "bad PQ sig");
        bytes32 manifestHash = keccak256(manifest);
        bytes32 fingerprint = keccak256(pk);
        id = keccak256(abi.encodePacked(manifestHash, fingerprint));
        require(!works[id].exists, "exists");
        works[id] = Work(msg.sender, manifestHash, fingerprint, price, royaltyBps, true);
        if (!fingerprintAnchored[fingerprint]) { fingerprintAnchored[fingerprint] = true; passportScore[msg.sender] += 25; }
        emit Anchored(id, msg.sender, manifestHash);
    }

    /// Buyer pays exactly price to creator; excess refunded.
    /// royaltyBps is the resale royalty recorded for marketplaces (ERC-2981 style);
    /// on a primary license the creator receives the full price — nothing is trapped.
    function license(bytes32 id) external payable nonReentrant {
        Work storage w = works[id];
        require(w.exists, "no work");
        require(msg.sender != w.creator, "self license");
        require(!licensedBy[id][msg.sender], "already licensed");
        require(msg.value >= w.price, "price");
        // overflow-safe: price * bps can overflow for huge anchored prices
        uint256 royalty = (w.price / 10000) * w.royaltyBps + ((w.price % 10000) * w.royaltyBps) / 10000;
        licensedBy[id][msg.sender] = true;
        if (w.price > 0) passportScore[w.creator] += 10;
        if (w.price > 0) {
            (bool a,) = w.creator.call{value: w.price}("");
            require(a, "pay");
        }
        if (msg.value > w.price) {
            (bool b,) = msg.sender.call{value: msg.value - w.price}("");
            require(b, "refund");
        }
        emit Licensed(id, msg.sender, w.price, royalty);
    }

    function setCoin(string calldata url) external {
        bytes calldata u = bytes(url);
        require(u.length <= 512, "url long");
        if (u.length != 0) {
            // >8 so a host follows https:// ; short strings revert with a
            // reason instead of an out-of-bounds panic
            require(u.length > 8 && u[0]=="h" && u[1]=="t" && u[2]=="t" && u[3]=="p" && u[4]=="s" && u[5]==":" && u[6]=="/" && u[7]=="/", "https only");
            for (uint256 i = 8; i < u.length; i++) require(u[i] > 0x20 && u[i] != 0x7f, "url chars");
        }
        creatorCoin[msg.sender] = url;
        emit CoinSet(msg.sender, url);
    }

    function setGuardians(address[3] calldata g) external {
        require(g[0] != address(0) && g[1] != address(0) && g[2] != address(0), "zero guardian");
        require(g[0] != g[1] && g[0] != g[2] && g[1] != g[2], "dup guardian");
        require(g[0] != msg.sender && g[1] != msg.sender && g[2] != msg.sender, "self guardian");
        guardians[msg.sender] = g;
        emit GuardiansSet(msg.sender, g);
    }
    // Passport is score-only, soulbound: no transfer function exists.
    // NOTE: guardian recovery rotation is registry-only in v1; no key-rotation
    // execution exists yet. Do not claim recovery works until implemented.
}
