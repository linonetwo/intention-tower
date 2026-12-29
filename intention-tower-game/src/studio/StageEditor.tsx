import { useId, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../i18n';
import { furnitureFloor, furnitureImage, furnitureSizes, type FurnitureKind } from '../components/scene/furniture';
import { roomAt, type EntityDoc, type LevelDoc, type SceneDoc } from './documents';
import { FurnitureSelect, furnitureNames } from './FurnitureSelect';
import './stage.css';

interface Props {
  level: LevelDoc;
  scene?: SceneDoc;
  onChange: (file: string, value: LevelDoc | SceneDoc) => void;
}

type Point = { x: number; y: number };
type Platform = SceneDoc['platforms'][number];
type Pin = Point & {
  kind: 'characters' | 'items';
  entity: EntityDoc;
  id: string;
  name: string;
  rise: number;
};

function pinsFor(level: LevelDoc) {
  const pins: Pin[] = [];
  for (const kind of ['characters', 'items'] as const) {
    for (const entity of level[kind] ?? []) {
      const id = entity['@id'].split('/').pop()!;
      const { x, y } = entity.position ?? { x: 0, y: 0 };
      // Stagger labels, never the actual coordinates, even for coincident objects.
      let rise = kind === 'items' && entity.furniture ? 170 : 44;
      while (pins.some(p => Math.abs(p.x - x) < 114 && Math.abs(p.y - p.rise - y + rise) < 41)) {
        rise += 42;
      }
      pins.push({ kind, entity, id, name: translateLabel(entity.label) || id, x, y, rise });
    }
  }
  return pins;
}

function ticks(min: number, max: number) {
  const step = Math.max(1, Math.ceil((max - min) / 10000)) * 100;
  const first = Math.ceil(min / step);
  return Array.from({ length: Math.floor(max / step) - first + 1 }, (_, i) => (first + i) * step);
}

function Coordinate({ label, id, value, change, disabled }: {
  label: string; id: string; value: number; change: (n: number) => boolean; disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string>();
  return <label className="stg-field">{label}
    <input data-testid={`stage-${id}`} type="number" step="any" disabled={disabled} value={draft ?? value}
      onChange={e => {
        const n = e.target.valueAsNumber;
        const ok = Number.isFinite(n) && (n === value || change(n));
        setDraft(ok ? undefined : e.target.value);
      }}
      aria-invalid={draft !== undefined}
      onBlur={() => setDraft(undefined)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
  </label>;
}

interface Drag {
  pointer: number;
  id: string;
  origin: Point;
  scale: number;
  dx: number;
  dy: number;
}

export function StageEditor({ level, scene, onChange }: Props) {
  const { i18n } = useTranslation();
  const words = (zh: string, en: string) => i18n.language === 'en' ? en : zh;
  const grid = useId();
  const canvas = useRef<SVGSVGElement>(null);
  const [selection, select] = useState('');
  const [drag, setDrag] = useState<Drag>();
  const [newKind, setNewKind] = useState<FurnitureKind>('chair');
  const [newRoom, setNewRoom] = useState('');
  const rooms = scene?.rooms ?? [];
  const destination = rooms.find(r => r.id === newRoom) ?? rooms[0];
  const pins = pinsFor(level);
  const markers = pins.map(pin => drag?.id === pin.id
    ? { ...pin, x: pin.x + drag.dx, y: pin.y + drag.dy } : pin);
  const ground = { id: 'ground', x_min: 0, x_max: Math.max(800, ...pins.map(p => p.x)), y: 300 };
  const platforms = scene?.platforms ?? [ground];
  const platform = platforms.find(p => selection === `platform-${p.id}`);
  const active = platform ? undefined : pins.find(p => p.id === selection) ?? pins[0];

  const left = Math.min(0, ...platforms.map(p => p.x_min), ...pins.map(p => p.x)) - 80;
  const width = Math.max(ground.x_max, ...platforms.map(p => p.x_max)) + 80 - left;
  const top = Math.min(135, ...platforms.map(p => p.y), ...pins.map(p => p.y - p.rise)) - 58;
  const height = Math.max(300, ...platforms.map(p => p.y), ...pins.map(p => p.y)) + 70 - top;

  function assignRoom(id: string, point?: Point) {
    if (!scene || !rooms.length) return;
    const room = point && roomAt(scene, point)?.id;
    if (scene.item_rooms?.[id] === room) return;
    const item_rooms = { ...scene.item_rooms };
    if (room) item_rooms[id] = room;
    else delete item_rooms[id];
    onChange('scene.json', { ...scene, item_rooms });
  }

  function addFurniture() {
    let n = 1;
    while (pins.some(p => p.id === `furniture-${n}`)) n++;
    const id = `furniture-${n}`;
    const floor = destination ?? platform ?? ground;
    const position = { x: (floor.x_min + floor.x_max) / 2, y: 300 };
    const entity: EntityDoc = {
      '@id': `it:entity/${id}`, '@type': 'it:Furniture', label: furnitureNames[newKind][0],
      furniture: newKind, position,
    };
    assignRoom(id, position);
    onChange('level.jsonld', { ...level, items: [...(level.items ?? []), entity] });
    select(id);
    scrollToX(position.x);
  }

  function setFurniture(pin: Pin, kind: FurnitureKind | '') {
    const entity = { ...pin.entity };
    if (kind) {
      entity.furniture = kind;
      if (entity['@type'] === 'it:Furniture') entity.label = furnitureNames[kind][0];
    } else delete entity.furniture;
    onChange('level.jsonld', { ...level, items: level.items!.map(i => i === pin.entity ? entity : i) });
  }

  function move(pin: Pin, point: Point) {
    if (point.x === pin.x && point.y === pin.y) return true;
    if (pin.kind === 'items') assignRoom(pin.id, point);
    const changed = level[pin.kind]!.map(entity => entity !== pin.entity ? entity :
      { ...entity, position: { ...entity.position, ...point } });
    onChange('level.jsonld', { ...level, [pin.kind]: changed });
    return true;
  }

  function adjust(p: Platform, change: Partial<Platform>) {
    const next = { ...p, ...change };
    if (!scene || next.x_min >= next.x_max) return false;
    onChange('scene.json', { ...scene, platforms: platforms.map(item => item === p ? next : item) });
    return true;
  }

  function startDrag(e: PointerEvent<SVGGElement>, pin: Pin) {
    if (e.button !== 0 || drag) return;
    const svg = canvas.current!;
    svg.setPointerCapture(e.pointerId);
    select(pin.id);
    setDrag({ pointer: e.pointerId, id: pin.id, origin: { x: e.clientX, y: e.clientY },
      scale: width / svg.getBoundingClientRect().width, dx: 0, dy: 0 });
  }

  function track(e: PointerEvent<SVGSVGElement>, finish = false) {
    if (!drag || drag.pointer !== e.pointerId || active?.id !== drag.id) return;
    const dx = Math.round((e.clientX - drag.origin.x) * drag.scale);
    const dy = Math.round((e.clientY - drag.origin.y) * drag.scale);
    if (!finish) setDrag({ ...drag, dx, dy });
    else {
      setDrag(undefined);
      if (dx || dy) move(active, { x: active.x + dx, y: active.y + dy });
    }
  }

  function choose(key: string) {
    select(key);
    const floor = platforms.find(p => `platform-${p.id}` === key);
    const x = floor ? (floor.x_min + floor.x_max) / 2 : pins.find(p => p.id === key)!.x;
    scrollToX(x);
  }

  function scrollToX(x: number) {
    const svg = canvas.current!;
    const viewport = svg.parentElement!;
    viewport.scrollLeft = (x - left) * svg.getBoundingClientRect().width / width - viewport.clientWidth / 2;
  }

  const actors = words('角色', 'Characters');
  const items = words('物品', 'Items');
  const floors = words('平台', 'Platforms');
  return <section className="stg-editor" data-testid="stage-editor">
    <div className="stg-toolbar">
      <span className="stg-characters">{actors} {level.characters.length}</span>
      <span className="stg-items">{items} {level.items?.length ?? 0}</span>
      <span className="stg-floors">{floors} {platforms.length}</span>
      <small>{words('拖动角色或物品，点选平台调整范围', 'Drag objects or select a platform to edit its bounds')}</small>
    </div>
    <div className="stg-viewport">
      <svg ref={canvas} viewBox={`${left} ${top} ${width} ${height}`} style={{ minWidth: width * 0.88 }}
        data-testid="stage-canvas" aria-label={words('关卡舞台', 'Level stage')}
        onPointerMove={e => track(e)} onPointerUp={e => track(e, true)}
        onLostPointerCapture={() => setDrag(undefined)}>
        <defs>
          <pattern id={grid} width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#cfdbe6" />
          </pattern>
        </defs>
        <rect x={left} y={top} width={width} height={height} fill={`url(#${grid})`} />
        <g className="stg-ruler">
          {ticks(left + 40, left + width - 20).map(x => <g key={x}>
            <line x1={x} x2={x} y1={top + 31} y2={top + height} />
            <text x={x} y={top + 21}>{x}</text>
          </g>)}
          {ticks(top + 45, top + height - 12).map(y => <g key={y}>
            <line x1={left + 41} x2={left + width} y1={y} y2={y} />
            <text x={left + 22} y={y + 4}>{y}</text>
          </g>)}
        </g>
        {platforms.map(p => <g key={p.id} transform={`translate(${p.x_min} ${p.y})`}
          data-testid={`stage-platform-${p.id}`} className="stg-floor" data-selected={p === platform}
          onClick={() => select(`platform-${p.id}`)}>
          <rect y="-7" width={p.x_max - p.x_min} height="25" fill="transparent" />
          <rect width={p.x_max - p.x_min} height="12" rx="3" fill="currentColor" opacity=".18" />
          <path d={`M0 0 H${p.x_max - p.x_min}`} stroke="currentColor" strokeWidth="3"
            strokeDasharray={scene ? undefined : '7 4'} />
          {[0, p.x_max - p.x_min].map(x => <rect key={x} x={x - 4} y="-4" width="8" height="8"
            rx="2" fill="white" stroke="currentColor" strokeWidth="2" />)}
          <text x={(p.x_max - p.x_min) / 2} y="31">
            {p.id} · Y {p.y}{scene ? '' : words(' · 默认', ' · Default')}
          </text>
        </g>)}
        {markers.map(pin => {
          const kind = pin.entity.furniture as FurnitureKind | undefined;
          if (pin.kind !== 'items' || !kind || !Object.keys(furnitureSizes).includes(kind)) return null;
          const size = furnitureSizes[kind];
          return <g key={pin.id} className="stg-pin" onPointerDown={e => startDrag(e, pin)}>
            <image href={furnitureImage(kind)} x={pin.x - size / 2} y={furnitureFloor(pin, platforms) - 224 + (kind === 'mat' ? 2.4 : 0)}
              width={size} height={224} preserveAspectRatio="xMidYMax" data-testid={`stage-preview-${pin.id}`} />
          </g>;
        })}
        {markers.map(pin => <g key={pin.id} transform={`translate(${pin.x} ${pin.y})`}
          className={`stg-pin stg-${pin.kind}`} onPointerDown={e => startDrag(e, pin)}>
          <line y2={-pin.rise} stroke="currentColor" strokeWidth="2" />
          <circle r="5" fill="currentColor" stroke="white" strokeWidth="2" />
        </g>)}
        {markers.map(pin =>
            <g key={pin.id} transform={`translate(${pin.x} ${pin.y - pin.rise})`}
              className={`stg-pin stg-${pin.kind}`} data-testid={`stage-entity-${pin.id}`}
              data-selected={active?.id === pin.id} data-moving={drag?.id === pin.id}
              onPointerDown={e => startDrag(e, pin)} onClick={() => select(pin.id)}>
              <title>{pin.name} · {pin.x}, {pin.y}</title>
              <rect x="-54" y="-17" width="108" height="34" rx="9" className="stg-badge" />
              <g transform="translate(-36 0)">
                <rect x="-11" y="-11" width="22" height="22" rx="6" fill="currentColor" />
                {pin.kind === 'characters' ? <g fill="white">
                  <circle cy="-3" r="3.5" /><path d="M-6 7a6 6 0 0 1 12 0Z" />
                </g> : <path d="M0-7 6-3.5V3.5L0 7 -6 3.5V-3.5ZM-6-3.5 0 0 6-3.5M0 0V7"
                  fill="none" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />}
              </g>
              <foreignObject x="-18" y="-17" width="67" height="34">
                <div className="stg-name">{pin.name}</div>
              </foreignObject>
            </g>)}
      </svg>
    </div>
    <div className="stg-inspector">
      <label className="stg-field">{words('选中对象', 'Selection')}
        <select data-testid="stage-selection" value={active?.id ?? selection} onChange={e => choose(e.target.value)}>
          {(['characters', 'items'] as const).map(kind =>
            <optgroup key={kind} label={kind === 'characters' ? actors : items}>
              {pins.filter(p => p.kind === kind).map(p =>
                <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
            </optgroup>)}
          <optgroup label={floors}>
            {platforms.map(p => <option key={p.id} value={`platform-${p.id}`}>{p.id}</option>)}
          </optgroup>
        </select>
      </label>
      {active && <>
        <Coordinate key={`${active.id}-x`} label="X" id="x" value={active.x + (drag?.dx ?? 0)}
          change={x => move(active, { x, y: active.y })} />
        <Coordinate key={`${active.id}-y`} label="Y" id="y" value={active.y + (drag?.dy ?? 0)}
          change={y => move(active, { x: active.x, y })} />
      </>}
      {active?.kind === 'items' && <>
        <FurnitureSelect value={active.entity.furniture} clearable={active.entity['@type'] !== 'it:Furniture'}
          change={kind => setFurniture(active, kind)} />
        {scene && rooms.length > 1 && <label className="stg-field">{words('所在房间', 'Room')}
          <select data-testid="stage-furniture-room" value={roomAt(scene, active)?.id ?? ''}
            onChange={e => {
              const room = rooms.find(r => r.id === e.target.value)!;
              const x = (room.x_min + room.x_max) / 2;
              move(active, { x, y: active.y });
              scrollToX(x);
            }}>
            <option disabled value="">{words('房间外', 'Outside')}</option>
            {rooms.map(r => <option key={r.id} value={r.id}>{r.id}</option>)}
          </select>
        </label>}
        {active.entity['@type'] === 'it:Furniture' &&
          <button type="button" data-testid="stage-delete-furniture" onClick={() => {
            assignRoom(active.id);
            onChange('level.jsonld', { ...level, items: level.items!.filter(i => i !== active.entity) });
            select('');
          }}>{words('删除独立家具', 'Delete furniture')}</button>}
      </>}
      {platform && <>
        <Coordinate label="X min" id="x-min" value={platform.x_min} disabled={!scene}
          change={x_min => adjust(platform, { x_min })} />
        <Coordinate label="X max" id="x-max" value={platform.x_max} disabled={!scene}
          change={x_max => adjust(platform, { x_max })} />
        <Coordinate label="Y" id="platform-y" value={platform.y} disabled={!scene}
          change={y => adjust(platform, { y })} />
      </>}
      {!scene && <button type="button" data-testid="stage-create-ground" onClick={() => {
        onChange('scene.json', { platforms: [ground] });
        select('platform-ground');
      }}>{words('新建地面', 'Create ground')}</button>}
    </div>
    <div className="stg-inspector">
      <FurnitureSelect adding value={newKind} change={kind => { if (kind) setNewKind(kind); }} />
      {rooms.length > 1 && <label className="stg-field">{words('新增到房间', 'Add to room')}
        <select data-testid="stage-new-furniture-room" value={destination.id} onChange={e => setNewRoom(e.target.value)}>
          {rooms.map(r => <option key={r.id} value={r.id}>{r.id}</option>)}
        </select>
      </label>}
      <button type="button" data-testid="stage-add-furniture" onClick={addFurniture}>
        {words('新增独立家具', 'Add furniture')}
      </button>
    </div>
  </section>;
}
