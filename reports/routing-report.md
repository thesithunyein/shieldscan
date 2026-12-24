# ShieldScan Routing Report

- **Generated:** 2026-12-24T04:10:30.322Z
- **Node.js:** v23.11.1
- **Transport:** @nymproject/mix-fetch@3.1.2 (fail-closed, forceTls: true, coverTraffic: true)
- **Overall Verdict:** **PASS**

## 1. Source-IP Echo Comparison

- **Echo URL:** `https://api.ipify.org?format=json`
- **Direct Clearnet IP:** `116.206.122.xxx`
- **Nym Mixnet Exit IP:** `45.91.92.83`
- **IP Diverged:** YES (PASS)

## 2. Outbound Flow Coverage

| Flow | Destination | Mode | Purpose |
| :--- | :--- | :--- | :--- |
| BSC Multicall3 Balances & Gas | `https://bsc-dataseed.bnbchain.org` | `mixnet` | Batched BNB balance, gas price, and BEP-20 balanceOf reads via Multicall3 |
| BEP-20 Approval Risk Scan | `https://bsc-dataseed.bnbchain.org` | `mixnet` | Reads allowance(owner, spender) across major BSC routers to detect unlimited approvals |
| opBNB Dual-Chain Status | `https://opbnb-mainnet-rpc.bnbchain.org` | `mixnet` | Checks opBNB block height and native BNB balance over the mixnet |
| Contract Bytecode & BNB/USD Quote | `https://coins.llama.fi/prices/current/coingecko:binancecoin` | `mixnet` | Pairs eth_getCode / EIP-1967 proxy slot inspection with off-chain BNB price lookup |
| Source-IP Echo Verification | `https://api.ipify.org?format=json` | `mixnet` | Confirms remote server observes a Nym exit IP rather than the operator IP |

## 3. Clearnet Exceptions

| Surface | Reason |
| :--- | :--- |
| Nym API (smolmix gateway bootstrap) | Initial topology and entry-gateway selection performed once by @nymproject/mix-tunnel before DualLayerBypassGuard is armed. Carries zero wallet addresses or BNB RPC payloads. |
| Static HTML Dashboard (web/index.html) | Served with Content-Security-Policy: default-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; img-src 'self' data:. Makes zero outbound runtime requests. |
| Optional --allow-direct-baseline flag | Only enabled manually during routing-report benchmarking to measure direct clearnet latency and redacted source IP. |

## 4. Latency Benchmarks (Clearnet vs Nym Mixnet)

| Flow | Runs (N) | Clearnet P50 (ms) | Clearnet P95 (ms) | Mixnet P50 (ms) | Mixnet P95 (ms) | Overhead |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BSC Block & Gas RPC | 5 | 140 | 688 | 707 | 6670 | 5.05x |
| BEP-20 Allowance Read | 5 | 142 | 167 | 692 | 1550 | 4.87x |
| opBNB Block Height | 5 | 161 | 932 | 593 | 8104 | 3.68x |
| Off-Chain BNB/USD Quote | 5 | 73 | 476 | 862 | 8943 | 11.81x |

## 5. Bypass Detection & Prevention Probes

| Attack Injection | Target | Result | Code |
| :--- | :--- | :--- | :--- |
| Plaintext HTTP downgrade | `http://bsc-dataseed.bnbchain.org` | BLOCKED | `NON_HTTPS_BLOCKED` |
| Direct IPv4 literal bypass | `https://1.1.1.1/dns-query` | BLOCKED | `IP_LITERAL_BLOCKED` |
| Unapproved third-party host | `https://example.com/telemetry` | BLOCKED | `HOST_NOT_ALLOWLISTED` |
| Localhost RPC escape | `https://localhost:8545` | BLOCKED | `IP_LITERAL_BLOCKED` |
| Accidental direct globalThis.fetch call | `https://bsc-dataseed.bnbchain.org` | BLOCKED | `CLEARNET_FETCH_BLOCKED` |

- **Direct OS TCP Socket Leaks (`net.client.socket`):** 0
