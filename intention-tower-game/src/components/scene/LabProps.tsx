import { translateLabel } from '../../i18n';
import { gameStore, useGameState } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { projectPlatformY } from './sceneGeometry';

const props = '/mods/gpt-image-2-pack/sideview/props/';
const instruments = [
  ['fast-metronome', 'ring-bell', 34],
  ['slow-metronome', 'ring-slow-metronome', 34],
  ['meat', 'feed', 19],
] as const;

interface Props { world: WorldState; cameraX: number; scale: number; ground: number }

export function LabProps({ world, cameraX, scale, ground }: Props) {
  const commands = useGameState(s => s.availableCommands);
  const table = world.scene?.platforms.find(p => p.id === 'lab_table');
  if (!table) return null;
  const top = projectPlatformY(table.y, ground, scale);
  const dog = world.characters.dog;
  return <>
    <img data-testid="scene-platform-lab_table" data-world-y={table.y} src={`${props}lab-table.png`} alt="" draggable={false}
      style={{ position: 'absolute', left: cameraX + table.x_min * scale, top, width: (table.x_max - table.x_min) * scale,
        height: ground - top, pointerEvents: 'none' }} />
    <img data-testid="lab-cage" src={`${props}lab-cage.png`} alt="" draggable={false}
      style={{ position: 'absolute', left: cameraX + dog.position.x * scale, top, width: 112 * scale, height: 72 * scale,
        transform: 'translate(-50%, -100%)', zIndex: table.y + 1, pointerEvents: 'none' }} />
    {instruments.map(([id, command, size]) => {
      const item = world.items[id];
      if (!item || item.owner_id) return null;
      const label = translateLabel(item.label);
      return <button key={id} data-testid={`lab-${id}`} aria-label={label} title={label}
        disabled={!commands.some(c => c.command_id === command) || world.progress.status !== 'InProgress'}
        onClick={() => void gameStore.getState().executeCommand(command)}
        style={{ position: 'absolute', pointerEvents: 'auto', cursor: 'pointer', zIndex: table.y,
          left: cameraX + item.position.x * scale, top: projectPlatformY(item.position.y, ground, scale),
          transform: 'translate(-50%, -100%)', minWidth: 44, minHeight: 44, padding: 0, border: 0,
          display: 'grid', justifyItems: 'center', alignItems: 'end', background: 'none' }}>
        <img src={`${props}lab-${id}.png`} alt="" draggable={false} style={{ height: size * scale }} />
      </button>;
    })}
  </>;
}
