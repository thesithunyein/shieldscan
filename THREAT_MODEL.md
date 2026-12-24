# Threat Model

## What ShieldScan Protects
- **Operator IP vs. inspected wallets:** Every BSC RPC, opBNB RPC, and off-chain price API request leaves through the Nym mixnet rather than the operator's clearnet IP.
- **DNS metadata:** Hostnames are resolved inside the Nym mix-fetch tunnel rather than the local ISP resolver.
- **Accidental clearnet leaks:** `globalThis.fetch` is wrapped to throw `ShieldScanBypassError` in strict mode, and `node:diagnostics_channel` (`net.client.socket`) records any unexpected outbound port 443 TCP sockets.
- **Dashboard telemetry:** `web/index.html` ships with `Content-Security-Policy: connect-src 'none'`.

## What ShieldScan Does Not Protect
- **On-chain data:** Wallet balances, token approvals, contract bytecode, and transaction histories remain public on BNB Chain and opBNB.
- **OS-level isolation:** The dual-layer guard operates inside the Node.js process. For container-level isolation, run ShieldScan inside a restricted Docker/firewall sandbox.
- **Timing correlation:** Public RPC providers still observe which addresses are queried in the same session.
