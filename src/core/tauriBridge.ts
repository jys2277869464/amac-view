import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { DirectoryPayload, WindowMode } from "./mediaTypes";

export interface VideoMetaResult {
  width?: number;
  height?: number;
  durationSec?: number;
  fps?: number;
  thumbnailPath?: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function mediaFileUrl(filePath: string): string {
  if (!filePath) return "";
  if (
    filePath.startsWith("http://") ||
    filePath.startsWith("https://") ||
    filePath.startsWith("blob:") ||
    filePath.startsWith("data:")
  ) {
    return filePath;
  }
  if (isTauriRuntime()) {
    return convertFileSrc(filePath);
  }
  return filePath;
}

export async function getInitialPayload(mode: WindowMode): Promise<DirectoryPayload | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DirectoryPayload | null>("get_initial_payload", { mode });
}

export async function openPathCmd(path: string): Promise<DirectoryPayload> {
  return invoke<DirectoryPayload>("open_path", { path });
}

export async function pickMediaFileCmd(): Promise<DirectoryPayload | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DirectoryPayload | null>("pick_media_file");
}

export async function pickFolderCmd(): Promise<DirectoryPayload | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DirectoryPayload | null>("pick_folder");
}

export async function hideQuickLookCmd(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("hide_quicklook");
}

export async function resizeQuickLookForItemCmd(
  kind: string,
  width?: number,
  height?: number,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("resize_quicklook_for_item", {
    kind,
    width: width ?? null,
    height: height ?? null,
  });
}

export async function promoteQuickLookToMainCmd(
  path: string,
  openMasonry: boolean = false,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("promote_quicklook_to_main", { path, openMasonry });
}

export async function hideMainToTrayCmd(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("hide_main_to_tray");
}

export async function getQuickLookEnabledCmd(): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  return invoke<boolean>("get_quicklook_enabled");
}

export async function setQuickLookEnabledCmd(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_quicklook_enabled", { enabled });
}

export async function getImageThumbnailCmd(path: string): Promise<string> {
  if (!isTauriRuntime()) return path;
  return invoke<string>("get_image_thumbnail", { path });
}

export async function probeVideoMetaCmd(path: string): Promise<VideoMetaResult> {
  if (!isTauriRuntime()) return {};
  return invoke<VideoMetaResult>("probe_video_meta", { path });
}

export async function clearThumbCacheCmd(): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("clear_thumb_cache");
}

export async function getFfmpegAvailableCmd(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("get_ffmpeg_available");
}

export async function revealInExplorerCmd(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("reveal_in_explorer", { path });
}

export async function registerWindowsOpenWithCmd(register: boolean): Promise<string> {
  if (!isTauriRuntime()) return "仅桌面端可用";
  return invoke<string>("register_windows_open_with", { register });
}

export async function getAutostartEnabledCmd(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("get_autostart_enabled");
}

export async function setAutostartEnabledCmd(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_autostart_enabled", { enabled });
}

export async function openWindowsDefaultAppsCmd(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("open_windows_default_apps");
}

export async function minimizeCurrentWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeCurrentWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function startDraggingWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startDragging();
}

export async function listenEvent<T>(
  eventName: string,
  handler: (payload: T) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<T>(eventName, (ev) => handler(ev.payload));
}

export async function listenFileDrop(
  handler: (paths: string[]) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type === "drop" && event.payload.paths.length > 0) {
      handler(event.payload.paths);
    }
  });
}
