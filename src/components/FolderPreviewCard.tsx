import React, { useEffect, useState } from "react";
import {
  ExternalLink,
  File,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LayoutGrid,
  Music,
} from "lucide-react";
import type { MediaItem } from "../core/mediaTypes";
import { formatFileSize } from "../core/mediaSort";
import {
  inspectFolderPreviewCmd,
  openWithDefaultAppCmd,
  promoteQuickLookToMainCmd,
  type FolderPreviewResult,
} from "../core/tauriBridge";

interface FolderPreviewCardProps {
  item: MediaItem;
}

function renderChildIcon(kind: string, isDir: boolean) {
  if (isDir) return <Folder size={14} style={{ color: "#7cc4ff" }} />;
  switch (kind) {
    case "image":
      return <ImageIcon size={14} style={{ color: "#8ce0b3" }} />;
    case "video":
      return <Film size={14} style={{ color: "#f6b26b" }} />;
    case "audio":
      return <Music size={14} style={{ color: "#c49bff" }} />;
    case "text":
    case "markdown":
    case "pdf":
    case "docx":
      return <FileText size={14} style={{ color: "#e8ecf4" }} />;
    default:
      return <File size={14} style={{ color: "rgba(255,255,255,0.48)" }} />;
  }
}

export const FolderPreviewCard: React.FC<FolderPreviewCardProps> = ({ item }) => {
  const [info, setInfo] = useState<FolderPreviewResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setInfo(null);
    void inspectFolderPreviewCmd(item.path)
      .then((res) => {
        if (!cancelled) {
          setInfo(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.path]);

  const modifiedText = info?.modifiedMs
    ? new Date(info.modifiedMs).toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div
      className="al-folder-glass-card"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="al-folder-hero">
        <div className="al-folder-glyph" aria-hidden>
          <svg viewBox="0 0 64 52" width="58" height="48" fill="none">
            <path
              d="M4 11C4 7.686 6.686 5 10 5H23.5C25.1 5 26.6 5.68 27.66 6.86L30.5 10H54C57.314 10 60 12.686 60 16V42C60 45.314 57.314 48 54 48H10C6.686 48 4 45.314 4 42V11Z"
              fill="rgba(124, 196, 255, 0.22)"
              stroke="rgba(165, 216, 255, 0.65)"
              strokeWidth="1.6"
            />
            <rect
              x="4"
              y="17"
              width="56"
              height="31"
              rx="6"
              fill="rgba(124, 196, 255, 0.16)"
            />
            <circle cx="51" cy="24" r="2.6" fill="#ff4d3d" />
          </svg>
        </div>
        <div className="al-folder-hero-info">
          <div className="al-folder-name" title={item.name}>
            {item.name}
          </div>
          {loading ? (
            <div className="al-folder-stats">正在读取文件夹信息...</div>
          ) : info ? (
            <>
              <div className="al-folder-stats">
                <span>{info.fileCount} 个文件</span>
                <span>·</span>
                <span>{info.folderCount} 个子文件夹</span>
                <span>·</span>
                <span>
                  {formatFileSize(info.totalSize)}
                  {info.sizeTruncated ? "+" : ""}
                </span>
              </div>
              {modifiedText && <div className="al-folder-time">修改于 {modifiedText}</div>}
            </>
          ) : (
            <div className="al-folder-stats">无法读取目录详情</div>
          )}
        </div>
      </div>

      {info && info.children.length > 0 && (
        <div className="al-folder-list">
          {info.children.map((ch) => (
            <div key={ch.path} className="al-folder-row">
              <span className="al-folder-row-icon">{renderChildIcon(ch.kind, ch.isDir)}</span>
              <span className="al-folder-row-name" title={ch.name}>
                {ch.name}
              </span>
              <span className="al-folder-row-size">
                {ch.isDir ? "文件夹" : formatFileSize(ch.size)}
              </span>
            </div>
          ))}
          {info.fileCount + info.folderCount > info.children.length && (
            <div className="al-folder-more">
              其余 {info.fileCount + info.folderCount - info.children.length} 项未展开
            </div>
          )}
        </div>
      )}

      <div className="al-folder-footer">
        <button
          type="button"
          className="al-doc-btn al-doc-btn-primary"
          onClick={() => void promoteQuickLookToMainCmd(item.path, true)}
        >
          <LayoutGrid size={13} />
          进入瀑布流图库{info && info.mediaCount > 0 ? ` (${info.mediaCount})` : ""}
        </button>
        <button
          type="button"
          className="al-doc-btn"
          onClick={() => void openWithDefaultAppCmd(item.path)}
        >
          <ExternalLink size={13} />
          在资源管理器中打开
        </button>
      </div>
    </div>
  );
};
