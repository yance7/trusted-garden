export interface TextureRef { width: number; height: number; bytes: number }
const perView: Record<string, string[]> = {
  overview: ['concrete', 'wood', 'bark', 'leaf', 'grass', 'turf', 'metal', 'water', 'soil', 'stalk'],
  entrance: ['concrete', 'wood', 'bark', 'leaf', 'grass', 'turf', 'stalk', 'soil', 'metal', 'water'],
  compute: ['metal', 'concrete', 'wood', 'leaf', 'grass', 'stalk', 'turf', 'water', 'bark', 'soil'],
  field: ['leaf', 'stalk', 'soil', 'grass', 'turf', 'wood', 'metal', 'concrete', 'bark', 'water'],
  pond: ['water', 'metal', 'concrete', 'wood', 'bark', 'leaf', 'grass', 'turf', 'soil', 'stalk'],
  aqua: ['water', 'leaf', 'stalk', 'metal', 'concrete', 'wood', 'grass', 'turf', 'soil', 'bark'],
  control: ['metal', 'concrete', 'wood', 'leaf', 'grass', 'turf', 'bark', 'water', 'soil', 'stalk'],
  north: ['bark', 'leaf', 'grass', 'turf', 'concrete', 'wood', 'metal', 'water', 'soil', 'stalk']
};
export const textureFamily = (source: string) => source.split('/').pop()!.split('-')[0];
/** Rank a detail map for the current viewpoint so the visible families upgrade first. */
export function texturePriority(view: string, source: string) {
  const order = perView[view] || perView.overview;
  const index = order.indexOf(textureFamily(source));
  return index < 0 ? order.length : index;
}
/** Uploaded KTX2 mipmaps are ~1.7x the compressed download on this delivery. */
export function estimateMipmapBytes(map: TextureRef) { return Math.round(map.bytes * 1.75); }
export function detailBudgetBytes(deviceMemoryGb: number | undefined, overrideMb: number) {
  if (Number.isFinite(overrideMb) && overrideMb > 0) return Math.round(overrideMb * 1024 * 1024);
  return (deviceMemoryGb && deviceMemoryGb <= 2 ? 256 : 512) * 1024 * 1024;
}