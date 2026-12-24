import { encodeFunctionData, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BSC_TESTNET_RPC_URL } from "./config.ts";
import { DualLayerBypassGuard } from "./bypass-guard.ts";
import { NymMixnetTransport } from "./transport.ts";

const ERC20_APPROVE_ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)"
]);

export interface RevokeBroadcastResult {
  chainId: 97;
  from: `0x${string}`;
  token: `0x${string}`;
  spender: `0x${string}`;
  txHash: `0x${string}`;
  bscScanUrl: string;
  transport: "nym-mixnet";
  directSocketLeaks: number;
}

export async function broadcastTestnetRevokeOverNym(params: {
  privateKey: `0x${string}`;
  token: `0x${string}`;
  spender: `0x${string}`;
}): Promise<RevokeBroadcastResult> {
  const account = privateKeyToAccount(params.privateKey);
  const data = encodeFunctionData({
    abi: ERC20_APPROVE_ABI,
    functionName: "approve",
    args: [params.spender, 0n]
  });

  // Bootstrap smolmix first, then immediately arm fail-closed guard
  const transport = new NymMixnetTransport();
  await transport.connect();
  const guard = new DualLayerBypassGuard();
  guard.enable({ allowDirectBaseline: false });

  try {
    const nonceHex = await transport.rpcCall<`0x${string}`>(
      BSC_TESTNET_RPC_URL,
      "eth_getTransactionCount",
      [account.address, "pending"]
    );
    const gasPriceHex = await transport.rpcCall<`0x${string}`>(
      BSC_TESTNET_RPC_URL,
      "eth_gasPrice",
      []
    );
    const nonce = Number(BigInt(nonceHex.result));
    const gasPrice = BigInt(gasPriceHex.result);

    const signedTx = await account.signTransaction({
      chainId: 97,
      to: params.token,
      data,
      value: 0n,
      gas: 65_000n,
      gasPrice,
      nonce,
      type: "legacy"
    });

    const sent = await transport.rpcCall<`0x${string}`>(
      BSC_TESTNET_RPC_URL,
      "eth_sendRawTransaction",
      [signedTx]
    );

    const leaks = guard.getDirectLeaks().length;
    return {
      chainId: 97,
      from: account.address,
      token: params.token,
      spender: params.spender,
      txHash: sent.result,
      bscScanUrl: `https://testnet.bscscan.com/tx/${sent.result}`,
      transport: "nym-mixnet",
      directSocketLeaks: leaks
    };
  } finally {
    await transport.close();
    guard.disable();
  }
}
