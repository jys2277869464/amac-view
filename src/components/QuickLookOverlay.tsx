import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { isBrowserNativeImageExt, type DirectoryPayload } from "../core/mediaTypes";
import { ImagePreloader } from "../core/imagePreloader";
import { useResolvedImageSrc } from "../core/useResolvedImageSrc";
import {
  getInitialPayload,
  hideQuickLookCmd,
  listenEvent,
  mediaFileUrl,
  openWithDefaultAppCmd,
  promoteQuickLookToMainCmd,
} from "../core/tauriBridge";
import { AudioCard } from "./AudioCard";
import { DocxPreviewCard } from "./DocxPreviewCard";
import { FolderPreviewCard } from "./FolderPreviewCard";
import { PdfPreviewCard } from "./PdfPreviewCard";
import { TextPreviewCard } from "./TextPreviewCard";
import { UnknownFileCard } from "./UnknownFileCard";
import { VideoStage } from "./VideoStage";

const MIN_QL_SCALE = 0.22;
const MAX_QL_SCALE = 12;

/**
 * Pure desktop floating Quick Look overlay (macOS parity):
 * - Images/Videos/Audio float borderlessly over whisper-soft frosted desktop blur.
 * - TXT/Code, Markdown, PDF, Word (.docx), Folders, and Unknown files open in sleek frosted glass cards.
 * - Navigating with arrow keys synchronizes the real Windows Explorer / Desktop selection in real time,
 *   so dismissing Quick Look leaves the Explorer highlight right on the item you navigated to.
 */
export const QuickLookOverlay: React.FC = () => {
  const [payload, setPayload] = useState<DirectoryPayload | null>(null);
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  const [seekSignal, setSeekSignal] = useState<{ seq: number; deltaSec: number }>({
    seq: 0,
    deltaSec: 0,
  });
  const [frameSignal, setFrameSignal] = useState<{ seq: number; direction: -1 | 1 }>({
    seq: 0,
    direction: 1,
  });
  const [hud, setHud] = useState<string | null>(null);
  const [barVisible, setBarVisible] = useState(true);
  const hudTimerRef = useRef<number | null>(null);
  const barTimerRef = useRef<number | null>(null);

  const preloader = useMemo(() => new ImagePreloader(16), []);

  const bumpBar = useCallback(() => {
    setBarVisible(true);
    if (barTimerRef.current) window.clearTimeout(barTimerRef.current);
    barTimerRef.current = window.setTimeout(() => setBarVisible(false), 2200);
  }, []);

  const showHud = useCallback((msg: string) => {
    setHud(msg);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHud(null), 900);
  }, []);

  const currentItem = payload?.items[index] ?? null;
  const resolvedImage = useResolvedImageSrc(
    currentItem?.kind === "image" ? currentItem.path : null,
    currentItem?.kind === "image" ? currentItem.ext : null,
  );

  const dismiss = useCallback(() => {
    const activePath = currentItem?.path ?? null;
    setPayload(null);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    void hideQuickLookCmd(activePath);
  }, [currentItem?.path]);

  useEffect(() => {
    void getInitialPayload("quicklook").then((p) => {
      if (p) {
        setPayload(p);
        setIndex(p.activeIndex);
      }
    });

    let unlistenOpen: (() => void) | undefined;
    let unlistenClose: (() => void) | undefined;

    void listenEvent<DirectoryPayload>("auralook://open-quicklook", (p) => {
      setPayload(p);
      setIndex(p.activeIndex);
      setScale(1);
      setOffset({ x: 0, y: 0 });
      window.focus();
    }).then((fn) => {
      unlistenOpen = fn;
    });

    void listenEvent<void>("auralook://close-quicklook", () => {
      setPayload(null);
      setScale(1);
      setOffset({ x: 0, y: 0 });
    }).then((fn) => {
      unlistenClose = fn;
    });

    return () => {
      unlistenOpen?.();
      unlistenClose?.();
    };
  }, []);

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    if (!payload) return;
    const urls = payload.items.map((it) =>
      it.kind === "image" && isBrowserNativeImageExt(it.ext) ? mediaFileUrl(it.path) : "",
    );
    preloader.preloadNeighbors(urls, index, 2);
  }, [currentItem?.path, payload, index, preloader]);

  const stepItem = useCallback(
    (delta: number) => {
      if (!payload || payload.items.length <= 1) return;
      setIndex((prev) => (prev + delta + payload.items.length) % payload.items.length);
    },
    [payload],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentItem) return;
      const isSpace = e.code === "Space" || e.key === " " || e.keyCode === 32;

      if (e.key === "Escape" || isSpace) {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (
          currentItem.kind === "image" ||
          currentItem.kind === "video" ||
          currentItem.kind === "audio" ||
          currentItem.kind === "folder"
        ) {
          void promoteQuickLookToMainCmd(currentItem.path, currentItem.kind === "folder");
        } else {
          void openWithDefaultAppCmd(currentItem.path);
          dismiss();
        }
        return;
      }
      if (e.key === "0" && currentItem.kind === "image") {
        e.preventDefault();
        setScale(1);
        setOffset({ x: 0, y: 0 });
        showHud("100%");
        return;
      }

      const isScrollableDoc =
        currentItem.kind === "text" ||
        currentItem.kind === "markdown" ||
        currentItem.kind === "pdf" ||
        currentItem.kind === "docx";

      if (currentItem.kind === "video") {
        if (e.key === "ArrowLeft" || e.code === "Numpad4") {
          e.preventDefault();
          setSeekSignal((s) => ({ seq: s.seq + 1, deltaSec: -5 }));
          return;
        }
        if (e.key === "ArrowRight" || e.code === "Numpad6") {
          e.preventDefault();
          setSeekSignal((s) => ({ seq: s.seq + 1, deltaSec: 5 }));
          return;
        }
        if (e.key === "[" || e.key === "【") {
          e.preventDefault();
          setFrameSignal((s) => ({ seq: s.seq + 1, direction: -1 }));
          return;
        }
        if (e.key === "]" || e.key === "】") {
          e.preventDefault();
          setFrameSignal((s) => ({ seq: s.seq + 1, direction: 1 }));
          return;
        }
        if (e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          stepItem(-1);
          return;
        }
        if (e.key === "ArrowDown" || e.key === "PageDown") {
          e.preventDefault();
          stepItem(1);
          return;
        }
      } else if (isScrollableDoc) {
        // Keep ArrowUp/ArrowDown free for scrolling long documents; ArrowLeft/ArrowRight navigate items
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepItem(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          stepItem(1);
        }
      } else {
        if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          stepItem(-1);
        } else if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") {
          e.preventDefault();
          stepItem(1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [currentItem, stepItem, dismiss, showHud]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!currentItem || currentItem.kind !== "image") return;
      e.preventDefault();
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const cursorX = e.clientX - cx;
      const cursorY = e.clientY - cy;

      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setScale((prev) => {
        const next = Math.min(MAX_QL_SCALE, Math.max(MIN_QL_SCALE, prev * factor));
        const ratio = next / prev;
        setOffset((prevOff) => {
          if (Math.abs(next - 1) < 0.05) return { x: 0, y: 0 };
          return {
            x: cursorX - (cursorX - prevOff.x) * ratio,
            y: cursorY - (cursorY - prevOff.y) * ratio,
          };
        });
        showHud(`${Math.round(next * 100)}%`);
        return next;
      });
    },
    [currentItem, showHud],
  );

  if (!currentItem) {
    return <div className="al-ql-root" />;
  }

  const isVisualMedia =
    currentItem.kind === "image" ||
    currentItem.kind === "video" ||
    currentItem.kind === "audio";

  const visualMediaCount =
    payload?.items.filter(
      (i) => i.kind === "image" || i.kind === "video" || i.kind === "audio",
    ).length ?? 0;

  return (
    <div
      className="al-ql-root"
      onWheel={handleWheel}
      onContextMenu={(e) => {
        // Right-click anywhere dismisses Quick Look effortlessly without moving mouse
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          dismiss();
        }
      }}
      onMouseMove={(e) => {
        bumpBar();
        if (!dragging) return;
        setOffset({
          x: dragRef.current.ox + (e.clientX - dragRef.current.x),
          y: dragRef.current.oy + (e.clientY - dragRef.current.y),
        });
      }}
      onMouseUp={() => setDragging(false)}
      onMouseLeave={() => setDragging(false)}
    >
      {currentItem.kind === "image" && (
        <>
          {resolvedImage.loading && (
            <div className="al-ql-loading-pill" onClick={(e) => e.stopPropagation()}>
              正在解码 {currentItem.ext.toUpperCase()} 高清图像...
            </div>
          )}
          {!resolvedImage.loading && resolvedImage.error && (
            <UnknownFileCard item={currentItem} />
          )}
          {resolvedImage.src && (
            <img
              src={resolvedImage.src}
              alt={currentItem.name}
              className="al-ql-floating-img"
              draggable={false}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  // Middle-click resets zoom cleanly
                  e.preventDefault();
                  setScale(1);
                  setOffset({ x: 0, y: 0 });
                  showHud("100%");
                  return;
                }
                if (e.button !== 0) return;
                e.stopPropagation();
                setDragging(true);
                dragRef.current = {
                  x: e.clientX,
                  y: e.clientY,
                  ox: offset.x,
                  oy: offset.y,
                };
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                void promoteQuickLookToMainCmd(currentItem.path);
              }}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                transition: dragging ? "none" : "transform 120ms cubic-bezier(0.22, 1, 0.36, 1)",
                cursor: dragging ? "grabbing" : "grab",
              }}
            />
          )}
        </>
      )}

      {currentItem.kind === "video" && (
        <div
          className="al-ql-floating-video"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            void promoteQuickLookToMainCmd(currentItem.path);
          }}
        >
          <VideoStage
            item={currentItem}
            autoPlay
            togglePlaySignal={0}
            seekDeltaSignal={seekSignal}
            frameStepSignal={frameSignal}
            onHudMessage={showHud}
          />
        </div>
      )}

      {currentItem.kind === "audio" && (
        <div onClick={(e) => e.stopPropagation()}>
          <AudioCard item={currentItem} autoPlay togglePlaySignal={0} compact />
        </div>
      )}

      {(currentItem.kind === "text" || currentItem.kind === "markdown") && (
        <TextPreviewCard item={currentItem} onHudMessage={showHud} />
      )}

      {currentItem.kind === "pdf" && (
        <PdfPreviewCard item={currentItem} onHudMessage={showHud} />
      )}

      {currentItem.kind === "docx" && <DocxPreviewCard item={currentItem} />}

      {currentItem.kind === "folder" && <FolderPreviewCard item={currentItem} />}

      {currentItem.kind === "unknown" && <UnknownFileCard item={currentItem} />}

      {/* Auto-hiding minimal floating action pill for visual media so Masonry Gallery is always 1 click away */}
      {isVisualMedia && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            if (barTimerRef.current) window.clearTimeout(barTimerRef.current);
            setBarVisible(true);
          }}
          style={{
            position: "absolute",
            bottom: 24,
            left: "50%",
            transform: `translate(-50%, ${barVisible ? "0px" : "8px"})`,
            opacity: barVisible ? 1 : 0,
            pointerEvents: barVisible ? "auto" : "none",
            transition: "opacity 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "5px 12px 5px 8px",
            borderRadius: 999,
            background: "rgba(18, 20, 26, 0.68)",
            backdropFilter: "blur(22px) saturate(160%)",
            WebkitBackdropFilter: "blur(22px) saturate(160%)",
            border: "0.5px solid rgba(255, 255, 255, 0.16)",
            boxShadow: "0 14px 36px rgba(0, 0, 0, 0.44)",
            zIndex: 40,
          }}
        >
          <button
            type="button"
            onClick={() => void promoteQuickLookToMainCmd(currentItem.path, true)}
            style={{
              appearance: "none",
              border: "none",
              background: "rgba(255, 255, 255, 0.14)",
              color: "rgba(255, 255, 255, 0.95)",
              fontSize: 11.5,
              fontWeight: 500,
              padding: "4px 10px",
              borderRadius: 999,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <LayoutGrid size={12} />
            进入瀑布流图库 ({visualMediaCount || 1})
          </button>
          <span style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.56)", whiteSpace: "nowrap" }}>
            滚轮缩放 · 方向键切图同步选框 · 空格/右键收回
          </span>
        </div>
      )}

      {hud && <div className="al-hud-pill" style={{ bottom: 72 }}>{hud}</div>}
    </div>
  );
};
