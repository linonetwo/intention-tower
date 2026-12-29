import type { WorldItem, WorldState } from '../types/backend';
import stations from '../../assets/fixtures.json';
import { presentationId } from '../data/levels/allLevels';

// A station is part of the room, not an item the actor can carry away.
export const fixtureFor: Record<string, string> = stations;

export function canInteract(world: WorldState, actor: string, other: string) {
  return actor !== other && world.character_rooms?.[actor] === world.character_rooms?.[other];
}

export function sceneFixtures(world: WorldState, actor: string) {
  const ids = new Set(world.command_defs.map(cmd => fixtureFor[cmd.command_id]));
  return Object.values(world.items).filter(item => ids.has(item.id)
    && world.item_rooms?.[item.id] === world.character_rooms?.[actor]);
}

function tools(world: WorldState, actor: string) {
  return new Set(world.command_defs.flatMap(cmd => cmd.item_id && cmd.preconditions.every(condition =>
    typeof condition !== 'object' || !('ActorIs' in condition) || condition.ActorIs.character_ids.includes(actor)
  ) ? [cmd.item_id] : []));
}

export function sceneTools(world: WorldState, actor: string) {
  if (presentationId(world.level_id) === 'pavlov') return [];
  const ids = tools(world, actor);
  return Object.values(world.items).filter(item => ids.has(item.id) && item.quantity > 0 && !item.owner_id
    && world.item_rooms?.[item.id] === world.character_rooms?.[actor]);
}

export function isAtLab(world: WorldState, actorId: string): boolean {
  return world.character_rooms?.[actorId] === 'lab';
}

/** First use in the level defines a stable slot, independent of pickup order. */
export function inventorySlots(world: WorldState, actorId: string): (WorldItem | undefined)[] {
  return Array.from(tools(world, actorId), id => world.items[id].owner_id === actorId ? world.items[id] : undefined);
}
