<p align="center">
  <img src="./web/logo.png" width="96" height="96" alt="ShieldScan Logo" />
</p>

<h1 align="center">ShieldScan</h1>

<p align="center">
  <strong>Private BNB Chain &amp; opBNB wallet approval risk scanner routed strictly through the Nym mixnet.</strong><br/>
  Built for the BNB Privacy Hackathon | Nym Track: Network Privacy for Wallets, Apps and Agents
</p>

<p align="center">
  <a href="https://shieldscanapp.vercel.app/"><img src="https://img.shields.io/badge/Live_App-shieldscanapp.vercel.app-c8ff2e?style=flat-square&labelColor=0b0c0d" alt="Live App" /></a>
  <a href="./reports/routing-report.md"><img src="https://img.shields.io/badge/Routing_Report-PASS-22c55e?style=flat-square&labelColor=0b0c0d" alt="Routing Report PASS" /></a>
  <img src="https://img.shields.io/badge/Tests-5%2F5_PASS-22c55e?style=flat-square&labelColor=0b0c0d" alt="Tests 5/5 PASS" />
  <img src="https://img.shields.io/badge/Bypass_Probes-5%2F5_BLOCKED-c8ff2e?style=flat-square&labelColor=0b0c0d" alt="Bypass Probes 5/5 Blocked" />
  <img src="https://img.shields.io/badge/TCP_Socket_Leaks-0-22c55e?style=flat-square&labelColor=0b0c0d" alt="0 TCP Socket Leaks" />
  <img src="https://img.shields.io/badge/Nym_mix--fetch-3.1.2-6c737a?style=flat-square&labelColor=0b0c0d" alt="Nym mix-fetch 3.1.2" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6c737a?style=flat-square&labelColor=0b0c0d" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://shieldscanapp.vercel.app/">Live Dashboard</a> &middot;
  <a href="#for-judges">For Judges</a> &middot;
  <a href="./reports/routing-report.md">Routing Report</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="./THREAT_MODEL.md">Threat Model</a> &middot;
  <a href="./SECURITY.md">Security</a>
</p>

## The Problem

Checking wallet balances, token allowances, or contract safety on BNB Chain normally leaks sensitive **network-layer metadata**: your public IP address, ISP/region, request timing, and which wallet addresses you inspect together. RPC endpoints and off-chain price APIs can correlate that metadata into a persistent identity graph before you ever sign a transaction.

## What is ShieldScan

ShieldScan is an open-source, fail-closed **BNB Chain & opBNB wallet approval risk scanner** that routes every outbound application request through the **Nym mixnet** (`@nymproject/mix-fetch@3.1.2` with `forceTls: true` and `coverTraffic: true`). It checks BEP-20 balances via `Multicall3`, audits unlimited router allowances, inspects opBNB dual-chain state, checks `EIP-1967` proxy slots, pulls BNB/USD quotes from DeFiLlama, and generates unsigned `approve(spender, 0)` revoke payloads (plus an optional Nym-routed BSC Testnet revoke broadcaster).

## Who It Is For

- **Everyday BNB Chain & opBNB users** who want to inspect risky unlimited token approvals without exposing their home IP to public RPCs.
- **DAO signers, treasuries, and security researchers** auditing unfamiliar wallets or proxy contracts quietly.
- **Agent and wallet developers** seeking a reusable reference pattern for dual-layer fail-closed Nym routing (`globalThis.fetch` wrapper + `node:diagnostics_channel` `net.client.socket` audit + strict browser CSP).

## Why ShieldScan

- **Real product utility, not a toy echo demo:** Solves an actual DeFi risk workflow (BEP-20 approval hygiene across PancakeSwap V2, PancakeSwap Smart Router, and Venus) while proving mixnet enforcement.
- **Fail-closed, zero silent fallback:** If the Nym transport is unavailable or any host escapes `ALLOWED_HOSTS`, ShieldScan throws `ShieldScanBypassError` immediately rather than falling back to clearnet.
- **Honest scope & disclosures:** Protects **network-layer IP metadata** only. Out-of-scope track items (grid trading, MEV-sensitive swaps, bulk uploads, B402 merchant traffic, and on-chain address privacy) are intentionally excluded.

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Offline-First Dashboard (web/index.html)"]
    UI["Signal Security UI<br/>Google Sans (self-hosted)"]
    CSP["Strict CSP<br/>connect-src 'none' | font-src 'self' data:"]
    LeakBtn["Try to leak on purpose<br/>(Live CSP Block Probe)"]
    UI --- CSP
    CSP --- LeakBtn
  end

  subgraph NodeCLI["ShieldScan CLI (Node.js v23+)"]
    CLI["src/cli.ts<br/>scan | report | bypass | revoke-testnet"]
    Scanner["src/scanner.ts<br/>Multicall3 | BEP-20 | EIP-1967"]
    Guard["DualLayerBypassGuard (src/bypass-guard.ts)<br/>1. globalThis.fetch wrapper<br/>2. node:diagnostics_channel net.client.socket"]
    Transport["NymMixnetTransport (src/transport.ts)<br/>@nymproject/mix-fetch@3.1.2<br/>forceTls: true | coverTraffic: true"]
    CLI --> Scanner
    Scanner --> Guard
    Guard --> Transport
  end

  subgraph Nym["Nym Mixnet (3-Hop Routing)"]
    Boot["Nym API Bootstrap<br/>(Documented Clearnet Exception)"]
    Entry["Entry Gateway (wss)"]
    Mix["Mix Nodes + Cover Traffic"]
    IPR["IP Packet Router / Exit Node<br/>45.91.92.83"]
    Boot -. "topology once at start" .-> Entry
    Entry --> Mix --> IPR
  end

  subgraph Targets["Approved HTTPS Targets (ALLOWED_HOSTS)"]
    BSC["BSC Mainnet RPC<br/>bsc-dataseed.bnbchain.org"]
    BSCT["BSC Testnet RPC<br/>data-seed-prebsc-1-s1.bnbchain.org:8545"]
    OPBNB["opBNB Mainnet RPC<br/>opbnb-mainnet-rpc.bnbchain.org"]
    PRICE["DeFiLlama Price API<br/>coins.llama.fi"]
    ECHO["Source-IP Echo<br/>api.ipify.org"]
  end

  Transport ==> Entry
  IPR ==> BSC
  IPR ==> BSCT
  IPR ==> OPBNB
  IPR ==> PRICE
  IPR ==> ECHO

  CLI -. "writes real JSON + JS" .-> Reports["reports/routing-report.{md,json}<br/>web/report-data.js & web/last-scan.js"]
  Reports -. "auto-rendered on load" .-> UI
```

## How It Works

1. **Bootstrap (documented exception):** `@nymproject/mix-tunnel` (`smolmix`) fetches gateway topology from the Nym API once before any wallet address or BNB RPC payload is touched.
2. **Arm fail-closed guard:** `DualLayerBypassGuard` wraps `globalThis.fetch` and subscribes to `node:diagnostics_channel` (`net.client.socket`). Any non-HTTPS, IP-literal, localhost, unapproved-host, or direct clearnet `fetch` call is blocked and logged.
3. **Execute dual-chain scan over Nym:** Batched `Multicall3` balance/gas reads, BEP-20 `allowance(owner, spender)` checks, opBNB block/balance check, `eth_getCode` + `EIP-1967` proxy slot read, and BNB/USD quote all flow through `@nymproject/mix-fetch`.
4. **Emit verifiable artifacts:** Generates `reports/routing-report.md`, `reports/routing-report.json`, `web/report-data.js`, and `web/last-scan.js` (loaded immediately on https://shieldscanapp.vercel.app/).

## For Judges

| Judging Criterion | Weight | Where to Verify | Verified Evidence |
| :--- | :--- | :--- | :--- |
| **Network-flow coverage** | **30%** | [`src/config.ts`](./src/config.ts), [`src/bypass-guard.ts`](./src/bypass-guard.ts), [`reports/routing-report.md`](./reports/routing-report.md) | `5/5` outbound app flows on `mixnet`; `3` honest clearnet exceptions documented (including `smolmix` bootstrap). |
| **Routing report** | **25%** | [`reports/routing-report.md`](./reports/routing-report.md), [`reports/routing-report.json`](./reports/routing-report.json), [Live App](https://shieldscanapp.vercel.app/) | Clearnet `116.206.122.xxx` vs Nym exit **`45.91.92.83`** (diverged: **YES**); **`5/5`** probes blocked; **`0`** TCP socket leaks; **`N = 5`** P50/P95 latency across **4 real flows**. |
| **End-to-end BNB functionality** | **25%** | [`src/scanner.ts`](./src/scanner.ts), [`src/revoke-testnet.ts`](./src/revoke-testnet.ts), [`web/last-scan.js`](./web/last-scan.js) | Real mainnet scan (`0x0000...dead`, BSC + opBNB blocks, `9/9` BEP-20 allowances, live BNB/USD quote, unsigned revoke builder) + `npm run revoke:testnet` Nym broadcaster. |
| **Use of the BNB stack** | **20%** | [`src/config.ts`](./src/config.ts), [`src/scanner.ts`](./src/scanner.ts) | BSC Mainnet + Testnet + opBNB RPCs, official `Multicall3` (`0xcA11...CA11`), BEP-20 `balanceOf`/`allowance`/`approve`, `EIP-1967` proxy slot, `viem`. |

### Live Verified Routing Report (`2026-12-24T04:10:30.322Z`)

- **Overall Verdict:** **PASS**
- **Transport:** `@nymproject/mix-fetch@3.1.2` (`forceTls: true`, `coverTraffic: true`, fail-closed)
- **Source-IP Echo (`api.ipify.org?format=json`):** Clearnet `116.206.122.xxx` vs Nym Exit **`45.91.92.83`** (**IP Diverged: YES**)
- **Bypass Probes:** **`5 / 5` BLOCKED** (`NON_HTTPS_BLOCKED`, `IP_LITERAL_BLOCKED` x2, `HOST_NOT_ALLOWLISTED`, `CLEARNET_FETCH_BLOCKED`)
- **Direct OS TCP Socket Leaks (`net.client.socket`):** **`0`**

| Flow | Runs (N) | Clearnet P50 (ms) | Clearnet P95 (ms) | Mixnet P50 (ms) | Mixnet P95 (ms) | Overhead |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BSC Block & Gas RPC | 5 | 140 | 688 | 707 | 6670 | 5.05x |
| BEP-20 Allowance Read | 5 | 142 | 167 | 692 | 1550 | 4.87x |
| opBNB Block Height | 5 | 161 | 932 | 593 | 8104 | 3.68x |
| Off-Chain BNB/USD Quote | 5 | 73 | 476 | 862 | 8943 | 11.81x |

*Note on tail latency:* Multi-second P95 spikes are expected when packets traverse 3-hop Nym mixnet routes with cover traffic enabled.

### Outbound Flow Coverage & Clearnet Exceptions

| Flow / Surface | Mode | Destination / Reason |
| :--- | :--- | :--- |
| BSC Multicall3 Balances & Gas | `mixnet` | `https://bsc-dataseed.bnbchain.org` |
| BEP-20 Approval Risk Scan | `mixnet` | `https://bsc-dataseed.bnbchain.org` |
| opBNB Dual-Chain Status | `mixnet` | `https://opbnb-mainnet-rpc.bnbchain.org` |
| Contract Bytecode & BNB/USD Quote | `mixnet` | `https://coins.llama.fi/prices/current/coingecko:binancecoin` |
| Source-IP Echo Verification | `mixnet` | `https://api.ipify.org?format=json` |
| Nym API (`smolmix` gateway bootstrap) | `clearnet-exception` | One-time topology and entry-gateway selection by `@nymproject/mix-tunnel` before `DualLayerBypassGuard` is armed. Carries zero wallet or RPC payloads. |
| Static HTML Dashboard (`web/index.html`) | `clearnet-exception` | Served with `CSP: default-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; img-src 'self' data:`. Zero outbound runtime requests. |
| `--allow-direct-baseline` benchmark flag | `clearnet-exception` | Opt-in only during `npm run report:live` to collect clearnet comparison latency and redacted IP. |

### Verified Mainnet Scan Over Nym (`0x0000...dead`, `2026-12-24T04:27:45.073Z`)

- **BSC Mainnet (block `141152531`):** `18,150,200.9864 BNB`, gas `0.05 gwei`
- **opBNB Mainnet (block `219878090`):** `0.0731 BNB`
- **DeFiLlama BNB/USD (via Nym):** `$453.10`
- **BEP-20 Allowances:** `9 / 9` checked (`USDT`, `USDC`, `WBNB` x PancakeSwap V2 Router, PancakeSwap Smart Router, Venus Core Comptroller)
- **Direct OS TCP Socket Leaks:** `0`

## Quick Start

Requires **Node.js >= 22** (tested on **Node.js v23.11.1**).

```bash
git clone https://github.com/thesithunyein/shieldscan.git
cd shieldscan
npm install
npm test
npm run verify:bypass
npm run report:live
```

Scan any real BSC wallet over Nym and sync the dashboard data (`web/last-scan.js`):

```bash
node --experimental-strip-types src/cli.ts scan --wallet 0xYourAddress --write-web
```

Sign and broadcast a real BEP-20 `approve(spender, 0)` revoke tx on BSC Testnet (chain `97`) strictly over Nym mixnet:

```bash
BSC_TESTNET_PRIVATE_KEY=0xYOUR_BURNER_KEY node --experimental-strip-types src/cli.ts revoke-testnet --token 0xToken --spender 0xSpender
```

## Security

- Never commit private keys, `.env` files, or unredacted operator IP addresses.
- Review [`SECURITY.md`](./SECURITY.md) to report a routing leak or vulnerability responsibly.
- Review [`THREAT_MODEL.md`](./THREAT_MODEL.md) for the exact trust boundary and non-goals.

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](./CODE_OF_CONDUCT.md). Be constructive, respectful, and security-minded in issues and pull requests.

## License

Released under the [MIT License](./LICENSE).

## Agent Watch Mode (Hash-Chained Ledger)

ShieldScan also runs as a continuous Nym-routed wallet monitor agent. Each tick scans the target address using **1 batched `Multicall3.aggregate3` call for all 9 BEP-20 allowances** (vs 9 separate RPC round-trips) and appends a tamper-evident SHA-256 hash-chained entry to `reports/watch-ledger.jsonl`:

```bash
node --experimental-strip-types src/watch.ts --wallet 0x000000000000000000000000000000000000dead --ticks 3 --interval 10
npm run verify:watch
```

Verified live 3-tick run ([`reports/watch-ledger.jsonl`](reports/watch-ledger.jsonl), `3/3 PASS`, `0` direct TCP leaks, `2.44s` IPR connect):
- Tick 1/3: `bsc=141167698` `risk=0` `leaks=0` `hash=416c0c16568c...`
- Tick 2/3: `bsc=141167781` `risk=0` `leaks=0` `hash=eaad6d51c4c1...`
- Tick 3/3: `bsc=141167838` `risk=0` `leaks=0` `hash=6d1c25c4fe20...`

## Non-HTTPS Guard Boundary

- **DNS (DoH/UDP):** N/A (out of scope; no custom DNS resolver used).
- **WebSocket:** N/A (out of scope; no app-level WS client used).
- **HTTPS RPC & Price API:** Routed strictly through `@nymproject/mix-fetch@3.1.2` (`forceTls: true`, `coverTraffic: true`, fail-closed).
- **Browser Dashboard:** Enforced by CSP `connect-src 'none'` (`0` outbound runtime requests).

## Live On-Chain Revoke over Nym (BSC Testnet)

Real BEP-20 `approve(0x0000...dead, 0)` transaction signed locally and broadcast strictly over `@nymproject/mix-fetch` (`1.18s` IPR connect, `directSocketLeaks: 0`):

- **Network:** BSC Testnet (chain `97`)
- **From:** `0x65F4995264B82c172E2fb68E7Bf2aAA26357819F`
- **Token (WBNB):** `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd`
- **Spender:** `0x000000000000000000000000000000000000dead`
- **Tx Hash:** [`0x9fae8030f7c8408c6ba14896f4bbe11792e29f6fab6b3dd97e0336ce592bcee6`](https://testnet.bscscan.com/tx/0x9fae8030f7c8408c6ba14896f4bbe11792e29f6fab6b3dd97e0336ce592bcee6)
- **Transport:** `nym-mixnet` (`0` direct TCP socket leaks)
