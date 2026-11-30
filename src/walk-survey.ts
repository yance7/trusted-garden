import type { Obstacle } from './state.ts';

interface SurveyObject { name: string; bounds: { lo: number[]; hi: number[]; size: number[] } }
interface WalkInventory { sourceObjects: SurveyObject[]; collisions: Obstacle[] }
export const doorOpening = 1.55;
const groundNames = /soil|row_|meadow|grass|spine|court|crosswalk|boardwalk|deck|platform|paving|link|pad|slab/i;

export function openDoorCollisions(boxes: Obstacle[]) {
  return boxes.map(box => {
    const { min, max } = box;
    if (box.name === 'Aqua_DoorGlass') return { ...box, min: [min[0] + doorOpening, min[1], min[2]], max: [max[0] + doorOpening, max[1], max[2]] };
    if (box.name === 'Control_Glass_East') return { ...box, min: [min[0], min[1], min[2] + doorOpening] };
    return box;
  });
}

export function walkSurvey(inventory: WalkInventory, addedGround: Obstacle[] = []) {
  const obstacles = openDoorCollisions(inventory.collisions), ground: Obstacle[] = [];
  for (const { name, bounds } of inventory.sourceObjects) {
    if (/^DeckRail_[NS]$/.test(name)) obstacles.push({ name, min: bounds.lo, max: bounds.hi });
    if (groundNames.test(name) && bounds.hi[1] <= .65 && bounds.size[0] > .4 && bounds.size[2] > .4) {
      ground.push({ name, min: bounds.lo, max: bounds.hi });
    }
  }
  ground.push(...addedGround);
  return { ground, obstacles };
}
