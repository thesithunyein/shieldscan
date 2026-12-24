import { assertMixnetTargetAllowed, ShieldScanBypassError } from "./bypass-guard.ts";

export interface TransportFetchResult {
  status: number;
  text: string;
  latencyMs: number;
  transport: "nym-mixnet" | "clearnet-baseline";
}

interface MixFetchModule {
  createMixFetch?: (opts?: Record<string, unknown>) => Promise<{
    mixFetch: typeof fetch;
    disconnect: () => Promise<void>;
  }>;
  mixFetch?: typeof fetch;
}

export class NymMixnetTransport {
  private clientFetch: typeof fetch | null = null;
  private disconnectFn: (() => Promise<void>) | null = null;
  private readonly timeoutMs: number;

  constructor(options?: { timeoutMs?: number }) {
    this.timeoutMs = options?.timeoutMs ?? 45_000;
  }

  async connect(): Promise<void> {
    if (this.clientFetch) return;
    const mod = (await import("@nymproject/mix-fetch")) as unknown as MixFetchModule;
    if (typeof mod.createMixFetch === "function") {
      const handle = await mod.createMixFetch({
        forceTls: true,
        coverTraffic: true
      });
      this.clientFetch = handle.mixFetch;
      this.disconnectFn = handle.disconnect;
      return;
    }
    if (typeof mod.mixFetch === "function") {
      this.clientFetch = mod.mixFetch;
      return;
    }
    throw new ShieldScanBypassError(
      "MIXNET_INIT_FAILED",
      "nym-mixnet",
      "Failed to initialize @nymproject/mix-fetch. Refusing to fall back to clearnet."
    );
  }

  async fetchJson<T>(url: string, init?: RequestInit): Promise<{ data: T; latencyMs: number }> {
    assertMixnetTargetAllowed(url);
    if (!this.clientFetch) {
      throw new ShieldScanBypassError(
        "MIXNET_NOT_CONNECTED",
        url,
        "Nym mixnet transport is not connected. Fail-closed policy blocked request."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const start = performance.now();
    try {
      const res = await this.clientFetch(url, {
        ...init,
        signal: controller.signal
      });
      const latencyMs = Math.round(performance.now() - start);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${url}`);
      }
      const data = (await res.json()) as T;
      return { data, latencyMs };
    } finally {
      clearTimeout(timer);
    }
  }

  async rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<{ result: T; latencyMs: number }> {
    const { data, latencyMs } = await this.fetchJson<{ result?: T; error?: { message: string } }>(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
    });
    if (data.error) {
      throw new Error(`RPC error (${method}): ${data.error.message}`);
    }
    return { result: data.result as T, latencyMs };
  }

  async close(): Promise<void> {
    if (this.disconnectFn) {
      await this.disconnectFn().catch(() => {});
      this.disconnectFn = null;
    }
    this.clientFetch = null;
  }
}

export async function fetchBaselineJson<T>(
  url: string,
  init?: RequestInit
): Promise<{ data: T; latencyMs: number }> {
  assertMixnetTargetAllowed(url);
  const start = performance.now();
  const res = await globalThis.fetch(url, init);
  const latencyMs = Math.round(performance.now() - start);
  if (!res.ok) {
    throw new Error(`Baseline HTTP ${res.status} from ${url}`);
  }
  const data = (await res.json()) as T;
  return { data, latencyMs };
}

export async function rpcBaselineCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[]
): Promise<{ result: T; latencyMs: number }> {
  const { data, latencyMs } = await fetchBaselineJson<{ result?: T; error?: { message: string } }>(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  if (data.error) {
    throw new Error(`Baseline RPC error (${method}): ${data.error.message}`);
  }
  return { result: data.result as T, latencyMs };
}
