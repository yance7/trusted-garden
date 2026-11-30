import { feeder, feedingResponse } from './feeding.ts';
export interface Ripple { phase: [number, number]; speed: [number, number] }
/** The pond and the aquaponics tank share one normal map, so each water material needs
 *  its own UV drift; otherwise both surfaces ripple in lockstep. */
export function rippleFor(region: string): Ripple {
  if (region === 'pond') return { phase: [0, 0], speed: [.003, .002] };
  if (region === 'aqua') return { phase: [.37, .21], speed: [-.0021, .0016] };
  if (region === 'rice') return { phase: [.18, .72], speed: [.0011, -.0007] };
  return { phase: [.63, .44], speed: [.0024, -.0018] };
}
export function rippleOffset(ripple: Ripple, time: number): [number, number] {
  return [ripple.phase[0] + time * ripple.speed[0], ripple.phase[1] + time * ripple.speed[1]];
}

export const pond = { x: 9.5, z: 5.1, level: 1.30, radius: 3.05 };
export const riceBed = { x: -6.565, z: 11.925, halfWidth: 2.885, halfDepth: 1.275, level: .24 };
export interface FarmWaterControls { aerating: boolean; irrigating: boolean; circulating: boolean }
export const waterAtRest: FarmWaterControls = { aerating: false, irrigating: false, circulating: false };

/** Wet boards brighten as they dry. Wetting is much faster than evaporation. */
export function surfaceMoisture(previous: number, weather: string, elapsed: number) {
  const rain = weather === 'rain' || weather === 'storm';
  const target = rain ? 1 : weather === 'fog' ? .68 : .045;
  const seconds = rain ? 3.8 : weather === 'heat' ? 34 : weather === 'wind' ? 58 : 135;
  return target + (previous - target) * Math.exp(-Math.max(0, elapsed) / seconds);
}

export function lampAt(time: number) {
  const twilight = Math.max(0, Math.min(1, (Math.abs(time - .5) - .315) / .155));
  return twilight * twilight * (3 - 2 * twilight);
}

export interface FishPose { x: number; y: number; z: number; heading: number; wake: number }
/** The tangent of the orbit gives a continuous heading, including when the clock wraps a lap. */
export function swimFish(index: number, time: number, pose: FishPose, feedAge = -1) {
  const lane = (index * 7 % 17) / 17;
  const phase = index * 2.39996 + time * (.135 + lane * .12);
  const radius = .78 + lane * 1.48;
  const sway = time * .29 + index * .93;
  const speed = .135 + lane * .12;
  pose.x = pond.x + Math.cos(phase) * radius + Math.sin(sway) * .14;
  pose.z = pond.z + Math.sin(phase) * radius * .82 + Math.cos(sway) * .16;
  pose.heading = -Math.atan2(Math.cos(phase) * radius * .82 * speed - Math.sin(sway) * .0464, -Math.sin(phase) * radius * speed + Math.cos(sway) * .0406);
  const visit = Math.max(0, Math.cos(phase * 1.76 + index)) ** 8;
  pose.y = pond.level - .39 - lane * .16 + visit * .32;
  pose.wake = visit;
  const interest=feedingResponse(feedAge,index);
  if(interest>0){
    const turn=phase+feedAge*(.59+lane*.11), radius=.20+lane*.65;
    const x=feeder.target[0]+Math.cos(turn)*radius,z=feeder.target[1]+Math.sin(turn)*radius*.76;
    const dx=x-pose.x,dz=z-pose.z;
    const vx=dx*(1.-interest)-Math.sin(turn)*radius*interest,vz=dz*(1.-interest)+Math.cos(turn)*radius*.76*interest;
    const heading=-Math.atan2(vz,vx);
    pose.heading+=Math.atan2(Math.sin(heading-pose.heading),Math.cos(heading-pose.heading))*interest;
    pose.x+=dx*interest;pose.z+=dz*interest;pose.y+=(pond.level-.11+.045*Math.sin(turn*2.)-pose.y)*interest;
    pose.wake=Math.max(pose.wake,interest*(.42+.42*Math.max(0,Math.sin(turn))));
  }
  return pose;
}
