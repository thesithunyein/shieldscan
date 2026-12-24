# ShieldScan

Private BNB Chain and opBNB wallet approval risk scanner routed strictly through the **Nym mixnet** (`@nymproject/mix-fetch@3.1.2`), with dual-layer fail-closed bypass prevention and an auto-generated routing proof report.

- **Live Dashboard:** https://shieldscanapp.vercel.app/
- **GitHub Repository:** https://github.com/thesithunyein/shieldscan
- **Hackathon Track:** BNB Privacy Hackathon, Nym ("Network Privacy for Wallets, Apps and Agents")
- **Routing Report:** [`reports/routing-report.md`](./reports/routing-report.md) | [`reports/routing-report.json`](./reports/routing-report.json)

## Why ShieldScan

Standard wallet scanners leak your IP address, browsing timing, and wallet graph to RPC providers and price APIs. ShieldScan forces every outbound application request through the Nym mixnet (`forceTls: true`, `coverTraffic: true`), verifies zero direct OS TCP socket leaks, and produces actionable BEP-20 risk output plus unsigned `approve(spender, 0)` revoke transactions.

## Verified Live Proof (Dec 24, 2026, Node.js v23.11.1)

- **Overall Verdict:** **PASS**
- **Unit Tests (`npm test`):** **5 / 5 PASS**
- **Bypass Probes (`npm run verify:bypass`):** **5 / 5 BLOCKED** (`NON_HTTPS_BLOCKED`, `IP_LITERAL_BLOCKED` x2, `HOST_NOT_ALLOWLISTED`, `CLEARNET_FETCH_BLOCKED`)
- **Direct OS TCP Socket Leaks (`net.client.socket`):** **0**
- **Source-IP Echo (`api.ipify.org?format=json`):** Clearnet `116.206.122.xxx` vs Nym Exit **`45.91.92.83`** (diverged: **YES**)

### Live Latency Benchmarks (N = 5 runs per flow)

| Flow | Clearnet P50 (ms) | Clearnet P95 (ms) | Mixnet P50 (ms) | Mixnet P95 (ms) | Overhead |
| :--- | :--- | :--- | :--- | :--- | :--- |
| BSC Block & Gas RPC | 140 | 688 | 707 | 6670 | 5.05x |
| BEP-20 Allowance Read | 142 | 167 | 692 | 1550 | 4.87x |
| opBNB Block Height | 161 | 932 | 593 | 8104 | 3.68x |
| Off-Chain BNB/USD Quote | 73 | 476 | 862 | 8943 | 11.81x |

### Clearnet Exceptions (Full Disclosure)

1. **Nym API (`smolmix` gateway bootstrap):** Initial topology and entry-gateway selection performed once by `@nymproject/mix-tunnel` before `DualLayerBypassGuard` is armed. Carries zero wallet addresses or BNB RPC payloads.
2. **Static HTML Dashboard (`web/index.html`):** Served with strict `Content-Security-Policy: default-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; img-src 'self' data:`. Fonts and logo are self-hosted; zero external runtime requests.
3. **Optional `--allow-direct-baseline` flag:** Manually enabled only during routing-report benchmarking to measure direct clearnet latency and redacted source IP.

### Verified Mainnet Scan Over Nym (`0x0000...dead`)

- **BSC Mainnet Block `141152531`:** `18,150,200.9864 BNB`, gas `0.05 gwei`
- **opBNB Mainnet Block `219878090`:** `0.0731 BNB`
- **DeFiLlama BNB/USD (via Nym):** `$453.10`
- **BEP-20 Allowances:** `9 / 9` checked (`USDT`, `USDC`, `WBNB` across PancakeSwap V2 Router, PancakeSwap Smart Router, Venus Core Comptroller)
- **Direct TCP Socket Leaks:** `0`

## BNB Chain Stack Used

- **BSC Mainnet & opBNB Mainnet RPCs** (`bsc-dataseed.bnbchain.org`, `opbnb-mainnet-rpc.bnbchain.org`)
- **Multicall3** (`0xcA11bde05977b3631167028862bE2a173976CA11`) for batched reads
- **BEP-20** `balanceOf`, `allowance`, and unsigned `approve(spender, 0)` revoke builder
- **EIP-1967** implementation slot proxy detection
- **viem** for ABI encoding, calldata building, and raw transaction signing

## Quick Start (Node.js >= 22)

```bash
npm install
npm test
npm run verify:bypass
npm run report:live
```

Run a real mainnet wallet scan over Nym and sync the dashboard data (`web/last-scan.js`):

```bash
node --experimental-strip-types src/cli.ts scan --wallet 0xYourAddress --write-web
```

Broadcast a real BEP-20 `approve(spender, 0)` revoke transaction on BSC Testnet (chain `97`) strictly over Nym mixnet:

```bash
BSC_TESTNET_PRIVATE_KEY=0xYOUR_BURNER_KEY node --experimental-strip-types src/cli.ts revoke-testnet --token 0xToken --spender 0xSpender
```

## Security & Scope

- Protects **network-layer IP metadata** only; on-chain balances and allowances are public.
- Never commits or transmits private keys; `web/index.html` enforces `connect-src 'none'` with a live **Try to leak on purpose** button.
- License: [MIT](./LICENSE)
