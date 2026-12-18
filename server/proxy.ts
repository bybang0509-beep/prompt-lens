import { execFileSync } from "node:child_process";
import { Agent, EnvHttpProxyAgent, setGlobalDispatcher } from "undici";

const NO_PROXY_LIST = "localhost,127.0.0.1,::1";

let activeProxySignature: string | null = null;
let lastWinProxyCheckAt = 0;
let cachedWinProxy: string | null = null;

function normalizeProxyUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Windows Registry may store "http=127.0.0.1:7890;https=127.0.0.1:7890"
  if (trimmed.includes("=")) {
    const entries = trimmed.split(";").map((s) => s.trim());
    const httpsEntry = entries.find((e) => e.toLowerCase().startsWith("https="));
    const httpEntry = entries.find((e) => e.toLowerCase().startsWith("http="));
    const chosen = httpsEntry || httpEntry;
    if (!chosen) return null;
    const val = chosen.split("=").slice(1).join("=").trim();
    return normalizeProxyUrl(val);
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function readWindowsSystemProxy(): string | null {
  if (process.platform !== "win32") return null;

  const now = Date.now();
  if (now - lastWinProxyCheckAt < 10_000) {
    return cachedWinProxy;
  }
  lastWinProxyCheckAt = now;

  try {
    const output = execFileSync(
      "reg",
      [
        "query",
        "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
      ],
      { encoding: "utf8", timeout: 1500, windowsHide: true }
    );

    const enabledMatch = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i.exec(
      output
    );
    const isEnabled =
      enabledMatch !== null && Number.parseInt(enabledMatch[1], 16) !== 0;

    if (!isEnabled) {
      cachedWinProxy = null;
      return null;
    }

    const serverMatch = /ProxyServer\s+REG_SZ\s+(.+)/i.exec(output);
    if (!serverMatch) {
      cachedWinProxy = null;
      return null;
    }

    cachedWinProxy = normalizeProxyUrl(serverMatch[1]);
    return cachedWinProxy;
  } catch {
    cachedWinProxy = null;
    return null;
  }
}

export function resolveEffectiveProxy(overrideProxyUrl?: string): string | null {
  if (overrideProxyUrl?.trim()) {
    return normalizeProxyUrl(overrideProxyUrl);
  }

  const envProxy =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    process.env.ALL_PROXY ||
    process.env.all_proxy;

  if (envProxy?.trim()) {
    return normalizeProxyUrl(envProxy);
  }

  return readWindowsSystemProxy();
}

export function ensureProxyDispatcher(overrideProxyUrl?: string): string | null {
  const effective = resolveEffectiveProxy(overrideProxyUrl);
  const sig = effective ?? "__DIRECT__";

  if (sig === activeProxySignature) {
    return effective;
  }

  if (effective) {
    const agent = new EnvHttpProxyAgent({
      httpProxy: effective,
      httpsProxy: effective,
      noProxy: process.env.NO_PROXY || NO_PROXY_LIST,
    });
    setGlobalDispatcher(agent);
    activeProxySignature = sig;
    console.log(`[PromptLens Proxy] Routing outbound HTTPS via ${effective}`);
  } else {
    setGlobalDispatcher(new Agent());
    activeProxySignature = sig;
    console.log("[PromptLens Proxy] Using direct outbound connection");
  }

  return effective;
}
