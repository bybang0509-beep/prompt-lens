import dns from "node:dns/promises";
import net from "node:net";

const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12MB
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/heic",
  "image/heif",
  "image/tiff",
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (normalized.startsWith("fe80:")) return true; // Link-local
    return false;
  }
  return true;
}

async function assertPublicHost(hostname: string): Promise<void> {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    throw new Error("Blocked private or local hostname.");
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new Error("Blocked private IP address.");
    }
    return;
  }

  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (records.length === 0) {
    throw new Error("Unable to resolve image hostname.");
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error("Blocked URL resolving to private network address.");
    }
  }
}

export async function fetchPublicImageAsBase64(rawUrl: string): Promise<{
  base64: string;
  mimeType: string;
  byteLength: number;
}> {
  let currentUrl = new URL(rawUrl);

  for (let redirects = 0; redirects < 4; redirects++) {
    if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
      throw new Error("Only http and https image URLs are supported.");
    }

    await assertPublicHost(currentUrl.hostname);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);

    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "PromptLens-ImageFetcher/1.0",
          Accept: "image/*",
        },
      });
    } finally {
      clearTimeout(timeout);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new Error("Redirect response missing Location header.");
      }
      currentUrl = new URL(location, currentUrl);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Failed to fetch image URL (HTTP ${res.status}).`);
    }

    const contentTypeHeader = res.headers.get("content-type") ?? "";
    const mimeType = contentTypeHeader.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new Error(
        `URL did not return a supported image type (got "${mimeType || "unknown"}").`
      );
    }

    const contentLengthHeader = res.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number.parseInt(contentLengthHeader, 10);
      if (!Number.isNaN(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
        throw new Error("Image exceeds the 12MB size limit.");
      }
    }

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error("Downloaded image is empty.");
    }
    if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      throw new Error("Image exceeds the 12MB size limit.");
    }

    return {
      base64: Buffer.from(arrayBuffer).toString("base64"),
      mimeType,
      byteLength: arrayBuffer.byteLength,
    };
  }

  throw new Error("Too many redirects while fetching image URL.");
}

export function normalizeBase64Image(input: {
  imageBase64: string;
  mimeType?: string;
}): { base64: string; mimeType: string } {
  let raw = input.imageBase64.trim();
  let mimeType = input.mimeType?.trim().toLowerCase() || "image/png";

  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/i.exec(raw);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    raw = dataUrlMatch[2];
  }

  if (mimeType === "image/jpg") {
    mimeType = "image/jpeg";
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error(
      `Unsupported image format "${mimeType}". Supported: PNG, JPG, WEBP, GIF, BMP, HEIC.`
    );
  }

  const estimatedBytes = Math.floor((raw.length * 3) / 4);
  if (estimatedBytes === 0) {
    throw new Error("Image payload is empty.");
  }
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds the 12MB size limit.");
  }

  return { base64: raw, mimeType };
}
