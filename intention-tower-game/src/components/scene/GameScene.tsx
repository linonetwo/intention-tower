/** Backend positions and platform heights are the only scene authority. */
import React, { useEffect, useRef, useState } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTranslation } from 'react-i18next';
import { gameStore, useGameState } from '../../store/useGameState';
import { useModAssets, useCharacterArt, canCharacterSit } from '../../store/useModAssets';
import { translateLabel } from '../../i18n';
import { canInteract, isAtLab, sceneFixtures, sceneTools } from '../../store/inventory';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { WorldCharacterSprite } from './WorldCharacterSprite';
import { evaluateCharacterPose, HUMANOID_RIG } from './characterRig';
import courtBench from '../../../public/mods/gpt-image-2-pack/sideview/props/court-rest-bench.json';
import { GuildProps } from './GuildProps';
import { InkShopProps } from './InkShopProps';
import { labCage, labDogs, labInstrument, LabProps } from './LabProps';
import { BoardBody, boardBodySnapshot } from './BoardBody';
import { RoomMemoryNotes } from './RoomMemoryNotes';
import { layeredHotspots, LayeredWorldActionRail, LayeredWorldHotspots, LayeredWorldStatus } from './LayeredWorldUI';
import { SceneItems } from './SceneItems';
import { roomMemoryPresentation } from './roomMemory';
import { activeSceneRoom, connectedSceneRooms, entityInRoom, characterArtScale, clampCameraX, connectorReachable, labFraming, pairedFocusX, projectPlatformY, sceneCameraGeometry } from './sceneGeometry';
import { MicroControlPad } from '../hud/MicroControlPad';
import { useSceneMovement } from './useSceneMovement';
import { locomotion, useWalkingCamera } from './sceneMotionPlayer';
import { useReducedMotion } from './CharacterRig';

import { presentationId } from '../../data/levels/allLevels';

interface GameSceneProps {
  width: number;
  height: number;
  itemsVisible?: boolean;
  onActorSelect?: () => void;
}

export const GameScene: React.FC<GameSceneProps> = ({ width, height, itemsVisible = false, onActorSelect }) => {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const sceneMotions = useGameState(s => s.sceneMotions);
  const levelId = useGameState(s => s.currentLevelId);
  const stage = presentationId(levelId);
  const actorId = useGameState(s => s.selectedActorId);
  const targetId = useGameState(s => s.selectedTargetId);
  const interaction = useGameState(s => s.interaction);
  const availableCommands = useGameState(s => s.availableCommands);
  const manifest = useModAssets(s => s.manifest);
  const revision = useModAssets(s => s.revision);
  const { spriteFor } = useCharacterArt(world?.level_id ?? '');
  const layout = useResponsiveLayout();
  const touch = useMediaQuery('(any-pointer: coarse)');
  const [targetSelection, setTargetSelection] = useState(false);
  const [watchLower, setWatchLower] = useState(false);
  const [tracked, setTracked] = useState<{id: string; x: number}>();
  const selectedSince = React.useMemo(() => performance.now(), [actorId, targetId, levelId]);
  const [dialoguePixels, setDialoguePixels] = useState<number | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockPixels, setDockPixels] = useState(0);
  const notesVisible = useGameState(s => s.sceneNotebookOpen);
  const setNotesVisible = (open: boolean) => gameStore.setState({ sceneNotebookOpen: open });
  const actor = actorId ? world?.characters[actorId] : undefined;
  const boardBody = boardBodySnapshot(world);
  const dreamer = stage === 'illusion-trap' ? world?.scene?.layered_world?.initially_immersed_actor_id : null;
  const observingLower = !!boardBody && boardBody.phase !== 'awake' && watchLower;
  const viewActorId = dreamer ?? (boardBody ? (observingLower ? boardBody.actorId : world?.default_actor_id ?? actorId) : actorId);
  const viewActor = viewActorId ? world?.characters[viewActorId] : undefined;
  const room = activeSceneRoom(world, viewActorId);
  const stripRooms = connectedSceneRooms(world?.scene, room);
  const hasRoomMemory = !!world?.scene?.room_memory;
  const layerState = viewActorId ? world?.layered_world?.[viewActorId] : undefined;
  // The board duel uses the context stack, not the VR investigation's meal/terminal HUD.
  const hasLayers = !boardBody && !dreamer && !!layerState && !!world?.scene?.layered_world;
  const awake = !!dreamer && room?.id === 'waking-room' && layerState?.context_id === room.id && layerState.stack.length === 0;
  const remoteDreamer = awake && actorId !== dreamer;
  const alarm = awake && world?.item_rooms?.['real-danger'] === room?.id ? world.items['real-danger'] : undefined;
  const canInspectAlarm = availableCommands.some(c => c.command_id === 'observe-real-danger');
  const awakeControl = useRef<HTMLButtonElement>(null);
  const presentationFor = (id: string | undefined) => {
    const r = world?.scene?.rooms?.find(candidate => candidate.id === id);
    return r ? roomMemoryPresentation(world, r) : undefined;
  };
  const fallbackRoom = world?.scene?.rooms?.[0]?.id;
  const inStrip = (occupancy: Record<string, string> | undefined, id: string) => !room || stripRooms.some(r => entityInRoom(r.id, occupancy, id, fallbackRoom));
  const boardBodyVisible = boardBody && stripRooms.some(r => r.id === boardBody.roomId);
  const characters = Object.values(world?.characters ?? {}).filter(c => inStrip(world?.character_rooms, c.id) && !presentationFor(world?.character_rooms?.[c.id] ?? fallbackRoom)?.hidden
    && !(boardBodyVisible && boardBody.phase !== 'awake' && c.id === boardBody.actorId && world?.character_rooms?.[c.id] === boardBody.roomId));
  const platforms = (world?.scene?.platforms ?? []).filter(p => !room || stripRooms.some(r => r.platform_ids.includes(p.id)));
  const platformPresentation = (id: string) => presentationFor(world?.scene?.rooms?.find(r => r.platform_ids.includes(id))?.id);
  const isLab = stage === 'pavlov';
  const labTable = isLab ? platforms.find(p => p.id === 'lab_table') : undefined;
  const labSubject = (id: string) => isLab && labDogs.some(dog => dog === id);
  const heldId = actorId ? world?.left_hand?.[actorId] : undefined;
  const held = heldId ? world?.items[heldId] : undefined;
  const actorAsset = spriteFor(actorId ?? '');
  const stageHeightLimit = React.useMemo(() => Math.max(150, ...Object.keys(world?.characters ?? {})
    .map(id => spriteFor(id)?.height ?? 150)), [manifest, levelId]);
  const conversationPartner = interaction?.kind === 'person' && actorAsset?.paperDoll && spriteFor(interaction.id)?.paperDoll
    ? characters.find(c => c.id === interaction.id) : undefined;
  const stageHeight = Math.max(1, height - (dialoguePixels ?? 60));
  const showPad = (touch || layout.isMobile || layout.isTablet) && !observingLower && !remoteDreamer;
  const padSize = !showPad ? 0 : isLab ? (height <= 540 ? 44 : 64) : height <= 500 ? 64 : 88;
  // Reserve the stick's footprint even when movement is temporarily disabled.
  const dockHeight = Math.max(dockPixels, padSize, 44);
  // Keep the nameplate above both the joystick and the centre controls.
  const controlsHeight = dockHeight + (!isLab && height > 540 ? 36 : 14);
  const actionRailHeight = hasLayers ? (width < 500 ? 100 : 52) : 0;
  const baseToolHeight = controlsHeight + actionRailHeight;
  // Cover every context at the largest possible floor area (collapsed dialogue,
  // closed notebook). Neither a context transfer nor opening a panel changes zoom.
  const layerScaleRooms = world?.scene?.rooms ?? [];
  const referenceGround = Math.max(1, height - baseToolHeight - 42);
  const layerWorldScale = Math.max(.75, ...layerScaleRooms.map(r => sceneCameraGeometry(width, referenceGround,
    r.x_max - r.x_min, manifest?.backgroundsMetadata?.[r.background_key ?? stage]).worldScale));
  const layerArtScale = characterArtScale(layerWorldScale, Math.min(400, height * .45), stageHeightLimit);
  // Reserve the actual fixed-size body plus the status HUD's full clearance.
  const minimumBodyArea = hasLayers ? Math.max(300, layerArtScale * stageHeightLimit + 180) : 300;
  // An open notebook reserves its own space below the floor rather than covering the cast.
  const availableNotesHeight = Math.max(0, Math.min(230, stageHeight - baseToolHeight - minimumBodyArea));
  const compactNotes = notesVisible && (hasRoomMemory || hasLayers) && availableNotesHeight < 120;
  const notesHeight = notesVisible && !compactNotes && (hasRoomMemory || hasLayers) ? availableNotesHeight : 0;
  // The page's 60px top bar sits above the scene in a separate HUD layer.
  const compactNotesTop = 68;
  const compactNotesHeight = Math.max(0, Math.min(230, stageHeight - controlsHeight - compactNotesTop - 8));
  const toolHeight = baseToolHeight + notesHeight;
  const ground = stageHeight - toolHeight;
  // Narrow screens show a slice of the world rather than compressing the cast
  // into an overview. The camera follows the selected actor while walking.
  const worldMin = room ? Math.min(...stripRooms.map(r => r.x_min)) : Math.min(0, ...platforms.map(p => p.x_min));
  const worldMax = room ? Math.max(...stripRooms.map(r => r.x_max)) : Math.max(800, ...platforms.map(p => p.x_max));
  const activeView = room ? roomMemoryPresentation(world, room) : undefined;
  const backgroundKey = activeView?.hidden ? undefined : activeView?.backgroundKey ?? stage;
  const background = backgroundKey ? manifest?.backgrounds?.[backgroundKey] : undefined;
  const { backgroundScale, backgroundTop, metadata, worldScale: legacyScale } = sceneCameraGeometry(width, ground, room ? room.x_max - room.x_min : worldMax - worldMin,
    backgroundKey ? manifest?.backgroundsMetadata?.[backgroundKey] : undefined);
  // One projection for the whole strip: changing occupancy cannot change zoom at the seam.
  const scaleRooms = stripRooms;
  const lab = labTable && labFraming(width, height, ground, labTable);
  const stripScale = hasLayers ? layerWorldScale : scaleRooms.length ? Math.max(...scaleRooms.map(r => sceneCameraGeometry(width, ground, r.x_max - r.x_min, manifest?.backgroundsMetadata?.[r.background_key ?? stage]).worldScale)) : legacyScale;
  // Portrait backgrounds need a tall crop, not a tighter gameplay camera.
  const narrow = width <= 740 && !isLab && !hasLayers;
  const worldScale = lab ? Math.min(stripScale, lab.scale) : narrow ? Math.min(stripScale, width / 480) : stripScale;
  // Notebook/dialogue visibility must not resize the same physical paperdoll.
  const scale = hasLayers ? layerArtScale : characterArtScale(worldScale, ground, stageHeightLimit);
  const courtInterview = !narrow && stage === 'face-saving' && actorId === 'king' && targetId === 'minister';
  let following = viewActorId;
  if (courtInterview) following = targetId;
  else if (!narrow && stage === 'ideology' && actorId === 'ideologue' && (targetId === 'believer' || targetId === 'skeptic')) following = targetId;
  else if (stage === 'consumerism-magic' && world && actorId === 'magic-merchant') {
    // Motions persist after playback. A new merchant move must reclaim the
    // phone camera from the last customer, including after a writing scene.
    const since = narrow ? Math.max(selectedSince, sceneMotions[actorId]?.startedAt ?? 0) : selectedSince;
    const latest = Object.entries(sceneMotions)
      .filter(([id, m]) => id.startsWith('citizen-') && m.startedAt >= since && ['walk', 'write', 'interact'].includes(m.clip))
      .sort(([a, ma], [b, mb]) => mb.startedAt - ma.startedAt ||
        Number(mb.clip === 'write' || mb.destinationTravel?.arrival === 'write') - Number(ma.clip === 'write' || ma.destinationTravel?.arrival === 'write') ||
        Number(b === targetId) - Number(a === targetId))[0];
    following = latest?.[0] ?? (narrow ? viewActorId : targetId);
  }
  const onRenderX = React.useCallback((x: number) => {
    if (following) setTracked(previous => previous?.id === following && previous.x === x ? previous : {id: following, x});
  }, [following]);
  let focusX = viewActor?.position.x ?? 400;
  if (following && world?.characters[following]) {
    const x = tracked?.id === following ? tracked.x : world.characters[following].position.x;
    const margin = Math.max(0, (width / 2 - 84) / worldScale);
    if (lab) {
      // Hold the bench steady until the researcher leaves its working area.
      const reach = Math.max(0, (lab.visibleWidth / 2 - 40) / worldScale);
      const center = Math.min(x + reach, Math.max(lab.center, x - reach / 2));
      focusX = center + (width - lab.visibleWidth) / (2 * worldScale);
    } else if (narrow) {
      const partner = !boardBody && following === actorId && actorId && targetId && world && canInteract(world, actorId, targetId)
        ? characters.find(c => c.id === targetId) : undefined;
      focusX = partner ? pairedFocusX(x, partner.position.x, width / worldScale) : x;
    } else {
      focusX = courtInterview ? Math.max(x - margin, Math.min(x + margin, (x + focusX) / 2)) : x;
    }
  }
  const reducedMotion = useReducedMotion();
  const followMotion = following ? sceneMotions[following] : undefined;
  const cameraX = useWalkingCamera(clampCameraX(width, focusX, worldScale, worldMin, worldMax),
    !reducedMotion && !!followMotion && locomotion(followMotion.clip), following);
  const projectY = (y: number) => projectPlatformY(y, ground, worldScale);
  const shadeMarker = world && stage === 'face-saving' && (!room || entityInRoom(room.id, world.item_rooms, 'shaded-walk', fallbackRoom)) ? world.items['shaded-walk'] : undefined;
  const shadeFloor = shadeMarker ? platforms.filter(p => shadeMarker.position.x >= p.x_min && shadeMarker.position.x <= p.x_max && p.y >= shadeMarker.position.y).sort((a,b) => a.y-b.y)[0] : undefined;
  // Support the opaque underside of the padded 22-unit thigh, not its texture edge.
  // The seated minister's painted thigh extends 11 rig units below the hip, past the coat hem.
  const benchScale = (HUMANOID_RIG.foot.y - evaluateCharacterPose('sitting',0,true).hip.y - 11)
    * (spriteFor('minister')?.height ?? 150) / HUMANOID_RIG.standingHeight * scale / (courtBench.groundY - courtBench.seatY);
  const posture = actorId ? world?.character_postures?.[actorId] ?? 'standing' : 'standing';
  const enabled = !observingLower && !remoteDreamer && !!actor && world?.progress.status === 'InProgress';
  const canUseLab = isLab && enabled && !!actorId && isAtLab(world, actorId);
  const interactive = !isLab && enabled && !compactNotes && !!actorId;
  const hotspots = hasLayers && world && actorId && room ? layeredHotspots(world, actorId, room.id) : [];
  const tools = interactive && world?.command_defs?.length ? sceneTools(world, actorId) : [];
  const fixtures = interactive && world?.command_defs?.length ? sceneFixtures(world, actorId) : [];
  const portals = (world?.scene?.portals ?? []).filter(p => p.from_room === room?.id || p.to_room === room?.id);
  const portalCenter = (x: number) => Math.max(22, Math.min((lab?.visibleWidth ?? width) - 22, x * worldScale + cameraX));
  const connectors = (world?.scene?.connectors ?? []).filter(c => platforms.some(p => p.id === c.from_platform) && platforms.some(p => p.id === c.to_platform));
  const nearbyConnector = connectors.find(c => {
    if (!actor) return false;
    return connectorReachable(actor.position, c, world?.scene?.platforms ?? []);
  });
  const confined = actorId && world?.scene?.confined_characters?.[actorId];
  const canWalk = enabled && !confined && !compactNotes;
  const movement = useSceneMovement(canWalk, actorId, levelId, layerState?.context_id);
  const dockPortal = isLab && width <= 740;
  useEffect(() => { setTargetSelection(false); }, [levelId, actorId]);
  useEffect(() => { if (!boardBody || boardBody.phase === 'awake') setWatchLower(false); }, [boardBody?.phase]);
  useEffect(() => { setNotesVisible(false); }, [levelId]);
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || typeof ResizeObserver === 'undefined') return;
    const measure = () => setDockPixels(dock.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const dialogue = document.querySelector<HTMLElement>('[data-testid="dialogue-hud"]');
    if (!dialogue) return;
    const measure = () => setDialoguePixels(dialogue.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure); observer.observe(dialogue);
    return () => observer.disconnect();
  }, [levelId, height]);
  useEffect(() => {
    const host = window as Window & { __itSceneDebug?: () => unknown; __itBgDebug?: () => unknown };
    host.__itSceneDebug = () => ({ cameraX, scale: worldScale, artScale: scale, ground, actorId, targetId, viewActorId, boardView: boardBody ? observingLower ? 'lower' : 'base' : null, platforms: world?.scene?.platforms, characters: characters.map(c => ({ id: c.id, position: c.position, sprite: spriteFor(c.id)?.src ?? null })) });
    host.__itBgDebug = () => ({ levelId, bgPath: background, viewport: { width, height: stageHeight }, floorY: ground, metadata });
    return () => { delete host.__itSceneDebug; delete host.__itBgDebug; };
  }, [world, manifest, cameraX, scale, worldScale, ground, actorId, targetId, viewActorId, observingLower, background, metadata, width, stageHeight, levelId]);
  return <div data-testid="scene-canvas" style={{ width, height, position: 'absolute', overflow: 'clip', background: '#fff1d9' }}>
    <div data-testid="scene-viewport" style={{ position: 'absolute', zIndex: 0, inset: '0 0 auto', height: stageHeight, overflow: 'clip', touchAction: 'pan-y', background: 'linear-gradient(#e7eee0,#fff0d1)' }}>
      {stripRooms.length ? stripRooms.map(r => {
        const view = roomMemoryPresentation(world, r);
        if (view.hidden) return <div key={r.id} data-testid={`scene-memory-fog-${r.id}`} data-memory-phase={view.phase} style={{ position: 'absolute', left: r.x_min * worldScale + cameraX, top: 0, width: (r.x_max - r.x_min) * worldScale, height: ground, pointerEvents: 'none', background: 'radial-gradient(ellipse at 45% 55%,#fff7e4 0%,#f3e6c9 65%,#dfcca5 100%)' }} />;
        const key = view.backgroundKey ?? stage;
        const src = manifest?.backgrounds?.[key];
        if (!src) return null;
        const meta = sceneCameraGeometry(width, ground, r.x_max - r.x_min, manifest?.backgroundsMetadata?.[key]).metadata;
        const roomWidth = (r.x_max - r.x_min) * worldScale;
        const artScale = meta ? Math.max(roomWidth / meta.width, lab || narrow ? ground / meta.floorY : 0) : 1;
        // Keep both axes at the painted floor's scale. Clip the excess equally
        // at each room boundary so adjacent backgrounds still meet at the door.
        const crop = narrow && meta ? Math.max(0, (meta.width * artScale - roomWidth) / 2) : 0;
        return <img key={r.id} data-testid={r.id === room?.id ? 'scene-background' : `scene-background-room-${r.id}`} data-room-id={r.id} data-memory-phase={view.phase} src={`${src}?rev=${revision}`} alt="" draggable={false}
          style={{ position: 'absolute', left: r.x_min * worldScale + cameraX, top: meta ? ground - meta.floorY * artScale : 0,
            width: roomWidth + 2 * crop, height: meta ? meta.height * artScale : stageHeight,
            marginLeft: -crop, clipPath: crop ? `inset(0 ${crop}px)` : undefined,
            filter: view.filter, opacity: view.opacity, objectFit: 'cover', objectPosition: 'center bottom', pointerEvents: 'none' }} />;
      }) : background && <img data-testid="scene-background" src={`${background}?rev=${revision}`} alt="" draggable={false} style={metadata ? { position: 'absolute', left: worldMin * worldScale + cameraX, top: backgroundTop, width: metadata.width * backgroundScale, height: metadata.height * backgroundScale, pointerEvents: 'none' } : { width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center bottom', pointerEvents: 'none' }} />}
      {room && !(isLab && height <= 540) && <div data-testid="scene-room-title" style={{ position: 'absolute', left: 8, top: 68, maxWidth: Math.max(0, width - 144), padding: '5px 12px', borderRadius: 12, background: '#fff7dcd9', color: '#755731', fontSize: 14, pointerEvents: 'none' }}>{activeView?.labelKey ? t(activeView.labelKey, { defaultValue: translateLabel(room.label) }) : translateLabel(room.label)}</div>}
      <div data-testid="scene-ground" data-ground-y={ground} style={{ position: 'absolute', top: ground, left: 0, right: 0, height: toolHeight,
        ...(!isLab && { background: '#e9cf8d44', borderTop: '2px solid #bda06b66' }), pointerEvents: 'none' }} />
      <div data-testid="scene-world" data-camera-x={cameraX} data-context-id={layerState?.context_id} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {world && <GuildProps world={world} visible={id=>inStrip(world.item_rooms,id)} worldScale={worldScale} artScale={scale} cameraX={cameraX} projectY={projectY}/>}
        {world && <InkShopProps world={world} visible={id=>inStrip(world.item_rooms,id)} worldScale={worldScale} artScale={scale} cameraX={cameraX} projectY={projectY}/>}
        {isLab && world && <LabProps world={world} active={canUseLab} heldId={heldId} scale={worldScale} cameraX={cameraX} ground={ground} />}
        {shadeMarker && shadeFloor && <img data-testid="scene-court-rest-bench" data-world-x={shadeMarker.position.x} data-world-y={shadeFloor.y}
          data-seat-y={projectY(shadeFloor.y) - (courtBench.groundY-courtBench.seatY)*benchScale} data-ground-y={projectY(shadeFloor.y)}
          src={courtBench.image} alt="" draggable={false} style={{position:'absolute',left:shadeMarker.position.x*worldScale+cameraX-courtBench.width*benchScale/2,
            top:projectY(shadeFloor.y)-courtBench.groundY*benchScale,width:courtBench.width*benchScale,height:courtBench.height*benchScale,pointerEvents:'none'}} />}
        {world && stage === 'crowd' && room && world.item_rooms?.billboard === room.id && world.items.billboard && world.progress.command_counts['place-billboard'] > 0 &&
          <img alt={translateLabel(world.items.billboard.label)} data-testid="bakery-poster" src="/mods/gpt-image-2-pack/sideview/props/honey-bun.png"
            style={{ position: 'absolute', left: world.items.billboard.position.x * worldScale + cameraX, top: projectY(world.items.billboard.position.y - 122),
              transform: 'translate(-50%,-100%)', width: 48, height: 48, objectFit: 'contain', padding: 3, background: '#fff1cd', border: '2px solid #98754c', pointerEvents: 'none' }} />}
        {platforms.filter(p => p.id !== 'lab_table').map(p => <div key={p.id} data-testid={`scene-platform-${p.id}`} data-world-y={p.y} style={{ position: 'absolute', left: p.x_min * worldScale + cameraX, top: projectY(p.y), width: (p.x_max - p.x_min) * worldScale, height: p.y === 300 ? 0 : 12 * worldScale, borderRadius: 2, opacity: platformPresentation(p.id)?.hidden ? 0 : platformPresentation(p.id)?.opacity, filter: platformPresentation(p.id)?.filter, background: 'repeating-linear-gradient(90deg,#bd8d58 0 32px,#987044 32px 34px)', boxShadow: p.y === 300 ? undefined : '0 4px 0 #704f34', pointerEvents: 'none' }} />)}
        {portals.map(portal => {
          const destination = world?.scene?.rooms?.find(r => r.id === (portal.from_room === room?.id ? portal.to_room : portal.from_room));
          const direction = destination && destination.x_min >= (room?.x_max ?? worldMax) ? 1 : -1;
          const destinationView = destination ? roomMemoryPresentation(world, destination) : undefined;
          const destinationLabel = destinationView?.hidden ? t('memory.unknownExit') : destinationView?.labelKey ? t(destinationView.labelKey, { defaultValue: translateLabel(destination?.label ?? '') }) : translateLabel(destination?.label ?? '');
          const portalX = portalCenter(portal.x);
          return <button key={portal.id} data-testid={`scene-portal-${portal.id}`} disabled={!canWalk} aria-label={t('scene.enterRoom', { room: destinationLabel })} onClick={() => movement.walkTo(portal.x + direction * 28)} style={{ ...controlStyle, position: 'absolute', zIndex: 700, pointerEvents: 'auto', background: '#fff7dccc',
            ...(dockPortal ? { right: 8, bottom: 5 + (dockHeight - 44) / 2 } : { left: portalX, top: ground - 56, transform: 'translateX(-50%)' }) }}>{direction > 0 ? '›' : '‹'}</button>;
        })}
        {connectors.map(c => {
          if (platformPresentation(c.from_platform)?.hidden || platformPresentation(c.to_platform)?.hidden) return null;
          const from = world?.scene?.platforms.find(p => p.id === c.from_platform);
          const to = world?.scene?.platforms.find(p => p.id === c.to_platform);
          if (!from || !to) return null;
          if (c.kind === 'ladder') {
            const left = Math.min(c.from_x, c.to_x) - 16;
            const top = Math.min(from.y, to.y);
            const ladderWidth = Math.abs(c.to_x - c.from_x) + 32;
            const ladderHeight = Math.max(1, Math.abs(to.y - from.y));
            const x1 = c.from_x - left;
            const x2 = c.to_x - left;
            const y1 = from.y - top;
            const y2 = to.y - top;
            const rungCount = Math.max(1, Math.floor(ladderHeight / 18));
            return <svg key={c.id} data-testid={`scene-connector-${c.id}`} data-connector-kind="ladder" aria-hidden="true" viewBox={`0 0 ${ladderWidth} ${ladderHeight}`} style={{ position: 'absolute', left: left * worldScale + cameraX, top: projectY(top), width: ladderWidth * worldScale, height: ladderHeight * worldScale, overflow: 'visible', pointerEvents: 'none' }}>
              {[-11, 11].map(offset => <g key={offset} data-ladder-rail="true"><line x1={x1 + offset} y1={y1} x2={x2 + offset} y2={y2} stroke="#a97643" strokeWidth={6} strokeLinecap="round" /><line x1={x1 + offset - 1} y1={y1} x2={x2 + offset - 1} y2={y2} stroke="#dfb77b" strokeWidth={3} strokeLinecap="round" /></g>)}
              {Array.from({ length: rungCount }, (_, i) => {
                const ratio = (i + .5) / rungCount;
                const x = x1 + (x2 - x1) * ratio;
                const y = y1 + (y2 - y1) * ratio;
                return <g key={i} data-ladder-rung="true"><line x1={x - 11} y1={y} x2={x + 11} y2={y} stroke="#946438" strokeWidth={5} strokeLinecap="round" /><line x1={x - 11} y1={y - 1} x2={x + 11} y2={y - 1} stroke="#edca8f" strokeWidth={2} strokeLinecap="round" /></g>;
              })}
            </svg>;
          }
          const steps = Math.max(1, Math.round(Math.abs(to.y - from.y) / 15));
          return <div key={c.id} data-testid={`scene-connector-${c.id}`} style={{ display: 'contents' }}>{Array.from({ length: steps }, (_, i) => {
            const ratio = i / steps;
            const next = (i + 1) / steps;
            const x = c.from_x + (c.to_x - c.from_x) * ratio;
            const y = from.y + (to.y - from.y) * next;
            return <div key={i} style={{ position: 'absolute', left: x * worldScale + cameraX, top: projectY(y), width: Math.max(14, Math.abs(c.to_x - c.from_x) / steps + 3) * worldScale, height: (Math.abs(to.y - from.y) / steps + 2) * worldScale, background: '#ad7b4c', borderTop: '3px solid #e2bd7a', borderRight: '2px solid #765232', pointerEvents: 'none' }} />;
          })}</div>;
        })}
        {alarm && <button data-testid="scene-illusion-alarm" data-tutorial="illusion-alarm" aria-label={t(remoteDreamer ? 'illusion.selectBeforeInspect' : 'illusion.inspectAlarm')}
          disabled={world?.progress.status !== 'InProgress' || (!remoteDreamer && !canInspectAlarm)}
          onClick={() => { if (remoteDreamer) awakeControl.current?.focus(); else if (canInspectAlarm) void gameStore.getState().executeCommand('observe-real-danger'); }}
          style={{ position: 'absolute', left: alarm.position.x * worldScale + cameraX, top: projectY(alarm.position.y), transform: 'translate(-50%, -100%)',
            width: Math.max(44, 50 * scale), height: Math.max(44, 66 * scale), padding: 0, border: 0, background: 'transparent', zIndex: 501, pointerEvents: 'auto', cursor: 'pointer' }}>
          <img src="/mods/gpt-image-2-pack/sideview/props/illusion-alarm.png" alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center bottom' }}/>
        </button>}
        {boardBodyVisible && <BoardBody actorId={boardBody.actorId} phase={boardBody.phase} asset={spriteFor(boardBody.actorId)} revision={revision}
          onInteract={interactive && actorId === 'player-agent' && boardBody.canInteract ? () => {
            movement.stop();
            setTargetSelection(false);
            gameStore.getState().openInteraction('person', boardBody.actorId);
          } : undefined}
          x={boardBody.position.x * worldScale + cameraX} ground={projectY(boardBody.position.y)} scale={scale} />}
        {characters.map(character => {
          const self = character.id === actorId;
          const talkingTo = self ? conversationPartner : character.id === conversationPartner?.id ? actor : undefined;
          const local = interactive && world && (self || canInteract(world, actorId, character.id));
          const useOn = !!held && ((canUseLab && labSubject(character.id)) || (local && !targetSelection));
          const person = local && !self && !held && !targetSelection;
          const name = translateLabel(character.label);
          return <div key={`${levelId}:${character.id}`} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', filter: presentationFor(world?.character_rooms?.[character.id] ?? fallbackRoom)?.filter, opacity: presentationFor(world?.character_rooms?.[character.id] ?? fallbackRoom)?.opacity }}><WorldCharacterSprite character={character} readOnly={observingLower} asset={spriteFor(character.id)} revision={revision} posture={world?.character_postures?.[character.id] ?? 'standing'}
          cage={labSubject(character.id) ? { ...labCage, mark: character.id === 'dog' ? 'A' : 'B' } : undefined}
          heldSrc={isLab && held && self ? labInstrument(held.id)?.src : undefined}
          heldItem={!isLab && self ? held : undefined}
          talkingToX={talkingTo?.position.x}
          interactLabel={person ? t('scene.interactWith', { name }) : undefined}
          aimLabel={useOn ? t(isLab ? 'lab.useOn' : 'scene.useOn', { dog: name, name, item: translateLabel(held.label) }) : undefined}
          nameAbove={isLab && character.id === 'pavlov'}
          x={character.position.x * worldScale + cameraX} ground={projectY(character.position.y)} scale={scale} worldScale={worldScale} motion={sceneMotions[character.id]} selected={character.id === actorId} targeted={character.id === targetId}
          onRenderX={following === character.id ? onRenderX : undefined}
          onSelect={e => {
            movement.stop();
            const state = gameStore.getState();
            const subject = isLab ? labSubject(character.id) : world?.scene?.confined_characters?.[character.id];
            const pickingTarget = !isLab && (e.shiftKey || targetSelection);
            setTargetSelection(false);
            if (e.type === 'contextmenu') {
              if (local) state.openInteraction(self ? 'actions' : 'person', character.id);
              else {
                if (subject) state.selectTarget(character.id);
                else state.inspectCharacter(character.id);
                onActorSelect?.();
              }
            } else if (pickingTarget) state.selectTarget(character.id);
            else if (useOn) {
              void state.useHeldItemOn(character.id);
              if (isLab) onActorSelect?.();
            } else if (person) state.openInteraction('person', character.id);
            else {
              if (subject) state.selectTarget(character.id);
              else if (held && interactive && !self) state.inspectCharacter(character.id);
              else state.selectActor(character.id);
              onActorSelect?.();
            }
          }} /></div>;
        })}
        {interactive && world && !activeView?.hidden && <SceneItems key={`${levelId}:${actorId}:${room?.id}:${itemsVisible}`}
          tools={tools} fixtures={fixtures} inspect={itemsVisible ? Object.values(world.items).filter(item =>
            !item.owner_id && entityInRoom(room?.id, world.item_rooms, item.id, fallbackRoom)) : []}
          cameraX={cameraX} scale={worldScale} width={width} ground={ground} stop={movement.stop}
          portals={portals.map(p => portalCenter(p.x))} hotspots={hotspots.map(h => h.item)} alarm={alarm}
          bodies={characters.map(c => {
            const asset = spriteFor(c.id);
            const height = (asset?.height ?? 150) * scale;
            const sitting = world.character_postures?.[c.id] === 'sitting';
            return { position: c.position, height, width: Math.max(44, height * (asset?.paperDoll ? sitting ? .64 : .42 : .9)) };
          })} />}
      </div>
      {hasLayers && world && actorId && room && <><LayeredWorldStatus world={world} actorId={actorId} notes={false} available={availableCommands} execute={id => { void gameStore.getState().executeCommand(id); }} /><LayeredWorldHotspots world={world} actorId={actorId} roomId={room.id} cameraX={cameraX} scale={worldScale} ground={ground} width={width} enabled={canWalk} walkTo={movement.walkTo} /></>}
      {notesHeight > 0 && world && <div style={{ position: 'absolute', left: 8, right: 8, bottom: baseToolHeight + 4, height: notesHeight - 8, zIndex: 800 }}>{hasLayers && actorId ? <LayeredWorldStatus world={world} actorId={actorId} notes height={notesHeight - 8} available={availableCommands} execute={id => { void gameStore.getState().executeCommand(id); }} /> : <RoomMemoryNotes world={world} height={notesHeight - 8} />}</div>}
      {compactNotes && world && <div data-testid="scene-notes-overlay" style={{ position: 'absolute', top: compactNotesTop, left: 8, right: 8, height: compactNotesHeight, zIndex: 800, display: 'flex', flexDirection: 'column', padding: 6, boxSizing: 'border-box', border: '1px solid #c7ab78', borderRadius: 14, background: '#fff5dff7', boxShadow: '0 4px 18px #75573155' }}>
        <button data-testid="scene-notes-close" aria-label={t('app.close')} onClick={() => setNotesVisible(false)} style={{ ...controlStyle, alignSelf: 'flex-end', flexShrink: 0 }}>{t('app.close')}</button>
        {hasLayers && actorId ? <LayeredWorldStatus world={world} actorId={actorId} notes height={Math.max(0, compactNotesHeight - 56)} available={availableCommands} execute={id => { void gameStore.getState().executeCommand(id); }} /> : <RoomMemoryNotes world={world} height={Math.max(0, compactNotesHeight - 56)} />}
      </div>}
      {hasLayers && world && actorId && room && <LayeredWorldActionRail world={world} actorId={actorId} roomId={room.id} available={availableCommands} bottom={controlsHeight} height={actionRailHeight} enabled={enabled} execute={id => { movement.stop(); void gameStore.getState().executeCommand(id); }} />}
    </div>
      {/* Focusing a distant character can scroll the clipped world viewport.
          Keep the control dock in screen space, below the reserved floor line. */}
      <div ref={dockRef} data-testid="scene-selected-info" data-tutorial="scene-movement" style={{ position: 'absolute',
        bottom: height - stageHeight + 5, left: 'max(8px, env(safe-area-inset-left))',
        ...(isLab ? { width: 'max-content' } : { right: 'max(8px, env(safe-area-inset-right))' }),
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center',
        paddingLeft: showPad ? padSize + 6 : 0, minHeight: padSize, gap: 5 }}>
        {showPad && canWalk && <MicroControlPad key={actorId} size={padSize} steer={movement.steer} />}
        {remoteDreamer && dreamer && <button ref={awakeControl} data-testid="scene-illusion-control" data-tutorial="illusion-control"
          style={controlStyle} onClick={() => { movement.stop(); gameStore.getState().selectActor(dreamer); }}>{t('illusion.controlDreamer')}</button>}
        {boardBody && boardBody.phase !== 'awake' && <button data-testid="scene-board-view" style={{ ...controlStyle, fontSize: 13 }} onClick={() => {
          movement.stop();
          setTargetSelection(false);
          setWatchLower(!observingLower);
        }}>{t(observingLower ? 'scene.boardBody.viewPlayer' : 'scene.boardBody.viewGuard')}</button>}
        {!observingLower && !remoteDreamer && <>
        {hasRoomMemory && <button data-testid="scene-memory-map" aria-label={t('memory.notes')} aria-expanded={notesVisible} onClick={() => setNotesVisible(!notesVisible)} style={{ ...controlStyle, fontSize: 13 }}>{t('memory.map')}</button>}
        {hasLayers && <button data-testid="scene-layer-map" aria-label={t('layer.notebook')} aria-expanded={notesVisible} onClick={() => setNotesVisible(!notesVisible)} style={{ ...controlStyle, fontSize: 13 }}>{t('layer.map')}</button>}
        {!showPad && <button data-testid="scene-move-left" aria-label={t('scene.moveLeft')} disabled={!canWalk} onClick={() => movement.step('left')} style={controlStyle}>◀</button>}
        {!isLab && <button data-testid="scene-select-target" aria-label={t('scene.selectTarget')} aria-pressed={targetSelection} onClick={() => setTargetSelection(!targetSelection)} style={controlStyle}>◎</button>}
        <button data-testid="scene-posture" aria-label={t(posture === 'sitting' ? 'scene.stand' : 'scene.sit')} disabled={!enabled || (posture !== 'sitting' && !canCharacterSit(actorAsset))} onClick={() => { movement.stop(); void gameStore.getState().setSelectedPosture(posture === 'sitting' ? 'standing' : 'sitting'); }} style={controlStyle}>{posture === 'sitting' ? '↟' : '▱'}</button>
        {nearbyConnector && canWalk && <button data-testid="scene-traverse" aria-label={t('scene.traverse')} onClick={() => movement.traverse(nearbyConnector.id)} style={controlStyle}>⇅</button>}
        {!showPad && <button data-testid="scene-move-right" aria-label={t('scene.moveRight')} disabled={!canWalk} onClick={() => movement.step('right')} style={controlStyle}>▶</button>}
        </>}
      </div>
  </div>;
};
const controlStyle: React.CSSProperties = { minHeight: 44, minWidth: 44, padding: '5px 10px', borderRadius: 16, border: '1px solid #b79861', background: '#fff7dce8', color: '#755731', cursor: 'pointer', fontSize: 16 };
