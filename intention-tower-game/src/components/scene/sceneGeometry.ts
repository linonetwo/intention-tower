import type { SceneConnector, ScenePlatform, Position, WorldState, SceneDefinition, SceneRoom } from '../../types/backend';

/** Only authored, physically adjacent portal links belong to the same scrolling strip. */
export function connectedSceneRooms(scene: SceneDefinition | undefined, activeRoom: SceneRoom | undefined): SceneRoom[] {
  if (!activeRoom) return [];
  const rooms = scene?.rooms ?? [];
  const connected = new Set([activeRoom.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const portal of scene?.portals ?? []) {
      const from = rooms.find(r => r.id === portal.from_room);
      const to = rooms.find(r => r.id === portal.to_room);
      const a = scene?.platforms.find(p => p.id === portal.from_platform);
      const b = scene?.platforms.find(p => p.id === portal.to_platform);
      if (!from || !to || !a || !b || !from.platform_ids.includes(a.id) || !to.platform_ids.includes(b.id)
        || portal.x < a.x_min || portal.x > a.x_max || portal.x < b.x_min || portal.x > b.x_max
        || a.y !== b.y || !((from.x_max === to.x_min && portal.x === from.x_max) || (to.x_max === from.x_min && portal.x === to.x_max))) continue;
      if (connected.has(from.id) !== connected.has(to.id)) { connected.add(from.id); connected.add(to.id); changed = true; }
    }
  }
  return rooms.filter(r => connected.has(r.id)).sort((a, b) => a.x_min - b.x_min);
}

/** Old saves remain one implicit room; occupancy, not viewport position, owns room selection. */
export function activeSceneRoom(world: WorldState | null | undefined, actorId: string | null) {
  const rooms = world?.scene?.rooms ?? [];
  return rooms.find(room => room.id === (actorId ? world?.character_rooms?.[actorId] : undefined)) ?? rooms[0];
}
export function entityInRoom(roomId: string | undefined, occupancy: Record<string, string> | undefined, id: string, fallbackRoomId?: string) {
  return !roomId || (occupancy?.[id] ?? fallbackRoomId ?? 'main') === roomId;
}

export const projectPlatformY = (y: number, ground: number, scale: number) => ground + (y - 300) * scale;

export type SceneBounds = { left: number; right: number; top: number; bottom: number };

/** Nearest free 44px target, with a 4px gutter. Each coordinate of the
 * closest free point is either the anchor or an edge of an exclusion box. */
export function placeSceneItem(anchor: Position, width: number, ground: number, occupied: SceneBounds[], gap = 4): Position | undefined {
  const bottom = ground - 24;
  const top = 88; // below the page header
  if (anchor.x < 0 || anchor.x > width || bottom < top) return;
  const x = Math.max(24, Math.min(width - 24, anchor.x));
  const y = Math.max(top, Math.min(bottom, anchor.y - 22));
  const clearance = 22 + gap;
  const xs = [x, 24, width - 24], ys = [y, bottom, top];
  for (const box of occupied) {
    xs.push(box.left - clearance, box.right + clearance);
    ys.push(box.top - clearance, box.bottom + clearance);
  }
  let best: Position | undefined;
  let distance = Infinity;
  for (const cx of xs) {
    if (cx < 24 || cx > width - 24) continue;
    for (const cy of ys) {
      if (cy < top || cy > bottom) continue;
      const score = (cx - x) ** 2 + (cy - y) ** 2;
      if (score >= distance || occupied.some(box => cx > box.left - clearance && cx < box.right + clearance &&
        cy > box.top - clearance && cy < box.bottom + clearance)) continue;
      best = { x: cx, y: cy };
      distance = score;
    }
  }
  // On short, crowded screens sacrifice the gutter, never the touch area.
  return !best && gap ? placeSceneItem(anchor, width, ground, occupied, 0) : best;
}

type BackgroundMetadata = { width: number; height: number; floorY: number };
/** Cover the room above its floor without moving the authoritative floor anchor. */
export function sceneCameraGeometry(width: number, ground: number, worldWidth: number, metadata?: BackgroundMetadata) {
  const validMetadata = metadata && Number.isFinite(metadata.width) && metadata.width > 0
    && Number.isFinite(metadata.height) && metadata.height > 0
    && Number.isFinite(metadata.floorY) && metadata.floorY > 0 && metadata.floorY <= metadata.height
    ? metadata : undefined;
  const worldScale = Math.max(.75, width / worldWidth,
    validMetadata ? (ground - 60) / (validMetadata.floorY * worldWidth / validMetadata.width) : 0);
  const backgroundScale = validMetadata ? worldScale * worldWidth / validMetadata.width : 1;
  return { worldScale, backgroundScale, backgroundTop: validMetadata ? ground - validMetadata.floorY * backgroundScale : 0, metadata: validMetadata };
}
export function characterArtScale(worldScale: number, ground: number, maxAssetHeight: number) {
  return Math.max(0, Math.min(worldScale, (ground - 70) / maxAssetHeight));
}

/** Keep the actor in the middle two thirds of a phone view. Beyond that
 * range ease back to the actor, so a distant target can't pin the camera. */
export function pairedFocusX(actorX: number, targetX: number, span: number) {
  const dx = targetX - actorX;
  const distance = Math.abs(dx);
  return actorX + Math.sign(dx) * Math.min(distance / 2, Math.max(0, span - distance));
}

/** Reserve the compact graph's footprint even while closed. Frame the bench
 * and the researcher together; neither the inspected dog nor the room owns zoom. */
export function labFraming(width: number, height: number, ground: number, table: ScenePlatform) {
  const stacked = width <= 740;
  const side = stacked ? 0 : Math.min(512, Math.max(328, width * .34)) + 24;
  const overhead = stacked ? 66 + Math.min(380, Math.max(250, height * .56 - 148)) : 62;
  const visibleWidth = width - side;
  // The researcher starts 40 units before the bench. Leave space for arms and labels.
  const left = table.x_min - 100, right = table.x_max + 8;
  // Leave room for the researcher's name between the head and the open graph.
  const scale = Math.min(visibleWidth / (right - left), Math.max(.55, (ground - overhead - 30) / 150));
  return { visibleWidth, center: (left + right) / 2, scale };
}
export function clampCameraX(width: number, focusX: number, scale: number, minX: number, maxX: number) {
  const offset = Math.max(width - maxX * scale, Math.min(-minX * scale, width / 2 - focusX * scale));
  // A left boundary at world zero must not leak negative zero into UI state.
  return offset === 0 ? 0 : offset;
}
export function connectorReachable(position: Position, connector: SceneConnector, platforms: ScenePlatform[]) {
  const from = platforms.find(p => p.id === connector.from_platform);
  const to = platforms.find(p => p.id === connector.to_platform);
  return (from?.y === position.y && Math.abs(position.x - connector.from_x) <= 20)
    || (to?.y === position.y && Math.abs(position.x - connector.to_x) <= 20);
}
