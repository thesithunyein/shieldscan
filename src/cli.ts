import { DualLayerBypassGuard } from "./bypass-guard.ts";
import { generateLiveRoutingReport } from "./report.ts";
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
    const transport = new NymMixnetTransport();
    await transport.connect();
    const guard = new DualLayerBypassGuard();
    guard.enable({ allowDirectBaseline: false });
    try {
      const scan = await scanWalletOverMixnet(transport, wallet);
      console.log(JSON.stringify(scan, null, 2));
      console.log(`Direct TCP socket leaks: ${guard.getDirectLeaks().length}`);
    } finally {
      await transport.close();
      guard.disable();
    }
    return;
  }

  console.log(`ShieldScan CLI (Nym Mixnet Privacy Scanner for BNB Chain & opBNB)

Usage:
  npm run scan -- --wallet 0xYourAddress
  npm run report:live
  npm run verify:bypass
`);
}

main().catch((err) => {
  console.error("ShieldScan error:", err);
  process.exit(1);
});

