import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CharacterRig, useReducedMotion } from '../components/scene/CharacterRig';
import { evaluateCharacterPose, type RigPosture } from '../components/scene/characterRig';
import { translateLabel } from '../i18n';
import { canCharacterSit, resolveCharacterSprite, useModAssets, type CharacterAppearance, type CharacterSpriteAsset } from '../store/useModAssets';
import type { LevelDoc } from './documents';
import './character.css';

const shortId = (id: string) => id.replace(/^it:entity\//, '');
const control = (id: string) => ({ id: `character-${id}`, 'data-testid': `character-${id}` });
const adjustments = [
  ['lean', '身体前倾', 'Body lean', -4, 10, '°'],
  ['headTilt', '低头角度', 'Head tilt', -6, 8, '°'],
  ['neckForward', '颈部前伸', 'Neck reach', -2, 4, ''],
  ['shoulderDrop', '肩部下沉', 'Shoulder drop', -2, 3, ''],
  ['shoulderWidth', '肩宽', 'Shoulder width', -2, 2, ''],
] as const;
const presets = [
  ['reset', '恢复', 'Reset', undefined],
  ['elder', '年长', 'Elder', { lean: 7, headTilt: -3, neckForward: 3, shoulderDrop: 2, shoulderWidth: -1 }],
  ['upright', '挺拔', 'Upright', { lean: -2, headTilt: -2, neckForward: -1, shoulderDrop: -1, shoulderWidth: 1 }],
] as const;

function ArtChoices({ kind, title, choices, value, onSelect }: {
  kind: 'head' | 'outfit' | 'sprite'; title: string; choices: [string, string][];
  value: string | undefined; onSelect: (id: string) => void;
}) {
  return <div className="ce-art">
    <div className="ce-heading"><h3>{title}</h3><span>{value}</span></div>
    <div className="ce-swatches" role="group" aria-label={title}>
      {choices.map(([key, src]) => <button key={key} {...control(`${kind}-${key}`)}
        aria-label={`${title} · ${key}`} title={key} aria-pressed={key === value} onClick={() => onSelect(key)}>
        <img alt="" src={src} draggable={false} />
      </button>)}
    </div>
  </div>;
}

function Backdrop() {
  return <svg className="ce-hills" viewBox="0 0 420 350" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#fffbee" d="M0 115h96q17 0 0-8H77q-13-24-36-9Q14 77 0 98Zm420 29h-104q-12-3 0-7h23q3-14 23-10q18-24 45 4h13Z" />
    <path fill="#cddfcf" d="M0 122l55 35 32-9 111 88 44-11 58-65 31 11 89-77v222H0Z" />
    <path fill="#acccc0" d="M0 178l37-20 43 40 33-7 53 51 52 23 71-37 32-36 18 5 81-44v162H0Z" />
    <path fill="#80b1a4" d="M0 191q78 58 155 73l-155 5Zm420-5-62 35-24 1-58 37 144 3Z" />
    <path fill="#d9ebe1" d="M0 267h420v83H0Z" />
    <path fill="none" stroke="#fffaf0" strokeWidth="3" strokeLinecap="round" d="M48 279h61m-20 9h34m194-8h32m-16 10h64M12 298h88" />
    <path fill="#548c7f" d="M0 237l19 16 21-7 40 32 94 41H0Zm420-18-16 21-13-3-63 53-94 36h186Z" />
    <path fill="#3d766f" d="M0 268q75 51 204 47 143 2 216-52v87H0Z" />
    <path fill="none" stroke="#52796e" strokeWidth="2" strokeLinecap="round" d="M68 59q8-1 12 6 1-8 10-10m2 15q6-1 9 4 1-5 7-7" />
  </svg>;
}

function Preview({ asset, id, pose, revision, floorSeat }: {
  asset: CharacterSpriteAsset; id: string; pose: RigPosture; revision: number; floorSeat: boolean;
}) {
  const reduced = useReducedMotion();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (pose !== 'walking' || reduced) return;
    const start = performance.now();
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      setSeconds((now - start) / 1000);
      frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  }, [pose, reduced]);

  const facing = asset.facing ?? 'right';
  const height = asset.height ?? 150;
  const t = pose !== 'walking' ? 0 : reduced ? .25 : seconds;
  const frames = asset.walkFrames;
  const src = pose === 'sitting' ? asset.sittingSrc : pose === 'walking' && frames?.length
    ? frames[Math.floor(t * 6) % frames.length] : asset.src;
  return <div className="ce-actor" data-testid="character-preview" data-pose={pose} data-facing={facing} style={{ height }}>
    {pose === 'sitting' && asset.chairSrc && <img className="ce-chair" alt="" src={asset.chairSrc} />}
    {pose === 'sitting' && asset.paperDoll && !asset.chairSrc && !floorSeat && <span className="ce-stool" style={{ width: height * .27 }} />}
    {asset.paperDoll
      ? <CharacterRig doll={asset.paperDoll} posture={asset.posture} characterId={id} revision={revision}
          pose={evaluateCharacterPose(pose, t)} clip={pose === 'walking' ? 'walk' : pose === 'sitting' ? 'sit-down' : 'idle'}
          floorSeat={floorSeat} sitting={Number(pose === 'sitting')} reducedMotion={reduced} facing={facing} height={height} />
      : <img className="ce-sprite" alt="" src={src} style={{ bottom: ((asset.groundAnchor ?? .96) - 1) * height,
          transform: `translateX(-50%) scaleX(${facing === (asset.textureFacing ?? 'right') ? 1 : -1})` }} />}
  </div>;
}

export function CharacterEditor({ level, onChange }: { level: LevelDoc; onChange: (next: LevelDoc) => void }) {
  const { i18n } = useTranslation();
  const tr = (zh: string, en: string) => i18n.language === 'en' ? en : zh;
  const manifest = useModAssets(s => s.manifest);
  const revision = useModAssets(s => s.revision);
  const error = useModAssets(s => s.error);
  const [selection, select] = useState('');
  const [pose, setPose] = useState<RigPosture>('standing');
  const [floorSeat, setFloorSeat] = useState(true);
  const entity = level.characters.find(c => shortId(c['@id']) === selection) ?? level.characters[0];
  if (!entity) return <p>{tr('本关还没有角色。', 'This level has no characters.')}</p>;
  if (!manifest) return <p role="status">{error ? tr('角色素材加载失败。', 'Could not load character art.') : tr('正在加载角色…', 'Loading characters…')}</p>;
  const id = shortId(entity['@id']);
  const appearance = entity.appearance ?? {};
  const asset = resolveCharacterSprite(manifest, entity['@id'], undefined, appearance);
  const height = asset?.height ?? appearance.height ?? 150;
  const facing = asset?.facing ?? appearance.facing ?? 'right';
  const portraits = manifest.portraitsByCharacter ?? {};
  const portraitId = appearance.portraitId ?? id;
  const atlas = manifest.paperDoll;
  const ownDoll = atlas?.characters[id] ?? atlas?.characters[entity['@id']];
  const firstHead = atlas && Object.keys(atlas.heads)[0];
  const firstOutfit = atlas && Object.keys(atlas.outfits)[0];
  const sprites = Object.entries(manifest.spritesByCharacter ?? {}).filter(([key]) =>
    key === shortId(key) && !atlas?.characters[key]);
  const spriteId = appearance.spriteId ?? sprites.find(([, sprite]) => sprite.src === asset?.src)?.[0];
  const available = { standing: true, sitting: canCharacterSit(asset), walking: !!(asset?.paperDoll || asset?.walkFrames?.length) };
  const mode = available[pose] ? pose : 'standing';
  const edit = (patch: CharacterAppearance) => {
    const next = Object.fromEntries(Object.entries({ ...appearance, ...patch }).filter(([, v]) => v !== undefined));
    onChange({ ...level, characters: level.characters.map(c => c === entity ? { ...c, appearance: next } : c) });
  };

  return <section className="ce" data-testid="character-editor">
    <div className="ce-roster" role="group" aria-label={tr('角色', 'Characters')}>
      {level.characters.map(c => {
        const key = shortId(c['@id']);
        const portrait = portraits[c.appearance?.portraitId ?? key];
        return <button key={key} {...control(`select-${key}`)} aria-pressed={entity === c}
          onClick={() => { select(key); setPose('standing'); }}>
          {portrait && <img alt="" src={portrait} />}{translateLabel(c.label)}
        </button>;
      })}
    </div>
    <div className="ce-layout">
      <div className="ce-stage">
        <div className="ce-scene">
          <Backdrop />
          <div className="ce-podium" />
          <strong>{translateLabel(entity.label)}</strong>
          {asset ? <Preview asset={asset} id={id} pose={mode} revision={revision} floorSeat={floorSeat} />
            : <p>{tr('请选择角色贴图', 'Choose a sprite')}</p>}
        </div>
        <div className="ce-buttons">
          {(['standing', 'sitting', 'walking'] as const).map((key, i) =>
            <button key={key} {...control(`pose-${key}`)} disabled={!available[key]} aria-pressed={mode === key}
              onClick={() => setPose(key)}>{[tr('站立', 'Stand'), tr('坐下', 'Sit'), tr('行走', 'Walk')][i]}</button>)}
        </div>
        {mode === 'sitting' && asset?.paperDoll && <div className="ce-buttons">
          <button {...control('on-floor')} aria-pressed={floorSeat} onClick={() => setFloorSeat(true)}>{tr('席地', 'On a mat')}</button>
          <button {...control('on-chair')} aria-pressed={!floorSeat} onClick={() => setFloorSeat(false)}>{tr('坐椅', 'On a chair')}</button>
        </div>}
        <div className="ce-build">
          <label htmlFor="character-height">{tr('身高', 'Height')} <output>{height}</output>
            <input type="range" {...control('height')} min="20" max="220" value={height}
              onChange={e => edit({ height: e.target.valueAsNumber })} />
          </label>
          <div className="ce-buttons" role="group" aria-label={tr('朝向', 'Facing')}>
            {(['left', 'right'] as const).map(dir => <button key={dir} {...control(`facing-${dir}`)}
              aria-pressed={facing === dir} onClick={() => edit({ facing: dir })}>
              {dir === 'left' ? tr('← 向左', '← Left') : tr('向右 →', 'Right →')}</button>)}
          </div>
        </div>
      </div>
      <div className="ce-controls">
        {!ownDoll && firstHead && firstOutfit && <button className="ce-switch"
          {...control(asset?.paperDoll ? 'enable-sprite' : 'enable-humanoid')} onClick={() => {
            setPose('standing');
            edit(asset?.paperDoll ? { headId: undefined, outfitId: undefined }
              : { headId: appearance.headId ?? firstHead, outfitId: appearance.outfitId ?? firstOutfit });
          }}>
          {asset?.paperDoll ? tr('切换为贴图', 'Switch to sprite') : tr('启用人形', 'Enable humanoid')}
        </button>}
        {asset?.paperDoll && atlas ? <>
          <ArtChoices kind="head" title={tr('头部', 'Head')} choices={Object.entries(atlas.heads)}
            value={asset.paperDoll.headId} onSelect={headId => edit({ headId })} />
          <ArtChoices kind="outfit" title={tr('服装', 'Outfit')}
            choices={Object.entries(atlas.outfits).map(([key, parts]) => [key, parts.torso])}
            value={asset.paperDoll.outfitId} onSelect={outfitId => edit({ outfitId, hemLength: undefined })} />
          {asset.paperDoll.parts.hem && <div className="ce-sliders">
            <label htmlFor="character-hem">{tr('衣摆长度', 'Hem length')} <output>{asset.paperDoll.hemLength}</output>
              <input {...control('hem')} type="range" min={30} max={108} value={asset.paperDoll.hemLength}
                onChange={e => edit({ hemLength: e.target.valueAsNumber })} />
            </label>
          </div>}
        </> : <ArtChoices kind="sprite" title={tr('角色贴图', 'Sprite')}
          choices={sprites.map(([key, sprite]) => [key, sprite.src])}
          value={spriteId} onSelect={spriteId => { setPose('standing'); edit({ spriteId }); }} />}
        <label className="ce-portrait">
          {portraits[portraitId] && <img src={portraits[portraitId]} data-testid="character-portrait-image" alt="" />}
          {tr('对话头像', 'Portrait')}
          <select {...control('portrait')} value={portraitId} onChange={e => edit({ portraitId: e.target.value })}>
            {!portraits[portraitId] && <option value={portraitId}>{tr('未设置', 'None')}</option>}
            {Object.keys(portraits).filter(key => key === shortId(key)).sort().map(key =>
              <option key={key} value={key}>{key}</option>)}
          </select>
        </label>
        {asset?.paperDoll && <div className="ce-posture">
          <div className="ce-heading">
            <h3>{tr('体态', 'Posture')}</h3>
            <div className="ce-buttons">
              {presets.map(([key, zh, en, posture]) =>
                <button key={key} {...control(`preset-${key}`)} onClick={() => edit({ posture })}>
                  {tr(zh, en)}
                </button>)}
            </div>
          </div>
          <div className="ce-sliders">
            {adjustments.map(([key, zh, en, min, max, unit]) => {
              const value = appearance.posture?.[key] ?? 0;
              return <label key={key} htmlFor={`character-posture-${key}`}>{tr(zh, en)} <output>{value > 0 && '+'}{value}{unit}</output>
                <input {...control(`posture-${key}`)} type="range" min={min} max={max} value={value}
                  onChange={e => edit({ posture: { ...appearance.posture, [key]: e.target.valueAsNumber } })} />
              </label>;
            })}
          </div>
        </div>}
      </div>
    </div>
  </section>;
}
