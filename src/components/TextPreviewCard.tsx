import React, { useEffect, useMemo, useState } from "react";
import { Check, Code2, Copy, ExternalLink, Eye, FileText, WrapText } from "lucide-react";
import { marked } from "marked";
import type { MediaItem } from "../core/mediaTypes";
import { formatFileSize } from "../core/mediaSort";
import {
  openWithDefaultAppCmd,
  readTextPreviewCmd,
  type TextPreviewResult,
} from "../core/tauriBridge";

interface TextPreviewCardProps {
  item: MediaItem;
  onHudMessage?: (msg: string) => void;
}

marked.setOptions({
  breaks: true,
  gfm: true,
});

function sanitizeRenderedHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "");
}

export const TextPreviewCard: React.FC<TextPreviewCardProps> = ({ item, onHudMessage }) => {
  const isMarkdown = item.kind === "markdown";
  const [data, setData] = useState<TextPreviewResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renderMode, setRenderMode] = useState<"rendered" | "source">(
    isMarkdown ? "rendered" : "source",
  );
  const [wrapLines, setWrapLines] = useState(true);
  const [fontSize, setFontSize] = useState(13.5);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setRenderMode(item.kind === "markdown" ? "rendered" : "source");
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);

    void readTextPreviewCmd(item.path)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(typeof err === "string" ? err : err?.message ?? "无法读取文本内容");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.path, item.kind]);

  const renderedHtml = useMemo(() => {
    if (!data || !isMarkdown || renderMode !== "rendered") return "";
    const raw = marked.parse(data.content);
    return sanitizeRenderedHtml(typeof raw === "string" ? raw : "");
  }, [data, isMarkdown, renderMode]);

  const lines = useMemo(() => {
    if (!data) return [];
    return data.content.replace(/\r\n/g, "\n").split("\n");
  }, [data]);

  const handleCopy = () => {
    if (!data) return;
    void navigator.clipboard.writeText(data.content).then(() => {
      setCopied(true);
      onHudMessage?.("已复制文本内容");
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div
      className="al-doc-glass-card"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => {
        e.stopPropagation();
        if (e.ctrlKey) {
          e.preventDefault();
          setFontSize((prev) => {
            const next = Math.min(22, Math.max(10, prev + (e.deltaY < 0 ? 1 : -1)));
            onHudMessage?.(`字号 ${next}px`);
            return next;
          });
        }
      }}
    >
      <div className="al-doc-header">
        <div className="al-doc-header-left">
          <span className="al-doc-badge">
            <FileText size={12} />
            {(item.ext || "TXT").toUpperCase()}
          </span>
          <span className="al-doc-title" title={item.name}>
            {item.name}
          </span>
          {data && (
            <span className="al-doc-meta">
              {data.lineCount} 行 · {formatFileSize(data.totalBytes)} · {data.encoding}
              {data.truncated ? " · 已截断前 512KB" : ""}
            </span>
          )}
        </div>
        <div className="al-doc-actions">
          {isMarkdown && (
            <button
              type="button"
              className="al-doc-btn"
              onClick={() => setRenderMode((m) => (m === "rendered" ? "source" : "rendered"))}
              title={renderMode === "rendered" ? "查看源码" : "查看渲染排版"}
            >
              {renderMode === "rendered" ? <Code2 size={13} /> : <Eye size={13} />}
              {renderMode === "rendered" ? "源码" : "排版"}
            </button>
          )}
          {renderMode === "source" && (
            <button
              type="button"
              className={`al-doc-btn ${wrapLines ? "is-active" : ""}`}
              onClick={() => setWrapLines((w) => !w)}
              title="切换自动换行"
            >
              <WrapText size={13} />
            </button>
          )}
          <button type="button" className="al-doc-btn" onClick={handleCopy} title="复制全文">
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
          <button
            type="button"
            className="al-doc-btn"
            onClick={() => void openWithDefaultAppCmd(item.path)}
            title="用默认应用打开"
          >
            <ExternalLink size={13} />
            打开
          </button>
        </div>
      </div>

      <div className="al-doc-body">
        {loading && <div className="al-doc-state">正在读取文档...</div>}
        {error && <div className="al-doc-state al-doc-error">{error}</div>}
        {!loading && !error && data && isMarkdown && renderMode === "rendered" && (
          <article
            className="al-md-prose"
            style={{ fontSize }}
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        )}
        {!loading && !error && data && (!isMarkdown || renderMode === "source") && (
          <div
            className={`al-code-view ${wrapLines ? "is-wrap" : ""}`}
            style={{ fontSize }}
          >
            {lines.map((line, idx) => (
              <div key={idx} className="al-code-line">
                <span className="al-code-ln">{idx + 1}</span>
                <span className="al-code-text">{line || " "}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
