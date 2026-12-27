import Hearing from '@mui/icons-material/Hearing';
import HourglassTop from '@mui/icons-material/HourglassTop';
import WaterDrop from '@mui/icons-material/WaterDrop';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { labDog } from '../../store/pavlov';
import { gameStore, useGameState } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { projectPlatformY } from './sceneGeometry';

const props = '/mods/gpt-image-2-pack/sideview/props/';
export const labDogs = ['dog', 'control-dog'] as const;
export const labCage = { width: 96, height: 72 };
const instruments = [
  { id: 'fast-metronome', size: 34, tempo: 60 },
  { id: 'slow-metronome', size: 34, tempo: 40 },
  { id: 'meat', size: 19 },
].map(item => ({ ...item, src: `${props}lab-${item.id}.png` }));
export const labInstrument = (id: string) => instruments.find(item => item.id === id);

interface Props { world: WorldState; cameraX: number; scale: number; ground: number; active: boolean; heldId?: string }

export function LabProps({ world, cameraX, scale, ground, active, heldId }: Props) {
  const { t } = useTranslation();
  const target = useGameState(s => s.selectedTargetId);
  const table = world.scene?.platforms.find(p => p.id === 'lab_table');
  if (!table) return null;
  const top = projectPlatformY(table.y, ground, scale);
  const aiming = active && !!heldId;
  // At phone scale the two 44px metronome targets would overlap. Move only
  // their hit areas apart; keep the artwork on the authored world positions.
  const fast = world.items['fast-metronome'], slow = world.items['slow-metronome'];
  const spread = fast && slow && !fast.owner_id && !slow.owner_id ? Math.max(0, 44 - (slow.position.x - fast.position.x) * scale) / 2 : 0;
  // Center the plate between the cages when the 44px hit area would clip B.
  const [a, b] = labDogs.map(key => world.characters[key]);
  const plateX = a && b && scale < 1.25 ? (a.position.x + b.position.x) / 2 : undefined;
  return <>
    <img data-testid="scene-platform-lab_table" data-world-y={table.y} src={`${props}lab-table.png`} alt="" draggable={false}
      style={{ position: 'absolute', left: cameraX + table.x_min * scale, top, width: (table.x_max - table.x_min) * scale,
        height: ground - top, pointerEvents: 'none' }} />
    {labDogs.map(id => {
      const dog = world.characters[id];
      if (!dog) return null;
      const selected = id === target;
      const { salivating, heard } = labDog(world, id);
      const slow = Object.values(dog.mind_graph.nodes).some(n => n.active && n.schema_id === 'it:concept/hear-slow-metronome');
      const queued = world.pending_commands?.some(cmd => cmd.target_id === id || cmd.command_id === 'probe-both');
      const reaction = salivating ? 'lab.salivating' : heard ? 'lab.heard' : slow ? 'lab.heardSlow' : null;
      return <div key={id} style={{ position: 'absolute', left: cameraX + dog.position.x * scale, top,
        width: labCage.width * scale, height: labCage.height * scale, transform: 'translate(-50%, -100%)',
        zIndex: table.y + 1, pointerEvents: 'none' }}>
        <img data-testid={id === 'dog' ? 'lab-cage' : `lab-cage-${id}`} data-character={id} data-selected={selected}
          data-aiming={aiming} src={`${props}lab-cage.png`} alt="" draggable={false}
          style={{ width: '100%', height: '100%', borderRadius: '16% 16% 6% 6%',
            outline: aiming ? '2px dashed #ffed94' : undefined, outlineOffset: 2,
            boxShadow: selected || aiming ? `0 0 0 3px ${selected ? '#116958' : '#99511e'}, 0 0 0 5px ${aiming ? '#b05a20' : '#fff3bd'}, 0 4px 12px #65432152` : undefined }} />
        {(queued || reaction) && <span role="status" aria-label={[queued && t('command.queued'), reaction && t(reaction)].filter(Boolean).join(' · ')}
          style={{ position: 'absolute', top: -9, right: -5, display: 'flex', gap: 2, border: '1px solid #fff3bd',
            padding: 3, borderRadius: 12, background: '#193e4c', fontSize: Math.max(15, 12 * scale) }}>
          {queued && <HourglassTop fontSize="inherit" htmlColor="#ffd272" />}
          {salivating ? <WaterDrop fontSize="inherit" htmlColor="#82dfff" /> : reaction && <Hearing fontSize="inherit" htmlColor="#fff7ce" />}
        </span>}
      </div>;
    })}
    {instruments.map(({ id, size, src, tempo }) => {
      const item = world.items[id];
      if (!item || item.owner_id) return null;
      const x = id === 'meat' && plateX !== undefined ? plateX : item.position.x;
      const left = cameraX + x * scale, top = projectPlatformY(item.position.y, ground, scale);
      const height = Math.max(tempo ? 28 : 16, size * scale);
      if (!active) return <img key={id} src={src} alt="" draggable={false} style={{ position: 'absolute', left, top,
        height, transform: 'translate(-50%, -100%)', pointerEvents: 'none', zIndex: table.y + 2 }} />;
      const label = t('lab.pickUp', { item: translateLabel(item.label) });
      const offset = item === fast ? -spread : item === slow ? spread : 0;
      return <button key={id} data-testid={`lab-${id}`} aria-label={label} title={label}
        onClick={() => void gameStore.getState().takeItem(id)}
        style={{ position: 'absolute', pointerEvents: 'auto', cursor: 'grab', zIndex: table.y + 2,
          left: left + offset, top,
          transform: 'translate(-50%, -100%)', minWidth: 44, minHeight: 44, padding: 0, border: 0,
          display: 'grid', justifyItems: 'center', alignItems: 'end', background: 'none' }}>
        {tempo && <span aria-hidden style={{ fontSize: 11, lineHeight: '15px', fontWeight: 800, color: '#fff9de',
          padding: '0 5px', borderRadius: 7, background: item === fast ? '#963c29' : '#22597f',
          transform: `translateX(${-offset}px)` }}>{tempo}</span>}
        <img src={src} alt="" draggable={false} style={{ height,
          transform: `translateX(${-offset}px)`, filter: 'drop-shadow(0 0 2px #fff2ad) drop-shadow(0 2px 1px #48280485)' }} />
      </button>;
    })}
    {active && heldId === 'fast-metronome' && <button data-testid="lab-table-both"
      aria-label={t('lab.action.probe-both')} title={t('lab.action.probe-both')}
      onClick={() => void gameStore.getState().useHeldItemOn(null)}
      style={{ position: 'absolute', zIndex: table.y + 2, pointerEvents: 'auto', cursor: 'crosshair',
        left: cameraX + (table.x_min + 58) * scale, top, transform: 'translateX(-50%)',
        width: Math.max(48, 82 * scale), height: Math.max(44, 42 * scale), padding: 0, background: 'none', border: 0 }}>
      <span style={{ display: 'block', border: '2px solid #ffe79a', borderRadius: 9, padding: '3px 0',
        background: 'linear-gradient(#296b78,#184357)', color: '#fff7ce', fontWeight: 900, fontSize: Math.max(14, 15 * scale),
        boxShadow: '0 0 0 1px #714224, inset 0 0 0 1px #ffffff55, 0 3px 4px #512e1c80' }}>A + B</span>
    </button>}
  </>;
}
