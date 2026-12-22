export type ImageSpaceAction = "single-toggle" | "double-toggle";

export interface AuraSettings {
  doubleTapSpaceMs: number;
  videoSeekStepSec: number;
  quickLookEnabled: boolean;
  imageSpaceAction: ImageSpaceAction;
  showFileNameInViewer: boolean;
  defaultMasonryColWidth: number;
}

export const DEFAULT_SETTINGS: AuraSettings = {
  doubleTapSpaceMs: 520,
  videoSeekStepSec: 5,
  quickLookEnabled: true,
  imageSpaceAction: "single-toggle",
  showFileNameInViewer: true,
  defaultMasonryColWidth: 235,
};

const STORAGE_KEY = "auralook.settings.v3";

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function sanitize(input: Partial<AuraSettings>): AuraSettings {
  const merged = { ...DEFAULT_SETTINGS, ...input };
  return {
    doubleTapSpaceMs: clamp(merged.doubleTapSpaceMs, 180, 850, DEFAULT_SETTINGS.doubleTapSpaceMs),
    videoSeekStepSec: clamp(merged.videoSeekStepSec, 1, 30, DEFAULT_SETTINGS.videoSeekStepSec),
    quickLookEnabled:
      typeof merged.quickLookEnabled === "boolean"
        ? merged.quickLookEnabled
        : DEFAULT_SETTINGS.quickLookEnabled,
    imageSpaceAction:
      merged.imageSpaceAction === "double-toggle" ? "double-toggle" : "single-toggle",
    showFileNameInViewer:
      typeof merged.showFileNameInViewer === "boolean"
        ? merged.showFileNameInViewer
        : DEFAULT_SETTINGS.showFileNameInViewer,
    defaultMasonryColWidth: clamp(
      merged.defaultMasonryColWidth,
      140,
      400,
      DEFAULT_SETTINGS.defaultMasonryColWidth,
    ),
  };
}

function readRaw(): Partial<AuraSettings> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Partial<AuraSettings>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeRaw(settings: AuraSettings): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): AuraSettings {
  return sanitize(readRaw());
}

export function saveSettings(patch: Partial<AuraSettings>): AuraSettings {
  const updated = sanitize({ ...loadSettings(), ...patch });
  writeRaw(updated);
  return updated;
}

export function resetSettings(): AuraSettings {
  const defaults: AuraSettings = { ...DEFAULT_SETTINGS };
  writeRaw(defaults);
  return defaults;
}
