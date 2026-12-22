import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, HardDrive, Link2, Trash2, Unlink2, X } from "lucide-react";
import type { AuraSettings } from "../core/settingsStore";
import {
  clearThumbCacheCmd,
  getAutostartEnabledCmd,
  getFfmpegAvailableCmd,
  openWindowsDefaultAppsCmd,
  registerWindowsOpenWithCmd,
  setAutostartEnabledCmd,
} from "../core/tauriBridge";

interface SettingsModalProps {
  settings: AuraSettings;
  onUpdate: (patch: Partial<AuraSettings>) => void;
  onClose: () => void;
  onHudMessage: (msg: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
  onHudMessage,
}) => {
  const [ffmpegReady, setFfmpegReady] = useState<boolean | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getFfmpegAvailableCmd().then(setFfmpegReady);
    void getAutostartEnabledCmd().then(setAutostart);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleToggleAutostart = async (next: boolean) => {
    setBusy(true);
    try {
      const saved = await setAutostartEnabledCmd(next);
      setAutostart(saved);
      onHudMessage(saved ? "已开启开机静默驻留托盘" : "已关闭开机自启");
    } catch (err) {
      onHudMessage(`设置失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (enable: boolean) => {
    setBusy(true);
    try {
      const msg = await registerWindowsOpenWithCmd(enable);
      onHudMessage(msg);
    } catch (err) {
      onHudMessage(`操作失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleClearCache = async () => {
    setBusy(true);
    try {
      const count = await clearThumbCacheCmd();
      onHudMessage(`已清理 ${count} 个缩略图缓存文件`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onMouseDown={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(8, 9, 12, 0.56)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          width: "min(480px, calc(100vw - 48px))",
          maxHeight: "calc(100vh - 56px)",
          overflowY: "auto",
          borderRadius: 16,
          background: "rgba(24, 26, 32, 0.92)",
          backdropFilter: "blur(32px) saturate(160%)",
          border: "0.75px solid rgba(255, 255, 255, 0.14)",
          boxShadow: "0 28px 72px rgba(0, 0, 0, 0.6)",
          padding: "18px 22px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.94)" }}>
            Amac View · 偏好设置
          </div>
          <button type="button" className="al-icon-btn" onClick={onClose} aria-label="关闭设置">
            <X size={14} />
          </button>
        </div>

        {/* Image Space behavior */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: "10px 12px",
            borderRadius: 10,
            background: "rgba(255,255,255,0.04)",
          }}
        >
          <div style={{ fontSize: 12.5, fontWeight: 500 }}>主视窗图片 ↔ 瀑布流空格手势</div>
          <div className="al-pill-group" style={{ alignSelf: "flex-start" }}>
            <button
              type="button"
              className={`al-pill-btn ${settings.imageSpaceAction === "single-toggle" ? "active" : ""}`}
              onClick={() => onUpdate({ imageSpaceAction: "single-toggle" })}
            >
              单击空格直接切换（推荐 · 零记忆）
            </button>
            <button
              type="button"
              className={`al-pill-btn ${settings.imageSpaceAction === "double-toggle" ? "active" : ""}`}
              onClick={() => onUpdate({ imageSpaceAction: "double-toggle" })}
            >
              快速双击空格切换
            </button>
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.46)", lineHeight: 1.5 }}>
            视频查看态始终保持：单击空格暂停/播放，快速双击空格（或按 Tab）缩回瀑布流。
          </div>
        </div>

        {/* Double-Space timing threshold */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
            <span>快速双击空格判定窗口</span>
            <span style={{ color: "#9ec5ff", fontVariantNumeric: "tabular-nums" }}>
              {settings.doubleTapSpaceMs} ms
            </span>
          </div>
          <input
            type="range"
            className="al-scrubber"
            min={180}
            max={850}
            step={10}
            value={settings.doubleTapSpaceMs}
            onChange={(e) => onUpdate({ doubleTapSpaceMs: Number(e.target.value) })}
          />
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.44)" }}>
            严格小于 1 秒；超时自动清零，绝不与几秒后的空格产生误联动。
          </div>
        </div>

        {/* Video seek step */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
            <span>视频左右键快进 / 快退步长</span>
            <span style={{ color: "#9ec5ff", fontVariantNumeric: "tabular-nums" }}>
              {settings.videoSeekStepSec} 秒
            </span>
          </div>
          <input
            type="range"
            className="al-scrubber"
            min={1}
            max={15}
            step={1}
            value={settings.videoSeekStepSec}
            onChange={(e) => onUpdate({ videoSeekStepSec: Number(e.target.value) })}
          />
        </div>

        {/* Toggles */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12.5,
              cursor: "pointer",
              padding: "8px 10px",
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
            }}
          >
            <span>资源管理器 / 桌面空格键 Quick Look 悬浮预览</span>
            <input
              type="checkbox"
              checked={settings.quickLookEnabled}
              onChange={(e) => onUpdate({ quickLookEnabled: e.target.checked })}
              style={{ accentColor: "#9ec5ff", width: 15, height: 15 }}
            />
          </label>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12.5,
              cursor: "pointer",
              padding: "8px 10px",
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
            }}
          >
            <span>开机静默启动到系统托盘（不弹窗口，随时空格预览）</span>
            <input
              type="checkbox"
              disabled={busy}
              checked={autostart}
              onChange={(e) => void handleToggleAutostart(e.target.checked)}
              style={{ accentColor: "#9ec5ff", width: 15, height: 15 }}
            />
          </label>
        </div>

        {/* Windows Optional Open-With registration */}
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: "rgba(255,255,255,0.04)",
            border: "0.5px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12.5, fontWeight: 500 }}>Windows「打开方式 / 默认应用」候选</div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.48)", lineHeight: 1.5 }}>
            仅写入当前用户注册表（HKCU），不强绑任何格式。注册后可随时去系统设置里按喜好挑选格式。
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className="al-primary-btn"
              disabled={busy}
              style={{ padding: "6px 12px", fontSize: 12 }}
              onClick={() => void handleRegister(true)}
            >
              <Link2 size={13} />
              注册可选打开方式
            </button>
            <button
              type="button"
              className="al-primary-btn"
              disabled={busy}
              style={{ padding: "6px 12px", fontSize: 12, background: "rgba(255,255,255,0.05)" }}
              onClick={() => void openWindowsDefaultAppsCmd()}
            >
              <ExternalLink size={13} />
              打开系统默认应用
            </button>
            <button
              type="button"
              className="al-primary-btn"
              disabled={busy}
              style={{ padding: "6px 12px", fontSize: 12, background: "rgba(255,255,255,0.03)" }}
              onClick={() => void handleRegister(false)}
            >
              <Unlink2 size={13} />
              移除
            </button>
          </div>
        </div>

        {/* Engine status & Cache */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 4,
            borderTop: "0.5px solid rgba(255,255,255,0.08)",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11.5,
              color: "rgba(255,255,255,0.58)",
            }}
          >
            {ffmpegReady ? (
              <>
                <CheckCircle2 size={13} color="#6ce59e" />
                FFmpeg 精确帧率与视频封面引擎已就绪
              </>
            ) : (
              <>
                <HardDrive size={13} color="rgba(255,255,255,0.45)" />
                内置缩略图缓存引擎已就绪
              </>
            )}
          </div>
          <button
            type="button"
            className="al-pill-btn"
            disabled={busy}
            onClick={() => void handleClearCache()}
            style={{ background: "rgba(255,255,255,0.06)" }}
          >
            <Trash2 size={12} />
            清空缓存
          </button>
        </div>
      </div>
    </div>
  );
};
