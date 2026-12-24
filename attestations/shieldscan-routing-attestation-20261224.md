# ShieldScan Routing Attestation Bundle (2026-12-24)

- **Schema:** `shieldscan-routing-attestation/v1`
- **Attestation Digest (SHA-256):** `c7703829ebfe0e0ebc7c9db231f5d8fd7aaaf5e385c5f6fc91b6f08c8b8acc57`
- **Verdict:** `PASS`
- **Source-IP Divergence:** Clearnet `116.206.122.xxx` vs Nym Exit `45.91.92.83` (`diverged: True`)
- **Bypass Probes:** `5/5 BLOCKED`
- **Direct OS TCP Socket Leaks:** `0`
- **Mainnet Scan Wallet:** `0x000000000000000000000000000000000000dead` (`BSC block 141152531`, `opBNB block 219878090`, `risk 0/100`, `9/9` BEP-20 allowances)
- **BSC Testnet Revoke Tx:** pending broadcast (`npm run revoke:testnet`)

## Source File SHA-256 Hashes

- `src/bypass-guard.ts`: `e7a8d58079739447733219b59acdf98dd3a72652b8a9af171731794771239d57`
- `src/config.ts`: `ba592b0f66f9b98f8263299e9503950da83faccdfeb56b33464654e09b3aaaca`
- `src/transport.ts`: `970d04351f6411ab2788f37f97813c8c88093925f133d48ff4c5dfb71d2d5ca0`
- `src/scanner.ts`: `0c4df76d1c7c8939768f0232ce2f92ef2ac08cfba508648171f053a461e5bfcb`
- `src/report.ts`: `2cfa261a4f6f0b165235151c20e4bb3ea57af5882cf59379a984c5392d4dc11d`
- `src/revoke-testnet.ts`: `638ea72c3ddbb8ac984846652e7ffefa2a050cb53677b3cc94cca9d5d709ccdb`

## Verify Offline in <30 Seconds

```bash
npm run verify:attestation
```

This command recomputes every source file SHA-256 and the canonical JSON digest of the attestation payload without making any network requests.
