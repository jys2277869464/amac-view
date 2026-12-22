import React from "react";
import { FolderOpen, Info, LayoutGrid, Maximize2, Minus, Settings, X } from "lucide-react";
import type { AdaptiveBarTheme, MainViewState } from "../core/mediaTypes";
import {
  hideMainToTrayCmd,
  minimizeCurrentWindow,
  startDraggingWindow,
  toggleMaximizeCurrentWindow,
} from "../core/tauriBridge";

interface AdaptiveTitlebarProps {
  theme: AdaptiveBarTheme;
  title: string;
  subtitle?: string;
  viewState: MainViewState;
  hasMedia: boolean;
  onToggleView: () => void;
  onOpenFolder: () => void;
  onToggleInfo: () => void;
  onOpenSettings: () => void;
}

/**
 * Ultra-slim 26px macOS-inspired top strip whose tone seamlessly blends
 * with the top edge of the active image/video. In viewer mode, text & secondary
 * controls fade away until hovered, leaving only the subtle adaptive tint + faint ×.
 */
export const AdaptiveTitlebar: React.FC<AdaptiveTitlebarProps> = ({
  theme,
  title,
  subtitle,
  viewState,
  hasMedia,
  onToggleView,
  onOpenFolder,
  onToggleInfo,
  onOpenSettings,
}) => {
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    if (e.detail === 2) {
      void toggleMaximizeCurrentWindow();
    } else {
      void startDraggingWindow();
    }
  };

  const isImmersiveViewer = hasMedia && viewState === "viewer";

  return (
    <div
      className={`al-titlebar ${isImmersiveViewer ? "is-immersive" : ""}`}
      onMouseDown={handleMouseDown}
      style={
        {
          backgroundColor: theme.barBg,
          borderBottom: `0.5px solid ${theme.borderColor}`,
          color: theme.fgColor,
          "--al-hover-bg": theme.hoverBg,
        } as React.CSSProperties
      }
    >
      <div className="al-titlebar-left">
        <span className="al-titlebar-name" title={title}>
          {title}
        </span>
        {subtitle && <span className="al-titlebar-meta">{subtitle}</span>}
      </div>

      <div className="al-titlebar-actions">
        <div className="al-titlebar-aux">
          <button
            type="button"
            className="al-icon-btn"
            onClick={onOpenFolder}
            title="打开文件夹"
          >
            <FolderOpen size={12.5} strokeWidth={1.7} />
          </button>
          {hasMedia && (
            <>
              <button
                type="button"
                className="al-icon-btn"
                onClick={onToggleInfo}
                title="文件信息 (I)"
              >
                <Info size={12.5} strokeWidth={1.7} />
              </button>
              <button
                type="button"
                className="al-icon-btn"
                onClick={onToggleView}
                title={
                  viewState === "viewer"
                    ? "缩小至瀑布流视窗"
                    : "放大查看当前文件"
                }
              >
                <LayoutGrid size={12.5} strokeWidth={1.7} />
              </button>
            </>
          )}
          <button
            type="button"
            className="al-icon-btn"
            onClick={onOpenSettings}
            title="偏好设置 (Ctrl + ,)"
          >
            <Settings size={12} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="al-icon-btn"
            onClick={() => void minimizeCurrentWindow()}
            title="最小化"
          >
            <Minus size={12.5} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="al-icon-btn"
            onClick={() => void toggleMaximizeCurrentWindow()}
            title="最大化 / 还原"
          >
            <Maximize2 size={11} strokeWidth={1.7} />
          </button>
        </div>

        {/* Subtle, unobtrusive close × matching user aesthetic spec */}
        <button
          type="button"
          className="al-icon-btn al-close-btn"
          style={{ color: theme.mutedFgColor }}
          onClick={() => void hideMainToTrayCmd()}
          title="关闭窗口（后台继续保留空格快速预览）"
          aria-label="关闭"
        >
          <X size={13} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};
