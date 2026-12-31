# QuantVault PQ Verify — 2026-12-30 14:12 WAT
Read-only eth_call/eth_estimateGas, no spending. Vectors generated @noble/post-quantum, local verify true. ML pk1952 sig3309 input pk||sig||msg; SLH pk32 sig7856 input pk||msg32||sig.

## Result: PQ LIVE mainnet AND testnet
| Chain | RPC | chainId | block | ML valid | ML tampered | ML empty | SLH valid | SLH empty |
|---|---|---|---|---|---|---|---|---|
| Mainnet 196 | rpc.xlayer.tech | 0xc4=196 | 79,867,292 | 1 | 0 | 0 (32B) | 1 | 0 (32B) |
| Mainnet 196 | xlayerrpc.okx.com | 196 | 79,867,288+ | 1 | 0 | 0 | 1 | 0 |
| Testnet 1952 | testrpc.xlayer.tech/terigon | 0x7a0=1952 | 50,177,528 | 1 | 0 | 0 | 1 | 0 |

Precompiles: ML-DSA-65 0x786c617965720000000000000000000000000100, SLH-DSA-SHA2-128s 0x786c617965720000000000000000000000000101. Output always 32B 1/0, never empty = precompile present both chains. Tampered correctly 0.

Gas estimate (direct call incl intrinsic+calldata): ML valid 234,867; SLH valid 340,681; ML empty 30,350; SLH empty 51,392. Identical mainnet/testnet. Note higher than research estimate (calldata-heavy); at ~0.02gwei ≈0.0000047 OKB ML, negligible.

## Competition rules: MAINNET REQUIRED, testnet NOT acceptable alone
Source https://web3.okx.com/xlayer/build-x-series?channelid=ACE_web3_534583 crawled 2026-12-30 13:12 UTC.
- "Projects must be built on X Layer mainnet, with a working build and reproducible verification steps."
- Description must include "...how your project applies post-quantum capabilities, along with transaction links or contract addresses."
- FAQ: "Yes. Your project must be built on X Layer mainnet's post-quantum capabilities and include a working build, along with verification materials such as transaction links or contract addresses."
- Terms §4: "Entries must be built on X Layer mainnet's post-quantum capabilities..."
- Judging PQ: "degree of integration with X Layer mainnet's post-quantum capabilities, including use of its post-quantum SDK..."
No testnet allowance stated. Testnet for dev only; submission needs mainnet contracts/tx links.
Deadline Jan 6 2027 23:59 UTC.

## Verdict
Build on mainnet 196 directly (PQ verified live), testnet 1952 for rehearsal. Docs testnet-only wording is stale vs live chain.
