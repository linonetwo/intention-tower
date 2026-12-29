import type { LevelDoc } from '../../studio/documents';
import type { WorldState } from '../../types/backend';

// World widths. A standing adult is 150; placing an item never resizes it.
export const furnitureSizes = {
  mat: 112, 'low-table': 88, chair: 46, desk: 98, cabinet: 110,
  worktable: 146, 'computer-desk': 124,
};
export type FurnitureKind = keyof typeof furnitureSizes;
export const furnitureImage = (kind: FurnitureKind) => `/mods/gpt-image-2-pack/sideview/props/furniture/${kind}.png`;

export function furnitureFloor({ x, y }: { x: number; y: number },
  platforms: { id: string; x_min: number; x_max: number; y: number }[], ids?: string[]) {
  const below = platforms.filter(p => p.x_min <= x && x <= p.x_max && y <= p.y && (!ids || ids.includes(p.id)));
  return below.length ? Math.min(...below.map(p => p.y)) : 300;
}

export function placedFurniture(level: LevelDoc | undefined, world: WorldState) {
  return (level?.items ?? []).flatMap(doc => {
    const kind = doc.furniture as FurnitureKind | undefined;
    if (!kind) return [];
    const id = doc['@id'].slice('it:entity/'.length);
    const item = world.items[id];
    if (!item || item.owner_id) return [];
    const room = world.scene?.rooms?.find(r => r.id === world.item_rooms?.[id]);
    return [{ kind, id, x: item.position.x, y: furnitureFloor(item.position, world.scene!.platforms, room?.platform_ids) }];
  });
}
