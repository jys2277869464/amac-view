import { useEffect, useState } from "react";
import { isBrowserNativeImageExt } from "./mediaTypes";
import { getImagePreviewCmd, mediaFileUrl } from "./tauriBridge";

const previewCache = new Map<string, string>();

export interface ResolvedImageState {
  src: string | null;
  loading: boolean;
  error: string | null;
}

/**
 * Resolves any image path (including TIFF, PSD, HEIC/HEIF, RAW, TGA, EXR, HDR, DDS, JXL)
 * into a displayable WebView URL via zero-overhead passthrough for native formats or
 * 3-tier Rust decoding + disk cache for professional formats.
 */
export function useResolvedImageSrc(path: string | null, ext: string | null): ResolvedImageState {
  const isNative = !!(path && ext && isBrowserNativeImageExt(ext));
  const cached = path ? previewCache.get(path) ?? null : null;

  const [state, setState] = useState<ResolvedImageState>(() => {
    if (!path) return { src: null, loading: false, error: null };
    if (isNative) return { src: mediaFileUrl(path), loading: false, error: null };
    if (cached) return { src: mediaFileUrl(cached), loading: false, error: null };
    return { src: null, loading: true, error: null };
  });

  useEffect(() => {
    if (!path) {
      setState({ src: null, loading: false, error: null });
      return;
    }
    if (ext && isBrowserNativeImageExt(ext)) {
      setState({ src: mediaFileUrl(path), loading: false, error: null });
      return;
    }
    const hit = previewCache.get(path);
    if (hit) {
      setState({ src: mediaFileUrl(hit), loading: false, error: null });
      return;
    }

    let cancelled = false;
    setState({ src: null, loading: true, error: null });

    void getImagePreviewCmd(path)
      .then((resolvedPath) => {
        if (cancelled) return;
        previewCache.set(path, resolvedPath);
        setState({ src: mediaFileUrl(resolvedPath), loading: false, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          src: null,
          loading: false,
          error: typeof err === "string" ? err : err?.message ?? "无法解码该图片格式",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [path, ext]);

  return state;
}
