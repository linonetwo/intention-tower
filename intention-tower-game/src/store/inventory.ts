import type { WorldItem, WorldState } from '../types/backend';

export function isAtLab(world: WorldState, actorId: string): boolean {
  return world.character_rooms?.[actorId] === 'lab';
}

/** First use in the level defines a stable slot, independent of pickup order. */
export function inventorySlots(world: WorldState, actorId: string): (WorldItem | undefined)[] {
  const tools = new Set(world.command_defs.flatMap(cmd => cmd.item_id ? [cmd.item_id] : []));
  return Array.from(tools, id => world.items[id].owner_id === actorId ? world.items[id] : undefined);
}
