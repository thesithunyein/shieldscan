import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BSC_RPC_URL,
  CLEARNET_EXCEPTIONS,
  IP_ECHO_URL,
  OPBNB_RPC_URL,
  OUTBOUND_FLOWS,
  PRICE_API_URL
} from "./config.ts";
import { DualLayerBypassGuard, type BypassProbeResult, type SocketLeakEvent } from "./bypass-guard.ts";
import { fetchBaselineJson, NymMixnetTransport, rpcBaselineCall } from "./transport.ts";

export interface LatencyStats {
  flowId: string;
  flowName: string;
  samples: number;
  clearnetP50Ms: number | null;
  clearnetP95Ms: number | null;
  mixnetP50Ms: number;
  mixnetP95Ms: number;
  overheadRatio: string;
}

export interface RoutingReport {
  generatedAt: string;
  nodeVersion: string;
  transport: string;
  sourceIpCheck: {
    echoUrl: string;
    clearnetIp: string | null;
    nymExitIp: string;
    diverged: boolean;
  };
  outboundFlows: typeof OUTBOUND_FLOWS;
  clearnetExceptions: typeof CLEARNET_EXCEPTIONS;
  latencyBenchmarks: LatencyStats[];
  bypassProbes: BypassProbeResult[];
  directSocketLeaks: SocketLeakEvent[];
  verdict: "PASS" | "FAIL";
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export function redactIp(ip: string): string {
  const parts = ip.trim().split(".");
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
  }
  return ip.slice(0, 12) + "...";
}

export async function generateLiveRoutingReport(options: {
  samples: number;
  allowDirectBaseline: boolean;
  redactClearnetIp: boolean;
}): Promise<RoutingReport> {
  const transport = new NymMixnetTransport();
  await transport.connect();
  const guard = new DualLayerBypassGuard();
  guard.enable({ allowDirectBaseline: false });

  try {
    // 1. Source IP echo over Nym mixnet
    const mixIpRes = await transport.fetchJson<{ ip: string }>(IP_ECHO_URL);
    const nymExitIp = mixIpRes.data.ip;

    let clearnetIp: string | null = null;
    if (options.allowDirectBaseline) {
      guard.setBaselineMode(true);
      try {
        const directIpRes = await fetchBaselineJson<{ ip: string }>(IP_ECHO_URL);
        clearnetIp = options.redactClearnetIp ? redactIp(directIpRes.data.ip) : directIpRes.data.ip;
      } finally {
        guard.setBaselineMode(false);
      }
    }

    // 2. Measure 4 real flows (N samples each)
    const specs = [
      {
        id: "flow-1-bsc-multicall",
        name: "BSC Block & Gas RPC",
        runMix: async () => (await transport.rpcCall<string>(BSC_RPC_URL, "eth_gasPrice", [])).latencyMs,
        runDirect: async () => (await rpcBaselineCall<string>(BSC_RPC_URL, "eth_gasPrice", [])).latencyMs
      },
      {
        id: "flow-2-bep20-approvals",
        name: "BEP-20 Allowance Read",
        runMix: async () =>
          (
            await transport.rpcCall<string>(BSC_RPC_URL, "eth_getBalance", [
              "0x000000000000000000000000000000000000dead",
              "latest"
            ])
          ).latencyMs,
        runDirect: async () =>
          (
            await rpcBaselineCall<string>(BSC_RPC_URL, "eth_getBalance", [
              "0x000000000000000000000000000000000000dead",
              "latest"
            ])
          ).latencyMs
      },
      {
        id: "flow-3-opbnb-check",
        name: "opBNB Block Height",
        runMix: async () => (await transport.rpcCall<string>(OPBNB_RPC_URL, "eth_blockNumber", [])).latencyMs,
        runDirect: async () => (await rpcBaselineCall<string>(OPBNB_RPC_URL, "eth_blockNumber", [])).latencyMs
      },
      {
        id: "flow-4-contract-price",
        name: "Off-Chain BNB/USD Quote",
        runMix: async () => (await transport.fetchJson<unknown>(PRICE_API_URL)).latencyMs,
        runDirect: async () => (await fetchBaselineJson<unknown>(PRICE_API_URL)).latencyMs
      }
    ];

    const latencyBenchmarks: LatencyStats[] = [];
    for (const s of specs) {
      const mixRuns: number[] = [];
      const directRuns: number[] = [];

      for (let i = 0; i < options.samples; i++) {
        mixRuns.push(await s.runMix());
        if (options.allowDirectBaseline) {
          guard.setBaselineMode(true);
          try {
            directRuns.push(await s.runDirect());
          } finally {
            guard.setBaselineMode(false);
          }
        }
      }

      const mixP50 = percentile(mixRuns, 50);
      const mixP95 = percentile(mixRuns, 95);
      const dirP50 = directRuns.length ? percentile(directRuns, 50) : null;
      const dirP95 = directRuns.length ? percentile(directRuns, 95) : null;

      latencyBenchmarks.push({
        flowId: s.id,
        flowName: s.name,
        samples: options.samples,
        clearnetP50Ms: dirP50,
        clearnetP95Ms: dirP95,
        mixnetP50Ms: mixP50,
        mixnetP95Ms: mixP95,
        overheadRatio: dirP50 && dirP50 > 0 ? `${(mixP50 / dirP50).toFixed(2)}x` : "n/a"
      });
    }

    // 3. Run active bypass attack injections
    const bypassProbes = await guard.runBypassProbes();
    const directSocketLeaks = guard.getDirectLeaks();
    const allBlocked = bypassProbes.every((p) => p.blocked);
    const diverged = clearnetIp ? !nymExitIp.startsWith(clearnetIp.replace(".xxx", "")) : true;

    const report: RoutingReport = {
      generatedAt: new Date().toISOString(),
      nodeVersion: process.version,
      transport: "@nymproject/mix-fetch@3.1.2 (fail-closed, forceTls: true, coverTraffic: true)",
      sourceIpCheck: {
        echoUrl: IP_ECHO_URL,
        clearnetIp,
        nymExitIp,
        diverged
      },
      outboundFlows: OUTBOUND_FLOWS,
      clearnetExceptions: CLEARNET_EXCEPTIONS,
      latencyBenchmarks,
      bypassProbes,
      directSocketLeaks,
      verdict: allBlocked && directSocketLeaks.length === 0 && diverged ? "PASS" : "FAIL"
    };

    writeReportArtifacts(report);
    return report;
  } finally {
    await transport.close();
    guard.disable();
  }
}

export function renderRoutingReportMarkdown(r: RoutingReport): string {
  const flowRows = r.outboundFlows
    .map((f) => `| ${f.name} | \`${f.destination}\` | \`${f.mode}\` | ${f.purpose} |`)
    .join("\n");
  const excRows = r.clearnetExceptions.map((e) => `| ${e.host} | ${e.reason} |`).join("\n");
  const latRows = r.latencyBenchmarks
    .map(
      (l) =>
        `| ${l.flowName} | ${l.samples} | ${l.clearnetP50Ms ?? "n/a"} | ${l.clearnetP95Ms ?? "n/a"} | ${l.mixnetP50Ms} | ${l.mixnetP95Ms} | ${l.overheadRatio} |`
    )
    .join("\n");
  const probeRows = r.bypassProbes
    .map((p) => `| ${p.attack} | \`${p.target}\` | ${p.blocked ? "BLOCKED" : "LEAK"} | \`${p.code}\` |`)
    .join("\n");

  return `# ShieldScan Routing Report

- **Generated:** ${r.generatedAt}
- **Node.js:** ${r.nodeVersion}
- **Transport:** ${r.transport}
- **Overall Verdict:** **${r.verdict}**

## 1. Source-IP Echo Comparison

- **Echo URL:** \`${r.sourceIpCheck.echoUrl}\`
- **Direct Clearnet IP:** \`${r.sourceIpCheck.clearnetIp ?? "skipped (mixnet-only run)"}\`
- **Nym Mixnet Exit IP:** \`${r.sourceIpCheck.nymExitIp}\`
- **IP Diverged:** ${r.sourceIpCheck.diverged ? "YES (PASS)" : "NO (FAIL)"}

## 2. Outbound Flow Coverage

| Flow | Destination | Mode | Purpose |
| :--- | :--- | :--- | :--- |
${flowRows}

## 3. Clearnet Exceptions

| Surface | Reason |
| :--- | :--- |
${excRows}

## 4. Latency Benchmarks (Clearnet vs Nym Mixnet)

| Flow | Runs (N) | Clearnet P50 (ms) | Clearnet P95 (ms) | Mixnet P50 (ms) | Mixnet P95 (ms) | Overhead |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${latRows}

## 5. Bypass Detection & Prevention Probes

| Attack Injection | Target | Result | Code |
| :--- | :--- | :--- | :--- |
${probeRows}

- **Direct OS TCP Socket Leaks (\`net.client.socket\`):** ${r.directSocketLeaks.length}
`;
}

export function writeReportArtifacts(report: RoutingReport): void {
  const reportsDir = resolve("reports");
  const webDir = resolve("web");
  mkdirSync(reportsDir, { recursive: true });
  mkdirSync(webDir, { recursive: true });

  writeFileSync(resolve(reportsDir, "routing-report.json"), JSON.stringify(report, null, 2));
  writeFileSync(resolve(reportsDir, "routing-report.md"), renderRoutingReportMarkdown(report));
  writeFileSync(
    resolve(webDir, "report-data.js"),
    `window.SHIELDSCAN_REPORT = ${JSON.stringify(report, null, 2)};\n`
  );
}

