import { decodeFunctionResult, encodeFunctionData, formatUnits, parseAbi } from "viem";
import {
  BSC_RPC_URL,
  BSC_TOKENS,
  EIP1967_IMPL_SLOT,
  KNOWN_SPENDERS,
  MULTICALL3_ADDRESS,
  OPBNB_RPC_URL,
  PRICE_API_URL
} from "./config.ts";
import { NymMixnetTransport } from "./transport.ts";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)"
]);

const MULTICALL3_ABI = parseAbi([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])"
]);

const UNLIMITED_THRESHOLD = 1n << 255n;

export interface ApprovalFinding {
  tokenSymbol: string;
  tokenAddress: `0x${string}`;
  spenderName: string;
  spenderAddress: `0x${string}`;
  rawAllowance: string;
  unlimited: boolean;
  risk: "HIGH" | "LOW" | "NONE";
  unsignedRevokeTx?: {
    to: `0x${string}`;
    data: `0x${string}`;
    chainId: 56;
    value: "0x0";
  };
}

export interface WalletScanReport {
  wallet: `0x${string}`;
  scannedAt: string;
  bnbBalance: string;
  opBnbBalance: string;
  bscBlock: number;
  opBnbBlock: number;
  gasPriceGwei: string;
  bnbPriceUsd: number | null;
  isContract: boolean;
  isEip1967Proxy: boolean;
  riskScore: number;
  riskLabel: "LOW" | "MEDIUM" | "HIGH";
  approvals: ApprovalFinding[];
  flowLatenciesMs: {
    flow1Multicall: number;
    flow2Approvals: number;
    flow3OpBnb: number;
    flow4ContractAndPrice: number;
  };
}

export function buildUnsignedRevokeTx(
  tokenAddress: `0x${string}`,
  spenderAddress: `0x${string}`,
  chainId: 56 = 56
) {
  const data = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "approve",
    args: [spenderAddress, 0n]
  });
  return {
    to: tokenAddress,
    data,
    chainId,
    value: "0x0" as const
  };
}

function decodeUint256(hex: string): bigint {
  if (!hex || hex === "0x") return 0n;
  return BigInt(hex);
}

export function computeRiskScore(approvals: ApprovalFinding[], isProxy: boolean): {
  score: number;
  label: "LOW" | "MEDIUM" | "HIGH";
} {
  let score = 0;
  for (const a of approvals) {
    if (a.unlimited) score += 35;
    else if (a.risk === "LOW") score += 10;
  }
  if (isProxy) score += 15;
  score = Math.min(100, score);
  const label = score >= 60 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW";
  return { score, label };
}

export async function scanWalletOverMixnet(
  transport: NymMixnetTransport,
  wallet: `0x${string}`
): Promise<WalletScanReport> {
  // Flow 1: BSC balance, gas price, block, and Multicall3 BEP-20 balance check
  const f1Start = performance.now();
  const [bnbHex, gasHex, blockHex] = await Promise.all([
    transport.rpcCall<string>(BSC_RPC_URL, "eth_getBalance", [wallet, "latest"]),
    transport.rpcCall<string>(BSC_RPC_URL, "eth_gasPrice", []),
    transport.rpcCall<string>(BSC_RPC_URL, "eth_blockNumber", [])
  ]);

  const balanceCalls = BSC_TOKENS.map((t) => ({
    target: t.address,
    allowFailure: true,
    callData: encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [wallet]
    })
  }));
  const mcData = encodeFunctionData({
    abi: MULTICALL3_ABI,
    functionName: "aggregate3",
    args: [balanceCalls]
  });
  await transport.rpcCall<string>(BSC_RPC_URL, "eth_call", [
    { to: MULTICALL3_ADDRESS, data: mcData },
    "latest"
  ]);
  const flow1Ms = Math.round(performance.now() - f1Start);

  // Flow 2: BEP-20 allowance risk scan batched in a single Multicall3.aggregate3 call (1 RPC vs 9)
  const f2Start = performance.now();
  const pairs: Array<{ token: (typeof BSC_TOKENS)[number]; spender: (typeof KNOWN_SPENDERS)[number] }> = [];
  const allowanceCalls = [];
  for (const token of BSC_TOKENS) {
    for (const spender of KNOWN_SPENDERS) {
      pairs.push({ token, spender });
      allowanceCalls.push({
        target: token.address,
        allowFailure: true,
        callData: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [wallet, spender.address]
        })
      });
    }
  }
  const allowanceMcData = encodeFunctionData({
    abi: MULTICALL3_ABI,
    functionName: "aggregate3",
    args: [allowanceCalls]
  });
  const allowanceMcRes = await transport.rpcCall<string>(BSC_RPC_URL, "eth_call", [
    { to: MULTICALL3_ADDRESS, data: allowanceMcData },
    "latest"
  ]);
  const decodedResults = decodeFunctionResult({
    abi: MULTICALL3_ABI,
    functionName: "aggregate3",
    data: (allowanceMcRes.result || "0x") as `0x${string}`
  }) as Array<{ success: boolean; returnData: `0x${string}` }>;

  const approvals: ApprovalFinding[] = pairs.map(({ token, spender }, idx) => {
    const entry = decodedResults[idx];
    const raw = entry && entry.success ? decodeUint256(entry.returnData) : 0n;
    const unlimited = raw >= UNLIMITED_THRESHOLD;
    const risk: ApprovalFinding["risk"] = unlimited ? "HIGH" : raw > 0n ? "LOW" : "NONE";
    return {
      tokenSymbol: token.symbol,
      tokenAddress: token.address,
      spenderName: spender.name,
      spenderAddress: spender.address,
      rawAllowance: raw.toString(),
      unlimited,
      risk,
      unsignedRevokeTx: raw > 0n ? buildUnsignedRevokeTx(token.address, spender.address, 56) : undefined
    };
  });
  const flow2Ms = Math.round(performance.now() - f2Start);

  // Flow 3: opBNB dual-chain status
  const f3Start = performance.now();
  const [opBlockHex, opBalHex] = await Promise.all([
    transport.rpcCall<string>(OPBNB_RPC_URL, "eth_blockNumber", []),
    transport.rpcCall<string>(OPBNB_RPC_URL, "eth_getBalance", [wallet, "latest"])
  ]);
  const flow3Ms = Math.round(performance.now() - f3Start);

  // Flow 4: Contract bytecode + EIP-1967 proxy slot + off-chain BNB/USD quote
  const f4Start = performance.now();
  const [codeRes, slotRes, priceRes] = await Promise.all([
    transport.rpcCall<string>(BSC_RPC_URL, "eth_getCode", [wallet, "latest"]),
    transport.rpcCall<string>(BSC_RPC_URL, "eth_getStorageAt", [wallet, EIP1967_IMPL_SLOT, "latest"]),
    transport.fetchJson<{ coins?: Record<string, { price?: number }> }>(PRICE_API_URL)
  ]);
  const flow4Ms = Math.round(performance.now() - f4Start);

  const isContract = Boolean(codeRes.result && codeRes.result !== "0x");
  const isEip1967Proxy = Boolean(slotRes.result && BigInt(slotRes.result) !== 0n);
  const { score, label } = computeRiskScore(approvals, isEip1967Proxy);

  return {
    wallet,
    scannedAt: new Date().toISOString(),
    bnbBalance: Number(formatUnits(decodeUint256(bnbHex.result), 18)).toFixed(4),
    opBnbBalance: Number(formatUnits(decodeUint256(opBalHex.result), 18)).toFixed(4),
    bscBlock: Number(decodeUint256(blockHex.result)),
    opBnbBlock: Number(decodeUint256(opBlockHex.result)),
    gasPriceGwei: Number(formatUnits(decodeUint256(gasHex.result), 9)).toFixed(2),
    bnbPriceUsd: priceRes.data?.coins?.["coingecko:binancecoin"]?.price ?? null,
    isContract,
    isEip1967Proxy,
    riskScore: score,
    riskLabel: label,
    approvals,
    flowLatenciesMs: {
      flow1Multicall: flow1Ms,
      flow2Approvals: flow2Ms,
      flow3OpBnb: flow3Ms,
      flow4ContractAndPrice: flow4Ms
    }
  };
}
