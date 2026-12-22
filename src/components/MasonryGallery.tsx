import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Music,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { MediaItem, MediaKind, SortDirection, SortField } from "../core/mediaTypes";
import { computeMasonryLayout, findNeighborIndex, getVisibleBoxes } from "../core/masonryLayout";
import {
  filterMediaItems,
  formatDuration,
  formatFileSize,
  groupMediaByTimeline,
  sortMediaItems,
} from "../core/mediaSort";
import {
  getImageThumbnailCmd,
  mediaFileUrl,
  probeVideoMetaCmd,
  type VideoMetaResult,
} from "../core/tauriBridge";

interface MasonryGalleryProps {
  directory: string;
  items: MediaItem[];
  selectedPath: string | null;
  fromExplorerOrder: boolean;
  isActive: boolean;
  defaultColWidth?: number;
  onSelectPath: (path: string) => void;
  onOpenViewer: (path: string) => void;
  onOpenFolder?: () => void;
  onContextMenuItem?: (item: MediaItem, x: number, y: number) => void;
}

const DEFAULT_VIDEO_ASPECT = 16 / 9;
const DEFAULT_AUDIO_ASPECT = 1.25;

const thumbUrlCache = new Map<string, string>();
const videoMetaCache = new Map<string, VideoMetaResult>();

interface GalleryCardProps {
  item: MediaItem;
  selected: boolean;
  style: React.CSSProperties;
  onSelect: () => void;
  onOpen: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onAspectDiscovered: (path: string, aspect: number) => void;
}

const GalleryCard: React.FC<GalleryCardProps> = React.memo(
  ({ item, selected, style, onSelect, onOpen, onContextMenu, onAspectDiscovered }) => {
    const [hovering, setHovering] = useState(false);
    const [imgLoaded, setImgLoaded] = useState(() => thumbUrlCache.has(item.path));
    const [thumbPath, setThumbPath] = useState<string | null>(
      () => thumbUrlCache.get(item.path) ?? item.thumbnailPath ?? null,
    );
    const [videoMeta, setVideoMeta] = useState<VideoMetaResult | null>(
      () => videoMetaCache.get(item.path) ?? null,
    );

    useEffect(() => {
      if (item.kind !== "image") return;
      if (thumbUrlCache.has(item.path)) {
        setThumbPath(thumbUrlCache.get(item.path)!);
        return;
      }
      let cancelled = false;
      void getImageThumbnailCmd(item.path)
        .then((resolved) => {
          if (cancelled) return;
          thumbUrlCache.set(item.path, resolved);
          setThumbPath(resolved);
        })
        .catch(() => {
          if (!cancelled) setThumbPath(item.path);
        });
      return () => {
        cancelled = true;
      };
    }, [item.path, item.kind]);

    useEffect(() => {
      if (item.kind !== "video") return;
      const existing = videoMetaCache.get(item.path);
      if (existing) {
        setVideoMeta(existing);
        if (existing.width && existing.height) {
          onAspectDiscovered(item.path, existing.width / existing.height);
        }
        return;
      }
      let cancelled = false;
      void probeVideoMetaCmd(item.path)
        .then((meta) => {
          if (cancelled) return;
          videoMetaCache.set(item.path, meta);
          setVideoMeta(meta);
          if (meta.width && meta.height) {
            onAspectDiscovered(item.path, meta.width / meta.height);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [item.path, item.kind, onAspectDiscovered]);

    const posterSrc = videoMeta?.thumbnailPath ? mediaFileUrl(videoMeta.thumbnailPath) : null;
    const durationLabel = videoMeta?.durationSec
      ? formatDuration(videoMeta.durationSec)
      : item.ext.toUpperCase();

    return (
      <div
        className={`al-masonry-card ${selected ? "is-selected" : ""}`}
        style={style}
        onClick={onSelect}
        onDoubleClick={onOpen}
        onContextMenu={onContextMenu}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
      >
        {item.kind === "image" && (
          <img
            src={mediaFileUrl(thumbPath ?? item.path)}
            alt={item.name}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={(e) => {
              setImgLoaded(true);
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0 && (!item.width || !item.height)) {
                onAspectDiscovered(item.path, el.naturalWidth / el.naturalHeight);
              }
            }}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
              opacity: imgLoaded ? 1 : 0.25,
              transition: "opacity 180ms ease",
            }}
          />
        )}

        {item.kind === "video" && (
          <>
            {hovering ? (
              <video
                src={mediaFileUrl(item.path)}
                autoPlay
                muted
                loop
                playsInline
                poster={posterSrc ?? undefined}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                  background: "#121318",
                }}
              />
            ) : posterSrc ? (
              <img
                src={posterSrc}
                alt={item.name}
                loading="lazy"
                decoding="async"
                draggable={false}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                  background: "#121318",
                }}
              />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background:
                    "linear-gradient(145deg, rgba(36, 40, 52, 0.72), rgba(16, 17, 22, 0.9))",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Film size={24} color="rgba(255,255,255,0.32)" />
              </div>
            )}
            <span className="al-card-badge">
              <Film size={10} />
              {hovering ? "预览中" : durationLabel}
            </span>
          </>
        )}

        {item.kind === "audio" && (
          <div
            style={{
              width: "100%",
              height: "100%",
              background:
                "linear-gradient(145deg, rgba(64, 78, 118, 0.34), rgba(24, 26, 36, 0.85))",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              padding: 16,
              border: "0.5px solid rgba(255,255,255,0.08)",
              borderRadius: 10,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: "rgba(255,255,255,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Music size={20} color="rgba(210, 228, 255, 0.9)" />
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: "rgba(255,255,255,0.78)",
                textAlign: "center",
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {item.name}
            </div>
            <span className="al-card-badge">{item.ext.toUpperCase()}</span>
          </div>
        )}

        <div className="al-card-overlay">
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 500,
              color: "rgba(255,255,255,0.94)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {item.name}
          </div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.58)", marginTop: 2 }}>
            {item.width && item.height
              ? `${item.width}×${item.height} · `
              : videoMeta?.width && videoMeta?.height
                ? `${videoMeta.width}×${videoMeta.height} · `
                : ""}
            {formatFileSize(item.size)}
          </div>
        </div>
      </div>
    );
  },
);

export const MasonryGallery: React.FC<MasonryGalleryProps> = ({
  directory,
  items,
  selectedPath,
  fromExplorerOrder,
  isActive,
  defaultColWidth = 235,
  onSelectPath,
  onOpenViewer,
  onOpenFolder,
  onContextMenuItem,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [containerWidth, setContainerWidth] = useState(1100);
  const [viewportHeight, setViewportHeight] = useState(720);
  const [scrollTop, setScrollTop] = useState(0);
  const [targetColWidth, setTargetColWidth] = useState(defaultColWidth);
  const [kindFilter, setKindFilter] = useState<"all" | MediaKind>("all");
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<SortField>(fromExplorerOrder ? "explorer" : "name");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [timelineMode, setTimelineMode] = useState(false);
  const [discoveredAspects, setDiscoveredAspects] = useState<Record<string, number>>({});

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setContainerWidth(el.clientWidth);
      setViewportHeight(el.clientHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleAspectDiscovered = useCallback((path: string, aspect: number) => {
    setDiscoveredAspects((prev) => {
      if (prev[path] && Math.abs(prev[path] - aspect) < 0.02) return prev;
      return { ...prev, [path]: aspect };
    });
  }, []);

  const displayedItems = useMemo(() => {
    const filtered = filterMediaItems(items, kindFilter, query);
    return sortMediaItems(filtered, sortField, sortDir);
  }, [items, kindFilter, query, sortField, sortDir]);

  const layout = useMemo(() => {
    const layoutItems = displayedItems.map((it) => {
      let aspect = discoveredAspects[it.path];
      if (!aspect) {
        if (it.width && it.height && it.height > 0) {
          aspect = it.width / it.height;
        } else if (it.kind === "video") {
          aspect = DEFAULT_VIDEO_ASPECT;
        } else if (it.kind === "audio") {
          aspect = DEFAULT_AUDIO_ASPECT;
        } else {
          aspect = 1.33;
        }
      }
      return { id: it.path, aspectRatio: aspect };
    });

    return computeMasonryLayout(layoutItems, {
      containerWidth,
      targetColumnWidth: targetColWidth,
      gap: 14,
      paddingX: 20,
      paddingTop: 18,
      paddingBottom: 36,
      minColumns: 2,
      maxColumns: 9,
    });
  }, [displayedItems, discoveredAspects, containerWidth, targetColWidth]);

  const visibleBoxes = useMemo(
    () => getVisibleBoxes(layout.boxes, scrollTop, viewportHeight, 480),
    [layout.boxes, scrollTop, viewportHeight],
  );

  const selectedIndex = useMemo(
    () => displayedItems.findIndex((i) => i.path === selectedPath),
    [displayedItems, selectedPath],
  );

  useEffect(() => {
    if (!isActive || timelineMode || selectedIndex < 0) return;
    const box = layout.boxes[selectedIndex];
    const el = scrollRef.current;
    if (!box || !el) return;
    const boxTop = box.y;
    const boxBottom = box.y + box.height;
    if (boxTop < el.scrollTop + 40 || boxBottom > el.scrollTop + el.clientHeight - 40) {
      el.scrollTo({
        top: Math.max(0, boxTop - el.clientHeight * 0.28),
        behavior: "smooth",
      });
    }
  }, [isActive, selectedIndex, layout.boxes, timelineMode]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.target instanceof HTMLInputElement && e.target.type === "search") {
        if (e.key === "Escape") {
          setQuery("");
          e.target.blur();
        }
        return;
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (timelineMode) return;
      if (e.target instanceof HTMLSelectElement) return;

      let dir: "left" | "right" | "up" | "down" | null = null;
      if (e.key === "ArrowLeft") dir = "left";
      else if (e.key === "ArrowRight") dir = "right";
      else if (e.key === "ArrowUp") dir = "up";
      else if (e.key === "ArrowDown") dir = "down";
      else if (e.key === "Enter" && selectedPath) {
        e.preventDefault();
        onOpenViewer(selectedPath);
        return;
      }

      if (!dir) return;
      e.preventDefault();
      if (displayedItems.length === 0) return;
      const baseIdx = selectedIndex >= 0 ? selectedIndex : 0;
      const nextIdx = findNeighborIndex(layout.boxes, baseIdx, dir);
      if (nextIdx >= 0 && displayedItems[nextIdx]) {
        onSelectPath(displayedItems[nextIdx].path);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    timelineMode,
    displayedItems,
    selectedIndex,
    selectedPath,
    layout.boxes,
    onSelectPath,
    onOpenViewer,
  ]);

  const timelineGroups = useMemo(
    () => (timelineMode ? groupMediaByTimeline(displayedItems) : []),
    [timelineMode, displayedItems],
  );

  const folderLabel = directory.split(/[\\/]/).filter(Boolean).pop() || directory;

  return (
    <div className="al-gallery-root">
      <div className="al-gallery-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          {onOpenFolder && (
            <button
              type="button"
              className="al-icon-btn"
              style={{ width: 26, height: 26, color: "rgba(255,255,255,0.68)" }}
              onClick={onOpenFolder}
              title="切换文件夹"
            >
              <FolderOpen size={14} />
            </button>
          )}
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "rgba(255,255,255,0.9)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: 180,
            }}
            title={directory}
          >
            {folderLabel}
          </span>
          <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.42)", whiteSpace: "nowrap" }}>
            {displayedItems.length} 项
          </span>

          <div className="al-pill-group">
            {(
              [
                ["all", "全部"],
                ["image", "图片"],
                ["video", "视频"],
                ["audio", "音频"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`al-pill-btn ${kindFilter === k ? "active" : ""}`}
                onClick={() => setKindFilter(k)}
              >
                {k === "image" && <ImageIcon size={11} />}
                {k === "video" && <Film size={11} />}
                {k === "audio" && <Music size={11} />}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* Quick filter search pill (Ctrl+F or /) */}
          <div
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              background: "rgba(255,255,255,0.05)",
              border: "0.5px solid rgba(255,255,255,0.09)",
              borderRadius: 7,
              padding: "0 7px",
              height: 26,
            }}
          >
            <Search size={11.5} color="rgba(255,255,255,0.42)" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选文件名…"
              style={{
                width: 108,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "rgba(255,255,255,0.88)",
                fontSize: 11.5,
                paddingLeft: 6,
                userSelect: "text",
                WebkitUserSelect: "text",
              }}
            />
            {query && (
              <button
                type="button"
                className="al-icon-btn"
                style={{ width: 16, height: 16 }}
                onClick={() => setQuery("")}
                title="清空筛选"
              >
                <X size={11} />
              </button>
            )}
          </div>

          <div className="al-pill-group">
            <button
              type="button"
              className={`al-pill-btn ${!timelineMode ? "active" : ""}`}
              onClick={() => setTimelineMode(false)}
              title="Eagle 瀑布流视图"
            >
              <LayoutGrid size={12} />
              瀑布流
            </button>
            <button
              type="button"
              className={`al-pill-btn ${timelineMode ? "active" : ""}`}
              onClick={() => setTimelineMode(true)}
              title="时间线视图"
            >
              <Calendar size={12} />
              时间线
            </button>
          </div>

          <select
            value={`${sortField}:${sortDir}`}
            onChange={(e) => {
              const [f, d] = e.target.value.split(":") as [SortField, SortDirection];
              setSortField(f);
              setSortDir(d);
              e.currentTarget.blur();
            }}
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "0.5px solid rgba(255,255,255,0.1)",
              color: "rgba(255,255,255,0.84)",
              fontSize: 11.5,
              borderRadius: 7,
              padding: "4px 8px",
              outline: "none",
              cursor: "pointer",
            }}
          >
            <option value="explorer:asc" style={{ background: "#1a1c22" }}>
              当前目录顺序
            </option>
            <option value="name:asc" style={{ background: "#1a1c22" }}>
              名称 A→Z
            </option>
            <option value="modified:desc" style={{ background: "#1a1c22" }}>
              最新修改优先
            </option>
            <option value="size:desc" style={{ background: "#1a1c22" }}>
              文件大小降序
            </option>
          </select>

          {!timelineMode && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }} title="调节瀑布流列宽 (也可 Ctrl+滚轮)">
              <SlidersHorizontal size={12} color="rgba(255,255,255,0.48)" />
              <input
                type="range"
                className="al-scrubber"
                style={{ width: 72 }}
                min={140}
                max={400}
                step={5}
                value={targetColWidth}
                onChange={(e) => setTargetColWidth(Number(e.target.value))}
                onMouseUp={(e) => e.currentTarget.blur()}
              />
            </div>
          )}
        </div>
      </div>

      <div
        ref={scrollRef}
        className="al-gallery-scroll"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onWheel={(e) => {
          if (e.ctrlKey && !timelineMode) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 18 : -18;
            setTargetColWidth((prev) => Math.min(400, Math.max(140, prev + delta)));
          }
        }}
      >
        {displayedItems.length === 0 ? (
          <div
            style={{
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "rgba(255,255,255,0.42)",
              fontSize: 13,
            }}
          >
            当前筛选条件下没有匹配的媒体文件
          </div>
        ) : !timelineMode ? (
          <div style={{ position: "relative", width: "100%", height: layout.totalHeight }}>
            {visibleBoxes.map((box) => {
              const item = displayedItems[box.index];
              if (!item) return null;
              return (
                <GalleryCard
                  key={item.path}
                  item={item}
                  selected={item.path === selectedPath}
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.width,
                    height: box.height,
                  }}
                  onSelect={() => onSelectPath(item.path)}
                  onOpen={() => onOpenViewer(item.path)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onSelectPath(item.path);
                    onContextMenuItem?.(item, e.clientX, e.clientY);
                  }}
                  onAspectDiscovered={handleAspectDiscovered}
                />
              );
            })}
          </div>
        ) : (
          <div style={{ padding: "18px 22px 42px", display: "flex", flexDirection: "column", gap: 26 }}>
            {timelineGroups.map((group) => (
              <section key={group.key}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: "rgba(255,255,255,0.82)",
                    marginBottom: 12,
                    display: "flex",
                    alignItems: "baseline",
                    gap: 8,
                  }}
                >
                  <span>{group.label}</span>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.38)", fontWeight: 400 }}>
                    {group.items.length} 项
                  </span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(auto-fill, minmax(${Math.max(150, Math.round(targetColWidth * 0.85))}px, 1fr))`,
                    gap: 12,
                  }}
                >
                  {group.items.map((item) => (
                    <div key={item.path} style={{ position: "relative", aspectRatio: "4 / 3" }}>
                      <GalleryCard
                        item={item}
                        selected={item.path === selectedPath}
                        style={{ inset: 0, width: "100%", height: "100%" }}
                        onSelect={() => onSelectPath(item.path)}
                        onOpen={() => onOpenViewer(item.path)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onSelectPath(item.path);
                          onContextMenuItem?.(item, e.clientX, e.clientY);
                        }}
                        onAspectDiscovered={handleAspectDiscovered}
                      />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
