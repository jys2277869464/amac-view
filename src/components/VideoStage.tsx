import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { AdaptiveBarTheme, MediaItem } from "../core/mediaTypes";
import { DEFAULT_DARK_THEME, sampleTopEdgeTheme } from "../core/edgeColorSampler";
import { formatDuration } from "../core/mediaSort";
import { mediaFileUrl, probeVideoMetaCmd } from "../core/tauriBridge";

interface VideoStageProps {
  item: MediaItem;
  autoPlay?: boolean;
  seekStepSec?: number;
  togglePlaySignal: number;
  seekDeltaSignal: { seq: number; deltaSec: number };
  frameStepSignal: { seq: number; direction: -1 | 1 };
  onThemeSampled?: (theme: AdaptiveBarTheme) => void;
  onHudMessage: (msg: string) => void;
}

const FALLBACK_FPS = 30;

function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00.000";
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const wholeSec = Math.floor(rem);
  const ms = Math.floor((rem - wholeSec) * 1000);
  return `${String(mins).padStart(2, "0")}:${String(wholeSec).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  item,
  autoPlay = true,
  seekStepSec = 5,
  togglePlaySignal,
  seekDeltaSignal,
  frameStepSignal,
  onThemeSampled,
  onHudMessage,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [realFps, setRealFps] = useState<number>(item.fps || FALLBACK_FPS);
  const [fpsVerified, setFpsVerified] = useState<boolean>(Boolean(item.fps));

  const frameDuration = 1 / realFps;

  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2200);
  }, []);

  // Probe exact FPS via Rust ffprobe so [ and ] frame stepping matches real video frame cadence
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setCurrentTime(0);
    setDuration(item.durationSec || 0);
    setRealFps(item.fps || FALLBACK_FPS);
    setFpsVerified(Boolean(item.fps));
    bumpControls();

    void probeVideoMetaCmd(item.path)
      .then((meta) => {
        if (cancelled) return;
        if (meta.fps && meta.fps > 0) {
          setRealFps(meta.fps);
          setFpsVerified(true);
        }
        if (meta.durationSec && meta.durationSec > 0) {
          setDuration((prev) => (prev > 0 ? prev : meta.durationSec!));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [item.path, item.fps, item.durationSec, bumpControls]);

  const sampleCurrentFrameTheme = useCallback(() => {
    if (!onThemeSampled) return;
    const v = videoRef.current;
    if (!v || v.videoWidth === 0) {
      onThemeSampled(DEFAULT_DARK_THEME);
      return;
    }
    onThemeSampled(sampleTopEdgeTheme(v));
  }, [onThemeSampled]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => {});
      onHudMessage("播放");
    } else {
      v.pause();
      setPlaying(false);
      onHudMessage("暂停");
    }
    bumpControls();
  }, [bumpControls, onHudMessage]);

  const stepOneFrame = useCallback(
    (direction: -1 | 1) => {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      if (!v.paused) {
        v.pause();
        setPlaying(false);
      }
      // Snap to exact frame index using real probed FPS to avoid cumulative float drift
      const curFrame = Math.round(v.currentTime * realFps);
      const targetFrame = Math.max(0, curFrame + direction);
      const next = Math.min(v.duration, targetFrame / realFps + 0.0005);
      v.currentTime = next;
      setCurrentTime(next);
      onHudMessage(
        `${direction > 0 ? "+1 帧" : "−1 帧"} · F${targetFrame} · ${formatTimecode(next)}`,
      );
      bumpControls();
    },
    [realFps, bumpControls, onHudMessage],
  );

  useEffect(() => {
    if (togglePlaySignal === 0) return;
    togglePlay();
  }, [togglePlaySignal, togglePlay]);

  useEffect(() => {
    if (seekDeltaSignal.seq === 0) return;
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    const next = Math.max(0, Math.min(v.duration, v.currentTime + seekDeltaSignal.deltaSec));
    v.currentTime = next;
    setCurrentTime(next);
    const sign = seekDeltaSignal.deltaSec > 0 ? "+" : "";
    onHudMessage(`${sign}${seekDeltaSignal.deltaSec}s · ${formatDuration(next)}`);
    bumpControls();
  }, [seekDeltaSignal, bumpControls, onHudMessage]);

  useEffect(() => {
    if (frameStepSignal.seq === 0) return;
    stepOneFrame(frameStepSignal.direction);
  }, [frameStepSignal, stepOneFrame]);

  return (
    <div
      onMouseMove={bumpControls}
      onMouseLeave={() => setControlsVisible(false)}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {loadError ? (
        <div
          style={{
            padding: "20px 26px",
            borderRadius: 14,
            background: "rgba(255,255,255,0.06)",
            border: "0.5px solid rgba(255,255,255,0.12)",
            textAlign: "center",
            maxWidth: 420,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            当前视频编码暂不支持 WebView 原生解码
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.58)", lineHeight: 1.6 }}>
            {item.name}（{item.ext.toUpperCase()}）可使用你的系统默认播放器打开，或等待后续 libmpv 内核支持。
          </div>
        </div>
      ) : (
        <video
          ref={videoRef}
          src={mediaFileUrl(item.path)}
          autoPlay={autoPlay}
          muted={muted}
          playsInline
          crossOrigin="anonymous"
          onClick={togglePlay}
          onLoadedData={() => {
            sampleCurrentFrameTheme();
            if (videoRef.current) {
              setDuration(videoRef.current.duration || 0);
            }
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setLoadError("codec_unsupported")}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            cursor: "pointer",
          }}
        />
      )}

      {!loadError && (
        <div
          className={`al-video-controls ${controlsVisible ? "" : "is-hidden"}`}
          onMouseEnter={() => {
            if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            setControlsVisible(true);
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            className="al-scrubber"
            min={0}
            max={duration || 1}
            step={Math.min(0.01, frameDuration)}
            value={Math.min(currentTime, duration || 1)}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = val;
              setCurrentTime(val);
            }}
          />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="al-icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={togglePlay}
                title="播放 / 暂停 (单击 Space)"
              >
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                type="button"
                className="al-icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={() => stepOneFrame(-1)}
                title="前一帧 ( [ )"
              >
                <SkipBack size={13} />
              </button>
              <button
                type="button"
                className="al-icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={() => stepOneFrame(1)}
                title="后一帧 ( ] )"
              >
                <SkipForward size={13} />
              </button>
              <span
                style={{
                  fontSize: 11.5,
                  color: "rgba(255,255,255,0.78)",
                  fontVariantNumeric: "tabular-nums",
                  marginLeft: 4,
                }}
              >
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </span>
              {fpsVerified && (
                <span
                  style={{
                    fontSize: 10,
                    padding: "1px 6px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.1)",
                    color: "rgba(255,255,255,0.68)",
                  }}
                >
                  {Number(realFps.toFixed(2))} fps
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 10.5, color: "rgba(255,255,255,0.42)" }}>
                ←/→ ±{seekStepSec}s · [ / ] 逐帧 · 双击空格 瀑布流
              </span>
              <button
                type="button"
                className="al-icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={() => setMuted((m) => !m)}
                title={muted ? "取消静音" : "静音"}
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
