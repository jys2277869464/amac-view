export class ImagePreloader {
  private readonly maxCacheSize: number;
  private readonly cache: Map<string, HTMLImageElement>;

  constructor(maxCacheSize: number = 24) {
    this.maxCacheSize = Math.max(1, Math.floor(maxCacheSize));
    this.cache = new Map<string, HTMLImageElement>();
  }

  preload(url: string): void {
    if (!url) return;

    if (this.cache.has(url)) {
      const existing = this.cache.get(url)!;
      this.cache.delete(url);
      this.cache.set(url, existing);
      return;
    }

    const img = new Image();
    img.decoding = "async";
    img.src = url;
    this.cache.set(url, img);

    while (this.cache.size > this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      this.cache.delete(oldestKey);
    }
  }

  preloadNeighbors(urls: string[], activeIndex: number, radius: number = 2): void {
    const length = urls.length;
    if (length === 0) return;

    const safeRadius = Math.max(0, Math.floor(radius));
    if (safeRadius === 0) return;

    const normalizedActive = ((activeIndex % length) + length) % length;

    for (let offset = 1; offset <= safeRadius; offset++) {
      const nextUrl = urls[(normalizedActive + offset) % length];
      if (nextUrl) this.preload(nextUrl);

      const prevUrl = urls[(normalizedActive - offset + length) % length];
      if (prevUrl) this.preload(prevUrl);
    }
  }

  clear(): void {
    this.cache.clear();
  }
}
