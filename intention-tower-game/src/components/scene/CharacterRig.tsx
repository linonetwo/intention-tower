import { useEffect, useState } from 'react';
import type { ResolvedPaperDoll } from '../../store/useModAssets';
import { HUMANOID_RIG, type CharacterPose, type LimbPose } from './characterRig';
import type { MotionClip } from '../../animation/motion';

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
  const { width, height: rigHeight, standingHeight, foot, torso, head, bleed, thigh, shin, upperArm, forearm, legWidth, armWidth } = HUMANOID_RIG;
  const scale = height / standingHeight;
  const image = (src: string | undefined, name: string, width: number, height: number, left: number, top: number, borderRadius?: string) =>
    <img key={name} data-testid={name === 'head' ? `scene-character-sprite-${characterId}` : undefined} data-rig-part={name}
      src={src ? `${src}${src.includes('?') ? '&' : '?'}rev=${revision}` : undefined} alt="" draggable={false} onError={onError}
      style={{ position: 'absolute', width, height, left, top, borderRadius, pointerEvents: 'none' }} />;
  const limb = (name: 'left-leg' | 'right-leg' | 'right-arm' | 'left-arm', joint: LimbPose) => {
    const leg = name.endsWith('-leg');
    const length = leg ? thigh : upperArm;
    const width = leg ? legWidth : armWidth;
    const start = leg ? bleed.hip : bleed.shoulder;
    const overlap = leg ? bleed.knee : bleed.elbow;
    return <span data-rig-joint={name} style={{ position: 'absolute', left: joint.x, top: joint.y, transform: `rotate(${joint.upper}deg)`, transformOrigin: '0 0' }}>
      {image(leg ? parts.thigh : parts.upperArm, `${name}-upper`, width, length + start + overlap, -width / 2, -start, `${width / 2}px`)}
      <span data-rig-joint={`${name}-lower`} style={{ position: 'absolute', left: 0, top: length, transform: `rotate(${joint.lower}deg)`, transformOrigin: '0 0' }}>
        {image(leg ? parts.shin : parts.forearm, `${name}-lower`, width, (leg ? shin + bleed.sole : forearm) + overlap, -width / 2, -overlap, `${width / 2}px ${width / 2}px 0 0`)}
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
