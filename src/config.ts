export const BSC_RPC_URL = "https://bsc-dataseed.bnbchain.org";
export const BSC_TESTNET_RPC_URL = "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
export const OPBNB_RPC_URL = "https://opbnb-mainnet-rpc.bnbchain.org";
export const PRICE_API_URL = "https://coins.llama.fi/prices/current/coingecko:binancecoin";
export const IP_ECHO_URL = "https://api.ipify.org?format=json";

// Official Multicall3 deployed on BSC Mainnet, BSC Testnet, and opBNB
export const MULTICALL3_ADDRESS = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

// EIP-1967 implementation storage slot
export const EIP1967_IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const;

export const ALLOWED_HOSTS = new Set<string>([
  "bsc-dataseed.bnbchain.org",
  "data-seed-prebsc-1-s1.bnbchain.org",
  "opbnb-mainnet-rpc.bnbchain.org",
  "coins.llama.fi",
  "api.ipify.org"
]);

export interface FlowSpec {
  id: string;
  name: string;
  destination: string;
  mode: "mixnet" | "clearnet-exception";
  purpose: string;
}

export const OUTBOUND_FLOWS: FlowSpec[] = [
  {
    id: "flow-1-bsc-multicall",
    name: "BSC Multicall3 Balances & Gas",
    destination: BSC_RPC_URL,
    mode: "mixnet",
    purpose: "Batched BNB balance, gas price, and BEP-20 balanceOf reads via Multicall3"
  },
  {
    id: "flow-2-bep20-approvals",
    name: "BEP-20 Approval Risk Scan",
    destination: BSC_RPC_URL,
    mode: "mixnet",
    purpose: "Reads allowance(owner, spender) across major BSC routers to detect unlimited approvals"
  },
  {
    id: "flow-3-opbnb-check",
    name: "opBNB Dual-Chain Status",
    destination: OPBNB_RPC_URL,
    mode: "mixnet",
    purpose: "Checks opBNB block height and native BNB balance over the mixnet"
  },
  {
    id: "flow-4-contract-price",
    name: "Contract Bytecode & BNB/USD Quote",
    destination: PRICE_API_URL,
    mode: "mixnet",
    purpose: "Pairs eth_getCode / EIP-1967 proxy slot inspection with off-chain BNB price lookup"
  },
  {
    id: "flow-echo-ip",
    name: "Source-IP Echo Verification",
    destination: IP_ECHO_URL,
    mode: "mixnet",
    purpose: "Confirms remote server observes a Nym exit IP rather than the operator IP"
  }
];

export const CLEARNET_EXCEPTIONS = [
  {
    host: "Nym API (smolmix gateway bootstrap)",
    reason: "Initial topology and entry-gateway selection performed once by @nymproject/mix-tunnel before DualLayerBypassGuard is armed. Carries zero wallet addresses or BNB RPC payloads."
  },
  {
    host: "Static HTML Dashboard (web/index.html)",
    reason: "Served with Content-Security-Policy: default-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; img-src 'self' data:. Makes zero outbound runtime requests."
  },
  {
    host: "Optional --allow-direct-baseline flag",
    reason: "Only enabled manually during routing-report benchmarking to measure direct clearnet latency and redacted source IP."
  }
];

export interface TokenSpec {
  symbol: string;
  address: `0x${string}`;
  decimals: number;
}

export const BSC_TOKENS: TokenSpec[] = [
  { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
  { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
  { symbol: "WBNB", address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", decimals: 18 }
];

export interface SpenderSpec {
  name: string;
  address: `0x${string}`;
}

export const KNOWN_SPENDERS: SpenderSpec[] = [
  { name: "PancakeSwap V2 Router", address: "0x10ED43C718714eb63d5aA57B78B54704E256024E" },
  { name: "PancakeSwap Smart Router", address: "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4" },
  { name: "Venus Core Comptroller", address: "0xfD36E2c2a6789Db23113685031d7F16329158384" }
];
