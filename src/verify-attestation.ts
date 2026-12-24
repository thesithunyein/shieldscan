import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ATTESTATION_PATH = process.argv[2] ?? "attestations/shieldscan-routing-attestation-20261224.json";

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(stableStringify).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}

const raw = readFileSync(resolve(ATTESTATION_PATH), "utf8");
const parsed = JSON.parse(raw) as Record<string, unknown>;
const expectedDigest = parsed.attestationDigestSha256;
const payload = { ...parsed };
delete payload.attestationDigestSha256;

let failures = 0;

// 1. Verify canonical payload digest
const actualDigest = sha256Hex(stableStringify(payload));
const digestOk = actualDigest === expectedDigest;
console.log(`[${digestOk ? "PASS" : "FAIL"}] attestationDigestSha256: ${actualDigest}`);
if (!digestOk) failures += 1;

// 2. Verify source file SHA-256 hashes
const sourceHashes = (parsed.sourceHashesSha256 ?? {}) as Record<string, string>;
for (const [relPath, expected] of Object.entries(sourceHashes)) {
  try {
    const actual = sha256Hex(readFileSync(resolve(relPath)));
    const ok = actual === expected;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${relPath}: ${actual.slice(0, 16)}...`);
    if (!ok) failures += 1;
  } catch {
    console.log(`[FAIL] ${relPath}: file missing`);
    failures += 1;
  }
}

// 3. Verify core routing evidence invariants
const report = parsed.routingReport as Record<string, unknown> | undefined;
const ipCheck = (report?.sourceIpCheck ?? {}) as Record<string, unknown>;
const probes = (report?.bypassProbes ?? []) as Array<Record<string, unknown>>;
const leaks = (report?.directSocketLeaks ?? []) as unknown[];
const blockedCount = probes.filter((p) => p.blocked === true).length;

console.log(`[${ipCheck.diverged === true ? "PASS" : "FAIL"}] sourceIpCheck.diverged = ${String(ipCheck.diverged)}`);
if (ipCheck.diverged !== true) failures += 1;

console.log(`[${blockedCount === probes.length && probes.length >= 5 ? "PASS" : "FAIL"}] bypassProbes blocked = ${blockedCount}/${probes.length}`);
if (blockedCount !== probes.length || probes.length < 5) failures += 1;

console.log(`[${leaks.length === 0 ? "PASS" : "FAIL"}] directSocketLeaks = ${leaks.length}`);
if (leaks.length !== 0) failures += 1;

if (failures > 0) {
  console.error(`ATTESTATION VERIFICATION FAILED (${failures} issue(s))`);
  process.exit(1);
}
console.log("ATTESTATION VERIFICATION PASSED (offline, deterministic)");
