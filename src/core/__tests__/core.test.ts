import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { DoubleSpaceMachine } from "../doubleSpaceMachine";
import { computeMasonryLayout, findNeighborIndex, getVisibleBoxes } from "../masonryLayout";
import { naturalCompare, sortMediaItems } from "../mediaSort";
import { themeFromRgb } from "../edgeColorSampler";
import { DEFAULT_SETTINGS, loadSettings, resetSettings, saveSettings } from "../settingsStore";
import type { MediaItem } from "../mediaTypes";

describe("DoubleSpaceMachine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("triggers double-tap within window in image/masonry mode without single-tap side effects", () => {
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    let clock = 1000;
    const machine = new DoubleSpaceMachine({
      doubleTapMs: 320,
      onSingleTap: onSingle,
      onDoubleTap: onDouble,
      now: () => clock,
    });
    machine.setMode("immediate-single-none");

    expect(machine.press()).toBe("pending");
    clock += 180;
    expect(machine.press()).toBe("double");
    expect(onDouble).toHaveBeenCalledTimes(1);
    expect(onSingle).not.toHaveBeenCalled();
  });

  it("NEVER links two space presses separated by >= 1 second", () => {
    const onDouble = vi.fn();
    let clock = 1000;
    const machine = new DoubleSpaceMachine({
      doubleTapMs: 320,
      onDoubleTap: onDouble,
      now: () => clock,
    });
    machine.setMode("immediate-single-none");

    expect(machine.press()).toBe("pending");
    clock += 1500;
    expect(machine.press()).toBe("pending");
    expect(onDouble).not.toHaveBeenCalled();
  });

  it("in video mode: single tap toggles pause after window, fast double-tap triggers zoom without pause", () => {
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    let clock = 0;
    const machine = new DoubleSpaceMachine({
      doubleTapMs: 300,
      onSingleTap: onSingle,
      onDoubleTap: onDouble,
      now: () => clock,
    });
    machine.setMode("single-or-double");

    // Single tap -> wait 350ms -> single fires
    machine.press();
    clock += 350;
    vi.advanceTimersByTime(350);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onDouble).not.toHaveBeenCalled();

    // Fast double tap -> double fires, single does NOT fire again
    machine.press();
    clock += 160;
    vi.advanceTimersByTime(160);
    machine.press();
    clock += 400;
    vi.advanceTimersByTime(400);
    expect(onDouble).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledTimes(1);
  });

  it("ignores keydown auto-repeat events", () => {
    const onDouble = vi.fn();
    const machine = new DoubleSpaceMachine({ doubleTapMs: 320, onDoubleTap: onDouble });
    machine.press(false);
    expect(machine.press(true)).toBe("ignored");
    expect(onDouble).not.toHaveBeenCalled();
  });
});

describe("computeMasonryLayout", () => {
  it("places items into shortest columns and computes visible window accurately", () => {
    const items = [
      { id: "a", aspectRatio: 0.75 },
      { id: "b", aspectRatio: 1.5 },
      { id: "c", aspectRatio: 1.0 },
      { id: "d", aspectRatio: 1.2 },
    ];
    const layout = computeMasonryLayout(items, {
      containerWidth: 900,
      targetColumnWidth: 260,
      gap: 16,
      paddingX: 20,
      paddingTop: 16,
    });
    expect(layout.columnCount).toBe(3);
    expect(layout.boxes).toHaveLength(4);
    // 4th item should go into the shortest column (col 1 which had widest aspect 1.5 -> shortest height)
    expect(layout.boxes[3].column).toBe(1);
    expect(getVisibleBoxes(layout.boxes, 0, 500, 100).length).toBeGreaterThan(0);
    expect(findNeighborIndex(layout.boxes, 0, "right")).toBe(1);
  });
});

describe("mediaSort & edgeColorSampler", () => {
  it("performs Windows Explorer style natural numeric sorting", () => {
    expect(naturalCompare("img2.jpg", "img10.jpg")).toBeLessThan(0);
    const items: MediaItem[] = [
      { path: "1", name: "photo10.png", ext: "png", kind: "image", size: 10, modifiedMs: 1, createdMs: 1 },
      { path: "2", name: "photo2.png", ext: "png", kind: "image", size: 20, modifiedMs: 2, createdMs: 2 },
    ];
    const sorted = sortMediaItems(items, "name", "asc");
    expect(sorted[0].name).toBe("photo2.png");
    // explorer mode preserves exact incoming order
    expect(sortMediaItems(items, "explorer", "asc")[0].name).toBe("photo10.png");
  });

  it("adapts titlebar contrast for light and dark sampled images", () => {
    expect(themeFromRgb(240, 240, 245).isDark).toBe(false);
    expect(themeFromRgb(20, 24, 30).isDark).toBe(true);
  });

  it("clamps double-tap space window strictly below 1 second in settingsStore", () => {
    const saved = saveSettings({ doubleTapSpaceMs: 3000, videoSeekStepSec: 5 });
    expect(saved.doubleTapSpaceMs).toBeLessThanOrEqual(850);
    expect(saved.doubleTapSpaceMs).toBeLessThan(1000);
    expect(loadSettings().videoSeekStepSec).toBe(5);
    expect(resetSettings().doubleTapSpaceMs).toBe(DEFAULT_SETTINGS.doubleTapSpaceMs);
  });
});
