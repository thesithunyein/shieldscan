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
    const rawMod = (await import("@nymproject/mix-fetch")) as unknown as Record<string, unknown>;
    const mod = (rawMod.default && typeof rawMod.default === "object"
      ? { ...rawMod, ...(rawMod.default as Record<string, unknown>) }
      : rawMod) as unknown as MixFetchModule & Record<string, unknown>;

    if (typeof mod.createMixFetch === "function") {
      const handle = (await mod.createMixFetch({
        forceTls: true,
        coverTraffic: true
      })) as unknown;

      if (typeof handle === "function") {
        this.clientFetch = handle as typeof fetch;
        return;
      }
      if (handle && typeof handle === "object") {
        const obj = handle as Record<string, unknown>;
        const fn = obj.mixFetch ?? obj.fetch ?? obj.request;
        if (typeof fn === "function") {
          this.clientFetch = (fn as typeof fetch).bind(obj);
          if (typeof obj.disconnect === "function") {
            this.disconnectFn = (obj.disconnect as () => Promise<void>).bind(obj);
          } else if (typeof obj.close === "function") {
            this.disconnectFn = (obj.close as () => Promise<void>).bind(obj);
          }
          return;
        }
        throw new ShieldScanBypassError(
          "MIXNET_INIT_FAILED",
          "nym-mixnet",
          `Unexpected createMixFetch() handle keys: ${Object.keys(obj).join(", ")}`
        );
      }
    }
    if (typeof mod.mixFetch === "function") {
      this.clientFetch = mod.mixFetch;
      return;
    }
    throw new ShieldScanBypassError(
      "MIXNET_INIT_FAILED",
      "nym-mixnet",
      `Failed to initialize @nymproject/mix-fetch (module keys: ${Object.keys(rawMod).join(", ")}). Refusing to fall back to clearnet.`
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
