# ShieldScan

**Private BNB Chain and opBNB wallet approval risk scanner routed strictly through the Nym mixnet, with dual-layer fail-closed bypass prevention and automated routing evidence.**

Built for the **BNB Privacy Hackathon: Nym (Network Privacy for Wallets, Apps and Agents, $10,000 track)**.

## Why ShieldScan

Whenever a user pastes a wallet address into a block explorer, tracker, or approval checker, the RPC provider logs the operator IP alongside every wallet inspected. ShieldScan runs the entire scan over `@nymproject/mix-fetch` (with `forceTls: true` and `coverTraffic: true`), refuses to fall back to clearnet, audits OS TCP sockets via `node:diagnostics_channel`, and auto-generates a reproducible Routing Report.

## Track Alignment (30 / 25 / 25 / 20)

| Criterion | Weight | ShieldScan Implementation |
| :--- | :--- | :--- |
| **Network-flow coverage** | 30% | 5/5 outbound RPC and API flows routed over `@nymproject/mix-fetch`. Every static/benchmark clearnet exception is documented explicitly. |
| **Routing report** | 25% | Auto-generates `reports/routing-report.json`, `reports/routing-report.md`, and `web/report-data.js` with source-IP echo comparison (clearnet IP redacted), 5 active bypass probes, `net.client.socket` leak count, and P50/P95 latency across 4 live flows (`N >= 5`). |
| **End-to-end on BNB Chain** | 25% | Real wallet scanner detecting BNB/opBNB balances, BEP-20 unlimited approvals (`>= 2^255`), contract bytecode, EIP-1967 proxy slots, BNB/USD price, and generating unsigned offline `approve(spender, 0)` revoke payloads. |
| **Use of the BNB stack** | 20% | BSC Mainnet/Testnet, opBNB dual-chain RPCs, official `Multicall3` (`0xcA11bde05977b3631167028862bE2a173976CA11`), BEP-20 standards, EIP-1967 storage slots, and `viem`. |

## Quick Start (PowerShell / Bash)

Requires **Node.js >= 22**.

```bash
npm install
npm test
```

### 1. Run Bypass Verification Probes (0 network calls)

```bash
npm run verify:bypass
```

Tests 5 deliberate bypass injections: plaintext HTTP downgrade, direct IPv4 literal, unapproved third-party host, localhost RPC escape, and an accidental direct `globalThis.fetch` call.

### 2. Generate Live Nym Routing Report (N = 5 runs per flow)

```bash
npm run report:live
```

Outputs:
- `reports/routing-report.json`
- `reports/routing-report.md`
- `web/report-data.js` (loaded automatically by the strict-CSP dashboard `web/index.html`)

### 3. Scan a BSC & opBNB Wallet Strictly Over Nym Mixnet

```bash
npm run scan -- --wallet 0xYourWalletAddress
```

## Clearnet Exceptions

- **`web/index.html`**: Static report console enforcing `Content-Security-Policy: connect-src 'none'`. Zero runtime network requests.
- **`--allow-direct-baseline`**: Opt-in CLI flag used only during `npm run report:live` to measure direct clearnet latency and redacted source IP for the required comparison table.

## Security & Scope

- Read [`THREAT_MODEL.md`](./THREAT_MODEL.md) for what stays private vs. what remains public on-chain.
- Read [`SECURITY.md`](./SECURITY.md) for responsible disclosure notes.
- Strictly scoped to **network metadata privacy** (no grid trading, MEV swaps, bulk uploads, B402, or on-chain address privacy claims).

## License

Released under the [MIT License](./LICENSE).
