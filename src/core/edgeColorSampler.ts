import type { AdaptiveBarTheme } from "./mediaTypes";

export const DEFAULT_DARK_THEME: AdaptiveBarTheme = {
  barBg: "rgba(22, 22, 26, 0.72)",
  borderColor: "rgba(255, 255, 255, 0.06)",
  fgColor: "rgba(255, 255, 255, 0.88)",
  mutedFgColor: "rgba(255, 255, 255, 0.34)",
  hoverBg: "rgba(255, 255, 255, 0.14)",
  isDark: true,
};

const SAMPLE_W = 48;
const SAMPLE_H = 16;
const TOP_STRIP_RATIO = 0.12;
const ALPHA_THRESHOLD = 20;
const CHROMA_MUTE = 0.2;
const BG_ALPHA = 0.74;

function clamp255(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

function muteChroma(r: number, g: number, b: number): [number, number, number] {
  const gray = 0.299 * r + 0.587 * g + 0.114 * b;
  return [
    clamp255(r + (gray - r) * CHROMA_MUTE),
    clamp255(g + (gray - g) * CHROMA_MUTE),
    clamp255(b + (gray - b) * CHROMA_MUTE),
  ];
}

export function themeFromRgb(r: number, g: number, b: number): AdaptiveBarTheme {
  const [mr, mg, mb] = muteChroma(clamp255(r), clamp255(g), clamp255(b));
  const lum = relativeLuminance(mr, mg, mb);
  const isDark = lum < 0.42;

  const barBg = `rgba(${Math.round(mr)}, ${Math.round(mg)}, ${Math.round(mb)}, ${BG_ALPHA})`;

  if (isDark) {
    return {
      barBg,
      borderColor: "rgba(255, 255, 255, 0.07)",
      fgColor: "rgba(255, 255, 255, 0.88)",
      mutedFgColor: "rgba(255, 255, 255, 0.34)",
      hoverBg: "rgba(255, 255, 255, 0.14)",
      isDark: true,
    };
  }

  return {
    barBg,
    borderColor: "rgba(0, 0, 0, 0.07)",
    fgColor: "rgba(18, 18, 22, 0.86)",
    mutedFgColor: "rgba(18, 18, 22, 0.34)",
    hoverBg: "rgba(0, 0, 0, 0.09)",
    isDark: false,
  };
}

function getSourceDimensions(
  source: HTMLImageElement | HTMLVideoElement,
): { w: number; h: number } | null {
  if (source instanceof HTMLImageElement) {
    const w = source.naturalWidth || source.width;
    const h = source.naturalHeight || source.height;
    return w > 0 && h > 0 ? { w, h } : null;
  }
  const w = source.videoWidth;
  const h = source.videoHeight;
  return w > 0 && h > 0 ? { w, h } : null;
}

export function sampleTopEdgeTheme(
  source: HTMLImageElement | HTMLVideoElement,
): AdaptiveBarTheme {
  const dims = getSourceDimensions(source);
  if (!dims) return DEFAULT_DARK_THEME;

  const stripH = Math.max(1, Math.floor(dims.h * TOP_STRIP_RATIO));

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null;
  try {
    canvas = document.createElement("canvas");
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  } catch {
    return DEFAULT_DARK_THEME;
  }
  if (!ctx) return DEFAULT_DARK_THEME;

  try {
    ctx.drawImage(source, 0, 0, dims.w, stripH, 0, 0, SAMPLE_W, SAMPLE_H);
  } catch {
    return DEFAULT_DARK_THEME;
  }

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
  } catch {
    return DEFAULT_DARK_THEME;
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumW = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < ALPHA_THRESHOLD) continue;
    const w = a / 255;
    sumR += data[i] * w;
    sumG += data[i + 1] * w;
    sumB += data[i + 2] * w;
    sumW += w;
  }

  if (sumW <= 0) return DEFAULT_DARK_THEME;

  return themeFromRgb(sumR / sumW, sumG / sumW, sumB / sumW);
}
