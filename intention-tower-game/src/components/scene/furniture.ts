import { platformAt, roomAt, type LevelDoc, type SceneDoc } from '../../studio/documents';
import type { WorldState } from '../../types/backend';

// World widths. A standing adult is 150; placing an item never resizes it.
export const furnitureSizes = {
  mat: 112, 'low-table': 88, chair: 46, desk: 98, cabinet: 110,
  worktable: 146, 'computer-desk': 124,
};
export type FurnitureKind = keyof typeof furnitureSizes;
export const furnitureImage = (kind: FurnitureKind) => `/mods/gpt-image-2-pack/sideview/props/furniture/${kind}.png`;

export function defaultGround(maxX: number) {
  return { id: 'ground', x_min: 0, x_max: Math.max(800, maxX), y: 300 };
}

export function furnitureFloor(point: { x: number; y: number }, scene: SceneDoc, standalone: boolean) {
  if (standalone) return platformAt(scene, point)?.y;
  // A gameplay marker may sit above the surface. Only its decoration drops.
  const room = roomAt(scene, point);
  if (scene.rooms?.length && !room) return undefined;
  const below = scene.platforms.filter(p => p.x_min <= point.x && point.x <= p.x_max && point.y <= p.y
    && (!room || room.platform_ids.includes(p.id)));
  return below.length ? Math.min(...below.map(p => p.y)) : undefined;
}

export function placedFurniture(level: LevelDoc | undefined, world: WorldState) {
  const scene = world.scene ?? { platforms: [defaultGround(Math.max(
    ...Object.values(world.characters).map(c => c.position.x),
    ...Object.values(world.items).map(i => i.position.x),
  ))] };
  return (level?.items ?? []).flatMap(doc => {
    const kind = doc.furniture as FurnitureKind | undefined;
    if (!kind) return [];
    const id = doc['@id'].slice('it:entity/'.length);
    const item = world.items[id];
    if (!item || item.owner_id) return [];
    const y = furnitureFloor(item.position, scene, doc['@type'] === 'it:Furniture');
    return y === undefined ? [] : [{ kind, id, x: item.position.x, y }];
  });
}
