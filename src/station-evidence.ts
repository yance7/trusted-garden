import type { Sample } from './research.ts';

export interface EyeSample {
  id: Sample;
  archiveMember: string;
  referenceClass: string;
  predictedClass: string;
  probabilities: number[];
  photo: string;
  overlay: string;
}
export interface EyeEvidence { samples: EyeSample[]; classOrder: string[] }
export function researchAsset(filename: string) {
  return new URL(`research/${filename}`, document.baseURI).href;
}
let pending: Promise<EyeEvidence> | undefined;
export function loadEyeEvidence() {
  if (!pending) {
    pending = fetch(researchAsset('provenance.json')).then(async response => {
      if (!response.ok) throw new Error('Image notes could not be loaded');
      return await response.json() as EyeEvidence;
    }).catch(error => { pending = undefined; throw error; });
  }
  return pending;
}
export function score(probability: number) {
  const percent = probability * 100;
  return percent > 99.99 && percent < 100 ? '>99.99%' : `${percent.toFixed(2)}%`;
}
