export interface RenderBudgetInput {
  width: number; height: number; quality: string; devicePixelRatio: number; hardwareLimit: number; scale: number;
}
/** Device pixel ratio for one frame: tier cap, 4K/8K pixel budgets, hardware limits
 *  and the Auto resolution scale, whichever is tightest. */
export function renderPixelRatio({ width, height, quality, devicePixelRatio, hardwareLimit, scale }: RenderBudgetInput) {
  const perf = quality === 'performance', photo = quality === 'photo';
  const cap = perf ? 1 : photo ? 3 : 2;
  const budget = perf ? 1600 * 900 : photo ? 7680 * 4320 : 3840 * 2160;
  const desired = photo ? Math.max(2, devicePixelRatio) : devicePixelRatio;
  const limit = Math.min(desired, cap, Math.sqrt(budget / (width * height)), hardwareLimit / width, hardwareLimit / height);
  return Math.max(.5, limit * (quality === 'auto' ? scale : 1));
}