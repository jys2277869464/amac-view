import type { MediaItem, MediaKind, SortDirection, SortField } from "./mediaTypes";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

export function sortMediaItems(
  items: MediaItem[],
  field: SortField,
  direction: SortDirection,
): MediaItem[] {
  const copy = items.slice();
  if (field === "explorer") {
    return direction === "desc" ? copy.reverse() : copy;
  }

  const dir = direction === "desc" ? -1 : 1;
  copy.sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case "name":
        cmp = naturalCompare(a.name ?? "", b.name ?? "");
        break;
      case "modified":
        cmp = (a.modifiedMs ?? 0) - (b.modifiedMs ?? 0);
        break;
      case "size":
        cmp = (a.size ?? 0) - (b.size ?? 0);
        break;
      case "type":
        cmp = naturalCompare(a.ext ?? "", b.ext ?? "");
        if (cmp === 0) cmp = naturalCompare(a.kind ?? "", b.kind ?? "");
        break;
      default:
        cmp = 0;
    }
    if (cmp === 0) {
      cmp = naturalCompare(a.name ?? "", b.name ?? "");
    }
    return cmp * dir;
  });
  return copy;
}

export function filterMediaItems(
  items: MediaItem[],
  kindFilter: "all" | MediaKind,
  query?: string,
): MediaItem[] {
  const q = query?.trim().toLowerCase() ?? "";
  return items.filter((item) => {
    if (kindFilter !== "all" && item.kind !== kindFilter) return false;
    if (q && !(item.name ?? "").toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface TimelineGroup {
  key: string;
  label: string;
  items: MediaItem[];
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function friendlyLabel(ts: number, now: number): string {
  const today = startOfDay(now);
  const target = startOfDay(ts);
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return "今天";
  if (diffDays === 1) return "昨天";
  const d = new Date(ts);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function groupMediaByTimeline(items: MediaItem[]): TimelineGroup[] {
  const now = Date.now();
  const buckets = new Map<string, MediaItem[]>();

  for (const item of items) {
    const ts = item.modifiedMs || item.createdMs || 0;
    const key = dayKey(ts);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }

  const keys = Array.from(buckets.keys()).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  return keys.map((key) => {
    const groupItems = buckets.get(key)!;
    const ts = groupItems[0]?.modifiedMs || groupItems[0]?.createdMs || 0;
    return {
      key,
      label: friendlyLabel(ts, now),
      items: groupItems,
    };
  });
}

export function formatDuration(seconds?: number): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[idx]}`;
}
