import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorldCharacter, WorldItem } from '../../types/backend';
import { ItemGlyph } from '../hud/ItemGlyph';
import type { CharacterSpriteAsset } from '../../store/useModAssets';
import { translateLabel } from '../../i18n';
import { CharacterRig, useReducedMotion } from './CharacterRig';
import { airbornePose, projectWalkPose } from './characterRig';
import type { SceneMotion } from '../../animation/motion';
import { locomotion, useSceneMotion } from './sceneMotionPlayer';

// The shared 200px chair texture has 8px of transparent padding below its legs.
const chairAnchor = 192 / 200;

export function WorldCharacterSprite({ character, asset, revision, x, ground, scale, worldScale = 1, motion, selected, targeted, onSelect, onRenderX, posture = 'standing', readOnly = false, cage, nameAbove, heldSrc, heldItem, aimLabel, interactLabel, talkingToX }: {
  character: WorldCharacter; asset?: CharacterSpriteAsset; revision: number; x: number; ground: number;
  scale: number; selected: boolean; targeted: boolean; onSelect: (event: React.MouseEvent) => void;
  posture?: 'standing' | 'sitting'; readOnly?: boolean;
  worldScale?: number; motion?: SceneMotion; onRenderX?: (x: number) => void;
  cage?: { width: number; height: number; mark: string };
  heldSrc?: string;
  heldItem?: WorldItem;
  aimLabel?: string;
  interactLabel?: string;
  talkingToX?: number;
  nameAbove?: boolean;
}) {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const frame = useSceneMotion(motion, character.position, posture === 'sitting', asset?.facing ?? 'right', reducedMotion);
  useLayoutEffect(() => { onRenderX?.(frame.position.x); }, [onRenderX, frame.position.x]);
  const moving = locomotion(frame.clip);
  const facing = moving || talkingToX === undefined || talkingToX === frame.position.x
    ? frame.facing : talkingToX < frame.position.x ? 'left' : 'right';
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState(2 / 3);
  useEffect(() => { setFailed(false); }, [asset?.src, asset?.paperDoll?.outfitId, asset?.paperDoll?.headSrc, revision]);
  const artHeight = (asset?.height ?? 150) * scale;
  const label = translateLabel(character.label);
  const tag = worldScale < 1 ? t(`${character.label}.short`, { defaultValue: label }) : label;
  const anchor = Math.max(0, Math.min(1, asset?.groundAnchor ?? .96));
  // Align the same point in the contained image and its box even when the cage limits width.
  const contact = `50% ${anchor * 100}%`;
  const spriteStyle: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', objectPosition: contact };
  const color = selected ? '#a4f0b3' : targeted ? '#ffd281' : '#e7e6df';
  const hiveMind = character.id === 'it:entity/hive-mind' || character.id === 'hive-mind';
  const source = moving && !hiveMind && asset?.walkFrames?.length
    ? asset.walkFrames[Math.floor(frame.phase / (Math.PI * 2) * asset.walkFrames.length) % asset.walkFrames.length] : asset?.src;
  const pulse = Math.sin(Math.PI * frame.progress) ** 2;
  const feeding = frame.clip === 'eat' || frame.clip === 'drink' || frame.clip === 'observe';
  const reaching = frame.clip === 'interact' || frame.clip === 'offer' || frame.clip === 'work';
  const recoil = frame.clip === 'recoil';
  const breath = reducedMotion ? 0 : Math.sin(frame.phase * .35) * .012;
  const animalAngle = hiveMind || reducedMotion ? 0 : feeding ? 10 * pulse : reaching ? -8 * pulse : recoil ? -12 * pulse : frame.clip === 'speak' ? -5 * pulse : 0;
  // A small grounded compression gives the interaction a weight shift onto the forepaws.
  const stretch = hiveMind ? (recoil ? -.16 : frame.clip === 'idle' ? 0 : .09) * pulse : frame.clip === 'interact' ? -.08 * pulse : recoil ? -.12 * pulse : frame.clip === 'celebrate' ? .08 * pulse : 0;
  const renderedX = x + (frame.position.x - character.position.x) * worldScale;
  const renderedGround = ground + (frame.position.y - character.position.y) * worldScale;
  const hitHeight = cage ? Math.max(44, cage.height * worldScale) : artHeight;
  // The animation canvas includes space for outstretched hands, not a hitbox.
  const rigAspect = frame.sitting ? .64 : .42;
  const pose = frame.airborne ? airbornePose(frame.pose, frame.progress)
    : frame.clip === 'walk' && !frame.sitting && asset?.paperDoll ? projectWalkPose(frame.pose, artHeight, worldScale) : frame.pose;
  const imageSource = (src: string | undefined) => `${src}${src?.includes('?') ? '&' : '?'}rev=${revision}`;
  return <button data-testid={`scene-character-${character.id}`} data-world-x={character.position.x} data-world-y={character.position.y}
    data-motion-clip={frame.clip} data-motion-sequence={motion?.sequence ?? 0} data-motion-progress={frame.progress} data-gait-phase={frame.phase} data-render-x={frame.position.x} data-render-y={frame.position.y}
    data-facing={facing} data-moving={moving} data-posture={posture} data-ground-y={ground} data-asset-missing={!asset || failed}
    aria-label={aimLabel ?? interactLabel ?? translateLabel(character.label)} title={aimLabel ?? interactLabel}
    disabled={readOnly} aria-pressed={cage ? targeted : selected} onClick={onSelect}
    onContextMenu={event => { event.preventDefault(); if (!readOnly) onSelect(event); }}
    data-airborne={frame.airborne}
    style={{ position: 'absolute', left: renderedX, top: renderedGround - hitHeight, transform: 'translateX(-50%)',
      width: cage ? cage.width * worldScale : artHeight * (asset?.paperDoll ? rigAspect : aspect), minWidth: 44, height: hitHeight,
      padding: 0, border: 0, color, background: 'none', cursor: aimLabel ? 'crosshair' : 'pointer', pointerEvents: 'auto',
      zIndex: Math.round(frame.position.y) + Number(frame.clip === 'write') }}>
    {!frame.airborne && <span style={{ position: 'absolute', left: '15%', width: '70%', height: 12, bottom: -5, background: '#0007', borderRadius: '50%', boxShadow: selected || targeted ? `0 0 0 2px ${color}99` : undefined }} />}
    {frame.sitting > 0 && asset?.chairSrc && <img data-testid={`scene-chair-${character.id}`} src={`${asset.chairSrc}?rev=${revision}`} alt="" style={{ position: 'absolute', top: '100%', transform: `translateY(-${chairAnchor * 100}%)`, left: '10%', width: '80%', height: '55%', objectFit: 'contain', objectPosition: `50% ${chairAnchor * 100}%`, opacity: frame.sitting }} />}
    {asset?.paperDoll && !failed ? <CharacterRig doll={asset.paperDoll} posture={asset.posture} characterId={character.id} revision={revision}
      sitting={frame.sitting} floorSeat={asset.floorSeat}
      heldSrc={heldSrc} heldItem={heldItem}
      pose={(heldSrc || heldItem) && !frame.airborne && (frame.clip === 'idle' || moving)
        ? { ...pose, leftArm: { ...pose.leftArm, upper: -22 + pose.leftArm.upper * .15, lower: -66 } } : pose}
      clip={frame.clip} reducedMotion={reducedMotion} facing={facing} height={artHeight} onError={() => setFailed(true)} /> : asset && !failed ? <span style={{ position: 'absolute', bottom: -(1 - anchor) * artHeight, left: 0, width: '100%', height: artHeight, transform: `scaleX(${facing === (asset.textureFacing ?? 'right') ? 1 : -1})` }}>
      {/* Lean without rotating the line between the planted paws. */}
      <span data-animal-motion={hiveMind ? 'pulse' : frame.clip} style={{ position: 'absolute', inset: 0, transformOrigin: contact, transform: `skewX(${-animalAngle}deg) scale(${1 - stretch * .35},${1 + breath + stretch})` }}>
        <img className="it-world-art" data-testid={`scene-character-sprite-${character.id}`} src={imageSource(frame.sitting === 1 && asset.sittingSrc && !hiveMind ? asset.sittingSrc : source)} alt="" draggable={false} onLoad={event => { const image = event.currentTarget; if (image.naturalHeight) setAspect(image.naturalWidth / image.naturalHeight); }} onError={() => setFailed(true)} style={{ ...spriteStyle, opacity: asset.sittingSrc && !hiveMind && frame.sitting < 1 ? 1 - frame.sitting : 1, filter: 'drop-shadow(0 3px 2px #0003)' }} />
        {asset.sittingSrc && !hiveMind && frame.sitting > 0 && frame.sitting < 1 && <img src={imageSource(asset.sittingSrc)} alt="" draggable={false} style={{ ...spriteStyle, opacity: frame.sitting }} />}
      </span>
    </span> : <span style={{ position: 'absolute', bottom: 16, left: 0, right: 0, padding: 12, border: `1px dashed ${color}88`, background: '#fff2d9', color: '#755731', borderRadius: 16, fontSize: 11 }}>{t('scene.missingArt', { name: translateLabel(character.label) })}</span>}
    {heldItem && (!asset?.paperDoll || failed) && <span data-testid="scene-held-item" style={{ position: 'absolute',
      bottom: 0, [facing === 'right' ? 'right' : 'left']: -6, pointerEvents: 'none', filter: 'drop-shadow(0 1px 2px #fff7cc)' }}>
      <ItemGlyph item={heldItem} size={28} />
    </span>}
    <span style={{ position: 'absolute', left: '50%', bottom: nameAbove ? 'calc(100% + 4px)' : cage ? -29 : -26, transform: 'translateX(-50%)', whiteSpace: 'nowrap',
      marginLeft: nameAbove ? Math.max(0, 46 - renderedX) : undefined,
      fontSize: (nameAbove || cage) && worldScale < 1 ? 12 : 14, color: '#654b31', padding: '2px 7px', borderRadius: 10, background: '#fff4d9ed',
      ...(cage && { fontWeight: 800, border: '2px solid #fff3bd', background: targeted ? '#116958' : '#fff4d9', color: targeted ? '#fff' : '#654b31' }),
      ...(interactLabel && { color: '#16584d', background: '#e6fff0', boxShadow: '0 0 0 1px #39816c' }),
      ...(!cage && aimLabel && { color: '#fff9c7', background: '#7b431c', boxShadow: '0 0 0 2px #ffcd68' }),
    }}>{cage ? (targeted ? '✓ ' : '') : selected ? '▸ ' : targeted ? '◇ ' : interactLabel ? '⋯ ' : aimLabel ? '◎ ' : ''}{cage && worldScale < .75 ? cage.mark : tag}</span>
  </button>;
}
