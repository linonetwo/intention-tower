import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { gameStore } from '../../store/useGameState';
import type { Position, WorldItem } from '../../types/backend';
import { ItemGlyph } from '../hud/ItemGlyph';
import { placeSceneItem, projectPlatformY, type SceneBounds } from './sceneGeometry';

interface Props {
  tools: WorldItem[];
  fixtures: WorldItem[];
  inspect: WorldItem[];
  cameraX: number;
  scale: number;
  width: number;
  ground: number;
  bodies: { position: Position; width: number; height: number }[];
  portals: number[];
  hotspots: WorldItem[];
  alarm?: WorldItem;
  stop: () => void;
}

export function SceneItems({ tools, fixtures, inspect, cameraX, scale, width, ground, bodies, portals, hotspots, alarm, stop }: Props) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<string>();
  if (!tools.length && !fixtures.length && !inspect.length) return null;
  const project = (p: Position) => ({ x: p.x * scale + cameraX, y: projectPlatformY(p.y, ground, scale) });
  const occupied: SceneBounds[] = [];
  function reserve(x: number, bottom: number, w: number, h: number) {
    occupied.push({ left: x - w / 2, right: x + w / 2, top: bottom - h, bottom });
  }
  for (const body of bodies) {
    const { x, y } = project(body.position);
    reserve(x, y, body.width, body.height);
    if (y < ground) reserve(x, y + 28, 96, 28);
  }
  for (const x of portals) reserve(x, ground - 12, 44, 44);
  // These already have their own approach/inspect controls.
  const placed = new Set<string>();
  for (const item of hotspots) {
    placed.add(item.id);
    reserve(project(item.position).x, ground, 120, 70);
  }
  if (alarm) {
    placed.add(alarm.id);
    const { x, y } = project(alarm.position);
    reserve(x, y, Math.max(44, 50 * scale), Math.max(44, 66 * scale));
  }
  const groups = [['tool', tools], ['fixture', fixtures], ['item', inspect]] as const;
  return <>{groups.map(([kind, items]) => items.map(item => {
    if (placed.has(item.id)) return null;
    placed.add(item.id);
    const point = placeSceneItem(project(item.position), width, ground, occupied);
    if (!point) return null;
    const { x, y } = point;
    reserve(x, y + 22, 44, 44);
    const name = translateLabel(item.label);
    const label = kind === 'item' ? name : t(kind === 'tool' ? 'scene.pickUp' : 'scene.useFixture', { item: name });
    const tool = kind === 'tool';
    const expanded = kind === 'item' && detail === item.id;
    return <button key={item.id} data-testid={`scene-${kind}-${item.id}`} data-world-x={item.position.x} data-world-y={item.position.y}
      title={label} aria-label={label} aria-expanded={kind === 'item' ? expanded : undefined}
      onClick={() => {
        if (kind === 'item') return setDetail(expanded ? undefined : item.id);
        stop();
        const state = gameStore.getState();
        if (tool) void state.takeItem(item.id);
        else state.openInteraction('fixture', item.id);
      }}
      style={{ position: 'absolute', left: x - 22, top: y - 22, width: 44, height: 44, boxSizing: 'border-box',
        display: 'grid', placeItems: 'center', padding: 0, zIndex: expanded ? 500 : 100, pointerEvents: 'auto',
        cursor: tool ? 'grab' : 'pointer', touchAction: 'manipulation', borderRadius: tool ? '50%' : 11,
        background: tool ? 'linear-gradient(#fffde9,#ffdfa0)' : 'linear-gradient(#f4fff8,#c5e7db)',
        color: tool ? '#73471b' : '#185c53', border: `2px solid ${tool ? '#bc7328' : '#33776a'}`,
        boxShadow: '0 0 0 1px #fffbe0,inset 0 -3px 0 #62390017,0 3px 5px #53301045' }}>
      <ItemGlyph item={item} size={32} />
      {expanded && <span data-testid={`scene-item-detail-${item.id}`} style={{ position: 'absolute', bottom: 48,
        left: x < width / 2 ? 0 : 'auto', right: x >= width / 2 ? 0 : 'auto', width: 'max-content',
        maxWidth: 140, padding: 6, borderRadius: 8, background: '#fff7dc', fontSize: 12 }}>{name}</span>}
    </button>;
  }))}</>;
}
