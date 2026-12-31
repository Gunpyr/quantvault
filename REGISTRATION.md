# QuantVault registration draft (audited 2026-12-31, read-only form check)

Form: https://forms.gle/gqpuhsQB2zLU67A39 (sign-in gated; fields below audited
against the known required fields and local assets, not submitted)

- Project: QuantVault
- Logo: assets/logo-256.png (256x256 PNG, verified)
- Telegram: @Gunpyr
- Project X: https://x.com/1Quantvault
- Team size: 1
- Background: Self-taught developer building on Solana and EVM: Node.js, Python, React, Rust/Anchor, ethers. Built a Solana off-ramp, Deriv trading bot, EVM mint tooling across 35 chains, and QuantVault, post-quantum ML-DSA-65 provenance live on X Layer mainnet.
- Pitch: Own your work in the quantum era. QuantVault gives creators a post-quantum ML-DSA-65 identity in the browser: sign media or models into a portable proof, verify provenance locally or against X Layer mainnet's PQ precompile to fight deepfakes and impersonation. The QuantVault contract is deployed on X Layer mainnet for anchoring works and licensing with recorded royalties; reputation passport, creator coin and guardian registry are in the contract, and the app is wired to it: anchor, license, coin and guardians send real transactions through the user's wallet, each simulated and previewed first. Encrypted seed backup and trusted anchor timestamps included. Guardian recovery rotation is live on the v2 contract: 2-of-3 guardians, 48-hour timelock, owner veto, license payments follow the rotated account.
- GitHub: https://github.com/Gunpyr/quantvault
- Website: https://gunpyr.github.io/quantvault/
- Demo: https://github.com/Gunpyr/quantvault/blob/main/demo/quantvault-demo.mp4 (54.9s, 1280x720)
- Contract v2: 0x0D1eE60cD7d639604575207dB46A2464c2DdF430
- Deploy tx v2: https://www.oklink.com/xlayer/tx/0xc180aba33d7c6d60c685a8a26f33bd68e438fd053839023073b507b8a0254049
- Contract v1: 0xDD37485655735aC8A87d1f6a9e114F58FF662083
- Deploy tx v1: https://www.oklink.com/xlayer/tx/0xadebb1440e93460a1cedc268e948112e32ed8a27c312266f6f0e008ea20e2dd3

Audit notes: pitch matches shipped v2 (guardian recovery rotation live,
2-of-3 + 48h timelock + owner veto; v1 state readable, not migrated);
background is
dev-only, no BD, no em dash; Telegram is @Gunpyr per Festus, not @weeb4.
