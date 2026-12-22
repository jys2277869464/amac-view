import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FolderOpen,
  FolderSearch,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  RotateCw,
  Settings,
  Sparkles,
} from "lucide-react";
import type {
  AdaptiveBarTheme,
  DirectoryPayload,
  MainViewState,
  MediaItem,
  WindowMode,
} from "./core/mediaTypes";
import { DoubleSpaceMachine } from "./core/doubleSpaceMachine";
import { DEFAULT_DARK_THEME } from "./core/edgeColorSampler";
import { ImagePreloader } from "./core/imagePreloader";
import { loadSettings, saveSettings, type AuraSettings } from "./core/settingsStore";
import {
  getInitialPayload,
  listenEvent,
  listenFileDrop,
  mediaFileUrl,
  openPathCmd,
  pickFolderCmd,
  pickMediaFileCmd,
  revealInExplorerCmd,
  setQuickLookEnabledCmd,
} from "./core/tauriBridge";
import { AdaptiveTitlebar } from "./components/AdaptiveTitlebar";
import { AudioCard } from "./components/AudioCard";
import { ContextMenu, type ContextMenuItem } from "./components/ContextMenu";
import { ImageStage } from "./components/ImageStage";
import { InfoPopover } from "./components/InfoPopover";
import { MasonryGallery } from "./components/MasonryGallery";
import { QuickLookOverlay } from "./components/QuickLookOverlay";
import { SettingsModal } from "./components/SettingsModal";
import { VideoStage } from "./components/VideoStage";
import appIconUrl from "../assets/auralook-icon.png";

function getWindowMode(): WindowMode {
  const params = new URLSearchParams(window.location.search);
  return params.get("mode") === "quicklook" ? "quicklook" : "main";
}

const GALLERY_TITLEBAR_THEME: AdaptiveBarTheme = {
  barBg: "rgba(22, 23, 28, 0.9)",
  borderColor: "rgba(255, 255, 255, 0.06)",
  fgColor: "rgba(255, 255, 255, 0.88)",
  mutedFgColor: "rgba(255, 255, 255, 0.36)",
  hoverBg: "rgba(255, 255, 255, 0.12)",
  isDark: true,
};

const MainApp: React.FC = () => {
  const [settings, setSettings] = useState<AuraSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [payload, setPayload] = useState<DirectoryPayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewState, setViewState] = useState<MainViewState>("viewer");
  const [viewerTheme, setViewerTheme] = useState<AdaptiveBarTheme>(DEFAULT_DARK_THEME);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [viewerControlsVisible, setViewerControlsVisible] = useState(true);
  const [hud, setHud] = useState<string | null>(null);
  const viewerFadeTimerRef = useRef<number | null>(null);

  const bumpViewerControls = useCallback(() => {
    setViewerControlsVisible(true);
    if (viewerFadeTimerRef.current) window.clearTimeout(viewerFadeTimerRef.current);
    viewerFadeTimerRef.current = window.setTimeout(() => setViewerControlsVisible(false), 2400);
  }, []);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: MediaItem;
  } | null>(null);

  const [togglePlaySeq, setTogglePlaySeq] = useState(0);
  const [seekSignal, setSeekSignal] = useState<{ seq: number; deltaSec: number }>({
    seq: 0,
    deltaSec: 0,
  });
  const [frameSignal, setFrameSignal] = useState<{ seq: number; direction: -1 | 1 }>({
    seq: 0,
    direction: 1,
  });

  const preloader = useMemo(() => new ImagePreloader(24), []);
  const lastToggleMsRef = useRef<number>(0);

  const hudTimerRef = useRef<number | null>(null);
  const showHud = useCallback((msg: string) => {
    setHud(msg);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHud(null), 1000);
  }, []);

  const updateSettings = useCallback((patch: Partial<AuraSettings>) => {
    const next = saveSettings(patch);
    setSettings(next);
    if (typeof patch.quickLookEnabled === "boolean") {
      void setQuickLookEnabledCmd(patch.quickLookEnabled);
    }
  }, []);

  useEffect(() => {
    void setQuickLookEnabledCmd(settings.quickLookEnabled);
  }, []);

  const applyPayload = useCallback(
    (p: DirectoryPayload, initialView?: MainViewState) => {
      const targetView: MainViewState =
        initialView ?? (p.openedAsDirectory || p.items.length === 0 ? "masonry" : "viewer");
      setPayload(p);
      setActiveIndex(Math.max(0, Math.min(p.activeIndex, Math.max(0, p.items.length - 1))));
      setViewState(targetView);
      setViewerTheme(DEFAULT_DARK_THEME);
      setRotationDeg(0);
      setInfoOpen(false);
      bumpViewerControls();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.focus();
    },
    [bumpViewerControls],
  );

  useEffect(() => {
    void getInitialPayload("main").then((p) => {
      if (p) applyPayload(p);
    });

    let unlistenOpen: (() => void) | undefined;
    let unlistenDrop: (() => void) | undefined;

    void listenEvent<DirectoryPayload>("auralook://open-main", (p) => {
      applyPayload(p);
    }).then((fn) => {
      unlistenOpen = fn;
    });

    void listenFileDrop((paths) => {
      const first = paths[0];
      if (!first) return;
      void openPathCmd(first)
        .then((p) => applyPayload(p))
        .catch(() => {});
    }).then((fn) => {
      unlistenDrop = fn;
    });

    return () => {
      unlistenOpen?.();
      unlistenDrop?.();
    };
  }, [applyPayload]);

  const currentItem = payload?.items[activeIndex] ?? null;

  useEffect(() => {
    setRotationDeg(0);
    if (!payload || viewState !== "viewer") return;
    const imageUrls = payload.items.map((it) => (it.kind === "image" ? mediaFileUrl(it.path) : ""));
    preloader.preloadNeighbors(imageUrls, activeIndex, 2);
  }, [payload, activeIndex, viewState, preloader]);

  const stepItem = useCallback(
    (delta: number) => {
      if (!payload || payload.items.length <= 1) return;
      setActiveIndex((prev) => (prev + delta + payload.items.length) % payload.items.length);
    },
    [payload],
  );

  const toggleViewerMasonry = useCallback(() => {
    if (!payload || payload.items.length === 0) return;
    const now = Date.now();
    // Gentle 260ms cooldown prevents accidental bounce-back if user double-taps in single-tap mode
    if (now - lastToggleMsRef.current < 260) return;
    lastToggleMsRef.current = now;
    setViewState((prev) => {
      const next = prev === "viewer" ? "masonry" : "viewer";
      showHud(next === "masonry" ? "瀑布流视窗" : "沉浸查看");
      return next;
    });
  }, [payload, showHud]);

  const spaceMachine = useMemo(
    () =>
      new DoubleSpaceMachine({
        doubleTapMs: settings.doubleTapSpaceMs,
        onSingleTap: () => {
          setTogglePlaySeq((s) => s + 1);
        },
        onDoubleTap: () => {
          setViewState((prev) => {
            const next = prev === "viewer" ? "masonry" : "viewer";
            showHud(next === "masonry" ? "瀑布流视窗" : "沉浸查看");
            return next;
          });
        },
      }),
    [showHud],
  );

  useEffect(() => {
    spaceMachine.setDoubleTapMs(settings.doubleTapSpaceMs);
  }, [settings.doubleTapSpaceMs, spaceMachine]);

  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (
      viewState === "viewer" &&
      currentItem &&
      (currentItem.kind === "video" || currentItem.kind === "audio")
    ) {
      spaceMachine.setMode("single-or-double");
    } else {
      spaceMachine.setMode("immediate-single-none");
    }
  }, [viewState, currentItem, spaceMachine]);

  useEffect(() => () => spaceMachine.dispose(), [spaceMachine]);

  useEffect(() => {
    const isTextInputFocused = (target: EventTarget | null): boolean => {
      if (target instanceof HTMLTextAreaElement) return true;
      if (target instanceof HTMLInputElement) {
        const t = (target.type || "text").toLowerCase();
        return t === "text" || t === "search" || t === "email" || t === "url" || t === "password";
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setSettingsOpen((o) => !o);
        return;
      }
      if (settingsOpen) return;
      if (isTextInputFocused(e.target)) return;

      if (e.key === "Escape" && infoOpen) {
        e.preventDefault();
        setInfoOpen(false);
        return;
      }

      if ((e.key === "i" || e.key === "I") && !e.ctrlKey && !e.metaKey && currentItem) {
        e.preventDefault();
        setInfoOpen((o) => !o);
        return;
      }

      if (e.key === "Tab" && payload && payload.items.length > 0) {
        e.preventDefault();
        toggleViewerMasonry();
        return;
      }

      const isSpace = e.code === "Space" || e.key === " " || e.keyCode === 32;
      if (isSpace && payload && payload.items.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        if (e.repeat) return;

        const isVideoOrAudioInViewer =
          viewState === "viewer" &&
          currentItem &&
          (currentItem.kind === "video" || currentItem.kind === "audio");

        if (isVideoOrAudioInViewer) {
          // Video/Audio viewer: single Space pauses, fast double Space shrinks to Masonry
          spaceMachine.press(false);
        } else if (settings.imageSpaceAction === "single-toggle") {
          // Default zero-learning-curve mode: single Space toggles Image <-> Masonry smoothly
          toggleViewerMasonry();
        } else {
          spaceMachine.press(false);
        }
        return;
      }

      if (viewState !== "viewer" || !currentItem) return;

      if (currentItem.kind === "image" && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        setRotationDeg((deg) => (deg + 90) % 360);
        showHud("向右旋转 90°");
        return;
      }

      if (currentItem.kind === "video") {
        const stepSec = settings.videoSeekStepSec;
        if ((e.key === "ArrowLeft" && !e.shiftKey) || e.code === "Numpad4") {
          e.preventDefault();
          setSeekSignal((s) => ({ seq: s.seq + 1, deltaSec: -stepSec }));
          return;
        }
        if ((e.key === "ArrowRight" && !e.shiftKey) || e.code === "Numpad6") {
          e.preventDefault();
          setSeekSignal((s) => ({ seq: s.seq + 1, deltaSec: stepSec }));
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
        if (e.key === "ArrowUp" || e.key === "PageUp" || (e.shiftKey && e.key === "ArrowLeft")) {
          e.preventDefault();
          stepItem(-1);
          return;
        }
        if (
          e.key === "ArrowDown" ||
          e.key === "PageDown" ||
          (e.shiftKey && e.key === "ArrowRight")
        ) {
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
  }, [
    payload,
    viewState,
    currentItem,
    spaceMachine,
    stepItem,
    toggleViewerMasonry,
    settingsOpen,
    infoOpen,
    settings.videoSeekStepSec,
    settings.imageSpaceAction,
    showHud,
  ]);

  const handleOpenFile = async () => {
    const p = await pickMediaFileCmd();
    if (p) applyPayload(p, "viewer");
  };

  const handleOpenFolder = async () => {
    const p = await pickFolderCmd();
    if (p) applyPayload(p, "masonry");
  };

  const handleSelectFromGallery = useCallback(
    (path: string) => {
      if (!payload) return;
      const idx = payload.items.findIndex((i) => i.path === path);
      if (idx >= 0) setActiveIndex(idx);
    },
    [payload],
  );

  const handleOpenFromGallery = useCallback(
    (path: string) => {
      handleSelectFromGallery(path);
      setViewState("viewer");
    },
    [handleSelectFromGallery],
  );

  const buildContextMenuItems = (item: MediaItem): ContextMenuItem[] => {
    const toggleHint =
      item.kind === "image" && settings.imageSpaceAction === "single-toggle"
        ? "Space"
        : "双击空格";

    const list: ContextMenuItem[] = [
      {
        label: viewState === "viewer" ? "缩小至瀑布流视窗" : "放大查看此文件",
        shortcut: toggleHint,
        icon: <LayoutGrid size={13} />,
        onClick: () => {
          handleSelectFromGallery(item.path);
          setViewState(viewState === "viewer" ? "masonry" : "viewer");
        },
      },
      {
        label: "查看文件信息",
        shortcut: "I",
        icon: <Info size={13} />,
        onClick: () => {
          handleSelectFromGallery(item.path);
          setInfoOpen(true);
        },
      },
    ];
    if (item.kind === "image" && viewState === "viewer") {
      list.push({
        label: "向右旋转 90°",
        shortcut: "R",
        icon: <RotateCw size={13} />,
        onClick: () => {
          setRotationDeg((d) => (d + 90) % 360);
          showHud("向右旋转 90°");
        },
      });
    }
    list.push(
      {
        label: "在资源管理器中定位",
        icon: <FolderSearch size={13} />,
        dividerBefore: true,
        onClick: () => void revealInExplorerCmd(item.path),
      },
      {
        label: "复制文件路径",
        icon: <Copy size={13} />,
        onClick: () => {
          void navigator.clipboard?.writeText(item.path);
          showHud("已复制路径");
        },
      },
      {
        label: "偏好设置",
        shortcut: "Ctrl+,",
        icon: <Settings size={13} />,
        dividerBefore: true,
        onClick: () => setSettingsOpen(true),
      },
    );
    return list;
  };

  const activeTheme =
    viewState === "viewer" && currentItem ? viewerTheme : GALLERY_TITLEBAR_THEME;

  const titleText = currentItem
    ? currentItem.name
    : payload
      ? payload.directory
      : "Amac View";

  const subtitleText =
    payload && payload.items.length > 0
      ? `${activeIndex + 1} / ${payload.items.length}`
      : undefined;

  return (
    <div className="al-shell">
      <AdaptiveTitlebar
        theme={activeTheme}
        title={titleText}
        subtitle={subtitleText}
        viewState={viewState}
        hasMedia={Boolean(payload && payload.items.length > 0)}
        onToggleView={toggleViewerMasonry}
        onOpenFolder={() => void handleOpenFolder()}
        onToggleInfo={() => setInfoOpen((o) => !o)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="al-stage-container">
        {!payload || payload.items.length === 0 ? (
          <div className="al-welcome">
            <img
              src={appIconUrl}
              alt="Amac View"
              width={82}
              height={82}
              draggable={false}
              style={{
                borderRadius: 18,
                boxShadow: "0 16px 38px rgba(0,0,0,0.42)",
              }}
            />
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: "0.02em" }}>
                Amac View
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.36)", marginTop: 2 }}>
                by Ainyus
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: "rgba(255,255,255,0.52)",
                  marginTop: 6,
                  lineHeight: 1.7,
                }}
              >
                拖入任意图片、视频、音频或文件夹开始浏览
                <br />
                或在 Windows 资源管理器选中文件，按{" "}
                <kbd
                  style={{
                    padding: "1px 6px",
                    borderRadius: 5,
                    background: "rgba(255,255,255,0.1)",
                    fontSize: 11,
                  }}
                >
                  Space
                </kbd>{" "}
                无框悬浮预览（再按空格 / 右键即收）
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <button
                type="button"
                className="al-primary-btn"
                onClick={() => void handleOpenFile()}
              >
                <ImageIcon size={15} />
                打开媒体文件
              </button>
              <button
                type="button"
                className="al-primary-btn"
                onClick={() => void handleOpenFolder()}
              >
                <FolderOpen size={15} />
                打开瀑布流文件夹
              </button>
              <button
                type="button"
                className="al-primary-btn"
                style={{ background: "rgba(255,255,255,0.05)" }}
                onClick={() => setSettingsOpen(true)}
              >
                <Settings size={15} />
                设置
              </button>
            </div>

            <div
              style={{
                marginTop: 14,
                padding: "8px 14px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.04)",
                border: "0.5px solid rgba(255,255,255,0.08)",
                fontSize: 11,
                color: "rgba(255,255,255,0.48)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Sparkles size={12} color="#9ec5ff" />
              图片按空格切瀑布流 · 视频 ←/→ ±{settings.videoSeekStepSec}s · [ / ] 精确逐帧 · I 键查看信息
            </div>
          </div>
        ) : (
          <>
            <div
              className={`al-view-layer ${viewState === "masonry" ? "is-active" : "is-zoomed-bg"}`}
            >
              <MasonryGallery
                directory={payload.directory}
                items={payload.items}
                selectedPath={currentItem?.path ?? null}
                fromExplorerOrder={payload.fromExplorerOrder}
                isActive={viewState === "masonry"}
                defaultColWidth={settings.defaultMasonryColWidth}
                onSelectPath={handleSelectFromGallery}
                onOpenViewer={handleOpenFromGallery}
                onOpenFolder={() => void handleOpenFolder()}
                onContextMenuItem={(item, x, y) => setContextMenu({ item, x, y })}
              />
            </div>

            <div
              className={`al-view-layer al-viewer-root ${viewState === "viewer" ? "is-active" : "is-shrunk-out"}`}
              style={{
                background: "rgba(14, 15, 18, 0.96)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              onMouseMove={bumpViewerControls}
              onMouseLeave={() => setViewerControlsVisible(false)}
              onContextMenu={(e) => {
                if (!currentItem) return;
                e.preventDefault();
                setContextMenu({ item: currentItem, x: e.clientX, y: e.clientY });
              }}
            >
              {currentItem && viewState === "viewer" && (
                <>
                  {/* Minimal floating Masonry toggle pill on mouse move so Waterfall Gallery is always unmistakable */}
                  <button
                    type="button"
                    onClick={toggleViewerMasonry}
                    onMouseEnter={() => {
                      if (viewerFadeTimerRef.current) window.clearTimeout(viewerFadeTimerRef.current);
                      setViewerControlsVisible(true);
                    }}
                    style={{
                      position: "absolute",
                      top: 14,
                      left: 16,
                      zIndex: 30,
                      appearance: "none",
                      border: "0.5px solid rgba(255,255,255,0.16)",
                      background: "rgba(18, 20, 26, 0.58)",
                      backdropFilter: "blur(20px) saturate(160%)",
                      WebkitBackdropFilter: "blur(20px) saturate(160%)",
                      color: "rgba(255,255,255,0.9)",
                      fontSize: 11.5,
                      fontWeight: 500,
                      padding: "5px 11px",
                      borderRadius: 999,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      boxShadow: "0 8px 24px rgba(0,0,0,0.34)",
                      opacity: viewerControlsVisible ? 1 : 0,
                      transform: viewerControlsVisible ? "translateY(0)" : "translateY(-4px)",
                      pointerEvents: viewerControlsVisible ? "auto" : "none",
                      transition: "opacity 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                    title="切换到 Eagle 瀑布流图库"
                  >
                    <LayoutGrid size={12.5} />
                    <span>
                      瀑布流 (
                      {currentItem.kind === "image" && settings.imageSpaceAction === "single-toggle"
                        ? "Space"
                        : "双击空格"}
                      )
                    </span>
                  </button>
                  {currentItem.kind === "image" && (
                    <ImageStage
                      item={currentItem}
                      rotationDeg={rotationDeg}
                      onThemeSampled={setViewerTheme}
                      onHudMessage={showHud}
                    />
                  )}
                  {currentItem.kind === "video" && (
                    <VideoStage
                      item={currentItem}
                      autoPlay
                      seekStepSec={settings.videoSeekStepSec}
                      togglePlaySignal={togglePlaySeq}
                      seekDeltaSignal={seekSignal}
                      frameStepSignal={frameSignal}
                      onThemeSampled={setViewerTheme}
                      onHudMessage={showHud}
                    />
                  )}
                  {currentItem.kind === "audio" && (
                    <AudioCard item={currentItem} autoPlay togglePlaySignal={togglePlaySeq} />
                  )}

                  {payload.items.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="al-nav-arrow left"
                        onClick={() => stepItem(-1)}
                        title="上一个文件"
                      >
                        <ChevronLeft size={20} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        className="al-nav-arrow right"
                        onClick={() => stepItem(1)}
                        title="下一个文件"
                      >
                        <ChevronRight size={20} strokeWidth={1.8} />
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {infoOpen && currentItem && (
          <InfoPopover item={currentItem} onClose={() => setInfoOpen(false)} />
        )}

        {hud && <div className="al-hud-pill">{hud}</div>}
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildContextMenuItems(contextMenu.item)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setSettingsOpen(false)}
          onHudMessage={showHud}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => {
  const mode = getWindowMode();
  return mode === "quicklook" ? <QuickLookOverlay /> : <MainApp />;
};

export default App;
