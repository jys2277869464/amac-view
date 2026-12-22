import React, { useEffect, useState } from "react";
import { ExternalLink, FileText } from "lucide-react";
import type { MediaItem } from "../core/mediaTypes";
import { formatFileSize } from "../core/mediaSort";
import { openWithDefaultAppCmd, readDocxHtmlCmd } from "../core/tauriBridge";

interface DocxPreviewCardProps {
  item: MediaItem;
}

export const DocxPreviewCard: React.FC<DocxPreviewCardProps> = ({ item }) => {
  const isLegacyDoc = item.ext.toLowerCase() === "doc";
  const [html, setHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isLegacyDoc);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLegacyDoc) {
      setLoading(false);
      setHtml(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setHtml(null);

    void readDocxHtmlCmd(item.path)
      .then((rendered) => {
        if (!cancelled) {
          setHtml(rendered);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(typeof err === "string" ? err : err?.message ?? "无法解析 Word 文档");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.path, isLegacyDoc]);

  return (
    <div
      className="al-doc-glass-card al-doc-glass-wide"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="al-doc-header">
        <div className="al-doc-header-left">
          <span className="al-doc-badge al-doc-badge-word">
            <FileText size={12} />
            {item.ext.toUpperCase()}
          </span>
          <span className="al-doc-title" title={item.name}>
            {item.name}
          </span>
          <span className="al-doc-meta">{formatFileSize(item.size)}</span>
        </div>
        <div className="al-doc-actions">
          <button
            type="button"
            className="al-doc-btn"
            onClick={() => void openWithDefaultAppCmd(item.path)}
            title="用 Word / WPS 打开"
          >
            <ExternalLink size={13} />
            打开
          </button>
        </div>
      </div>

      <div className="al-doc-body al-docx-scroll">
        {isLegacyDoc && (
          <div className="al-doc-state">
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.88)", marginBottom: 6 }}>
              旧版二进制 Word 文档 (.doc)
            </div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.52)", marginBottom: 14 }}>
              当前内置快速渲染引擎原生支持 .docx 现代排版；旧版 .doc 可一键调用系统默认应用打开。
            </div>
            <button
              type="button"
              className="al-doc-btn al-doc-btn-primary"
              onClick={() => void openWithDefaultAppCmd(item.path)}
            >
              <ExternalLink size={13} />
              用默认应用打开
            </button>
          </div>
        )}
        {!isLegacyDoc && loading && <div className="al-doc-state">正在解析 Word 文档排版...</div>}
        {!isLegacyDoc && error && (
          <div className="al-doc-state al-doc-error">
            <div>{error}</div>
            <button
              type="button"
              className="al-doc-btn al-doc-btn-primary"
              style={{ marginTop: 12 }}
              onClick={() => void openWithDefaultAppCmd(item.path)}
            >
              <ExternalLink size={13} />
              用默认应用打开
            </button>
          </div>
        )}
        {!isLegacyDoc && !loading && !error && html !== null && (
          <div
            className="al-docx-paper"
            dangerouslySetInnerHTML={{
              __html: html || "<p style='color:#888'>（空文档）</p>",
            }}
          />
        )}
      </div>
    </div>
  );
};
