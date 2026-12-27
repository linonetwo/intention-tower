import { useEffect, useState } from 'react';
import type { ResolvedPaperDoll } from '../../store/useModAssets';
import { HUMANOID_RIG, type CharacterPose, type LegPose, type LimbPose } from './characterRig';
import type { MotionClip } from '../../animation/motion';

// Crop the printed waistband without losing the overlap behind the coat.
// On the 26×73 thigh, round the seat at (13,18) and taper to the knee at (13,64).
const waistband = 10;
const thighClip = 'path("M13 10 C21 10 25 15 25 23 C25 40 20 53 20 64 A7 7 0 0 1 6 64 C6 53 1 40 1 23 C1 15 5 10 13 10 Z")';

export function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => setReducedMotion(media.matches);
    media.addEventListener?.('change', changed);
    return () => media.removeEventListener?.('change', changed);
  }, []);
  return reducedMotion;
}

export function CharacterRig({ doll, characterId, revision, pose, clip, facing, onError, height, reducedMotion }: {
  doll: ResolvedPaperDoll; characterId: string; revision: number; pose: CharacterPose; clip: MotionClip; reducedMotion: boolean;
  facing: 'left' | 'right'; onError?: () => void; height: number;
}) {
  const { width, height: rigHeight, standingHeight, foot, torso, head, bleed, thigh, shin, shoe, upperArm, forearm, legWidth, armWidth } = HUMANOID_RIG;
  const scale = height / standingHeight;
  const image = (src: string | undefined, name: string, width: number, height: number, left: number, top: number, borderRadius?: string, clipPath?: string) =>
    <img key={name} data-testid={name === 'head' ? `scene-character-sprite-${characterId}` : undefined} data-rig-part={name}
      src={src ? `${src}${src.includes('?') ? '&' : '?'}rev=${revision}` : undefined} alt="" draggable={false} onError={onError}
      style={{ position: 'absolute', width, height, left, top, borderRadius, clipPath, pointerEvents: 'none' }} />;
  const limb = (name: 'left-leg' | 'right-leg' | 'right-arm' | 'left-arm', joint: LimbPose | LegPose) => {
    const leg = 'pitch' in joint;
    const length = leg ? thigh : upperArm;
    const width = leg ? legWidth : armWidth;
    const start = leg ? bleed.hip + waistband : bleed.shoulder;
    const overlap = leg ? bleed.knee : bleed.elbow;
    const ankleY = bleed.knee + shin;
    const textureHeight = ankleY + shoe.height + bleed.sole;
    return <span data-rig-joint={name} style={{ position: 'absolute', left: joint.x, top: joint.y, transform: `rotate(${joint.upper}deg)`, transformOrigin: '0 0' }}>
      {image(leg ? parts.thigh : parts.upperArm, `${name}-upper`, width, length + start + overlap, -width / 2, -start,
        leg ? undefined : `${width / 2}px`, leg ? thighClip : undefined)}
      {/* Keep the cut edge of the shin behind the thigh's rounded knee. */}
      <span data-rig-joint={`${name}-lower`} style={{ position: 'absolute', left: 0, top: length, zIndex: leg ? -1 : undefined, transform: `rotate(${joint.lower}deg)`, transformOrigin: '0 0' }}>
        {leg ? <>
          {/* Centre the knee cap on the shin axis (x=9), excluding the transparent toe margin. */}
          {image(parts.shin, `${name}-lower`, width, textureHeight, -shoe.ankleX, -overlap, undefined,
            `inset(2px ${width - shoe.ankleX - 8}px ${shoe.height + bleed.sole - shoe.overlap}px ${shoe.ankleX - 8}px round 8px 8px 4px 4px)`)}
          <span data-rig-joint={`${name}-ankle`} style={{ position: 'absolute', left: 0, top: shin,
            transform: `rotate(${joint.pitch - (joint.upper + joint.lower)}deg)`, transformOrigin: '0 0' }}>
            {image(parts.shin, `${name}-shoe`, width, textureHeight, -shoe.ankleX, -ankleY, undefined,
              `inset(${ankleY - shoe.overlap}px 0 0 round 8px 8px 0 0)`)}
          </span>
        </> : image(parts.forearm, `${name}-lower`, width, forearm + overlap, -width / 2, -overlap, `${width / 2}px ${width / 2}px 0 0`)}
      </span>
    </span>;
  };
  const parts = doll.parts;
  useEffect(() => { if (!doll.headSrc || !parts || Object.values(parts).some(src => !src)) onError?.(); }, [doll, parts, onError]);
  if (!parts) return null;
  return <span data-testid={`scene-character-rig-${characterId}`} data-rig="humanoid-v1" data-outfit={doll.outfitId} data-head={doll.headId}
    data-pose={clip} data-reduced-motion={reducedMotion} style={{ position: 'absolute', width: '100%', height: '100%', left: 0, top: 0, pointerEvents: 'none' }}>
    <span style={{ position: 'absolute', width, height: rigHeight, left: '50%', top: height - foot.y * scale, marginLeft: -foot.x,
      transform: `scale(${scale}) scaleX(${facing === 'left' ? -1 : 1})`, transformOrigin: `${foot.x}px 0` }}>
      <span data-rig-joint="hip" style={{ position: 'absolute', left: pose.hip.x, top: pose.hip.y }}>
        {limb('right-leg', pose.rightLeg)}
        {limb('left-leg', pose.leftLeg)}
        <span data-rig-joint="torso" style={{ position: 'absolute', left: 0, top: -pose.chestLift, transform: `rotate(${pose.torso}deg)`, transformOrigin: '0 0' }}>
          {limb('right-arm', pose.rightArm)}
          {image(parts.torso, 'torso', torso.width, torso.height + bleed.collar + bleed.hem + pose.chestLift, torso.x, torso.y - bleed.collar)}
          <span data-rig-joint="head" style={{ position: 'absolute', left: 0, top: torso.y, transform: `rotate(${pose.head}deg)`, transformOrigin: '0 0' }}>
            {image(doll.headSrc, 'head', head.width, head.height, head.x, head.y - torso.y)}
          </span>
          {limb('left-arm', pose.leftArm)}
        </span>
      </span>
    </span>
  </span>;
}
