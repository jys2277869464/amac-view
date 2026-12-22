import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DoubleSpaceMachine } from "../doubleSpaceMachine";
import { computeMasonryLayout, getVisibleBoxes, findNeighborIndex } from "../masonryLayout";
import {
  filterMediaItems,
  groupMediaByTimeline,
  formatDuration,
  formatFileSize,
} from "../mediaSort";
import { ImagePreloader } from "../imagePreloader";
import type { MediaItem } from "../mediaTypes";

describe("DoubleSpaceMachine edge cases", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("triggers double-tap for a 480ms separation within the default 520ms window", () => {
    const onDoubleTap = vi.fn();
    const onSingleTap = vi.fn();
    let clock = 1000;
    const machine = new DoubleSpaceMachine({
      onDoubleTap,
      onSingleTap,
      now: () => clock,
    });
    machine.setMode("single-or-double");

    machine.press();
    clock += 480;
    vi.advanceTimersByTime(480);
    machine.press();

    expect(onDoubleTap).toHaveBeenCalledTimes(1);
    expect(onSingleTap).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(onSingleTap).not.toHaveBeenCalled();
  });

  it("never triggers double-tap for a 1000ms separation", () => {
    const onDoubleTap = vi.fn();
    const onSingleTap = vi.fn();
    let clock = 1000;
    const machine = new DoubleSpaceMachine({
      onDoubleTap,
      onSingleTap,
      now: () => clock,
    });
    machine.setMode("single-or-double");

    machine.press();
    clock += 1000;
    vi.advanceTimersByTime(1000);
    machine.press();
    clock += 1000;
    vi.advanceTimersByTime(1000);

    expect(onDoubleTap).not.toHaveBeenCalled();
    expect(onSingleTap).toHaveBeenCalledTimes(2);
  });

  it("cancels a pending single-tap timer when switching modes", () => {
    const onDoubleTap = vi.fn();
    const onSingleTap = vi.fn();
    const machine = new DoubleSpaceMachine({ onDoubleTap, onSingleTap });
    machine.setMode("single-or-double");

    machine.press();
    machine.setMode("immediate-single-none");
    vi.advanceTimersByTime(2000);

    expect(onSingleTap).not.toHaveBeenCalled();
    expect(onDoubleTap).not.toHaveBeenCalled();
  });

  it("prevents further callbacks after dispose", () => {
    const onDoubleTap = vi.fn();
    const onSingleTap = vi.fn();
    const machine = new DoubleSpaceMachine({ onDoubleTap, onSingleTap });
    machine.setMode("single-or-double");

    machine.press();
    machine.dispose();
    machine.press();
    vi.advanceTimersByTime(2000);

    expect(onSingleTap).not.toHaveBeenCalled();
    expect(onDoubleTap).not.toHaveBeenCalled();
  });
});

describe("masonryLayout edge cases", () => {
  const makeItems = (count: number, aspectRatio = 1) =>
    Array.from({ length: count }, (_, i) => ({ id: `item-${i}`, aspectRatio }));

  it("handles empty items and containerWidth = 0 safely", () => {
    const empty = computeMasonryLayout([], {
      containerWidth: 800,
      targetColumnWidth: 200,
      gap: 12,
    });
    expect(empty.boxes).toEqual([]);
    expect(empty.totalHeight).toBe(0);
    expect(getVisibleBoxes(empty.boxes, 0, 1000)).toEqual([]);

    const zeroW = computeMasonryLayout(makeItems(5), {
      containerWidth: 0,
      targetColumnWidth: 200,
      gap: 12,
    });
    expect(zeroW.boxes).toEqual([]);
    expect(zeroW.columnCount).toBe(0);
  });

  it("clamps extreme aspect ratios (0.05 and 20) to sane bounds", () => {
    const layout = computeMasonryLayout(
      [
        { id: "tall", aspectRatio: 0.05 },
        { id: "wide", aspectRatio: 20 },
      ],
      { containerWidth: 620, targetColumnWidth: 280, gap: 12 },
    );
    expect(layout.boxes).toHaveLength(2);
    // Clamped to [0.35, 3.0]
    expect(layout.boxes[0].height).toBeLessThanOrEqual(Math.ceil(layout.columnWidth / 0.35) + 1);
    expect(layout.boxes[1].height).toBeGreaterThanOrEqual(Math.floor(layout.columnWidth / 3.0) - 1);
  });

  it("lays out 200 items quickly with zero vertical overlaps per column", () => {
    const start = performance.now();
    const layout = computeMasonryLayout(makeItems(200, 1.4), {
      containerWidth: 1200,
      targetColumnWidth: 240,
      gap: 14,
      paddingX: 20,
      paddingTop: 16,
    });
    expect(layout.boxes).toHaveLength(200);
    expect(performance.now() - start).toBeLessThan(150);

    const byCol = new Map<number, typeof layout.boxes>();
    for (const b of layout.boxes) {
      const arr = byCol.get(b.column) ?? [];
      arr.push(b);
      byCol.set(b.column, arr);
    }
    for (const colBoxes of byCol.values()) {
      colBoxes.sort((a, b) => a.y - b.y);
      for (let i = 1; i < colBoxes.length; i++) {
        expect(colBoxes[i].y).toBeGreaterThanOrEqual(colBoxes[i - 1].y + colBoxes[i - 1].height);
      }
    }
  });

  it("navigates neighbors and returns -1 at outer grid edges", () => {
    const layout = computeMasonryLayout(makeItems(9, 1), {
      containerWidth: 940,
      targetColumnWidth: 300,
      gap: 10,
    });
    expect(layout.columnCount).toBe(3);
    expect(findNeighborIndex(layout.boxes, 0, "up")).toBe(-1);
    expect(findNeighborIndex(layout.boxes, 0, "left")).toBe(-1);
    expect(findNeighborIndex(layout.boxes, 0, "right")).toBe(1);
    expect(findNeighborIndex(layout.boxes, 0, "down")).toBe(3);
    expect(findNeighborIndex(layout.boxes, 4, "up")).toBe(1);
    expect(findNeighborIndex(layout.boxes, 4, "down")).toBe(7);
    expect(findNeighborIndex(layout.boxes, 8, "down")).toBe(-1);
    expect(findNeighborIndex(layout.boxes, 8, "right")).toBe(-1);
  });
});

describe("mediaSort & formatting edge cases", () => {
  const now = Date.now();
  const yesterday = now - 24 * 60 * 60 * 1000;
  const media: MediaItem[] = [
    { path: "1", name: "Sunset.JPG", ext: "jpg", kind: "image", size: 1024, modifiedMs: now, createdMs: now },
    { path: "2", name: "beach.png", ext: "png", kind: "image", size: 2048, modifiedMs: now, createdMs: now },
    { path: "3", name: "Vacation.mp4", ext: "mp4", kind: "video", size: 5242880, modifiedMs: yesterday, createdMs: yesterday },
    { path: "4", name: "theme.flac", ext: "flac", kind: "audio", size: 1536, modifiedMs: yesterday, createdMs: yesterday },
  ];

  it("filters case-insensitively by query and kind", () => {
    expect(filterMediaItems(media, "all", "SUNSET").map((m) => m.path)).toEqual(["1"]);
    expect(filterMediaItems(media, "image", "BeAcH").map((m) => m.path)).toEqual(["2"]);
    expect(filterMediaItems(media, "video").map((m) => m.path)).toEqual(["3"]);
    expect(filterMediaItems(media, "audio").map((m) => m.path)).toEqual(["4"]);
  });

  it("groups items into 今天 and 昨天 timeline buckets", () => {
    const groups = groupMediaByTimeline(media);
    expect(groups.map((g) => g.label)).toEqual(["今天", "昨天"]);
    expect(groups[0].items).toHaveLength(2);
    expect(groups[1].items).toHaveLength(2);
  });

  it("formats durations and file sizes accurately", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(65)).toBe("01:05");
    expect(formatDuration(3665)).toBe("1:01:05");
    expect(formatDuration(Number.NaN)).toBe("00:00");

    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(5242880)).toBe("5 MB");
  });
});

describe("ImagePreloader LRU & neighbor wrapping", () => {
  const createdUrls: string[] = [];
  const originalImage = globalThis.Image;

  class MockImage {
    decoding = "";
    private _src = "";
    get src() {
      return this._src;
    }
    set src(val: string) {
      this._src = val;
      createdUrls.push(val);
    }
  }

  beforeEach(() => {
    createdUrls.length = 0;
    // @ts-expect-error test mock
    globalThis.Image = MockImage;
  });

  afterEach(() => {
    globalThis.Image = originalImage;
  });

  it("caches up to maxCacheSize and evicts oldest entry cleanly", () => {
    const preloader = new ImagePreloader(2);
    preloader.preload("u1");
    preloader.preload("u2");
    preloader.preload("u1"); // refresh u1
    preloader.preload("u3"); // should evict u2
    expect(createdUrls).toEqual(["u1", "u2", "u3"]);
    preloader.preload("u2"); // u2 was evicted so it loads again
    expect(createdUrls).toEqual(["u1", "u2", "u3", "u2"]);
  });

  it("wraps neighbor indices safely across array boundaries", () => {
    const preloader = new ImagePreloader(10);
    preloader.preloadNeighbors(["a", "b", "c"], 0, 1);
    expect(createdUrls).toContain("b");
    expect(createdUrls).toContain("c");
    expect(() => preloader.preloadNeighbors([], 0, 2)).not.toThrow();
  });
});
