import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid } from "lucide-react";
import type { DirectoryPayload } from "../core/mediaTypes";
import { ImagePreloader } from "../core/imagePreloader";
import {
  getInitialPayload,
  hideQuickLookCmd,
  listenEvent,
  mediaFileUrl,
  promoteQuickLookToMainCmd,
} from "../core/tauriBridge";
import { AudioCard } from "./AudioCard";
import { VideoStage } from "./VideoStage";

const MIN_QL_SCALE = 0.22;
const MAX_QL_SCALE = 12;

/**
 * Pure desktop floating Quick Look overlay:
 * Spans the active monitor transparently with whisper-soft frosted desktop blur behind it.
 * ONLY the image/video/audio itself floats in mid-air with ZERO frame or box.
 * Exit effortlessly via Space (all media types), right-click anywhere, click outside, or Esc.
 * Mouse wheel zooms the floating image freely right over the desktop; double-click promotes to Main Window.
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

  const dismiss = useCallback(() => {
    setPayload(null);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    void hideQuickLookCmd();
  }, []);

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

  const currentItem = payload?.items[index] ?? null;

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    if (!payload) return;
    const urls = payload.items.map((it) => (it.kind === "image" ? mediaFileUrl(it.path) : ""));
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
        void promoteQuickLookToMainCmd(currentItem.path);
        return;
      }
      if (e.key === "0" && currentItem.kind === "image") {
        e.preventDefault();
        setScale(1);
        setOffset({ x: 0, y: 0 });
        showHud("100%");
        return;
      }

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
        <img
          src={mediaFileUrl(currentItem.path)}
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

      {/* Auto-hiding minimal floating action pill so Masonry Gallery is always 1 click away */}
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
          进入瀑布流图库 ({payload?.items.length ?? 1})
        </button>
        <span style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.56)", whiteSpace: "nowrap" }}>
          滚轮缩放 · 空格/右键收回
        </span>
      </div>

      {hud && <div className="al-hud-pill" style={{ bottom: 72 }}>{hud}</div>}
    </div>
  );
};
