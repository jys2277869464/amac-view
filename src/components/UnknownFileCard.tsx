import React from "react";
import { ExternalLink, FolderSearch } from "lucide-react";
import type { MediaItem } from "../core/mediaTypes";
import { formatFileSize } from "../core/mediaSort";
import { openWithDefaultAppCmd, revealInExplorerCmd } from "../core/tauriBridge";

interface UnknownFileCardProps {
  item: MediaItem;
}

export const UnknownFileCard: React.FC<UnknownFileCardProps> = ({ item }) => {
  const modifiedText = item.modifiedMs
    ? new Date(item.modifiedMs).toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  const extBadge = (item.ext || "FILE").slice(0, 6).toUpperCase();

  return (
    <div
      className="al-unknown-glass-card"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="al-unknown-badge">{extBadge}</div>
      <div className="al-unknown-name" title={item.name}>
        {item.name}
      </div>
      <div className="al-unknown-meta">
        <span>{formatFileSize(item.size)}</span>
        {modifiedText && (
          <>
            <span>·</span>
            <span>修改于 {modifiedText}</span>
          </>
        )}
      </div>
      <div className="al-unknown-path" title={item.path}>
        {item.path}
      </div>
      <div className="al-folder-footer" style={{ marginTop: 18 }}>
        <button
          type="button"
          className="al-doc-btn al-doc-btn-primary"
          onClick={() => void openWithDefaultAppCmd(item.path)}
        >
          <ExternalLink size={13} />
          用默认应用打开
        </button>
        <button
          type="button"
          className="al-doc-btn"
          onClick={() => void revealInExplorerCmd(item.path)}
        >
          <FolderSearch size={13} />
          定位文件
        </button>
      </div>
    </div>
  );
};
