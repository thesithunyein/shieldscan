# ShieldScan Routing Attestation Bundle (2026-12-24)

- **Schema:** `shieldscan-routing-attestation/v1`
- **Attestation Digest (SHA-256):** `22f7e2c5ab3a2e078991e6ce8628edbc6c2f860c997722c3f7c13c337ce80d8f`
- **Verdict:** `PASS`
- **Source-IP Divergence:** Clearnet `116.206.122.xxx` vs Nym Exit `45.91.92.83` (`diverged: True`)
- **Bypass Probes:** `5/5 BLOCKED`
- **Direct OS TCP Socket Leaks:** `0`
- **Mainnet Scan Wallet:** `0x000000000000000000000000000000000000dead` (`BSC block 141152531`, `opBNB block 219878090`, `risk 0/100`, `9/9` BEP-20 allowances)
- **BSC Testnet Revoke Tx:** [`0x9fae8030f7c8408c6ba14896f4bbe11792e29f6fab6b3dd97e0336ce592bcee6`](https://testnet.bscscan.com/tx/0x9fae8030f7c8408c6ba14896f4bbe11792e29f6fab6b3dd97e0336ce592bcee6) (`nym-mixnet`, `directSocketLeaks: 0`)

## Source File SHA-256 Hashes

- `src/bypass-guard.ts`: `e7a8d58079739447733219b59acdf98dd3a72652b8a9af171731794771239d57`
- `src/config.ts`: `ba592b0f66f9b98f8263299e9503950da83faccdfeb56b33464654e09b3aaaca`
- `src/transport.ts`: `970d04351f6411ab2788f37f97813c8c88093925f133d48ff4c5dfb71d2d5ca0`
- `src/scanner.ts`: `86020cbdb9b6dde99d438af7c7517d8c40015b73e89d74c00b80cb193d99675a`
- `src/report.ts`: `2cfa261a4f6f0b165235151c20e4bb3ea57af5882cf59379a984c5392d4dc11d`
- `src/revoke-testnet.ts`: `638ea72c3ddbb8ac984846652e7ffefa2a050cb53677b3cc94cca9d5d709ccdb`

## Verify Offline in <30 Seconds

```bash
npm run verify:attestation
```

This command recomputes every source file SHA-256 and the canonical JSON digest of the attestation payload without making any network requests.

## Guard Boundary & Multicall3 Proof

- **DNS (DoH/UDP):** N/A (out of scope; no custom DNS resolver used).
- **WebSocket:** N/A (out of scope; no app-level WS client used).
- **HTTPS RPC & Price API:** Routed strictly through `@nymproject/mix-fetch@3.1.2` (`forceTls: true`, `coverTraffic: true`, fail-closed).
- **Browser Dashboard:** Enforced by CSP `connect-src 'none'` (`0` outbound runtime requests).
- **BNB Multicall3 Batching:** `src/scanner.ts` batches all 9 BEP-20 `allowance()` reads into **1** `aggregate3` call instead of 9 separate RPC round-trips over Nym.
