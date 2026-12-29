import type { WorldState } from '../../types/backend';

export function waveUniform(world: WorldState, actorId: string): boolean {
  // Dismissal ends the uniform rule even when learned group identity persists.
  return world.level_id === 'the-wave'
    && world.dismissed_groups?.['the-wave'] === undefined
    && world.progress.command_targets['introduce-uniform']?.includes(actorId) === true
    && world.social_groups['the-wave']?.members.includes(actorId) === true;
}
