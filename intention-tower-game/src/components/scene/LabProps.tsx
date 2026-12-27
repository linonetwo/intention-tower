import { translateLabel } from '../../i18n';
import { gameStore, useGameState } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { projectPlatformY } from './sceneGeometry';

const props = '/mods/gpt-image-2-pack/sideview/props/';
export const labDogs = ['dog', 'control-dog'] as const;
export const labCage = { width: 96, height: 72 };
const instruments = [
  ['fast-metronome', 'ring-bell', 34],
  ['slow-metronome', 'ring-slow-metronome', 34],
  ['meat', 'feed', 19],
] as const;

interface Props { world: WorldState; cameraX: number; scale: number; ground: number }

export function LabProps({ world, cameraX, scale, ground }: Props) {
  const commands = useGameState(s => s.availableCommands);
  const target = useGameState(s => s.selectedTargetId);
  const table = world.scene?.platforms.find(p => p.id === 'lab_table');
  if (!table) return null;
  const top = projectPlatformY(table.y, ground, scale);
  // At phone scale the two 44px metronome targets would overlap. Move only
  // their hit areas apart; keep the artwork on the authored world positions.
  const fast = world.items['fast-metronome'], slow = world.items['slow-metronome'];
  const spread = fast && slow ? Math.max(0, 44 - (slow.position.x - fast.position.x) * scale) / 2 : 0;
  return <>
    <img data-testid="scene-platform-lab_table" data-world-y={table.y} src={`${props}lab-table.png`} alt="" draggable={false}
      style={{ position: 'absolute', left: cameraX + table.x_min * scale, top, width: (table.x_max - table.x_min) * scale,
        height: ground - top, pointerEvents: 'none' }} />
    {labDogs.map(id => {
      const dog = world.characters[id];
      if (!dog) return null;
      const selected = id === target;
      return <img key={id} data-testid={id === 'dog' ? 'lab-cage' : `lab-cage-${id}`} data-character={id} data-selected={selected}
        src={`${props}lab-cage.png`} alt="" draggable={false}
        style={{ position: 'absolute', left: cameraX + dog.position.x * scale, top, width: labCage.width * scale, height: labCage.height * scale,
          transform: 'translate(-50%, -100%)', zIndex: table.y + 1, pointerEvents: 'none', borderRadius: '16% 16% 6% 6%',
          boxShadow: selected ? '0 0 0 3px #116958, 0 0 0 5px #fff3bd, 0 4px 12px #65432152' : undefined }} />;
    })}
    {instruments.map(([id, command, size]) => {
      const item = world.items[id];
      if (!item || item.owner_id) return null;
      const label = translateLabel(item.label);
      const offset = item === fast ? -spread : item === slow ? spread : 0;
      return <button key={id} data-testid={`lab-${id}`} aria-label={label} title={label}
        disabled={!commands.some(c => c.command_id === command) || world.progress.status !== 'InProgress'}
        onClick={() => void gameStore.getState().toggleCommand(command)}
        style={{ position: 'absolute', pointerEvents: 'auto', cursor: 'pointer', zIndex: table.y + 2,
          left: cameraX + item.position.x * scale + offset, top: projectPlatformY(item.position.y, ground, scale),
          transform: 'translate(-50%, -100%)', minWidth: 44, minHeight: 44, padding: 0, border: 0,
          display: 'grid', justifyItems: 'center', alignItems: 'end', background: 'none' }}>
        <img src={`${props}lab-${id}.png`} alt="" draggable={false} style={{ height: size * scale, transform: `translateX(${-offset}px)` }} />
      </button>;
    })}
  </>;
}
