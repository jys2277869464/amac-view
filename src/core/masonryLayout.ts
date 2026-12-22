export interface MasonryLayoutItem {
  id: string;
  aspectRatio: number;
}

export interface MasonryBox {
  id: string;
  index: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MasonryLayoutResult {
  boxes: MasonryBox[];
  totalHeight: number;
  columnCount: number;
  columnWidth: number;
}

export interface MasonryOptions {
  containerWidth: number;
  targetColumnWidth: number;
  gap: number;
  paddingX?: number;
  paddingTop?: number;
  paddingBottom?: number;
  minColumns?: number;
  maxColumns?: number;
  footerHeight?: number;
}

const MIN_ASPECT = 0.35;
const MAX_ASPECT = 3.0;
const DEFAULT_ASPECT = 1.33;

function clampAspect(ar: number): number {
  if (typeof ar !== "number" || !Number.isFinite(ar) || ar <= 0) {
    return DEFAULT_ASPECT;
  }
  if (ar < MIN_ASPECT) return MIN_ASPECT;
  if (ar > MAX_ASPECT) return MAX_ASPECT;
  return ar;
}

function safeNonNegative(n: number | undefined, fallback: number): number {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return fallback;
  return n;
}

export function computeMasonryLayout(
  items: MasonryLayoutItem[],
  options: MasonryOptions,
): MasonryLayoutResult {
  const containerWidth = options.containerWidth;
  const gap = safeNonNegative(options.gap, 0);
  const paddingX = safeNonNegative(options.paddingX, 0);
  const paddingTop = safeNonNegative(options.paddingTop, 0);
  const paddingBottom = safeNonNegative(options.paddingBottom, 0);
  const footerHeight = safeNonNegative(options.footerHeight, 0);
  const targetColumnWidth =
    typeof options.targetColumnWidth === "number" &&
    Number.isFinite(options.targetColumnWidth) &&
    options.targetColumnWidth > 0
      ? options.targetColumnWidth
      : 240;

  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    typeof containerWidth !== "number" ||
    !Number.isFinite(containerWidth) ||
    containerWidth <= 0
  ) {
    return {
      boxes: [],
      totalHeight: paddingTop + paddingBottom + footerHeight,
      columnCount: 0,
      columnWidth: 0,
    };
  }

  const innerWidth = containerWidth - paddingX * 2;
  if (innerWidth <= 0) {
    return {
      boxes: [],
      totalHeight: paddingTop + paddingBottom + footerHeight,
      columnCount: 0,
      columnWidth: 0,
    };
  }

  const minColumns = Math.max(
    1,
    Math.floor(
      typeof options.minColumns === "number" && Number.isFinite(options.minColumns)
        ? options.minColumns
        : 1,
    ),
  );
  const maxColumnsRaw =
    typeof options.maxColumns === "number" && Number.isFinite(options.maxColumns)
      ? Math.floor(options.maxColumns)
      : Number.MAX_SAFE_INTEGER;
  const maxColumns = Math.max(minColumns, maxColumnsRaw);

  let columnCount = Math.floor((innerWidth + gap) / (targetColumnWidth + gap));
  if (!Number.isFinite(columnCount) || columnCount < 1) columnCount = 1;
  if (columnCount < minColumns) columnCount = minColumns;
  if (columnCount > maxColumns) columnCount = maxColumns;

  let columnWidth = (innerWidth - gap * (columnCount - 1)) / columnCount;
  if (!Number.isFinite(columnWidth) || columnWidth <= 0) {
    columnCount = 1;
    columnWidth = innerWidth;
  }

  const columnHeights = new Array<number>(columnCount).fill(paddingTop);
  const boxes: MasonryBox[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const aspect = clampAspect(item ? item.aspectRatio : DEFAULT_ASPECT);
    const height = Math.round(columnWidth / aspect);

    let shortestCol = 0;
    let shortestHeight = columnHeights[0];
    for (let c = 1; c < columnCount; c++) {
      if (columnHeights[c] < shortestHeight) {
        shortestHeight = columnHeights[c];
        shortestCol = c;
      }
    }

    const x = Math.round(paddingX + shortestCol * (columnWidth + gap));
    const y = Math.round(columnHeights[shortestCol]);

    boxes[i] = {
      id: item && typeof item.id === "string" ? item.id : String(i),
      index: i,
      column: shortestCol,
      x,
      y,
      width: Math.round(columnWidth),
      height,
    };

    columnHeights[shortestCol] = y + height + gap;
  }

  let maxColumnHeight = paddingTop;
  for (let c = 0; c < columnCount; c++) {
    const h = columnHeights[c] - gap;
    if (h > maxColumnHeight) maxColumnHeight = h;
  }
  if (maxColumnHeight < paddingTop) maxColumnHeight = paddingTop;

  const totalHeight = maxColumnHeight + paddingBottom + footerHeight;

  return {
    boxes,
    totalHeight,
    columnCount,
    columnWidth,
  };
}

export function getVisibleBoxes(
  boxes: MasonryBox[],
  scrollTop: number,
  viewportHeight: number,
  overscanPx: number = 320,
): MasonryBox[] {
  if (!Array.isArray(boxes) || boxes.length === 0) return [];

  const st = typeof scrollTop === "number" && Number.isFinite(scrollTop) ? scrollTop : 0;
  const vh =
    typeof viewportHeight === "number" && Number.isFinite(viewportHeight) && viewportHeight > 0
      ? viewportHeight
      : 0;
  const overscan =
    typeof overscanPx === "number" && Number.isFinite(overscanPx) && overscanPx > 0
      ? overscanPx
      : 0;

  const top = st - overscan;
  const bottom = st + vh + overscan;

  const result: MasonryBox[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y + b.height < top) continue;
    if (b.y > bottom) continue;
    result.push(b);
  }
  return result;
}

export function findNeighborIndex(
  boxes: MasonryBox[],
  currentIndex: number,
  direction: "left" | "right" | "up" | "down",
): number {
  if (!Array.isArray(boxes) || boxes.length === 0) return -1;
  if (
    typeof currentIndex !== "number" ||
    !Number.isFinite(currentIndex) ||
    currentIndex < 0 ||
    currentIndex >= boxes.length
  ) {
    return -1;
  }

  const current = boxes[currentIndex];
  if (!current) return -1;

  if (direction === "up" || direction === "down") {
    let bestIndex = -1;
    let bestY = direction === "up" ? -Infinity : Infinity;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.column !== current.column) continue;
      if (direction === "up") {
        if (b.y < current.y && b.y > bestY) {
          bestY = b.y;
          bestIndex = i;
        }
      } else {
        if (b.y > current.y && b.y < bestY) {
          bestY = b.y;
          bestIndex = i;
        }
      }
    }
    return bestIndex;
  }

  const targetColumn = direction === "left" ? current.column - 1 : current.column + 1;
  const currentCenterY = current.y + current.height / 2;

  let bestIndex = -1;
  let bestDistance = Infinity;
  let bestCenterY = Infinity;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.column !== targetColumn) continue;
    const centerY = b.y + b.height / 2;
    const dist = Math.abs(centerY - currentCenterY);
    if (dist < bestDistance || (dist === bestDistance && centerY < bestCenterY)) {
      bestDistance = dist;
      bestCenterY = centerY;
      bestIndex = i;
    }
  }

  return bestIndex;
}
