import { useLayoutEffect, useRef, useState } from 'react';
import { isFall, type MotionClip, type MotionPoint, type SceneMotion } from '../../animation/motion';
import { blendCharacterPose, ease, sampleCharacterPose, type CharacterPose } from './characterRig';

export const locomotion = (clip: MotionClip) => clip === 'walk' || clip === 'stairs' || clip === 'climb';
const pointDistance = (a: MotionPoint, b: MotionPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const pathDistance = (from: MotionPoint, motion: SceneMotion) => motion.via
  ? pointDistance(from, motion.via) + pointDistance(motion.via, motion.to) : pointDistance(from, motion.to);
export interface MotionFrame {
  position: MotionPoint; pose: CharacterPose; clip: MotionClip; phase: number; progress: number; sitting: number; facing: 'left' | 'right';
  airborne: boolean;
}
interface Playback {
  motion?: SceneMotion; from: MotionPoint; startedAt: number; duration: number; lastAt: number;
  fromSitting: number; postureStartedAt: number; postureDuration: number;
  phase: number; fromPose?: CharacterPose; frame: MotionFrame;
}
export function createPlayback(position: MotionPoint, sitting: boolean, facing: 'left' | 'right', now: number): Playback {
  return { from: position, startedAt: now, duration: 0, lastAt: now, phase: 0, fromSitting: Number(sitting), postureStartedAt: now, postureDuration: 0,
    frame: { position, pose: sampleCharacterPose('idle', 0, 0, Number(sitting)), clip: 'idle', phase: 0, progress: 1, sitting: Number(sitting), facing, airborne: false } };
}
export function acceptMotion(player: Playback, motion: SceneMotion | undefined, position: MotionPoint, sitting: boolean, now: number) {
  if (!motion) {
    player.motion = undefined; player.fromPose = undefined; player.phase = 0; player.lastAt = now;
    player.fromSitting = Number(sitting); player.postureStartedAt = now; player.postureDuration = 0;
    player.frame = { ...player.frame, position, clip: 'idle', sitting: Number(sitting) };
    return;
  }
  if (motion === player.motion) return;
  const continuing = player.motion && locomotion(player.motion.clip) && locomotion(motion.clip) && player.frame.clip !== 'idle';
  player.from = player.frame.position;
  const sameStride = continuing && motion.clip === 'walk' && player.frame.clip === 'walk'
    && motion.facing === player.frame.facing && player.frame.sitting === 0;
  player.fromPose = sameStride ? undefined : player.frame.pose;
  player.fromSitting = player.frame.sitting;
  player.postureDuration = continuing && player.motion?.toPosture === motion.toPosture
    ? Math.max(0, player.postureDuration - (now - player.postureStartedAt))
    : motion.clip === 'sit-down' || motion.clip === 'stand-up' ? motion.durationMs : 100;
  player.postureStartedAt = now;
  // Gravity uses the same landing deadline as the reducer and input controller,
  // regardless of how far the displayed actor lagged behind the previous step.
  const falling = isFall(motion);
  player.startedAt = falling ? motion.startedAt : Math.max(motion.startedAt, now);
  // Retarget from the displayed point. A short final step or a slow response
  // must not stretch a single stride into seconds of drift after release.
  const authoredDistance = pathDistance(motion.from, motion);
  const remainingDistance = pathDistance(player.from, motion);
  const previous = player.motion;
  const inputDistance = previous ? Math.hypot(motion.to.x - previous.to.x, motion.to.y - previous.to.y) : 0;
  const inputInterval = previous ? motion.startedAt - previous.startedAt : 0;
  // A short reversal target still represents one input step: distribute it over
  // the measured cadence instead of finishing before the next expected update.
  player.duration = continuing && motion.clip === 'walk' && previous?.clip === 'walk' && !motion.destinationTravel && motion.from.y === motion.to.y && inputDistance > 0 && inputInterval > 0
    ? Math.min(motion.durationMs, Math.max(inputInterval, remainingDistance * inputInterval / inputDistance))
    : !falling && locomotion(motion.clip) && authoredDistance > 0 ? motion.durationMs * remainingDistance / authoredDistance : motion.durationMs;
  if (now >= motion.startedAt + motion.durationMs) {
    player.from = motion.to; player.startedAt = motion.startedAt; player.duration = motion.durationMs; player.fromPose = undefined;
  }
  player.motion = motion;
}
export function samplePlayback(player: Playback, now: number, reducedMotion = false): MotionFrame {
  const motion = player.motion;
  const elapsed = Math.max(0, now - player.startedAt);
  let progress = motion ? Math.min(1, Math.max(0, elapsed / Math.max(1, player.duration))) : 1;
  let clip = motion && progress < 1 && !reducedMotion ? motion.clip : 'idle';
  const target = motion?.to ?? player.frame.position;
  let positionProgress = motion && locomotion(motion.clip) ? progress : ease(elapsed / 100);
  let courtSitting: number | undefined;
  if (motion?.destinationTravel && !reducedMotion) {
    const rise = 180 * player.fromSitting;
    const travelled = Math.min(1, Math.max(0, (elapsed - rise) / Math.max(1, player.duration)));
    const settled = elapsed - rise - player.duration;
    positionProgress = travelled;
    if (elapsed < rise) {
      clip = 'stand-up'; progress = Math.max(0, elapsed / rise); courtSitting = player.fromSitting * (1 - ease(progress));
    } else if (travelled < 1) {
      clip = 'walk'; progress = travelled; courtSitting = 0;
    } else {
      const sit = motion.toPosture === 'sitting' ? 300 : 0;
      courtSitting = sit ? ease(settled / sit) : 0;
      progress = Math.max(0, Math.min(1, (settled - sit) / 850));
      if (settled < sit) { clip = 'sit-down'; progress = settled / sit; }
      else clip = motion.destinationTravel.arrival && progress < 1 ? motion.destinationTravel.arrival : 'idle';
    }
  }
  let position = motion && !reducedMotion
    ? { x: player.from.x + (target.x - player.from.x) * positionProgress, y: player.from.y + (target.y - player.from.y) * positionProgress }
    : target;
  let facing = motion && locomotion(motion.clip) && target.x !== player.from.x
    ? target.x < player.from.x ? 'left' as const : 'right' as const : motion?.facing ?? player.frame.facing;
  if (motion?.arrivalFacing && (positionProgress >= 1 || reducedMotion)) facing = motion.arrivalFacing;
  let connectorBlend = 1;
  if (motion?.via && progress < 1 && !reducedMotion) {
    const approachLength = pointDistance(player.from, motion.via);
    const connectorLength = pointDistance(motion.via, target);
    const travelled = progress * (approachLength + connectorLength);
    const approaching = travelled < approachLength;
    const from = approaching ? player.from : motion.via;
    const to = approaching ? motion.via : target;
    const segmentProgress = approaching ? travelled / approachLength : connectorLength > 0 ? (travelled - approachLength) / connectorLength : 1;
    position = { x: from.x + (to.x - from.x) * segmentProgress, y: from.y + (to.y - from.y) * segmentProgress };
    clip = approaching ? 'walk' : motion.clip;
    facing = to.x < from.x ? 'left' : to.x > from.x ? 'right' : facing;
    if (!approaching && approachLength > 0) connectorBlend = ease((elapsed - player.duration * approachLength / (approachLength + connectorLength)) / 80);
  }
  // A confirmed walk off a ledge reaches the edge before accelerating downward.
  const airborne = clip === 'walk' && !!motion && isFall(motion);
  if (airborne) {
    const fall = Math.max(0, (progress - .25) / .75);
    position.y = player.from.y + (target.y - player.from.y) * fall * fall;
  }
  const distance = Math.hypot(position.x - player.frame.position.x, airborne ? 0 : position.y - player.frame.position.y);
  player.phase += locomotion(clip) ? distance * Math.PI / 24 : Math.max(0, now - player.lastAt) / 1000 * Math.PI * 2;
  const sitting = courtSitting ?? (motion
    ? reducedMotion || progress === 1 ? Number(motion.toPosture === 'sitting')
      : player.fromSitting + (Number(motion.toPosture === 'sitting') - player.fromSitting) * ease((now - player.postureStartedAt) / Math.max(1, player.postureDuration))
    : player.frame.sitting);
  let pose = sampleCharacterPose(clip, progress, player.phase, sitting, reducedMotion);
  if (connectorBlend < 1) pose = blendCharacterPose(sampleCharacterPose('walk', progress, player.phase, sitting), pose, connectorBlend);
  const blendDuration = locomotion(clip) ? 50 : 100;
  if (player.fromPose && elapsed < blendDuration && !reducedMotion) pose = blendCharacterPose(player.fromPose, pose, ease(elapsed / blendDuration));
  player.lastAt = now;
  player.frame = { position, pose, phase: player.phase, clip, progress, sitting, facing, airborne: airborne && progress > .25 };
  return player.frame;
}

const frameListeners = new Set<(now: number) => void>();
let frameRequest = 0;
function animate(now: number) {
  for (const listener of frameListeners) listener(now);
  frameRequest = frameListeners.size ? requestAnimationFrame(animate) : 0;
}
function subscribeFrame(listener: (now: number) => void) {
  frameListeners.add(listener);
  if (!frameRequest) frameRequest = requestAnimationFrame(animate);
  return () => {
    frameListeners.delete(listener);
    if (!frameListeners.size) { cancelAnimationFrame(frameRequest); frameRequest = 0; }
  };
}

/** Ease the camera toward the rendered actor, never toward a future IPC endpoint. */
export function useWalkingCamera(target: number, follow: boolean, actorId: string | null) {
  const [offset, setOffset] = useState(target);
  const aim = useRef(target);
  const moving = follow && target !== offset;
  useLayoutEffect(() => { aim.current = target; }, [target]);
  useLayoutEffect(() => { setOffset(aim.current); }, [follow, actorId]);
  useLayoutEffect(() => {
    if (!moving) return;
    let last = performance.now();
    return subscribeFrame(now => {
      const goal = aim.current;
      const fraction = 1 - Math.exp(-Math.max(0, now - last) / 90);
      last = now;
      setOffset(x => Math.abs(goal - x) < .25 ? goal : x + (goal - x) * fraction);
    });
  }, [moving]);
  return follow ? offset : target;
}

/** One animation clock for position, camera, rig joints and animal frames. */
export function useSceneMotion(motion: SceneMotion | undefined, position: MotionPoint, sitting: boolean, facing: 'left' | 'right', reduced: boolean) {
  const player = useRef<Playback>(createPlayback(position, sitting, facing, performance.now()));
  const [frame, setFrame] = useState(player.current.frame);
  useLayoutEffect(() => {
    const now = performance.now();
    acceptMotion(player.current, motion, position, sitting, now);
    setFrame(samplePlayback(player.current, now, reduced));
  }, [motion, position.x, position.y, sitting, reduced]);
  useLayoutEffect(() => {
    if (reduced) return;
    return subscribeFrame(now => setFrame(samplePlayback(player.current, now)));
  }, [reduced]);
  return frame;
}
