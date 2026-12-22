export type SpaceMachineMode = "immediate-single-none" | "single-or-double";

export type PressResult = "ignored" | "pending" | "double";

export interface SpaceMachineOptions {
  doubleTapMs?: number;
  onSingleTap?: () => void;
  onDoubleTap: () => void;
  now?: () => number;
}

const MIN_DOUBLE_TAP_MS = 180;
const MAX_DOUBLE_TAP_MS = 850;
const DEFAULT_DOUBLE_TAP_MS = 520;

function clampDoubleTapMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_DOUBLE_TAP_MS;
  if (ms < MIN_DOUBLE_TAP_MS) return MIN_DOUBLE_TAP_MS;
  if (ms > MAX_DOUBLE_TAP_MS) return MAX_DOUBLE_TAP_MS;
  return ms;
}

/**
 * Precision Space single-tap vs fast double-tap state machine.
 * Enforces a strict fast double-tap window (default 320ms, never >= 1000ms)
 * so taps separated by a second or more never accidentally link together.
 */
export class DoubleSpaceMachine {
  private mode: SpaceMachineMode = "immediate-single-none";
  private doubleTapMs: number;
  private readonly onSingleTap?: () => void;
  private readonly onDoubleTap: () => void;
  private readonly now: () => number;

  private lastPressTime: number | null = null;
  private pendingSingleTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: SpaceMachineOptions) {
    this.doubleTapMs = clampDoubleTapMs(options.doubleTapMs ?? DEFAULT_DOUBLE_TAP_MS);
    this.onSingleTap = options.onSingleTap;
    this.onDoubleTap = options.onDoubleTap;
    this.now = options.now ?? (() => Date.now());
  }

  setMode(mode: SpaceMachineMode): void {
    if (this.mode === mode) return;
    this.clearPendingSingle();
    this.lastPressTime = null;
    this.mode = mode;
  }

  setDoubleTapMs(ms: number): void {
    this.doubleTapMs = clampDoubleTapMs(ms);
  }

  press(isRepeat: boolean = false): PressResult {
    if (this.disposed || isRepeat) return "ignored";

    const t = this.now();

    if (this.mode === "immediate-single-none") {
      if (this.lastPressTime !== null && t - this.lastPressTime <= this.doubleTapMs) {
        this.lastPressTime = null;
        this.onDoubleTap();
        return "double";
      }
      this.lastPressTime = t;
      return "pending";
    }

    // 'single-or-double' mode (Video / Audio viewer)
    if (
      this.pendingSingleTimer !== null &&
      this.lastPressTime !== null &&
      t - this.lastPressTime <= this.doubleTapMs
    ) {
      // Second tap arrived cleanly inside window -> cancel play/pause & fire double-tap zoom
      this.clearPendingSingle();
      this.lastPressTime = null;
      this.onDoubleTap();
      return "double";
    }

    this.clearPendingSingle();
    this.lastPressTime = t;
    this.pendingSingleTimer = setTimeout(() => {
      this.pendingSingleTimer = null;
      this.lastPressTime = null;
      if (this.disposed || this.mode !== "single-or-double") return;
      this.onSingleTap?.();
    }, this.doubleTapMs);

    return "pending";
  }

  reset(): void {
    this.clearPendingSingle();
    this.lastPressTime = null;
  }

  dispose(): void {
    this.disposed = true;
    this.clearPendingSingle();
    this.lastPressTime = null;
  }

  private clearPendingSingle(): void {
    if (this.pendingSingleTimer !== null) {
      clearTimeout(this.pendingSingleTimer);
      this.pendingSingleTimer = null;
    }
  }
}
