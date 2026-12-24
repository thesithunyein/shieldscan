window.SHIELDSCAN_REPORT = {
  "generatedAt": "2026-12-24T04:10:30.322Z",
  "nodeVersion": "v23.11.1",
  "transport": "@nymproject/mix-fetch@3.1.2 (fail-closed, forceTls: true, coverTraffic: true)",
  "verdict": "PASS",
  "sourceIpCheck": {
    "echoUrl": "https://api.ipify.org?format=json",
    "clearnetIp": "116.206.122.xxx",
    "nymExitIp": "45.91.92.83",
    "diverged": true
  },
  "outboundFlows": [
    {
      "id": "flow-1-bsc-multicall",
      "name": "BSC Multicall3 Balances & Gas",
      "destination": "https://bsc-dataseed.bnbchain.org",
      "mode": "mixnet"
    },
    {
      "id": "flow-2-bep20-approvals",
      "name": "BEP-20 Approval Risk Scan",
      "destination": "https://bsc-dataseed.bnbchain.org",
      "mode": "mixnet"
    },
    {
      "id": "flow-3-opbnb-check",
      "name": "opBNB Dual-Chain Status",
      "destination": "https://opbnb-mainnet-rpc.bnbchain.org",
      "mode": "mixnet"
    },
    {
      "id": "flow-4-contract-price",
      "name": "Contract Bytecode & BNB/USD Quote",
      "destination": "https://coins.llama.fi/prices/current/coingecko:binancecoin",
      "mode": "mixnet"
    },
    {
      "id": "flow-echo-ip",
      "name": "Source-IP Echo Verification",
      "destination": "https://api.ipify.org?format=json",
      "mode": "mixnet"
    }
  ],
  "clearnetExceptions": [
    {
      "host": "Nym API (smolmix gateway bootstrap)",
      "reason": "Initial topology and entry-gateway selection performed once by @nymproject/mix-tunnel before DualLayerBypassGuard is armed. Carries zero wallet addresses or BNB RPC payloads."
    },
    {
      "host": "Static HTML Dashboard (web/index.html)",
      "reason": "Served with strict Content-Security-Policy: default-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; img-src 'self' data:. Makes zero outbound runtime requests."
    },
    {
      "host": "Optional --allow-direct-baseline flag",
      "reason": "Only enabled manually during routing-report benchmarking to measure direct clearnet latency and redacted source IP."
    }
  ],
  "latencyBenchmarks": [
    {
      "flow": "BSC Block & Gas RPC",
      "mode": "mixnet",
      "samples": 5,
      "clearnetP50Ms": 140,
      "clearnetP95Ms": 688,
      "mixnetP50Ms": 707,
      "mixnetP95Ms": 6670,
      "overhead": "5.05x"
    },
    {
      "flow": "BEP-20 Allowance Read",
      "mode": "mixnet",
      "samples": 5,
      "clearnetP50Ms": 142,
      "clearnetP95Ms": 167,
      "mixnetP50Ms": 692,
      "mixnetP95Ms": 1550,
      "overhead": "4.87x"
    },
    {
      "flow": "opBNB Block Height",
      "mode": "mixnet",
      "samples": 5,
      "clearnetP50Ms": 161,
      "clearnetP95Ms": 932,
      "mixnetP50Ms": 593,
      "mixnetP95Ms": 8104,
      "overhead": "3.68x"
    },
    {
      "flow": "Off-Chain BNB/USD Quote",
      "mode": "mixnet",
      "samples": 5,
      "clearnetP50Ms": 73,
      "clearnetP95Ms": 476,
      "mixnetP50Ms": 862,
      "mixnetP95Ms": 8943,
      "overhead": "11.81x"
    }
  ],
  "bypassProbes": [
    {
      "id": "probe-http",
      "attack": "Plaintext HTTP downgrade",
      "target": "http://bsc-dataseed.bnbchain.org",
      "blocked": true,
      "code": "NON_HTTPS_BLOCKED"
    },
    {
      "id": "probe-ipv4",
      "attack": "Direct IPv4 literal bypass",
      "target": "https://1.1.1.1/dns-query",
      "blocked": true,
      "code": "IP_LITERAL_BLOCKED"
    },
    {
      "id": "probe-host",
      "attack": "Unapproved third-party host",
      "target": "https://example.com/telemetry",
      "blocked": true,
      "code": "HOST_NOT_ALLOWLISTED"
    },
    {
      "id": "probe-localhost",
      "attack": "Localhost RPC escape",
      "target": "https://localhost:8545",
      "blocked": true,
      "code": "IP_LITERAL_BLOCKED"
    },
    {
      "id": "probe-global-fetch",
      "attack": "Accidental direct globalThis.fetch call",
      "target": "https://bsc-dataseed.bnbchain.org",
      "blocked": true,
      "code": "CLEARNET_FETCH_BLOCKED"
    }
  ],
  "directSocketLeaks": []
};
