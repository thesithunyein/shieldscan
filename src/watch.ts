import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DualLayerBypassGuard } from "./bypass-guard.ts";
import { scanWalletOverMixnet } from "./scanner.ts";
import { NymMixnetTransport } from "./transport.ts";

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function getLastHash(ledgerPath: string): string {
  if (!existsSync(ledgerPath)) return "0".repeat(64);
  const lines = readFileSync(ledgerPath, "utf8").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return "0".repeat(64);
  try {
    const last = JSON.parse(lines[lines.length - 1]) as { entryHash?: string };
    return typeof last.entryHash === "string" ? last.entryHash : "0".repeat(64);
  } catch {
    return "0".repeat(64);
  }
}

async function main() {
  const wallet = getArg("--wallet", "0x000000000000000000000000000000000000dead") as `0x${string}`;
  const ticks = Math.max(1, Number(getArg("--ticks", "3")));
  const intervalSec = Math.max(5, Number(getArg("--interval", "30")));
  const ledgerPath = resolve(getArg("--out", "reports/watch-ledger.jsonl"));

  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    throw new Error(`Invalid wallet address: ${wallet}`);
  }

  mkdirSync(dirname(ledgerPath), { recursive: true });
  const guard = new DualLayerBypassGuard();
  const transport = new NymMixnetTransport(guard);

  console.log(`[watch] Connecting to Nym mixnet (wallet=${wallet}, ticks=${ticks}, interval=${intervalSec}s)...`);
  await transport.connect();
  guard.enable({ allowDirectBaseline: false });

  try {
    let prevHash = getLastHash(ledgerPath);
    for (let i = 1; i <= ticks; i++) {
      const scan = await scanWalletOverMixnet(transport, wallet);
      const leaks = guard.getDirectSocketLeaks().length;
      const body = {
        index: i,
        timestamp: new Date().toISOString(),
        wallet,
        bscBlock: scan.bscBlock,
        opBnbBlock: scan.opBnbBlock,
        riskScore: scan.riskScore,
        riskLabel: scan.riskLabel,
        allowanceCount: scan.approvals.length,
        directSocketLeaks: leaks,
        transport: "@nymproject/mix-fetch@3.1.2",
        prevHash
      };
      const entryHash = sha256Hex(JSON.stringify(body));
      const record = { ...body, entryHash };
      appendFileSync(ledgerPath, JSON.stringify(record) + "\n", "utf8");
      prevHash = entryHash;
      console.log(`[watch] tick ${i}/${ticks} bsc=${scan.bscBlock} risk=${scan.riskScore} leaks=${leaks} hash=${entryHash.slice(0, 12)}...`);
      if (i < ticks) {
        await new Promise((r) => setTimeout(r, intervalSec * 1000));
      }
    }
    console.log(`[watch] Ledger written to ${ledgerPath}`);
  } finally {
    await transport.close();
    guard.disable();
  }
}

main().catch((err) => {
  console.error("[watch] Error:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
