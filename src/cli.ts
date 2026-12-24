import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DualLayerBypassGuard } from "./bypass-guard.ts";
import { generateLiveRoutingReport } from "./report.ts";
import { broadcastTestnetRevokeOverNym } from "./revoke-testnet.ts";
import { scanWalletOverMixnet } from "./scanner.ts";
import { NymMixnetTransport } from "./transport.ts";

function getFlagValue(args: string[], name: string, fallback: string): string {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || "help";

  if (cmd === "bypass") {
    const guard = new DualLayerBypassGuard();
    guard.enable({ allowDirectBaseline: false });
    const probes = await guard.runBypassProbes();
    const leaks = guard.getDirectLeaks();
    guard.disable();
    console.log(JSON.stringify({ probes, directSocketLeaks: leaks }, null, 2));
    const failed = probes.some((p) => !p.blocked) || leaks.length > 0;
    process.exit(failed ? 1 : 0);
  }

  if (cmd === "report") {
    const samples = Math.max(1, Number(getFlagValue(args, "--samples", "5")));
    const allowDirectBaseline = args.includes("--allow-direct-baseline");
    const redactClearnetIp = args.includes("--redact-clearnet-ip");
    const report = await generateLiveRoutingReport({
      samples,
      allowDirectBaseline,
      redactClearnetIp
    });
    console.log(`Routing report generated (${report.verdict}): reports/routing-report.md & .json`);
    console.log(`Nym Exit IP: ${report.sourceIpCheck.nymExitIp}`);
    console.log(`Clearnet IP: ${report.sourceIpCheck.clearnetIp ?? "skipped"}`);
    console.log(`Bypass probes blocked: ${report.bypassProbes.filter((p) => p.blocked).length}/${report.bypassProbes.length}`);
    console.log(`Direct TCP socket leaks: ${report.directSocketLeaks.length}`);
    process.exit(report.verdict === "PASS" ? 0 : 1);
  }

  if (cmd === "scan") {
    const wallet = getFlagValue(args, "--wallet", "0x000000000000000000000000000000000000dead") as `0x${string}`;
    const writeWeb = args.includes("--write-web");
    const transport = new NymMixnetTransport();
    await transport.connect();
    const guard = new DualLayerBypassGuard();
    guard.enable({ allowDirectBaseline: false });
    try {
      const scan = await scanWalletOverMixnet(transport, wallet);
      console.log(JSON.stringify(scan, null, 2));
      console.log(`Direct TCP socket leaks: ${guard.getDirectLeaks().length}`);
      if (writeWeb) {
        const reportsDir = resolve(process.cwd(), "reports");
        const webDir = resolve(process.cwd(), "web");
        mkdirSync(reportsDir, { recursive: true });
        mkdirSync(webDir, { recursive: true });
        writeFileSync(resolve(reportsDir, "last-scan.json"), JSON.stringify(scan, null, 2) + "\n", "utf-8");
        writeFileSync(
          resolve(webDir, "last-scan.js"),
          `window.SHIELDSCAN_LAST_SCAN = ${JSON.stringify(scan, null, 2)};\n`,
          "utf-8"
        );
        console.log("Wrote reports/last-scan.json and web/last-scan.js");
      }
    } finally {
      await transport.close();
      guard.disable();
    }
    return;
  }

  if (cmd === "revoke-testnet") {
    const pk = process.env.BSC_TESTNET_PRIVATE_KEY as `0x${string}` | undefined;
    if (!pk || !pk.startsWith("0x")) {
      throw new Error("Set BSC_TESTNET_PRIVATE_KEY=0x... in your shell environment first (never commit keys).");
    }
    const token = getFlagValue(args, "--token", "") as `0x${string}`;
    const spender = getFlagValue(args, "--spender", "0x000000000000000000000000000000000000dead") as `0x${string}`;
    if (!token.startsWith("0x")) {
      throw new Error("Pass --token 0xYourBscTestnetBEP20Address");
    }
    const result = await broadcastTestnetRevokeOverNym({ privateKey: pk, token, spender });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`ShieldScan CLI (Nym Mixnet Privacy Scanner for BNB Chain & opBNB)

Usage:
  node --experimental-strip-types src/cli.ts scan --wallet 0xYourAddress --write-web
  npm run report:live
  npm run verify:bypass
  BSC_TESTNET_PRIVATE_KEY=0x... node --experimental-strip-types src/cli.ts revoke-testnet --token 0xToken --spender 0xSpender
`);
}

main().catch((err) => {
  console.error("ShieldScan error:", err);
  process.exit(1);
});
