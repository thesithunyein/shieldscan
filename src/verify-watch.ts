import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ledgerPath = resolve(process.argv[2] ?? "reports/watch-ledger.jsonl");

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

const lines = readFileSync(ledgerPath, "utf8").trim().split(/\r?\n/).filter(Boolean);
if (lines.length === 0) {
  console.error("[FAIL] watch-ledger.jsonl is empty");
  process.exitCode = 1;
} else {
  let expectedPrev = "0".repeat(64);
  let failures = 0;
  for (let i = 0; i < lines.length; i++) {
    const rec = JSON.parse(lines[i]) as Record<string, unknown>;
    const entryHash = rec.entryHash;
    const body = { ...rec };
    delete body.entryHash;
    const computed = sha256Hex(JSON.stringify(body));
    const linkOk = rec.prevHash === expectedPrev;
    const hashOk = computed === entryHash;
    const leakOk = rec.directSocketLeaks === 0;
    const ok = linkOk && hashOk && leakOk;
    console.log(`[${ok ? "PASS" : "FAIL"}] entry #${i + 1} prevLink=${linkOk} hash=${hashOk} leaks=${String(rec.directSocketLeaks)}`);
    if (!ok) failures += 1;
    expectedPrev = typeof entryHash === "string" ? entryHash : "";
  }
  if (failures > 0) {
    console.error(`WATCH LEDGER VERIFICATION FAILED (${failures} issue(s))`);
    process.exitCode = 1;
  } else {
    console.log(`WATCH LEDGER VERIFICATION PASSED (${lines.length} chained entries, 0 leaks)`);
  }
}
