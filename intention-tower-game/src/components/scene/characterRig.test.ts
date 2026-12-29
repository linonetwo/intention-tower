import { describe, expect, it } from 'vitest';
import { applyBodyPosture, blendCharacterPose, evaluateCharacterPose, HUMANOID_RIG, limbEndpoint, projectWalkPose, sampleCharacterPose, type CharacterPose, type LegPose } from './characterRig';
import { acceptMotion, createPlayback, samplePlayback } from './sceneMotionPlayer';
import type { SceneMotion } from '../../animation/motion';

const { thigh, shin, shoe, foot } = HUMANOID_RIG;
// Forward-transform the two ends of the visible sole, independently of the IK targets.
function sole(pose: CharacterPose, leg: LegPose) {
  const ankle = limbEndpoint(pose.hip, leg, thigh, shin);
  const angle = leg.pitch * Math.PI / 180;
  const point = (x: number) => ({
    x: ankle.x + x * Math.cos(angle) - shoe.height * Math.sin(angle),
    y: ankle.y + x * Math.sin(angle) + shoe.height * Math.cos(angle),
  });
  const heel = point(shoe.heel), toe = point(shoe.toe);
  return { ankle, heel, toe, bottom: Math.max(heel.y, toe.y) };
}

describe('shared humanoid-v1 authored rig', () => {
  it('is four heads high with a fixed head and canonical ground anchor', () => {
    expect(HUMANOID_RIG.standingHeight / HUMANOID_RIG.headSize).toBe(4);
    expect(HUMANOID_RIG.head).toEqual({ x: -28, y: -128, width: 56, height: 56 });
  });
  it('adds local body offsets after gait sampling without moving the feet or changing the arm swing', () => {
    const walk = sampleCharacterPose('walk', .5, 1);
    const neutral = applyBodyPosture(walk);
    expect(neutral).toEqual({ ...walk, neckX: HUMANOID_RIG.neck.x });
    const pose = applyBodyPosture(walk, { shoulderDrop: 2, shoulderWidth: 1, lean: 7, headTilt: 3, neckForward: 3 });
    expect(pose).toEqual({
      ...neutral, torso: neutral.torso + 7, head: neutral.head + 3, neckX: neutral.neckX + 3,
      leftArm: { ...neutral.leftArm, x: neutral.leftArm.x - 1, y: neutral.leftArm.y + 2 },
      rightArm: { ...neutral.rightArm, x: neutral.rightArm.x + 1, y: neutral.rightArm.y + 2 },
    });
    expect(applyBodyPosture(walk, { lean: -2 })).toEqual({ ...neutral, torso: neutral.torso - 2 });
  });
  it('breathes above a locked pelvis and folds both knees onto the seat', () => {
    for (const posture of ['standing', 'sitting'] as const) {
      const rest = evaluateCharacterPose(posture);
      for (const leg of [rest.leftLeg, rest.rightLeg]) {
        const { heel, toe } = sole(rest, leg);
        expect(heel.y).toBeCloseTo(foot.y);
        expect(toe.y).toBeCloseTo(foot.y);
      }
      expect(evaluateCharacterPose(posture, 1).chestLift).toBeGreaterThan(rest.chestLift);
      for (let frame = 0; frame < 120; frame++) {
        const { hip, leftLeg, rightLeg } = evaluateCharacterPose(posture, frame / 60);
        expect([hip, leftLeg, rightLeg]).toEqual([rest.hip, rest.leftLeg, rest.rightLeg]);
      }
    }
    const sitting = evaluateCharacterPose('sitting');
    expect(sitting.hip.y).toBe(190);
    for (const leg of [sitting.leftLeg, sitting.rightLeg]) {
      expect(Math.abs(leg.upper + 90)).toBeLessThan(1);
      expect(Math.abs(leg.upper + leg.lower)).toBeLessThan(7);
    }
    expect(sitting.leftLeg.lower).toBeGreaterThan(sitting.rightLeg.lower);
  });
  it('alternates a linear planted step with a lifted swing on the playback distance clock', () => {
    for (const height of [150, 120]) for (let i = 0; i <= 80; i++) {
      const pose = projectWalkPose(sampleCharacterPose('walk', .5, Math.PI * ((20 + i) / 24)), height, 1);
      const [support, swing] = i < 40 ? [pose.leftLeg, pose.rightLeg] : [pose.rightLeg, pose.leftLeg];
      const { heel, toe, bottom } = sole(pose, support);
      expect(bottom).toBeCloseTo(foot.y, 7);
      expect(Math.min(support.lower, swing.lower)).toBeGreaterThan(0);
      const contact = support.pitch > 0 ? toe.x - shoe.toe : heel.x - shoe.heel;
      const hipX = pose.hip.x + support.x;
      expect((contact - hipX) * height / HUMANOID_RIG.standingHeight + i).toBeCloseTo(i < 40 ? 20 : 60);
      if (i % 40) expect(sole(pose, swing).bottom).toBeLessThan(foot.y);
      else expect(sole(pose, swing).bottom).toBeCloseTo(foot.y);
    }
  });
  it('raises the trailing heel, leads with the knee, then extends the foot ahead', () => {
    const at = (t: number) => sampleCharacterPose('walk', .5, (t + .5) * Math.PI * 40 / 24);
    const landing = at(0), early = at(.3), passing = at(.5), late = at(.89);
    const front = sole(landing, landing.leftLeg), rear = sole(landing, landing.rightLeg);
    expect(front.heel.y).toBeCloseTo(foot.y);
    expect(front.toe.y).toBeLessThan(foot.y - 2);
    expect(rear.toe.y).toBeCloseTo(foot.y);
    expect(rear.heel.y).toBeLessThan(foot.y - 6);
    expect(passing.leftLeg.pitch).toBe(0);
    expect(early.rightLeg.upper + early.rightLeg.lower).toBeGreaterThan(40);
    expect(sole(early, early.rightLeg).bottom).toBeLessThan(foot.y - 12);
    const planted = sole(passing, passing.leftLeg).ankle;
    expect(limbEndpoint(passing.hip, passing.rightLeg, thigh, 0).x).toBeGreaterThan(planted.x);
    expect(sole(passing, passing.rightLeg).ankle.x).toBeLessThan(planted.x);
    expect(passing.rightLeg.lower).toBeGreaterThan(55);
    expect(late.rightLeg.lower).toBeLessThan(20);
    expect(sole(late, late.rightLeg).ankle.x).toBeGreaterThan(late.hip.x + 28);
    expect(late.rightLeg.pitch).toBeLessThan(0);
    expect(late.leftArm.upper).toBeLessThan(early.leftArm.upper);
  });
  it('is deterministic and freezes the walk clip for reduced motion', () => {
    expect(evaluateCharacterPose('walking', .33)).toEqual(evaluateCharacterPose('walking', .33));
    expect(evaluateCharacterPose('walking', 99, true)).toEqual(evaluateCharacterPose('standing'));
  });
  it('keeps both soles grounded through a blended double contact and the seat transition', () => {
    const landing = sampleCharacterPose('walk', .5, Math.PI * 20 / 24);
    const idle = evaluateCharacterPose('standing');
    for (const t of [0, .25, .5, .75, 1]) {
      const blended = blendCharacterPose(landing, idle, t);
      const seated = sampleCharacterPose('sit-down', t, 0);
      if (t === .5) {
        const hipDrop = (seated.hip.y - idle.hip.y) / thigh;
        expect(seated.leftLeg.reach / evaluateCharacterPose('sitting').leftLeg.reach).toBeLessThan(hipDrop);
      }
      for (const side of ['leftLeg', 'rightLeg'] as const) {
        expect(sole(blended, blended[side]).bottom).toBeCloseTo(foot.y);
        const { heel, toe } = sole(seated, seated[side]);
        expect(heel.y).toBeCloseTo(foot.y);
        expect(toe.y).toBeCloseTo(foot.y);
      }
    }
  });
  it('alternates high reaches without pulling either sleeve off its shoulder', () => {
    const { shoulder, upperArm, forearm } = HUMANOID_RIG;
    for (const direction of [1, -1]) {
      const { hip, leftArm, rightArm } = sampleCharacterPose('climb', .5, Math.PI * (direction === 1 ? .5 : 1.5));
      expect(leftArm).toMatchObject({ x: shoulder.left, y: shoulder.y });
      expect(rightArm).toMatchObject({ x: shoulder.right, y: shoulder.y });
      const near = limbEndpoint(hip, leftArm, upperArm, forearm);
      const far = limbEndpoint(hip, rightArm, upperArm, forearm);
      expect((near.y - far.y) * direction).toBeGreaterThan(10);
      expect(Math.min(near.x, far.x)).toBeGreaterThan(hip.x + shoulder.right);
    }
  });
  it('articulates posture and gesture clips, with grounded final poses', () => {
    const standing = sampleCharacterPose('idle', 0, 0);
    const sitting = sampleCharacterPose('idle', 0, 0, 1);
    expect(sampleCharacterPose('sit-down', 0, 0).hip).toEqual(standing.hip);
    expect(sampleCharacterPose('sit-down', 0, 0).leftLeg).toEqual(standing.leftLeg);
    expect(sampleCharacterPose('sit-down', 1, 0).hip).toEqual(sitting.hip);
    expect(sampleCharacterPose('stand-up', 1, 0).hip).toEqual(standing.hip);
    expect(sampleCharacterPose('sit-down', .5, 0).leftLeg.lower).toBeGreaterThan(standing.leftLeg.lower);
    for (const clip of ['observe', 'interact', 'speak', 'offer', 'eat', 'drink', 'work', 'celebrate', 'recoil', 'hand-to-heart'] as const) {
      const active = sampleCharacterPose(clip, .4, 0);
      expect(active.leftArm).not.toEqual(standing.leftArm);
      expect(sole(active, active.leftLeg).bottom).toBeCloseTo(foot.y);
      expect(sampleCharacterPose(clip, 1, 0).leftArm.upper).toBeCloseTo(standing.leftArm.upper);
    }
    expect(sampleCharacterPose('stairs', .5, 1).torso).toBeLessThan(0);
    for (const seat of [0, 1]) {
      const rest = sampleCharacterPose('idle', 0, 0, seat);
      const kept = sampleCharacterPose('hand-to-heart', .5, 0, seat);
      const palm = limbEndpoint(kept.hip, kept.leftArm, 39, 39);
      expect(Math.abs(palm.x - kept.hip.x)).toBeLessThan(8);
      expect(palm.y - kept.hip.y).toBeLessThan(-48);
      expect(kept.rightArm).toEqual(rest.rightArm);
      const hand = (clip: 'read' | 'game', p: number, side: 'leftArm' | 'rightArm') => {
        const pose = sampleCharacterPose(clip, p, 0, seat);
        return limbEndpoint(pose.hip, pose[side], 39, 39);
      };
      expect(hand('read', .25, 'leftArm').x - hand('read', .7, 'leftArm').x).toBeGreaterThan(35);
      expect(hand('read', .25, 'rightArm')).toEqual(hand('read', .7, 'rightArm'));
      expect(hand('game', .34, 'leftArm').y - hand('game', .66, 'leftArm').y).toBeGreaterThan(20);
      expect(hand('game', .66, 'rightArm').y - hand('game', .34, 'rightArm').y).toBeGreaterThan(20);
      for (const clip of ['read', 'game'] as const) {
        for (const p of [0, .2, .34, .5, .66, .8, 1]) {
          const pose = sampleCharacterPose(clip, p, 0, seat);
          expect([pose.hip, pose.leftLeg, pose.rightLeg]).toEqual([rest.hip, rest.leftLeg, rest.rightLeg]);
          expect(sampleCharacterPose(clip, p, 5, seat, true)).toEqual(rest);
          if (p === 0 || p === 1) expect(pose).toEqual(rest);
        }
      }
    }
  });
  it('braces the mouth and abdomen, folds forward on planted feet, and recovers', () => {
    const origin = { x: 0, y: 0 };
    for (const sitting of [0, 1]) {
      const idle = sampleCharacterPose('idle', 0, 0, sitting);
      for (const p of [0, .15, .4, .65, .9, 1]) {
        const pose = sampleCharacterPose('vomit', p, 0, sitting);
        for (const side of ['leftLeg', 'rightLeg'] as const)
          expect(sole(pose, pose[side])).toEqual(sole(idle, idle[side]));
        if (p === .4) {
          expect(pose.torso).toBeGreaterThan(35);
          expect(limbEndpoint(origin, pose.leftArm, 39, 39).y).toBeLessThan(-80);
          expect(limbEndpoint(origin, pose.rightArm, 39, 39).y).toBeGreaterThan(-45);
        }
        if (p === 0 || p === 1) expect(pose).toEqual(idle);
        expect(sampleCharacterPose('vomit', p, 9, sitting, true)).toEqual(idle);
      }
    }
  });
  it('rises in place before a court walk and settles only at the reached chair', () => {
    const from = { x: 335, y: 300 }, to = { x: 399, y: 300 };
    const player = createPlayback(from, true, 'right', 0);
    const walk: SceneMotion = { sequence: 1, clip: 'walk', startedAt: 0, durationMs: 256, from, to, fromPosture: 'sitting', toPosture: 'standing', facing: 'right', destinationTravel: {} };
    acceptMotion(player, walk, to, false, 0);
    expect(samplePlayback(player, 90)).toMatchObject({ clip: 'stand-up', position: from });
    expect(samplePlayback(player, 270)).toMatchObject({ clip: 'walk', sitting: 0 });
    expect(samplePlayback(player, 450).position).toEqual(to);
    const back: SceneMotion = { ...walk, from: to, to: from, startedAt: 500, sequence: 2, fromPosture: 'standing', toPosture: 'sitting', destinationTravel: { arrival: 'shade-rest' } };
    acceptMotion(player, back, from, true, 500);
    expect(samplePlayback(player, 499)).toMatchObject({ clip: 'walk', sitting: 0, position: to });
    expect(samplePlayback(player, 650)).toMatchObject({ clip: 'walk', sitting: 0 });
    expect(samplePlayback(player, 820)).toMatchObject({ clip: 'sit-down', position: from });
    expect(samplePlayback(player, 1150)).toMatchObject({ clip: 'shade-rest', sitting: 1, position: from });
    expect(samplePlayback(player, 1150, true)).toMatchObject({ clip: 'idle', sitting: 1, position: from });
  });
  it('retargets 65ms walk updates from the rendered point without restarting gait, then snaps resets', () => {
    const player = createPlayback({ x: 100, y: 300 }, false, 'right', 0);
    const motion: SceneMotion = { sequence: 1, clip: 'walk', startedAt: 0, durationMs: 180, from: { x: 100, y: 300 }, to: { x: 118, y: 300 }, fromPosture: 'standing', toPosture: 'standing', facing: 'right' };
    acceptMotion(player, motion, motion.to, false, 0);
    const midway = samplePlayback(player, 65);
    expect(midway.position.x).toBeGreaterThan(100);
    expect(midway.position.x).toBeLessThan(118);
    const next = { ...motion, sequence: 2, startedAt: 65, from: motion.to, to: { x: 136, y: 300 } };
    acceptMotion(player, next, next.to, false, 65);
    const continued = samplePlayback(player, 65);
    expect(continued.position).toEqual(midway.position);
    expect(continued.phase).toBe(midway.phase);
    expect(samplePlayback(player, 130).phase).toBeGreaterThan(midway.phase);
    expect(samplePlayback(player, 350).position).toEqual(next.to);
    acceptMotion(player, undefined, { x: 600, y: 180 }, true, 350);
    expect(samplePlayback(player, 350).position).toEqual({ x: 600, y: 180 });
    expect(samplePlayback(player, 350).clip).toBe('idle');
    expect(samplePlayback(player, 350).sitting).toBe(1);
    const fromSeat = { ...motion, sequence: 3, startedAt: 350, fromPosture: 'sitting' as const, from: { x: 600, y: 180 }, to: { x: 620, y: 180 } };
    acceptMotion(player, fromSeat, fromSeat.to, false, 350);
    expect(samplePlayback(player, 400).sitting).toBeCloseTo(.5);
    const rising = samplePlayback(player, 415);
    const secondStep = { ...fromSeat, sequence: 4, startedAt: 415, fromPosture: 'standing' as const, from: fromSeat.to, to: { x: 640, y: 180 } };
    acceptMotion(player, secondStep, secondStep.to, false, 415);
    const retargeted = samplePlayback(player, 415);
    expect(retargeted.sitting).toBe(rising.sitting);
    expect(retargeted.pose.hip).toEqual(rising.pose.hip);
    expect(retargeted.pose.leftArm).toEqual(rising.pose.leftArm);
    expect(samplePlayback(player, 455).sitting).toBe(0);
    const reversal = createPlayback(motion.from, false, 'right', 0);
    acceptMotion(reversal, motion, motion.to, false, 0);
    const beforeReversal = samplePlayback(reversal, 65);
    const reverse = { ...motion, sequence: 2, startedAt: 65, from: motion.to, to: { x: 108, y: 300 }, facing: 'left' as const };
    acceptMotion(reversal, reverse, reverse.to, false, 65);
    expect(samplePlayback(reversal, 65).position).toEqual(beforeReversal.position);
    // The authoritative reverse target is still ahead of the lagging displayed
    // actor. Face the actual short movement and span the observed input cadence.
    expect(samplePlayback(reversal, 129).facing).toBe('right');
    expect(samplePlayback(reversal, 129).clip).toBe('walk');
    const reversedAgain = { ...reverse, sequence: 3, startedAt: 130, from: reverse.to, to: { x: 98, y: 300 } };
    acceptMotion(reversal, reversedAgain, reversedAgain.to, false, 130);
    expect(samplePlayback(reversal, 131).facing).toBe('left');
    expect(samplePlayback(reversal, 194).clip).toBe('walk');
  });
  it('plays connector paths continuously and reduced motion lands immediately', () => {
    const motion: SceneMotion = { sequence: 1, clip: 'climb', startedAt: 0, durationMs: 800, from: { x: 100, y: 300 }, to: { x: 110, y: 100 }, fromPosture: 'standing', toPosture: 'standing', facing: 'right' };
    const player = createPlayback(motion.from, false, 'right', 0);
    acceptMotion(player, motion, motion.to, false, 0);
    expect(samplePlayback(player, 400).position).toEqual({ x: 105, y: 200 });
    expect(samplePlayback(player, 410, true).position).toEqual(motion.to);
    const ladder = { ...motion, from: { x: 80, y: 300 }, via: { x: 100, y: 300 }, to: { x: 100, y: 100 }, durationMs: 880 };
    const approach = createPlayback(ladder.from, false, 'right', 0);
    acceptMotion(approach, ladder, ladder.to, false, 0);
    expect(samplePlayback(approach, 40).position).toEqual({ x: 90, y: 300 });
    expect(samplePlayback(approach, 40).clip).toBe('walk');
    expect(samplePlayback(approach, 80).position).toEqual(ladder.via);
    expect(samplePlayback(approach, 480).position).toEqual({ x: 100, y: 200 });
    expect(samplePlayback(approach, 480).clip).toBe('climb');
    const slanted = { ...ladder, to: { x: 160, y: 220 }, durationMs: 480 };
    const diagonal = createPlayback(slanted.from, false, 'right', 0);
    acceptMotion(diagonal, slanted, slanted.to, false, 0);
    expect(samplePlayback(diagonal, 280).position).toEqual({ x: 130, y: 260 });
    expect(samplePlayback(diagonal, 300, true).position).toEqual(slanted.to);
  });
});
