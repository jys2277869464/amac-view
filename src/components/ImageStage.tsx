import React, { useCallback, useEffect, useRef, useState } from "react";
import type { AdaptiveBarTheme, MediaItem } from "../core/mediaTypes";
import { DEFAULT_DARK_THEME, sampleTopEdgeTheme } from "../core/edgeColorSampler";
import { useResolvedImageSrc } from "../core/useResolvedImageSrc";

interface ImageStageProps {
  item: MediaItem;
  rotationDeg: number;
  onThemeSampled: (theme: AdaptiveBarTheme) => void;
  onHudMessage: (msg: string) => void;
}

const MIN_SCALE = 0.15;
const MAX_SCALE = 16;

export const ImageStage: React.FC<ImageStageProps> = ({
  item,
  rotationDeg,
  onThemeSampled,
  onHudMessage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const resolved = useResolvedImageSrc(item.path, item.ext);

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [item.path]);

  const handleLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img) {
      onThemeSampled(DEFAULT_DARK_THEME);
      return;
    }
    onThemeSampled(sampleTopEdgeTheme(img));
  }, [onThemeSampled]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      const container = containerRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const cursorX = e.clientX - (rect.left + rect.width / 2);
      const cursorY = e.clientY - (rect.top + rect.height / 2);

      const zoomFactor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      setScale((prevScale) => {
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prevScale * zoomFactor));
        const ratio = nextScale / prevScale;

        setOffset((prevOffset) => {
          if (Math.abs(nextScale - 1) < 0.05) {
            return { x: 0, y: 0 };
          }
          return {
            x: cursorX - (cursorX - prevOffset.x) * ratio,
            y: cursorY - (cursorY - prevOffset.y) * ratio,
          };
        });

        onHudMessage(`${Math.round(nextScale * 100)}%`);
        return nextScale;
      });
    },
    [onHudMessage],
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || scale <= 1.01) return;
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setOffset({
      x: dragStartRef.current.ox + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.oy + (e.clientY - dragStartRef.current.y),
    });
  };

  const handleMouseUp = () => setDragging(false);

  const handleDoubleClick = () => {
    if (Math.abs(scale - 1) > 0.06) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
      onHudMessage("适应窗口 · 100%");
    } else {
      setScale(2);
      onHudMessage("200%");
    }
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onDoubleClick={handleDoubleClick}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        cursor: scale > 1.01 ? (dragging ? "grabbing" : "grab") : "default",
      }}
    >
      {resolved.loading && (
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.62)" }}>
          正在解码 {item.ext.toUpperCase()} 图像...
        </div>
      )}
      {!resolved.loading && resolved.error && (
        <div style={{ fontSize: 13, color: "rgba(255,160,150,0.88)" }}>{resolved.error}</div>
      )}
      {resolved.src && (
        <img
          ref={imgRef}
          src={resolved.src}
          alt={item.name}
          crossOrigin="anonymous"
          draggable={false}
          onLoad={handleLoad}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale}) rotate(${rotationDeg}deg)`,
            transformOrigin: "center center",
            transition: dragging ? "none" : "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform",
          }}
        />
      )}
    </div>
  );
};
