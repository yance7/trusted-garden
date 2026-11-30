import { AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack, MathUtils } from 'three';

// Angles are in degrees. Translations are relative to the unposed pelvis, in metres.
const standing = {
  offset: [0, -.04, 0], hips: [0, 0, 0], chest: [-2, 0, 0], neck: [2, 0, 0],
  shoulderL: [-6, 0, 6], elbowL: [-10, 0, 0], wristL: [0, -5, 0],
  shoulderR: [-8, 0, -5], elbowR: [-39, -8, 0], wristR: [5, 0, 0],
  hipL: [-10, 0, 0], kneeL: [20, 0, 0], ankleL: [-10, 0, 0],
  hipR: [-10, 0, 0], kneeR: [20, 0, 0], ankleR: [-10, 0, 0]
};
const q = new Quaternion(), euler = new Euler();
function clip(name, duration, times, frames) {
  const t = times.map(value => value * duration);
  const positions = frames.flatMap(frame => {
    const [x, y, z] = frame.offset ?? standing.offset;
    return [x, .9 + y, z];
  });
  const tracks = [new VectorKeyframeTrack('hips.position', t, positions)];
  for (const bone of Object.keys(standing).filter(key => key !== 'offset')) {
    const rotations = frames.flatMap(frame => {
      const [x, y, z] = frame[bone] ?? standing[bone];
      return q.setFromEuler(euler.set(x * MathUtils.DEG2RAD, y * MathUtils.DEG2RAD, z * MathUtils.DEG2RAD, 'YXZ')).toArray();
    });
    tracks.push(new QuaternionKeyframeTrack(`${bone}.quaternion`, t, rotations));
  }
  return new AnimationClip(name, duration, tracks);
}

// Contact, compression, pass, and lift for one leg. The opposite leg is half a cycle ahead.
function gait(name, duration, poses) {
  const frames = Array.from({ length: 9 }, (_, i) => {
    const phase = i % 8, left = poses[phase], right = poses[(phase + 4) % 8];
    const side = phase < 4 ? 1 : -1, lean = name === 'run' ? 9 : 3;
    return {
      offset: [side * left.lean, left.height, 0],
      hips: [2, left.twist, side * 2], chest: [lean, -left.twist * .8, -side * 1.6],
      neck: [-lean * .72, left.twist * .5, side * .8],
      shoulderL: [left.arm, 0, 7], shoulderR: [right.arm * .78, 0, -7],
      elbowL: [left.elbow, 0, 0], elbowR: [right.elbow - 19, -7, 0],
      hipL: [left.hip, 0, 0], kneeL: [left.knee, 0, 0], ankleL: [left.ankle, 0, 0],
      hipR: [right.hip, 0, 0], kneeR: [right.knee, 0, 0], ankleR: [right.ankle, 0, 0]
    };
  });
  return clip(name, duration, frames.map((_, i) => i / 8), frames);
}

const walk = [
  [-27, 10, 12, 18, -18, -.056, .010, 6], [-21, 29, -8, 13, -15, -.079, .015, 4],
  [-7, 19, -12, 1, -17, -.054, .020, 0], [8, 13, -19, -13, -22, -.035, .008, -4],
  [19, 26, -29, -25, -32, -.056, .010, -6], [10, 55, -33, -20, -30, -.079, .015, -4],
  [-12, 56, -25, -3, -25, -.054, .020, 0], [-29, 27, -1, 13, -20, -.035, .008, 4]
];
const run = [
  [-39, 17, 20, 35, -64, -.085, .006, 9], [-27, 52, -12, 25, -57, -.122, .012, 6],
  [1, 45, -29, 3, -50, -.089, .014, 0], [21, 30, -31, -27, -55, -.031, .005, -6],
  [29, 65, -43, -46, -66, -.085, .006, -9], [4, 94, -43, -36, -77, -.122, .012, -6],
  [-29, 83, -28, -3, -78, -.089, .014, 0], [-48, 43, 6, 25, -70, -.031, .005, 6]
];
const gaitPose = ([hip, knee, ankle, arm, elbow, height, lean, twist]) => ({ hip, knee, ankle, arm, elbow, height, lean, twist });

export function createFieldClips() {
  const squat = { offset: [-.043, -.40, -.075], hips: [8, 4, -2], chest: [29, -12, -4], neck: [12, -8, 2],
    hipL: [-58, 0, 3], kneeL: [98, 0, 0], hipR: [-61, 0, -3], kneeR: [103, 0, 0],
    shoulderL: [-34, -6, 15], elbowL: [-20, 0, -4], wristL: [10, 0, 5],
    shoulderR: [-34, 9, -8], elbowR: [-67, -8, 2] };
  const sample = { ...squat, offset: [-.053, -.43, -.056], chest: [39, -14, -5], neck: [9, -11, 2],
    shoulderL: [-40, -7, 12], elbowL: [-8, 0, -4], wristL: [-8, 9, 7] };
  const reach = { offset: [-.019, -.070, .032], hips: [3, -5, 0], chest: [13, -16, 2], neck: [9, -18, -2],
    shoulderL: [-86, -14, 16], elbowL: [-19, 7, -3], wristL: [5, -13, -5],
    shoulderR: [-20, 8, -8], elbowR: [-52, -8, 0] };
  return [
    clip('idle', 4.2, [0, .27, .55, .8, 1], [{}, { chest: [-3.5, 1, 0], neck: [2.5, -2, -.8], offset: [.003, -.035, 0] },
      { chest: [-1, 0, .4], neck: [1, -1, 0] }, { chest: [-1.4, -1, 0], neck: [2, 1, .3] }, {}]),
    clip('start', .35, [0, .35, .7, 1], [{}, { offset: [-.025, -.075, .016], chest: [7, -3, 3], hipL: [-18, 0, 0], kneeL: [36, 0, 0] },
      { offset: [-.017, -.064, .02], chest: [10, -6, 2], shoulderL: [9, 0, 6], hipL: [-30, 0, 0], kneeL: [32, 0, 0] },
      { chest: [4, -5, 0], shoulderL: [17, 0, 6], hipL: [-26, 0, 0] }]),
    gait('walk', .84, walk.map(gaitPose)), gait('run', .57, run.map(gaitPose)),
    clip('turn', .68, [0, .25, .5, .75, 1], [{}, { offset: [.023, -.070, 0], hips: [0, 9, -3],
      chest: [1, 13, 2], neck: [-1, 19, 0], hipR: [-15, 3, 0], kneeR: [36, 0, 0] },
      { hips: [0, 5, 0], chest: [1, 8, 0], neck: [0, 7, 0] },
      { offset: [-.023, -.056, 0], hips: [0, -6, 2], hipL: [-14, -3, 0], kneeL: [29, 0, 0] }, {}]),
    clip('crouch-sample', 2.65, [0, .14, .34, .52, .66, .82, 1], [{}, { chest: [16, -8, 0], neck: [18, -11, 0], offset: [-.014, -.14, -.025] },
      squat, sample, { ...sample, wristL: [7, -20, 3] }, { ...squat, shoulderL: [-58, -9, 11], elbowL: [-57, 0, -3], neck: [17, -10, 0] }, {}]),
    clip('touch', 1.65, [0, .16, .39, .52, .63, .79, 1], [{}, { chest: [5, -9, 0], neck: [7, -14, 0], shoulderL: [-36, -5, 11], elbowL: [-42, 0, 0] },
      reach, { ...reach, elbowL: [-8, 7, -2], wristL: [13, -12, -5] }, reach,
      { chest: [5, -6, 0], shoulderL: [-30, -4, 10], elbowL: [-44, 0, 0] }, {}])
  ];
}
