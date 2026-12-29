import type { MotionClip } from '../../animation/motion';

/** Canonical authored geometry. All heads/outfits use these same joints and clips. */
export const HUMANOID_RIG = {
  width: 256, height: 256, foot: { x: 128, y: 240 }, standingHeight: 224, headSize: 56,
  head: { x: -28, y: -128, width: 56, height: 56 },
  // The painted collar sits just behind the hip axis. Level the chin about
  // that socket; clip angles are relative to this neutral head position.
  neck: { x: -2, pitch: -4 },
  torso: { x: -30, y: -72, width: 60, height: 72 },
  upperArm: 39, forearm: 39, thigh: 46, shin: 34,
  // Shared 66×150 shin art, displayed at 26×61. The ankle is behind
  // the image centre; heel/toe are sole contacts relative to that joint.
  shoe: { ankleX: 9, height: 16, heel: -5, toe: 13, overlap: 3 },
  // Keep the sockets below the collar and inside the sloping coat edges.
  shoulder: { left: -19, right: 17, y: -53, sleeveWidth: 30 },
  legSpacing: 8, legWidth: 26, armWidth: 21,
  // Texture insets are independent of bone lengths. The neck must cover up to
  // 10% transparent chin padding plus the collar's own transparent border.
  bleed: { collar: 9, hem: 8, hip: 8, knee: 9, sole: 2, shoulder: 25, sleeveEnd: 10, elbow: 15 },
} as const;
export type RigPosture = 'standing' | 'walking' | 'sitting';
export interface LimbPose { x: number; y: number; upper: number; lower: number }
// Reach tracks the flat footprint from the hip socket. Lift is the clearance
// of the lowest contact, and pitch is in rig space (positive = heel up).
interface FootTarget { x: number; reach: number; lift: number; pitch: number }
export type LegPose = LimbPose & FootTarget;
export interface CharacterPose { hip: { x: number; y: number }; chestLift: number; torso: number; head: number; leftLeg: LegPose; rightLeg: LegPose; leftArm: LimbPose; rightArm: LimbPose }
/** Additive in local rig space, before facing is mirrored. Suggested authoring ranges: */
export interface BodyPosture {
  shoulderDrop?: number; // -2..3 px, positive down
  shoulderWidth?: number; // -2..2 px per side, positive out
  lean?: number; // -4..10 degrees, positive forward
  headTilt?: number; // -6..8 degrees relative to torso, positive forward
  neckForward?: number; // -2..4 px, positive forward
}

/** Apply once after motion blending, leaving the sampled frame and its contacts intact. */
export function applyBodyPosture(pose: CharacterPose, posture: BodyPosture = {}) {
  const { shoulderDrop = 0, shoulderWidth = 0, lean = 0, headTilt = 0, neckForward = 0 } = posture;
  return {
    ...pose, torso: pose.torso + lean, head: pose.head + headTilt, neckX: HUMANOID_RIG.neck.x + neckForward,
    leftArm: { ...pose.leftArm, x: pose.leftArm.x - shoulderWidth, y: pose.leftArm.y + shoulderDrop },
    rightArm: { ...pose.rightArm, x: pose.rightArm.x + shoulderWidth, y: pose.rightArm.y + shoulderDrop },
  };
}
const { foot, thigh, shin, shoe, shoulder, legSpacing } = HUMANOID_RIG;
/** Fold the shins back under the thighs. The knees, not an invisible chair,
 * support the body on the last part of the descent. */
export function onMat(pose: CharacterPose, amount: number): CharacterPose {
  if (!amount) return pose;
  const hip = { ...pose.hip, y: pose.hip.y + 23 * amount };
  const fold = (leg: LegPose): LegPose => ({
    ...leg, x: leg.x * (1 - amount * .62),
    upper: leg.upper + (-69 - leg.upper) * amount,
    lower: leg.lower + (159 - leg.lower) * amount,
    pitch: leg.pitch + (166 - leg.pitch) * amount,
  });
  return { ...pose, hip, leftLeg: fold(pose.leftLeg), rightLeg: fold(pose.rightLeg) };
}
const authoredHeight = 150;
const walkStep = 40;
const stepLength = walkStep * HUMANOID_RIG.standingHeight / authoredHeight;
/** Roll around the planted end of the sole, then solve both legs to the
 * ankles. Lower the shared hip only as far as the longer reach requires. */
function lowerBody(hipY: number, left: FootTarget, right: FootTarget) {
  const ankle = ({ reach, lift, pitch }: FootTarget) => {
    const angle = pitch * Math.PI / 180;
    const pivot = pitch > 0 ? shoe.toe : shoe.heel;
    const dx = reach + pivot * (1 - Math.cos(angle)) + shoe.height * Math.sin(angle);
    const y = foot.y - lift - pivot * Math.sin(angle) - shoe.height * Math.cos(angle);
    // Keep a little knee flexion at long projected strides; at rest allow
    // full extension so the authored standing height stays exact.
    const extension = thigh + shin - .4 * ease(Math.abs(dx) / 24);
    hipY = Math.max(hipY, y - Math.sqrt(extension ** 2 - dx ** 2));
    return { dx, y };
  };
  const a = ankle(left), b = ankle(right);
  return { hip: { x: foot.x, y: hipY }, leftLeg: leg(left, a.dx, a.y - hipY), rightLeg: leg(right, b.dx, b.y - hipY) };
}

/** Angles are measured from down; the knee bends forward. */
function leg(target: FootTarget, dx: number, dy: number): LegPose {
  const distance = Math.min(thigh + shin, Math.hypot(dx, dy));
  const bend = Math.acos(Math.max(-1, Math.min(1, (thigh * thigh + shin * shin - distance * distance) / (2 * thigh * shin))));
  const knee = Math.PI - bend;
  const upper = Math.atan2(-dx, dy) - Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
  return { ...target, y: 0, upper: upper * 180 / Math.PI, lower: knee * 180 / Math.PI };
}
export const ease = (value: number) => { const p = Math.max(0, Math.min(1, value)); return p * p * (3 - 2 * p); };
export function blendCharacterPose(a: CharacterPose, b: CharacterPose, amount: number): CharacterPose {
  const mix = (x: number, y: number) => x + (y - x) * amount;
  const limb = (x: LimbPose, y: LimbPose): LimbPose => ({ x: mix(x.x, y.x), y: mix(x.y, y.y), upper: mix(x.upper, y.upper), lower: mix(x.lower, y.lower) });
  const sole = (x: FootTarget, y: FootTarget) => ({
    x: mix(x.x, y.x), reach: mix(x.reach, y.reach), lift: mix(x.lift, y.lift), pitch: mix(x.pitch, y.pitch),
  });
  return { ...lowerBody(mix(a.hip.y, b.hip.y), sole(a.leftLeg, b.leftLeg), sole(a.rightLeg, b.rightLeg)),
    chestLift: mix(a.chestLift, b.chestLift), torso: mix(a.torso, b.torso), head: mix(a.head, b.head),
    leftArm: limb(a.leftArm, b.leftArm), rightArm: limb(a.rightArm, b.rightArm) };
}

/** Pure joint sampling. Gait is distance-driven; one foot supports while the other clears the floor. */
export function sampleCharacterPose(clip: MotionClip, progress: number, phase: number, sitting?: number, reducedMotion = false): CharacterPose {
  if (reducedMotion) { clip = 'idle'; phase = 0; }
  sitting ??= clip === 'sit-down' ? ease(progress) : clip === 'stand-up' ? 1 - ease(progress) : 0;
  const moving = clip === 'walk' || clip === 'stairs' || clip === 'climb';
  // The shared phase advances π per 24 world units. A longer human step
  // leaves room for the trailing heel to rise before the knees pass.
  const angle = clip === 'walk' ? phase * 24 / walkStep : phase;
  const step = (angle / Math.PI + .5) % 2;
  const swing = step < 1;
  const t = step % 1;
  const length = clip === 'walk' ? stepLength : 36;
  const supportX = length * (.5 - t);
  const clearance = Math.sin(Math.PI * t) ** 2;
  // Match support velocity at both handoffs; the knee passes the heel first.
  const swingX = clip === 'walk'
    ? length * (ease(t ** 1.4) - .5 - Math.sin(2 * Math.PI * t) / (2 * Math.PI))
    : length * (ease(t) - .5);
  const walking = moving ? 1 - sitting : 0;
  // Ease vertical speed to zero at toe release and heel contact. The horizontal
  // footprint still tracks the distance clock through both handoffs.
  const lift = walking * (clip === 'walk'
    ? Math.sin(Math.PI * t) * (25 - 22 * t) * ease(t / .12) * ease((1 - t) / .2)
    : clearance * 22);
  // Land heel first, settle flat, then roll onto the toe after mid-stance.
  // The released foot trails the knee before dorsiflexing for the next heel strike.
  const supportPitch = -10 * (1 - ease(t / .18)) + 27 * ease((t - .62) / .38);
  const swingPitch = 27 + 13 * ease(t / .24) - 50 * ease((t - .24) / .48);
  const stride = Math.sin(angle) * walking;
  const pulse = Math.sin(Math.PI * Math.max(0, Math.min(1, progress))) ** 2;
  const drop = clip === 'walk' ? 5.4 - 4.1 * clearance : 3.5 - 2.4 * clearance;
  const hipY = foot.y - shoe.height - shin - thigh * (1 - sitting) + walking * drop;
  const spacing = legSpacing - (clip === 'walk' ? 5 * walking : 0);
  // Start lowering the hip before sliding the staggered feet forward. On
  // rising, draw the feet back under the knees first.
  const seatReach = sitting * (.55 + .45 * sitting);
  const target = (x: number, seatedReach: number, swinging: boolean): FootTarget => ({
    x, reach: seatedReach * seatReach + walking * (swinging ? swingX : supportX),
    lift: swinging ? lift : 0,
    pitch: clip === 'walk' && walking ? walking * (swinging ? swingPitch : supportPitch) : 0,
  });
  const pose: CharacterPose = {
    ...lowerBody(hipY, target(-spacing, thigh - 4, swing), target(spacing, thigh + 3, !swing)),
    torso: 0, head: 0,
    chestLift: moving ? 0 : (1 - Math.cos(phase * .35)) * .7,
    // Equal and opposite bends put the resting wrists below the shoulders.
    leftArm: { x: shoulder.left, y: shoulder.y, upper: 4 - sitting * 24 + stride * 24, lower: -8 - sitting * 38 },
    rightArm: { x: shoulder.right, y: shoulder.y, upper: -4 + sitting * 9 - stride * 24, lower: 8 - sitting * 83 },
  };
  switch (clip) {
    case 'walk': {
      // Carry the shoulders over the supporting thigh, keeping the gaze level.
      pose.torso = walking * (2 + 1.5 * clearance);
      pose.head = -pose.torso;
      // The upper arms oppose the thighs. Let the hands trail the elbows
      // most as they pass the hips, without changing the ends of the swing.
      const lag = 5 * Math.cos(angle) * walking;
      pose.leftArm.upper = 7 - sitting * 27 - 14 * walking + stride * 19;
      pose.leftArm.lower -= 9 * walking - stride * 7 + lag;
      pose.rightArm.upper = -7 + sitting * 12 + 18 * walking - stride * 19;
      pose.rightArm.lower -= 27 * walking - stride * 6 - lag;
      break;
    }
    case 'sit-down': case 'stand-up':
      pose.torso = 14 * pulse; pose.head = -6 * pulse;
      pose.leftArm.upper -= 24 * pulse; pose.rightArm.upper -= 24 * pulse; break;
    case 'stairs':
      pose.torso = -7; pose.head = 5; break;
    case 'climb':
      // The near arm reaches across the chest; the far shoulder is already
      // beside the ladder. Straighten each elbow as its hand reaches up.
      pose.torso = -5;
      pose.leftArm.upper = -120 + stride * 17; pose.leftArm.lower = -13 - stride * 11;
      pose.rightArm.upper = -133 - stride * 37; pose.rightArm.lower = -51 + stride * 44;
      break;
    case 'observe':
      pose.torso = -9 * pulse; pose.head = 15 * pulse; pose.leftArm.upper -= 46 * pulse; pose.leftArm.lower -= 65 * pulse; break;
    case 'interact':
      pose.torso = -12 * pulse; pose.leftArm.upper -= 70 * pulse; pose.leftArm.lower -= 15 * pulse; break;
    case 'read': case 'game': {
      const hold = ease(progress / .2) * ease((1 - progress) / .2);
      if (!hold) break;
      const arm = (limb: LimbPose, upper: number, lower: number) => {
        limb.upper += (upper - limb.upper) * hold;
        limb.lower += (lower - limb.lower) * hold;
      };
      if (clip === 'read') {
        // The rear hand supports the book while the foreground hand sweeps across.
        const turn = ease((progress - .28) / .34);
        pose.torso = 6 * hold; pose.head = 21 * hold;
        arm(pose.rightArm, -16, -113);
        arm(pose.leftArm, -65 + 50 * turn, -65 - 80 * turn);
      } else {
        const tap = (center: number) => ease(1 - Math.abs(progress - center) / .13);
        pose.torso = 8 * hold; pose.head = -8 * hold;
        arm(pose.leftArm, -50, -62 + 39 * tap(.34));
        arm(pose.rightArm, -37, -75 + 39 * tap(.66));
      }
      break;
    }
    case 'speak':
      pose.head = -7 * pulse; pose.leftArm.upper -= 48 * pulse; pose.leftArm.lower -= (45 + Math.sin(progress * Math.PI * 4) * 16) * pulse; break;
    case 'shade-rest': {
      // Aim for the brow from either rest pose, without adding the seated elbow bend.
      pose.torso = 2 * pulse; pose.head = 3 * pulse;
      pose.leftArm.upper += (-103 - pose.leftArm.upper) * pulse;
      pose.leftArm.lower += (-77 - pose.leftArm.lower) * pulse;
      break;
    }
    case 'write': {
      const hold = ease(progress / .2) * ease((1 - progress) / .2);
      const stroke = Math.sin(progress * Math.PI * 8);
      // Lift the elbow above the page. The forearm slopes down to the nib,
      // which travels along the page instead of sweeping through the desk.
      pose.torso = 4 * hold; pose.head = 16 * hold;
      pose.leftArm.upper += (-108 - pose.leftArm.upper) * hold;
      pose.leftArm.lower += (82 + stroke * 7 - pose.leftArm.lower) * hold;
      pose.rightArm.upper += (-82 - pose.rightArm.upper) * hold;
      pose.rightArm.lower += (18 - pose.rightArm.lower) * hold;
      break;
    }
    case 'camp-decline': {
      // Lean away from the caller, one forearm lifted in refusal; feet stay planted.
      const hold = ease(progress / .25) * ease((1 - progress) / .25);
      pose.torso = -9 * hold; pose.head = (8 + 7 * Math.sin(progress * Math.PI * 4)) * hold;
      pose.leftArm.upper -= 67 * hold; pose.leftArm.lower -= 36 * hold;
      break;
    }
    case 'hand-to-heart': {
      const hold = ease(progress / .24) * ease((1 - progress) / .24);
      // Fold the foreground forearm over the upper torso; the other hand stays down.
      pose.leftArm.upper += (-33 - pose.leftArm.upper) * hold;
      pose.leftArm.lower += (-145 - pose.leftArm.lower) * hold;
      pose.head = 7 * hold;
      break;
    }
    case 'offer':
      pose.torso = -8 * pulse; pose.leftArm.upper -= 60 * pulse; pose.leftArm.lower -= 28 * pulse; pose.rightArm.upper -= 20 * pulse; break;
    case 'eat': case 'drink':
      pose.head = (clip === 'drink' ? -16 : 12) * pulse; pose.torso = -5 * pulse;
      pose.leftArm.upper -= 40 * pulse; pose.leftArm.lower -= 115 * pulse; break;
    case 'vomit': {
      const brace = ease(progress / .25) * (1 - ease((progress - .58) / .42));
      const heave = ease((progress - .15) / .22) * (1 - ease((progress - .44) / .48));
      pose.torso = 13 * brace + 30 * heave; pose.head = 15 * heave;
      pose.leftArm.upper += (-98 - pose.leftArm.upper) * brace;
      pose.leftArm.lower += (-113 - pose.leftArm.lower) * brace;
      pose.rightArm.upper += (-35 - pose.rightArm.upper) * brace;
      pose.rightArm.lower += (139 - pose.rightArm.lower) * brace;
      break;
    }
    case 'work': {
      const effort = pulse * (.5 + .5 * Math.sin(progress * Math.PI * 6));
      pose.torso = -20 * effort; pose.head = 9 * effort;
      pose.leftArm.upper -= 65 * effort; pose.rightArm.upper -= 60 * effort;
      pose.leftArm.lower -= 50 * pulse; pose.rightArm.lower -= 50 * pulse; break;
    }
    case 'celebrate':
      pose.torso = 5 * pulse; pose.head = -10 * pulse; pose.leftArm.upper -= 150 * pulse; pose.rightArm.upper += 135 * pulse;
      pose.leftArm.lower -= 22 * pulse; pose.rightArm.lower += 22 * pulse; break;
    case 'recoil':
      pose.torso = 20 * pulse; pose.head = -15 * pulse; pose.leftArm.upper -= 40 * pulse; pose.rightArm.upper -= 35 * pulse;
      pose.leftArm.lower -= 100 * pulse; pose.rightArm.lower -= 90 * pulse; break;
  }
  return pose;
}
/** Small viewports can shrink actors independently of the world. Reproject
 * the horizontal reach, keeping the lift and the blended-in start of a step. */
export function projectWalkPose(pose: CharacterPose, height: number, worldScale: number): CharacterPose {
  if (height === authoredHeight * worldScale || height <= 0) return pose;
  // Limit the stride to a comfortable extension on very short viewports.
  const ratio = Math.min(1.25, authoredHeight * worldScale / height);
  const project = (joint: LegPose) => ({ ...joint, reach: joint.reach * ratio });
  return { ...pose, ...lowerBody(pose.hip.y, project(pose.leftLeg), project(pose.rightLeg)) };
}

/** The scene owns the trajectory. Release both contacts and brace for landing. */
export function airbornePose(pose: CharacterPose, progress: number): CharacterPose {
  const brace = ease((progress - .25) / .16) * ease((1 - progress) / .22);
  return blendCharacterPose(pose, {
    ...pose, torso: -5, head: 9,
    ...lowerBody(foot.y - thigh - shin - shoe.height + 4,
      { x: -legSpacing, reach: -9, lift: 13, pitch: 18 }, { x: legSpacing, reach: 14, lift: 7, pitch: -6 }),
    leftArm: { ...pose.leftArm, upper: 55, lower: -24 },
    rightArm: { ...pose.rightArm, upper: -59, lower: -20 },
  }, brace);
}
export function evaluateCharacterPose(posture: RigPosture, seconds = 0, reducedMotion = false): CharacterPose {
  return sampleCharacterPose(posture === 'walking' ? 'walk' : 'idle', 0, seconds * Math.PI * 3, posture === 'sitting' ? 1 : 0, reducedMotion);
}
export function limbEndpoint(origin: { x: number; y: number }, pose: LimbPose, upperLength: number, lowerLength: number) {
  const upper = pose.upper * Math.PI / 180, lower = (pose.upper + pose.lower) * Math.PI / 180;
  return { x: origin.x + pose.x - Math.sin(upper) * upperLength - Math.sin(lower) * lowerLength,
    y: origin.y + pose.y + Math.cos(upper) * upperLength + Math.cos(lower) * lowerLength };
}
