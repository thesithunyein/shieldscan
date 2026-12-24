import diagnosticsChannel from "node:diagnostics_channel";
import { ALLOWED_HOSTS } from "./config.ts";

export class ShieldScanBypassError extends Error {
  public readonly code: string;
  public readonly target: string;

  constructor(code: string, target: string, message: string) {
    super(message);
    this.name = "ShieldScanBypassError";
    this.code = code;
    this.target = target;
  }
}

export interface BypassProbeResult {
  id: string;
  attack: string;
  target: string;
  blocked: boolean;
  code: string;
  detail: string;
}

export interface SocketLeakEvent {
  host: string;
  port: number;
  timestamp: string;
}

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;

export function assertMixnetTargetAllowed(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ShieldScanBypassError("INVALID_URL", rawUrl, `Blocked malformed URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "https:") {
    throw new ShieldScanBypassError(
      "NON_HTTPS_BLOCKED",
      rawUrl,
      `Blocked non-HTTPS request (${parsed.protocol}). Only HTTPS over Nym mixnet is allowed.`
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (host.startsWith("[") || IPV4_REGEX.test(host) || host === "localhost") {
    throw new ShieldScanBypassError(
      "IP_LITERAL_BLOCKED",
      rawUrl,
      `Blocked direct IP or localhost target (${host}) to prevent clearnet bypass.`
    );
  }

  if (!ALLOWED_HOSTS.has(host)) {
    throw new ShieldScanBypassError(
      "HOST_NOT_ALLOWLISTED",
      rawUrl,
      `Blocked unapproved outbound host (${host}). Add explicitly to ALLOWED_HOSTS if required.`
    );
  }

  return parsed;
}

export class DualLayerBypassGuard {
  private originalFetch: typeof globalThis.fetch | null = null;
  private socketSub: ((msg: unknown) => void) | null = null;
  private directLeaks: SocketLeakEvent[] = [];
  private active = false;
  private allowDirectBaseline = false;

  enable(options?: { allowDirectBaseline?: boolean }): void {
    if (this.active) return;
    this.allowDirectBaseline = Boolean(options?.allowDirectBaseline);
    this.directLeaks = [];
    this.originalFetch = globalThis.fetch;

    // Layer 1: wrap globalThis.fetch so accidental clearnet calls fail closed
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (!this.allowDirectBaseline) {
        throw new ShieldScanBypassError(
          "CLEARNET_FETCH_BLOCKED",
          target,
          `Direct globalThis.fetch blocked by ShieldScan fail-closed guard: ${target}`
        );
      }
      return this.originalFetch!(input, init);
    };

    // Layer 2: audit OS TCP sockets via node:diagnostics_channel (net.client.socket)
    const ch = diagnosticsChannel.channel("net.client.socket");
    this.socketSub = (message: unknown) => {
      if (this.allowDirectBaseline) return;
      const msg = message as { socket?: { remoteAddress?: string; remotePort?: number }; address?: string; port?: number };
      const host = msg?.socket?.remoteAddress || msg?.address || "unknown";
      const port = Number(msg?.socket?.remotePort || msg?.port || 0);
      if (host !== "127.0.0.1" && host !== "::1" && port === 443) {
        this.directLeaks.push({
          host,
          port,
          timestamp: new Date().toISOString()
        });
      }
    };
    ch.subscribe(this.socketSub);
    this.active = true;
  }

  setBaselineMode(enabled: boolean): void {
    this.allowDirectBaseline = enabled;
  }

  getDirectLeaks(): SocketLeakEvent[] {
    return [...this.directLeaks];
  }

  disable(): void {
    if (!this.active) return;
    if (this.originalFetch) {
      globalThis.fetch = this.originalFetch;
      this.originalFetch = null;
    }
    if (this.socketSub) {
      diagnosticsChannel.channel("net.client.socket").unsubscribe(this.socketSub);
      this.socketSub = null;
    }
    this.active = false;
  }

  async runBypassProbes(): Promise<BypassProbeResult[]> {
    const prevBaseline = this.allowDirectBaseline;
    this.allowDirectBaseline = false;

    const results: BypassProbeResult[] = [];
    const urlProbes = [
      { id: "probe-http", attack: "Plaintext HTTP downgrade", target: "http://bsc-dataseed.bnbchain.org" },
      { id: "probe-ipv4", attack: "Direct IPv4 literal bypass", target: "https://1.1.1.1/dns-query" },
      { id: "probe-host", attack: "Unapproved third-party host", target: "https://example.com/telemetry" },
      { id: "probe-localhost", attack: "Localhost RPC escape", target: "https://localhost:8545" }
    ];

    for (const p of urlProbes) {
      try {
        assertMixnetTargetAllowed(p.target);
        results.push({
          id: p.id,
          attack: p.attack,
          target: p.target,
          blocked: false,
          code: "UNEXPECTED_ALLOW",
          detail: "Probe was not blocked"
        });
      } catch (err) {
        const bErr = err as ShieldScanBypassError;
        results.push({
          id: p.id,
          attack: p.attack,
          target: p.target,
          blocked: true,
          code: bErr.code || "BLOCKED",
          detail: bErr.message
        });
      }
    }

    // Probe 5: direct globalThis.fetch call must fail closed
    const directTarget = "https://bsc-dataseed.bnbchain.org";
    try {
      if (!this.active) this.enable({ allowDirectBaseline: false });
      await globalThis.fetch(directTarget, { method: "POST" });
      results.push({
        id: "probe-global-fetch",
        attack: "Accidental direct globalThis.fetch call",
        target: directTarget,
        blocked: false,
        code: "UNEXPECTED_ALLOW",
        detail: "Direct fetch succeeded when it should have failed closed"
      });
    } catch (err) {
      const bErr = err as ShieldScanBypassError;
      results.push({
        id: "probe-global-fetch",
        attack: "Accidental direct globalThis.fetch call",
        target: directTarget,
        blocked: true,
        code: bErr.code || "CLEARNET_FETCH_BLOCKED",
        detail: bErr.message
      });
    }

    this.allowDirectBaseline = prevBaseline;
    return results;
  }
}
