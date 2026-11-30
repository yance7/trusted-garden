export interface AdaptiveOptions {
  budgetMs: number; recoverMs: number; minScale: number; maxScale: number;
  downStep: number; upStep: number; windowMs: number; downWindows: number; upWindows: number; warmupMs: number;
}
const defaults: AdaptiveOptions = { budgetMs: 19, recoverMs: 14, minScale: .6, maxScale: 1, downStep: .85, upStep: .05, windowMs: 2000, downWindows: 2, upWindows: 3, warmupMs: 2500 };
export function percentile95(samples: number[]) {
  if (!samples.length) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))];
}
/** Frame-time governor for the Auto quality tier: lowers render resolution when the
 *  p95 of a 2 s window stays over budget, and recovers in small steps when it is calm. */
export class AdaptiveScale {
  scale: number; private samples: number[] = []; private windowStart = -1; private over = 0; private under = 0; private readyAt = -1;
  private options: AdaptiveOptions;
  private slowFrames = 0;
  constructor(options: Partial<AdaptiveOptions> = {}) { this.options = { ...defaults, ...options }; this.scale = this.options.maxScale; }
  reset(scale = this.options.maxScale) { this.scale = scale; this.samples.length = 0; this.windowStart = -1; this.over = 0; this.under = 0; this.readyAt = -1; this.slowFrames = 0; }
  record(frameMs: number, now: number) {
    const o = this.options;
    if (!(frameMs > 0) || !Number.isFinite(frameMs)) return false;
    if (frameMs > 250) {
      // A suspended tab produces an isolated long interval. Repeated visible stalls still need relief.
      if (++this.slowFrames < 3 || this.scale <= this.options.minScale) return false;
      this.reset(this.options.minScale);
      return true;
    }
    this.slowFrames = 0;
    if (this.readyAt < 0) this.readyAt = now + o.warmupMs;
    if (now < this.readyAt) return false;
    this.samples.push(frameMs);
    if (this.windowStart < 0) this.windowStart = now;
    if (now - this.windowStart < o.windowMs) return false;
    const p95 = percentile95(this.samples); this.samples.length = 0; this.windowStart = now;
    if (p95 > o.budgetMs) {
      this.under = 0;
      if (++this.over >= o.downWindows && this.scale > o.minScale) { this.scale = Math.max(o.minScale, this.scale * o.downStep); this.over = 0; return true; }
    } else if (p95 < o.recoverMs) {
      this.over = 0;
      if (++this.under >= o.upWindows && this.scale < o.maxScale) { this.scale = Math.min(o.maxScale, this.scale + o.upStep); this.under = 0; return true; }
    } else { this.over = 0; this.under = 0; }
    return false;
  }
}