import assert from "node:assert/strict";
import test from "node:test";
import { assertMixnetTargetAllowed, DualLayerBypassGuard } from "../src/bypass-guard.ts";
import { redactIp } from "../src/report.ts";
import { buildUnsignedRevokeTx, computeRiskScore } from "../src/scanner.ts";

test("allows approved HTTPS BNB Chain and opBNB hosts", () => {
  const u1 = assertMixnetTargetAllowed("https://bsc-dataseed.bnbchain.org");
  const u2 = assertMixnetTargetAllowed("https://opbnb-mainnet-rpc.bnbchain.org");
  assert.equal(u1.hostname, "bsc-dataseed.bnbchain.org");
  assert.equal(u2.hostname, "opbnb-mainnet-rpc.bnbchain.org");
});

test("blocks plaintext HTTP, IP literals, localhost, and unapproved hosts", () => {
  assert.throws(() => assertMixnetTargetAllowed("http://bsc-dataseed.bnbchain.org"), { code: "NON_HTTPS_BLOCKED" });
  assert.throws(() => assertMixnetTargetAllowed("https://1.1.1.1/dns-query"), { code: "IP_LITERAL_BLOCKED" });
  assert.throws(() => assertMixnetTargetAllowed("https://localhost:8545"), { code: "IP_LITERAL_BLOCKED" });
  assert.throws(() => assertMixnetTargetAllowed("https://example.com/track"), { code: "HOST_NOT_ALLOWLISTED" });
});

test("dual-layer bypass guard blocks all 5 attack injections with 0 leaks", async () => {
  const guard = new DualLayerBypassGuard();
  guard.enable({ allowDirectBaseline: false });
  try {
    const probes = await guard.runBypassProbes();
    assert.equal(probes.length, 5);
    assert.ok(probes.every((p) => p.blocked), "All bypass probes must be blocked");
    assert.equal(guard.getDirectLeaks().length, 0);
  } finally {
    guard.disable();
  }
});

test("builds valid unsigned BEP-20 approve(spender, 0) revoke payload", () => {
  const tx = buildUnsignedRevokeTx(
    "0x55d398326f99059fF775485246999027B3197955",
    "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    56
  );
  assert.equal(tx.chainId, 56);
  assert.equal(tx.value, "0x0");
  assert.ok(tx.data.startsWith("0x095ea7b3"), "Must use ERC-20 approve selector");
});

test("computes approval risk score and redacts clearnet IPv4 last octet", () => {
  const high = computeRiskScore(
    [
      {
        tokenSymbol: "USDT",
        tokenAddress: "0x55d398326f99059fF775485246999027B3197955",
        spenderName: "PancakeSwap V2 Router",
        spenderAddress: "0x10ED43C718714eb63d5aA57B78B54704E256024E",
        rawAllowance: "115792089237316195423570985008687907853269984665640564039457584007913129639935",
        unlimited: true,
        risk: "HIGH"
      }
    ],
    true
  );
  assert.equal(high.label, "MEDIUM");
  assert.equal(high.score, 50);
  assert.equal(redactIp("203.0.113.42"), "203.0.113.xxx");
});
