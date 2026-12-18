export interface ProcessedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: string;
  thumbnailDataUrl: string;
  fileName?: string;
}

const STANDARD_RATIOS: Array<{ label: string; value: number }> = [
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "3:4", value: 3 / 4 },
  { label: "16:9", value: 16 / 9 },
  { label: "9:16", value: 9 / 16 },
  { label: "3:2", value: 3 / 2 },
  { label: "2:3", value: 2 / 3 },
  { label: "4:5", value: 4 / 5 },
  { label: "5:4", value: 5 / 4 },
  { label: "21:9", value: 21 / 9 },
];

const DIRECTLY_SUPPORTED_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function computeAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return "1:1";
  const actual = width / height;
  let best = STANDARD_RATIOS[0];
  let minDiff = Math.abs(actual - best.value);
  for (const ratio of STANDARD_RATIOS) {
    const diff = Math.abs(actual - ratio.value);
    if (diff < minDiff) {
      minDiff = diff;
      best = ratio;
    }
  }
  if (minDiff / actual < 0.08) {
    return best.label;
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height);
  const w = Math.round(width / d);
  const h = Math.round(height / d);
  if (w <= 30 && h <= 30) {
    return `${w}:${h}`;
  }
  return best.label;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法解析该图片文件"));
    img.src = src;
  });
}

function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(blob);
  });
}

function renderScaledDataUrl(
  img: HTMLImageElement,
  maxEdge: number,
  mimeType: string,
  quality: number
): string {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL(mimeType, quality);
}

export async function processImageBlob(
  blob: Blob,
  fileName?: string
): Promise<ProcessedImage> {
  const rawDataUrl = await fileToDataUrl(blob);
  const img = await loadImageElement(rawDataUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const aspectRatio = computeAspectRatioLabel(width, height);

  let finalDataUrl = rawDataUrl;
  let mimeType = (blob.type || "").trim().toLowerCase();
  if (mimeType === "image/jpg") mimeType = "image/jpeg";

  // Convert non-standard formats (e.g. AVIF, BMP, SVG, ICO) or oversized images into clean PNG/JPEG/WEBP
  const needsFormatConvert = !DIRECTLY_SUPPORTED_MIMES.has(mimeType);
  const needsResize =
    blob.size > 4.5 * 1024 * 1024 || Math.max(width, height) > 2048;

  if (needsFormatConvert || needsResize) {
    const outMime = needsFormatConvert
      ? blob.size > 4.5 * 1024 * 1024
        ? "image/jpeg"
        : "image/png"
      : mimeType === "image/png"
        ? "image/webp"
        : "image/jpeg";
    const scaled = renderScaledDataUrl(img, 2048, outMime, 0.92);
    if (scaled) {
      finalDataUrl = scaled;
      mimeType = outMime;
    }
  }

  const base64 = finalDataUrl.split(",")[1] || "";
  const thumbnailDataUrl =
    renderScaledDataUrl(img, 180, "image/webp", 0.78) || finalDataUrl;

  return {
    dataUrl: finalDataUrl,
    base64,
    mimeType,
    width,
    height,
    aspectRatio,
    thumbnailDataUrl,
    fileName,
  };
}

export async function processDataUrl(
  dataUrl: string,
  fileName?: string
): Promise<ProcessedImage> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return processImageBlob(blob, fileName);
}
