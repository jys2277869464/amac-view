import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { MediaItem } from "../core/mediaTypes";
import { formatDuration, formatFileSize } from "../core/mediaSort";
import { probeVideoMetaCmd, type VideoMetaResult } from "../core/tauriBridge";

interface InfoPopoverProps {
  item: MediaItem;
  onClose: () => void;
}

function formatDate(ms: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const InfoPopover: React.FC<InfoPopoverProps> = ({ item, onClose }) => {
  const [videoMeta, setVideoMeta] = useState<VideoMetaResult | null>(null);

  useEffect(() => {
    if (item.kind !== "video") {
      setVideoMeta(null);
      return;
    }
    let cancelled = false;
    void probeVideoMetaCmd(item.path)
      .then((m) => {
        if (!cancelled) setVideoMeta(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [item.path, item.kind]);

  const width = item.width ?? videoMeta?.width;
  const height = item.height ?? videoMeta?.height;
  const fps = item.fps ?? videoMeta?.fps;
  const duration = item.durationSec ?? videoMeta?.durationSec;

  const rows: Array<[string, string]> = [
    ["格式", `${item.ext.toUpperCase()} (${item.kind === "image" ? "图片" : item.kind === "video" ? "视频" : "音频"})`],
    ["大小", formatFileSize(item.size)],
  ];
  if (width && height) rows.push(["分辨率", `${width} × ${height} px`]);
  if (duration && duration > 0) rows.push(["时长", formatDuration(duration)]);
  if (fps && fps > 0) rows.push(["帧率", `${Number(fps.toFixed(3))} fps`]);
  rows.push(["修改时间", formatDate(item.modifiedMs)]);

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        top: 14,
        right: 16,
        zIndex: 60,
        width: 280,
        padding: "14px 16px",
        borderRadius: 14,
        background: "rgba(22, 24, 30, 0.82)",
        backdropFilter: "blur(28px) saturate(160%)",
        WebkitBackdropFilter: "blur(28px) saturate(160%)",
        border: "0.75px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 18px 46px rgba(0, 0, 0, 0.5)",
        animation: "al-ql-pop 160ms cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: "rgba(255,255,255,0.92)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={item.name}
        >
          {item.name}
        </div>
        <button type="button" className="al-icon-btn" onClick={onClose} aria-label="关闭信息">
          <X size={13} />
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {rows.map(([k, v]) => (
          <div
            key={k}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              fontSize: 11.5,
            }}
          >
            <span style={{ color: "rgba(255,255,255,0.46)" }}>{k}</span>
            <span style={{ color: "rgba(255,255,255,0.88)", fontVariantNumeric: "tabular-nums" }}>
              {v}
            </span>
          </div>
        ))}
      </div>

      <div
        style={{
          marginTop: 10,
          paddingTop: 8,
          borderTop: "0.5px solid rgba(255,255,255,0.08)",
          fontSize: 10.5,
          color: "rgba(255,255,255,0.4)",
          wordBreak: "break-all",
          lineHeight: 1.45,
          userSelect: "text",
          WebkitUserSelect: "text",
        }}
      >
        {item.path}
      </div>
    </div>
  );
};
