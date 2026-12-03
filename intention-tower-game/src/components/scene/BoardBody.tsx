import { useTranslation } from 'react-i18next';
import type { CharacterSpriteAsset } from '../../store/useModAssets';
import type { WorldState } from '../../types/backend';
import { CharacterRig } from './CharacterRig';
import { evaluateCharacterPose } from './characterRig';

type Phase = 'awake' | 'absent' | 'removed';

export function boardBodySnapshot(world: WorldState | null) {
  if (world?.level_id !== 'trigger-addiction') return null;
  const guard = world.characters['enemy-target'];
  const state = world.layered_world?.['enemy-target'];
  if (!guard || !state) return null;
  const base = state.stack[0];
  const erasedAt = state.board_piece_erased_at;
  const phase: Phase = !base ? 'awake' : erasedAt != null && erasedAt >= base.entered_at_tick ? 'removed' : 'absent';
  return { actorId: guard.id, phase, position: base?.position ?? guard.position, roomId: base?.room_id ?? world.character_rooms?.[guard.id] };
}

// This is the base-room piece, not a second selectable character. The live
// actor remains under world occupancy and owns all movement and action clips.
export function BoardBody({ actorId, asset, phase, revision, x, ground, scale }: {
  actorId: string; asset?: CharacterSpriteAsset; phase: Phase; revision: number;
  x: number; ground: number; scale: number;
}) {
  const { t } = useTranslation();
  const height = (asset?.height ?? 150) * scale;
  const width = height * 256 / 224;
  const doll = asset?.paperDoll;
  const pose = evaluateCharacterPose('standing', 0, true);
  pose.head = 21;
  pose.torso = 8;
  const label = t(`scene.boardBody.${phase}`);
  return <div data-testid={`scene-board-body-${actorId}`} data-phase={phase} role="img" aria-label={label}
    style={{ position: 'absolute', left: x, top: ground - height, transform: 'translateX(-50%)', width, height, pointerEvents: 'none' }}>
    <span aria-hidden="true" style={{ position: 'absolute', left: '24%', right: '24%', bottom: -4, height: Math.max(6, height * .065), boxSizing: 'border-box',
      border: `2px ${phase === 'removed' ? 'dashed' : 'solid'} ${phase === 'awake' ? '#715c37' : '#518078'}`, borderRadius: '50%', background: phase === 'removed' ? 'transparent' : '#f7f3d1a8' }} />
    {phase === 'absent' && doll?.headSrc && doll.parts && <span aria-hidden="true" style={{ position: 'absolute', inset: 0, filter: 'grayscale(.82) sepia(.18) brightness(1.22) drop-shadow(0 0 2px #407674)', opacity: .85 }}>
      <CharacterRig doll={doll} characterId={`board-body-${actorId}`} revision={revision} pose={pose} clip="idle" reducedMotion facing={asset?.facing ?? 'right'} height={height} />
    </span>}
    <span style={{ position: 'absolute', left: '50%', bottom: phase === 'removed' ? 8 : '100%', transform: 'translateX(-50%)',
      whiteSpace: 'nowrap', padding: '2px 7px', borderRadius: 12, border: '1px solid #90a99f', background: '#f8faeefa', color: '#334f46', fontSize: 12 }}>{label}</span>
  </div>;
}
