import { useEffect, useState } from 'react';
import type { ResolvedPaperDoll } from '../../store/useModAssets';
import type { WorldItem } from '../../types/backend';
import { ItemGlyph } from '../hud/ItemGlyph';
import { applyBodyPosture, HUMANOID_RIG, onMat, type BodyPosture, type CharacterPose, type LegPose, type LimbPose } from './characterRig';
import type { MotionClip } from '../../animation/motion';

// Crop the printed waistband without losing the overlap behind the coat.
// On the 26×73 thigh, round the seat at (13,18) and taper to the knee at (13,64).
const waistband = 10;
const thighClip = 'path("M13 10 C21 10 25 15 25 23 C25 40 20 53 20 64 A7 7 0 0 1 6 64 C6 53 1 40 1 23 C1 15 5 10 13 10 Z")';
// Both sleeve textures have a painted cross-section at the top. Use fabric
// below it for a low cap rising toward the collar, tapering to the elbow.
// 30×74 upper sleeve: shoulder (15,25), elbow (15,64).
const sleeveClip = 'path("M18 16 C24 16 27 20 27 26 C27 36 22 49 22 64 A7 7 0 0 1 8 64 C8 49 3 36 3 28 C3 21 11 16 18 16 Z")';
// The far shoulder is behind the coat. Keep its root inside the silhouette
// even when the elbow swings back, then widen into the same sleeve and cuff.
const farSleeveClip = 'path("M15 20 C18 20 20 22 20 25 C20 36 22 44 22 64 A7 7 0 0 1 8 64 C8 44 3 36 3 25 C3 22 9 20 15 20 Z")';
const forearmClip = 'inset(8px 0 0 round 10px 10px 0 0)';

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

// Map the painted panel to a trapezoid. Anchor its waist while the hem
// spreads over the stride, or falls across the knees when seated.
function drape(length: number, pose: CharacterPose, seated: number, floorSeat: boolean): React.CSSProperties {
  const width = 70;
  const height = Math.min(length, HUMANOID_RIG.foot.y - pose.hip.y + 12);
  if (seated) {
    // A folded lap runs almost horizontally from the belt to the knee.
    // Crop the hanging cloth at its top so the woven border stays full size.
    const knee = Math.max(...[pose.leftLeg, pose.rightLeg].map(leg =>
      leg.x - HUMANOID_RIG.thigh * Math.sin(leg.upper * Math.PI / 180)));
    const front = 35 + Math.max(0, knee - 21) * Math.min(length / 68, 1);
    const w = front + 35;
    const fold = (floorSeat ? 16 : 5) * seated;
    const frontY = Math.min(height - 2, fold + 9);
    return {
      position: 'absolute', left: -35, top: -13, width: w, height,
      objectFit: 'cover', objectPosition: '50% 100%',
      clipPath: `path("M11 0 H58 Q60 ${fold} ${w - 12} ${fold} Q${w - 4} ${fold} ${w - 4} ${frontY} L${w} ${height} H0 Z")`,
    };
  }
  const step = Math.abs(pose.leftLeg.reach - pose.rightLeg.reach);
  const spread = Math.min(1, length / 80);
  const shift = -step * .09 * spread;
  const ratio = width / (width + step * .63 * spread);
  const shear = ((width / 2 + shift) * ratio - width / 2) / height;
  return { position: 'absolute', top: -13, left: -width / 2, width, height, transformOrigin: '0 0',
    transform: `matrix3d(1,0,0,0,${shear},${ratio},0,${(ratio - 1) / height},0,0,1,0,0,0,0,1)` };
}

export function CharacterRig({ doll, characterId, revision, pose: sampled, posture, clip, facing, onError, height, reducedMotion, heldSrc, heldItem, sitting = 0, floorSeat }: {
  doll: ResolvedPaperDoll; characterId: string; revision: number; pose: CharacterPose; clip: MotionClip; reducedMotion: boolean;
  posture?: BodyPosture;
  sitting?: number;
  floorSeat?: boolean;
  facing: 'left' | 'right'; onError?: () => void; height: number;
  heldSrc?: string;
  heldItem?: WorldItem;
}) {
  const { width, height: rigHeight, standingHeight, foot, torso, neck, head, bleed, thigh, shin, shoe, upperArm, forearm, legWidth, armWidth } = HUMANOID_RIG;
  const pose = applyBodyPosture(floorSeat ? onMat(sampled, sitting) : sampled, posture);
  const scale = height / standingHeight;
  // In the 60px coat texture, preserve the full collar between x=20 and 40.
  // Trim the printed armhole back under a stationary piece of sleeve fabric.
  // Only the sleeve below this shoulder seam swings with the arm.
  const torsoTop = torso.y - bleed.collar;
  const torsoHeight = torso.height + bleed.collar + bleed.hem + pose.chestLift;
  const near = pose.leftArm.x - torso.x, far = pose.rightArm.x - torso.x;
  const shoulderY = pose.leftArm.y - torsoTop;
  const torsoClip = `path("M0 38 Q16 39 17 10 L20 0 H40 L43 10 C${far + 3} 15 60 ${shoulderY - 11} 60 ${shoulderY} V${torsoHeight} H0 Z")`;
  // Offset by (-8,-5) to sample opaque cloth. Start at (17,10) on the coat
  // and follow the slope of the collar out to the rotating sleeve.
  const capClip = `path("M25 15 C23 20 ${near - 2} ${shoulderY - 7} ${near - 2} ${shoulderY + 5} Q${near - 2} 39 16 44 Q29 45 25 15 Z")`;
  const image = (src: string | undefined, name: string, width: number, height: number, left: number, top: number, clipPath?: string, maskImage?: string) =>
    <img key={name} data-testid={name === 'head' ? `scene-character-sprite-${characterId}` : undefined} data-rig-part={name}
      src={src ? `${src}${src.includes('?') ? '&' : '?'}rev=${revision}` : undefined} alt="" draggable={false} onError={onError}
      style={{ position: 'absolute', width, height, left, top, clipPath, maskImage, pointerEvents: 'none' }} />;
  const limb = (name: 'left-leg' | 'right-leg' | 'right-arm' | 'left-arm', joint: LimbPose | LegPose) => {
    const leg = 'pitch' in joint;
    const length = leg ? thigh : upperArm;
    const width = leg ? legWidth : HUMANOID_RIG.shoulder.sleeveWidth;
    const start = leg ? bleed.hip + waistband : bleed.shoulder;
    const overlap = leg ? bleed.knee : bleed.sleeveEnd;
    const ankleY = bleed.knee + shin;
    const textureHeight = ankleY + shoe.height + bleed.sole;
    return <span data-rig-joint={name} style={{ position: 'absolute', left: joint.x, top: joint.y, transform: `rotate(${joint.upper}deg)`, transformOrigin: '0 0' }}>
      {image(leg ? parts.thigh : parts.upperArm, `${name}-upper`, width, length + start + overlap, -width / 2, -start,
        leg ? thighClip : name === 'right-arm' ? farSleeveClip : sleeveClip)}
      <span data-rig-joint={`${name}-lower`} style={{ position: 'absolute', left: 0, top: length, transform: `rotate(${joint.lower}deg)`, transformOrigin: '0 0' }}>
        {leg ? <>
          {/* Fade in the shin only inside the rounded thigh cap. Its outer
              edge then covers the horizontal trouser seam on a folded knee. */}
          {image(parts.shin, `${name}-lower`, width, textureHeight, -shoe.ankleX, -bleed.knee,
            `inset(3px ${width - shoe.ankleX - 8}px ${shoe.height + bleed.sole - shoe.overlap}px ${shoe.ankleX - 8}px round 8px 8px 4px 4px)`,
            `linear-gradient(transparent 3px, black ${bleed.knee + 3}px)`)}
          <span data-rig-joint={`${name}-ankle`} style={{ position: 'absolute', left: 0, top: shin,
            transform: `rotate(${joint.pitch - (joint.upper + joint.lower)}deg)`, transformOrigin: '0 0' }}>
            {image(parts.shin, `${name}-shoe`, width, textureHeight, -shoe.ankleX, -ankleY,
              `inset(${ankleY - shoe.overlap}px 0 0 round 8px 8px 0 0)`)}
          </span>
        </> : image(parts.forearm, `${name}-lower`, armWidth, forearm + bleed.elbow, -armWidth / 2, -bleed.elbow, forearmClip)}
        {(heldSrc || heldItem) && name === 'left-arm' && <span data-testid="scene-held-item" aria-hidden style={{
          position: 'absolute', left: -22, top: forearm - 49, width: 44, height: 46,
          background: heldSrc ? `url("${heldSrc}") center bottom / contain no-repeat` : undefined,
          display: 'grid', placeItems: 'end center', filter: 'drop-shadow(0 1px 2px #fff7cc)',
          transformOrigin: '50% 100%', transform: `rotate(${-pose.torso - joint.upper - joint.lower}deg)`,
        }}>{heldItem && <ItemGlyph item={heldItem} size={42} />}</span>}
      </span>
    </span>;
  };
  const parts = doll.parts;
  useEffect(() => { if (!doll.headSrc || !parts) onError?.(); }, [doll, parts, onError]);
  if (!parts) return null;
  return <span data-testid={`scene-character-rig-${characterId}`} data-rig="humanoid-v1" data-outfit={doll.outfitId} data-head={doll.headId}
    data-pose={clip} data-reduced-motion={reducedMotion} style={{ position: 'absolute', width: '100%', height: '100%', left: 0, top: 0, pointerEvents: 'none' }}>
    <span style={{ position: 'absolute', width, height: rigHeight, left: '50%', top: height - foot.y * scale, marginLeft: -foot.x,
      transform: `scale(${scale}) scaleX(${facing === 'left' ? -1 : 1})`, transformOrigin: `${foot.x}px 0` }}>
      <span data-rig-joint="hip" style={{ position: 'absolute', left: pose.hip.x, top: pose.hip.y }}>
        {limb('right-leg', pose.rightLeg)}
        {limb('left-leg', pose.leftLeg)}
        {parts.hem && doll.hemLength && <img data-rig-part="hem" src={`${parts.hem}?rev=${revision}`} alt="" draggable={false}
          onError={onError} style={drape(doll.hemLength, pose, sitting, !!floorSeat)} />}
        <span data-rig-joint="torso" style={{ position: 'absolute', left: 0, top: -pose.chestLift, transform: `rotate(${pose.torso}deg)`, transformOrigin: '0 0' }}>
          {limb('right-arm', pose.rightArm)}
          {image(facing === 'left' && parts.torsoLeft ? parts.torsoLeft : parts.torso, 'torso', torso.width, torsoHeight, torso.x, torsoTop, torsoClip)}
          {image(parts.upperArm, 'shoulder-cap', 36, 74, torso.x - 8, torsoTop - 5, capClip)}
          <span data-rig-joint="head" style={{ position: 'absolute', left: pose.neckX, top: torso.y, transform: `rotate(${neck.pitch + pose.head}deg)`, transformOrigin: '0 0' }}>
            {image(doll.headSrc, 'head', head.width, head.height, head.x, head.y - torso.y)}
          </span>
          {limb('left-arm', pose.leftArm)}
        </span>
      </span>
    </span>
  </span>;
}
