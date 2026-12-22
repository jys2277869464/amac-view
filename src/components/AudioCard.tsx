import React, { useEffect, useRef, useState } from "react";
import { Music, Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { MediaItem } from "../core/mediaTypes";
import { formatDuration, formatFileSize } from "../core/mediaSort";
import { mediaFileUrl } from "../core/tauriBridge";

interface AudioCardProps {
  item: MediaItem;
  autoPlay?: boolean;
  /** Incrementing trigger from parent DoubleSpaceMachine single-tap */
  togglePlaySignal?: number;
  compact?: boolean;
}

export const AudioCard: React.FC<AudioCardProps> = ({
  item,
  autoPlay = true,
  togglePlaySignal = 0,
  compact = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  const src = mediaFileUrl(item.path);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    setDuration(0);
    if (autoPlay) {
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }, [item.path, autoPlay]);

  useEffect(() => {
    if (togglePlaySignal === 0) return;
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  }, [togglePlaySignal]);

  // Animated organic frosted-glass equalizer bars
  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bars = 36;
    const render = (time: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barW = Math.max(2, (w - (bars - 1) * 4) / bars);
      for (let i = 0; i < bars; i++) {
        const phase = time * 0.0038 + i * 0.42;
        const envelope = Math.sin((i / (bars - 1)) * Math.PI);
        const amp = playing
          ? 0.22 + 0.78 * envelope * (0.45 + 0.55 * Math.abs(Math.sin(phase) * Math.cos(phase * 0.6)))
          : 0.14 + 0.12 * envelope;
        const barH = Math.max(4, h * amp);
        const x = i * (barW + 4);
        const y = (h - barH) / 2;

        const grad = ctx.createLinearGradient(0, y, 0, y + barH);
        grad.addColorStop(0, "rgba(182, 212, 255, 0.92)");
        grad.addColorStop(1, "rgba(196, 178, 255, 0.55)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  return (
    <div
      className="al-audio-card"
      style={compact ? { padding: "20px 22px", width: 380 } : undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <audio
        ref={audioRef}
        src={src}
        muted={muted}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div
        style={{
          width: 74,
          height: 74,
          borderRadius: 20,
          background:
            "radial-gradient(circle at 30% 25%, rgba(180,210,255,0.32), rgba(110,120,170,0.16) 70%)",
          border: "0.75px solid rgba(255,255,255,0.2)",
          boxShadow: "0 14px 30px rgba(0,0,0,0.35)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Music size={30} strokeWidth={1.6} color="rgba(230,240,255,0.92)" />
      </div>

      <div style={{ textAlign: "center", width: "100%" }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: "rgba(255,255,255,0.94)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
          title={item.name}
        >
          {item.name}
        </div>
        <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.48)", marginTop: 4 }}>
          {item.ext.toUpperCase()} · {formatFileSize(item.size)}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={300}
        height={44}
        style={{ width: "100%", height: 44, opacity: 0.92 }}
      />

      <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
        <input
          type="range"
          className="al-scrubber"
          min={0}
          max={duration || 1}
          step={0.05}
          value={Math.min(currentTime, duration || 1)}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (audioRef.current) audioRef.current.currentTime = val;
            setCurrentTime(val);
          }}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 11,
            color: "rgba(255,255,255,0.5)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span>{formatDuration(currentTime)}</span>
          <span>{formatDuration(duration)}</span>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <button
          type="button"
          className="al-icon-btn"
          style={{ width: 32, height: 32 }}
          onClick={() => setMuted((m) => !m)}
          title={muted ? "取消静音" : "静音"}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>

        <button
          type="button"
          onClick={togglePlay}
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "0.75px solid rgba(255,255,255,0.22)",
            background: "rgba(255,255,255,0.16)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            boxShadow: "0 8px 20px rgba(0,0,0,0.32)",
          }}
          title="播放 / 暂停 (Space)"
        >
          {playing ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
        </button>
      </div>
    </div>
  );
};
