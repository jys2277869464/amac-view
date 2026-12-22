export type MediaKind =
  | "image"
  | "video"
  | "audio"
  | "text"
  | "markdown"
  | "pdf"
  | "docx"
  | "folder"
  | "unknown";

const BROWSER_NATIVE_IMAGE_EXTS = new Set([
  "jpg",
  "jpeg",
  "jfif",
  "png",
  "webp",
  "gif",
  "bmp",
  "svg",
  "avif",
  "ico",
  "cur",
]);

export function isBrowserNativeImageExt(ext: string): boolean {
  return BROWSER_NATIVE_IMAGE_EXTS.has(ext.toLowerCase());
}

export interface MediaItem {
  /** Absolute normalized file path on disk */
  path: string;
  /** File name with extension */
  name: string;
  /** Lowercase extension without dot, e.g. "jpg", "mp4", "flac" */
  ext: string;
  /** Classified media type */
  kind: MediaKind;
  /** File size in bytes */
  size: number;
  /** Last modified timestamp in milliseconds since epoch */
  modifiedMs: number;
  /** Created timestamp in milliseconds since epoch */
  createdMs: number;
  /** Intrinsic pixel width if known (images/videos) */
  width?: number;
  /** Intrinsic pixel height if known (images/videos) */
  height?: number;
  /** Duration in seconds for video/audio if known */
  durationSec?: number;
  /** Frame rate (fps) for video if known */
  fps?: number;
  /** Cached thumbnail path on disk if generated */
  thumbnailPath?: string;
}

export type WindowMode = "main" | "quicklook";

export type MainViewState = "viewer" | "masonry";

export type SortField = "explorer" | "name" | "modified" | "size" | "type";

export type SortDirection = "asc" | "desc";

export interface DirectoryPayload {
  /** Folder path */
  directory: string;
  /** Ordered list of supported media items */
  items: MediaItem[];
  /** Index of the active/opened file inside items */
  activeIndex: number;
  /** Whether the order came directly from Windows Explorer current sort */
  fromExplorerOrder: boolean;
  /** True when user opened a folder directly or requested Masonry gallery */
  openedAsDirectory?: boolean;
}

export interface AdaptiveBarTheme {
  /** CSS rgba background color for the minimal top bar */
  barBg: string;
  /** Subtle bottom border / highlight tint */
  borderColor: string;
  /** Primary foreground icon/text color with accessible contrast */
  fgColor: string;
  /** Muted subtle foreground color for the close button in idle state */
  mutedFgColor: string;
  /** Subtle hover backdrop for the minimal close button */
  hoverBg: string;
  /** Whether sampled region is visually dark */
  isDark: boolean;
}
