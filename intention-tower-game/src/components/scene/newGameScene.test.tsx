import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameScene } from './GameScene';
import { gameStore } from '../../store/useGameState';
import { modAssetsStore } from '../../store/useModAssets';
import type { WorldState } from '../../types/backend';
import { activeSceneRoom, entityInRoom, projectPlatformY } from './sceneGeometry';

vi.mock('../../hooks/useResponsiveLayout', () => ({ useResponsiveLayout: () => ({ dialogueHeight: 25 }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n', () => ({ translateLabel: (label: string) => label, t: (key: string) => key }));

const person = (id: string, x: number) => ({ id, label: id, position: { x, y: 300 }, mind_graph: { character_id: id, nodes: {}, edges: {} } });
const makeWorld = () => ({ tick: 42, characters: { boy: person('boy', 950), dog: person('dog', 200) }, items: {}, character_rooms: { boy: 'pantry', dog: 'lab' }, item_rooms: {}, progress: { status: 'InProgress' }, scene: {
  rooms: [{ id: 'lab', label: 'Laboratory', x_min: 0, x_max: 800, platform_ids: ['lab-floor'] }, { id: 'pantry', label: 'Pantry', x_min: 800, x_max: 1600, platform_ids: ['pantry-floor'], background_key: 'pantry' }],
  platforms: [{ id: 'lab-floor', x_min: 0, x_max: 800, y: 300 }, { id: 'pantry-floor', x_min: 800, x_max: 1600, y: 300 }], connectors: [], portals: [{ id: 'door', from_room: 'lab', to_room: 'pantry', from_platform: 'lab-floor', to_platform: 'pantry-floor', x: 800 }],
} } as unknown as WorldState);
const parts = { torso: '/torso.png', upperArm: '/arm.png', forearm: '/forearm.png', thigh: '/thigh.png', shin: '/shin.png' };
beforeEach(() => {
  gameStore.setState({ worldState: makeWorld(), currentLevelId: 'pavlov', selectedActorId: 'boy', selectedTargetId: 'dog' });
  modAssetsStore.setState({ selectedOutfits: {}, manifest: { id: 'test', backgrounds: { pantry: '/pantry.png' }, backgroundsMetadata: { pantry: { width: 1536, height: 1024, floorY: 850 } }, paperDoll: { version: 1, heads: { boy: '/head.png' }, outfits: { student: parts, teal: { ...parts, torso: '/teal.png' } }, characters: { boy: { headId: 'boy', outfitId: 'student' } } } } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('continuous multi-room scene', () => {
  it('keeps the court rest bench on the shade marker floor, independent of the minister', () => {
    const world=makeWorld(); world.level_id='face-saving';
    world.characters={king:person('king',100),minister:person('minister',335)};
    world.character_rooms={king:'lab',minister:'lab'};
    world.items={'shaded-walk':{id:'shaded-walk',schema_type:'schema:Place',label:'shade',position:{x:335,y:267},abstract_type:null,owner_id:null,quantity:0,unit_price:0}};
    world.item_rooms={'shaded-walk':'lab'};
    gameStore.setState({worldState:world,currentLevelId:'face-saving',selectedActorId:'king',selectedTargetId:'minister'});
    render(<GameScene width={1000} height={800}/>);
    const bench=screen.getByTestId('scene-court-rest-bench');
    expect(bench.getAttribute('data-world-x')).toBe('335'); expect(bench.getAttribute('data-world-y')).toBe('300');
    expect(bench.style.pointerEvents).toBe('none');
    expect(Number(bench.getAttribute('data-seat-y'))).toBeLessThan(Number(bench.getAttribute('data-ground-y')));
    const moved=structuredClone(world); moved.characters.minister.position.x=555;
    act(()=>gameStore.setState({worldState:moved}));
    expect(screen.getByTestId('scene-court-rest-bench').getAttribute('data-world-x')).toBe('335');
    const elsewhere=structuredClone(moved); elsewhere.character_rooms={king:'pantry',minister:'pantry'};
    act(()=>gameStore.setState({worldState:elsewhere}));
    expect(screen.queryByTestId('scene-court-rest-bench')).toBeNull();
    act(()=>gameStore.setState({worldState:{...world,level_id:'pavlov'},currentLevelId:'pavlov'}));
    expect(screen.queryByTestId('scene-court-rest-bench')).toBeNull();
  });
  it('follows the dreamer across the real return, without observing or changing actor on arrival', async () => {
    const world = makeWorld(), dreamer = 'trapped-person', caller = 'illusionist';
    world.level_id = 'illusion-trap';
    world.characters = { [dreamer]: person(dreamer, 1100), [caller]: person(caller, 980) };
    world.scene!.rooms![0].id = 'waking-room'; world.scene!.rooms![1].id = 'dream-room';
    world.scene!.portals = [];
    world.scene!.layered_world = { initially_immersed_actor_id: dreamer } as NonNullable<NonNullable<WorldState['scene']>['layered_world']>;
    world.character_rooms = { [dreamer]: 'dream-room', [caller]: 'dream-room' };
    world.layered_world = { [dreamer]: { context_id: 'dream-room', stack: [{ room_id: 'waking-room' }] } } as unknown as WorldState['layered_world'];
    world.items['real-danger'] = { id: 'real-danger', label: 'alarm', position: { x: 355, y: 300 } } as WorldState['items'][string];
    world.item_rooms = { 'real-danger': 'waking-room' };
    gameStore.setState({ worldState: world, currentLevelId: world.level_id, selectedActorId: caller, selectedTargetId: dreamer, availableCommands: [] });
    const execute = vi.spyOn(gameStore.getState(), 'executeCommand').mockResolvedValue();
    try {
      render(<GameScene width={390} height={844} />);
      expect(screen.queryByTestId('scene-illusion-alarm')).toBeNull();
      expect(screen.queryByTestId('layer-action-rail')).toBeNull();
      const awake = structuredClone(world);
      awake.layered_world![dreamer].context_id = 'waking-room';
      awake.layered_world![dreamer].stack = [];
      awake.character_rooms![dreamer] = 'waking-room';
      awake.characters[dreamer].position.x = 300;
      act(() => gameStore.setState({ worldState: awake }));
      const alarm = screen.getByTestId('scene-illusion-alarm');
      expect(screen.queryByTestId(`scene-character-${caller}`)).toBeNull();
      fireEvent.click(alarm);
      expect(gameStore.getState().selectedActorId).toBe(caller);
      expect(document.activeElement).toBe(screen.getByTestId('scene-illusion-control'));
      await act(async () => { fireEvent.click(screen.getByTestId('scene-illusion-control')); });
      expect(gameStore.getState().selectedActorId).toBe(dreamer);
      expect(execute).not.toHaveBeenCalled();
      act(() => gameStore.setState({ availableCommands: [{ command_id: 'observe-real-danger' }] as WorldState['command_defs'] }));
      fireEvent.click(alarm);
      expect(execute).toHaveBeenCalledWith('observe-real-danger');
    } finally { execute.mockRestore(); }
  });
  it('keeps a detached board body at its authored feet, then leaves an empty place on removal', () => {
    const guard = 'enemy-target', player = 'player-agent';
    const world = makeWorld();
    world.level_id = 'trigger-addiction';
    world.default_actor_id = player;
    world.characters = { [player]: person(player, 280), [guard]: person(guard, 405) };
    world.character_rooms = { [player]: 'lab', [guard]: 'lab' };
    world.scene!.portals = [];
    world.layered_world = { [guard]: { context_id: 'base', stack: [] } } as unknown as WorldState['layered_world'];
    const manifest = modAssetsStore.getState().manifest!;
    modAssetsStore.setState({ manifest: { ...manifest, paperDoll: { ...manifest.paperDoll!, characters: { [guard]: { headId: 'boy', outfitId: 'teal' } } } } });
    gameStore.setState({ worldState: world, selectedActorId: player, selectedTargetId: guard, currentLevelId: world.level_id });
    render(<GameScene width={390} height={844} />);
    const marker = screen.getByTestId(`scene-board-body-${guard}`);
    const left = marker.style.left, top = marker.style.top;
    expect(marker.dataset.phase).toBe('awake');
    expect(screen.getByTestId(`scene-character-rig-${guard}`)).toBeTruthy();
    const below = structuredClone(world);
    below.layered_world![guard].stack = [{ context_id: 'base', room_id: 'lab', position: { ...world.characters[guard].position }, entered_at_tick: 5 }];
    below.characters[guard].position = { x: 985, y: 300 };
    below.character_rooms![guard] = 'pantry';
    act(() => gameStore.setState({ worldState: below }));
    expect(marker.dataset.phase).toBe('absent');
    expect([marker.style.left, marker.style.top]).toEqual([left, top]);
    expect(screen.getByTestId(`scene-character-rig-board-body-${guard}`).dataset.outfit).toBe('teal');
    expect(screen.queryByTestId(`scene-character-${guard}`)).toBeNull();
    expect(marker.querySelector('button')).toBeNull();
    fireEvent.click(screen.getByTestId('scene-board-view'));
    expect(screen.getByTestId(`scene-character-rig-${guard}`)).toBeTruthy();
    expect(screen.queryByTestId(`scene-board-body-${guard}`)).toBeNull();
    const guardImage = screen.getByTestId(`scene-character-${guard}`) as HTMLButtonElement;
    expect(guardImage.disabled).toBe(true);
    fireEvent.click(guardImage);
    expect(gameStore.getState()).toMatchObject({ selectedActorId: player, selectedTargetId: guard });
    expect(screen.getByTestId('scene-selected-info').querySelectorAll('button')).toHaveLength(1);
    expect(screen.queryByTestId('scene-wardrobe')).toBeNull();
    expect(screen.queryByTestId('scene-move-left')).toBeNull();
    fireEvent.click(screen.getByTestId('scene-board-view'));
    expect(gameStore.getState()).toMatchObject({ selectedActorId: player, selectedTargetId: guard });
    const erased = structuredClone(below);
    erased.layered_world![guard].board_piece_erased_at = 6;
    act(() => gameStore.setState({ worldState: erased }));
    expect(screen.getByTestId(`scene-board-body-${guard}`).dataset.phase).toBe('removed');
    expect(screen.queryByTestId(`scene-character-rig-board-body-${guard}`)).toBeNull();
    expect(screen.getByTestId(`scene-character-${player}`)).toBeTruthy();
  });
  it('covers all six mobile layer backgrounds without resizing the cast or clipping an open notebook', () => {
    const floors = [692, 697, 726, 766, 719, 848];
    const world = makeWorld();
    const rooms = floors.map((_, i) => ({ id: `layer-${i}`, label: `Layer ${i}`, x_min: 0, x_max: 800, platform_ids: [`floor-${i}`], background_key: `layer-${i}` }));
    world.scene = { platforms: rooms.map((_, i) => ({ id: `floor-${i}`, x_min: 0, x_max: 800, y: 300 })), connectors: [], rooms,
      layered_world: { contexts: rooms.map(r => ({ id: r.id })) } } as unknown as WorldState['scene'];
    world.layered_world = { boy: { context_id: rooms[0].id, stack: [], observations: {}, rewards: {} } } as unknown as WorldState['layered_world'];
    world.characters.boy.position.x = 400;
    world.character_rooms = { boy: rooms[0].id };
    gameStore.setState({ worldState: world, sceneNotebookOpen: false, availableCommands: [] });
    modAssetsStore.setState({ manifest: { ...modAssetsStore.getState().manifest!,
      backgrounds: Object.fromEntries(rooms.map(r => [r.id, '/layer.png'])),
      backgroundsMetadata: Object.fromEntries(rooms.map((r, i) => [r.id, { width: 1536, height: 1024, floorY: floors[i] }])) } });
    const dialogue = document.createElement('div');
    dialogue.dataset.testid = 'dialogue-hud';
    dialogue.getBoundingClientRect = () => ({ height: 42 }) as DOMRect;
    document.body.appendChild(dialogue);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    try {
      const { rerender } = render(<GameScene width={390} height={844} />);
      const bodyHeight = screen.getByTestId('scene-character-boy').style.height;
      const debug = () => (window as Window & { __itSceneDebug?: () => { scale: number; artScale: number; ground: number } }).__itSceneDebug!();
      const fixed = debug();
      rooms.forEach((r, i) => {
        act(() => gameStore.setState({ worldState: { ...world, character_rooms: { boy: r.id }, layered_world: { boy: { ...world.layered_world!.boy, context_id: r.id } } }, sceneNotebookOpen: false }));
        const background = screen.getByTestId('scene-background');
        expect(parseFloat(background.style.top)).toBeLessThanOrEqual(60.000001);
        const floor = Number(screen.getByTestId('scene-ground').getAttribute('data-ground-y'));
        expect(parseFloat(background.style.top) + floors[i] * parseFloat(background.style.width) / 1536).toBeCloseTo(floor);
        expect(screen.getByTestId(`scene-platform-floor-${i}`).style.top).toBe(`${floor}px`);
        fireEvent.click(screen.getByTestId('scene-layer-map'));
        expect(screen.getByTestId('layer-notebook')).toBeTruthy();
        expect(screen.getByTestId('scene-character-boy').style.height).toBe(bodyHeight);
        expect(debug().scale).toBe(fixed.scale);
        expect(debug().artScale).toBe(fixed.artScale);
        expect(debug().ground - parseFloat(bodyHeight)).toBeGreaterThanOrEqual(180);
        expect(debug().ground + 207).toBeLessThanOrEqual(802);
      });
      act(() => gameStore.setState({ sceneNotebookOpen: false }));
      rerender(<GameScene width={320} height={500} />);
      const shortGround = debug().ground;
      fireEvent.click(screen.getByTestId('scene-layer-map'));
      expect(screen.getByTestId('scene-layer-map').getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByTestId('scene-notes-overlay').contains(screen.getByTestId('layer-notebook'))).toBe(true);
      expect(screen.getByTestId('scene-notes-overlay').style.top).toBe('68px');
      expect(screen.getByTestId('layer-notebook').style.overflowY).toBe('auto');
      expect(screen.getByTestId('scene-notes-close').style.minHeight).toBe('44px');
      expect(debug().ground).toBe(shortGround);
      fireEvent.click(screen.getByTestId('scene-notes-close'));
      expect(screen.queryByTestId('layer-notebook')).toBeNull();
      const memoryWorld = makeWorld();
      memoryWorld.scene!.room_memory = { rooms: [], observer_ids: [] } as unknown as NonNullable<WorldState['scene']>['room_memory'];
      act(() => gameStore.setState({ worldState: memoryWorld }));
      fireEvent.click(screen.getByTestId('scene-memory-map'));
      expect(screen.getByTestId('scene-notes-overlay').contains(screen.getByTestId('room-memory-notes'))).toBe(true);
      fireEvent.click(screen.getByTestId('scene-memory-map'));
      expect(screen.queryByTestId('room-memory-notes')).toBeNull();
    } finally { dialogue.remove(); vi.unstubAllGlobals(); }
  });
  it('draws mobile ladders with two rails and separated open rungs, while stairs keep solid steps', () => {
    const world = makeWorld();
    world.scene!.platforms.push({ id: 'loft', x_min: 1200, x_max: 1600, y: 180 });
    world.scene!.rooms![1].platform_ids.push('loft');
    world.scene!.connectors.push({ id: 'ladder', kind: 'ladder', from_platform: 'pantry-floor', to_platform: 'loft', from_x: 1250, to_x: 1250 }, { id: 'stairs', kind: 'stairs', from_platform: 'pantry-floor', to_platform: 'loft', from_x: 1100, to_x: 1200 });
    gameStore.setState({ worldState: world });
    render(<GameScene width={320} height={640} />);
    const ladder = screen.getByTestId('scene-connector-ladder');
    expect(ladder.tagName.toLowerCase()).toBe('svg');
    expect(ladder.querySelectorAll('[data-ladder-rail]')).toHaveLength(2);
    const rungs = ladder.querySelectorAll('[data-ladder-rung]');
    expect(rungs.length).toBeGreaterThan(4);
    const heights = Array.from(rungs, rung => Number(rung.querySelector('line')!.getAttribute('y1'))).sort((a, b) => a - b);
    expect(heights[1] - heights[0]).toBeGreaterThan(5);
    expect(ladder.querySelector('rect')).toBeNull();
    expect(screen.getByTestId('scene-connector-stairs').querySelectorAll('div')).toHaveLength(8);
    expect(gameStore.getState().worldState).toBe(world);
  });
  it('filters by occupancy and anchors the right-hand room background to its nonzero world origin', () => {
    render(<GameScene width={390} height={800} />);
    expect(screen.getByTestId('scene-room-title').textContent).toBe('Pantry');
    expect(screen.queryByTestId('scene-character-dog')).not.toBeNull();
    expect(screen.queryByTestId('scene-platform-lab-floor')).not.toBeNull();
    const world = screen.getByTestId('scene-world');
    const camera = Number(world.getAttribute('data-camera-x'));
    const floor = screen.getByTestId('scene-platform-pantry-floor');
    expect(screen.getByTestId('scene-background').style.left).toBe(floor.style.left);
    expect(camera).toBeLessThan(0);
    expect(floor.style.top).toBe(`${screen.getByTestId('scene-ground').getAttribute('data-ground-y')}px`);
    expect(screen.getByTestId('scene-portal-door').style.minWidth).toBe('44px');
    expect(Number(screen.getByTestId('scene-portal-door').style.zIndex)).toBeGreaterThan(300);
  });
  it('changes only cosmetic state and preserves the current scene/world', () => {
    const world = gameStore.getState().worldState;
    const load = vi.spyOn(gameStore.getState(), 'loadLevel');
    render(<GameScene width={390} height={800} />);
    fireEvent.click(screen.getByTestId('scene-wardrobe'));
    fireEvent.click(screen.getByTestId('scene-outfit-teal'));
    expect(modAssetsStore.getState().selectedOutfits.boy).toBe('teal');
    expect(gameStore.getState().worldState).toBe(world);
    expect(load).not.toHaveBeenCalled();
    expect(screen.getByTestId('scene-character-rig-boy').getAttribute('data-outfit')).toBe('teal');
  });
  it('anchors wardrobe to bottom controls with an upward scrolling mobile popover', () => {
    render(<GameScene width={320} height={640} />);
    const trigger = screen.getByTestId('scene-wardrobe');
    const dock = screen.getByTestId('scene-selected-info');
    expect(dock.contains(trigger)).toBe(true);
    expect(dock.parentElement).toBe(screen.getByTestId('scene-canvas'));
    expect(screen.getByTestId('scene-viewport').contains(dock)).toBe(false);
    for (const button of dock.querySelectorAll('button')) {
      expect(button.style.minWidth).toBe('44px');
      expect(button.style.minHeight).toBe('44px');
    }
    expect(trigger.style.minHeight).toBe('44px');
    fireEvent.click(trigger);
    const outfits = screen.getByTestId('scene-outfits');
    expect(outfits.style.bottom).toBe('calc(100% + 8px)');
    expect(outfits.style.overflowY).toBe('auto');
    expect(screen.getByTestId('scene-outfit-teal').style.minHeight).toBe('44px');
    expect(screen.getByTestId('scene-room-title').style.top).toBe('');
    act(() => gameStore.setState({ worldState: { ...makeWorld(), character_rooms: { boy: 'lab', dog: 'lab' } } }));
    expect(screen.queryByTestId('scene-outfits')).toBeNull();
  });
  it('follows authoritative occupancy without resetting tick or selecting another level', () => {
    render(<GameScene width={390} height={800} />);
    act(() => gameStore.setState({ worldState: { ...makeWorld(), character_rooms: { boy: 'lab', dog: 'lab' } } }));
    expect(screen.getByTestId('scene-room-title').textContent).toBe('Laboratory');
    expect(screen.getByTestId('scene-character-dog')).toBeTruthy();
    expect(gameStore.getState().worldState?.tick).toBe(42);
    expect(gameStore.getState().currentLevelId).toBe('pavlov');
  });
  it('continues the same target walk through an adjacent room seam', async () => {
    vi.useFakeTimers();
    const move = vi.spyOn(gameStore.getState(), 'moveSelectedActor').mockImplementation(async dx => {
      const world = gameStore.getState().worldState!;
      const boy = world.characters.boy;
      const x = boy.position.x + dx;
      gameStore.setState({ worldState: { ...world, characters: { ...world.characters, boy: { ...boy, position: { x, y: 300 } } }, character_rooms: { ...world.character_rooms, boy: x < 800 ? 'lab' : 'pantry' } } });
    });
    const load = vi.spyOn(gameStore.getState(), 'loadLevel');
    render(<GameScene width={390} height={800} />);
    await act(async () => { fireEvent.click(screen.getByTestId('scene-portal-door')); });
    for (let step = 0; step < 14; step++) await act(async () => { await vi.advanceTimersByTimeAsync(70); });
    expect(move).toHaveBeenCalled();
    expect(gameStore.getState().worldState?.characters.boy.position.x).toBe(772);
    expect(screen.getByTestId('scene-room-title').textContent).toBe('Laboratory');
    expect(load).not.toHaveBeenCalled();
  });
  it('waits for in-flight movement before reversing and serializes arrow buttons too', async () => {
    vi.useFakeTimers();
    const pending: (() => void)[] = [];
    const move = vi.spyOn(gameStore.getState(), 'moveSelectedActor').mockImplementation(dx => new Promise<void>(resolve => {
      pending.push(() => {
        const world = gameStore.getState().worldState!, boy = world.characters.boy;
        gameStore.setState({ worldState: { ...world, characters: { ...world.characters, boy: { ...boy, position: { x: boy.position.x + dx, y: 300 } } } } });
        resolve();
      });
    }));
    render(<GameScene width={390} height={800} />);
    const viewport = screen.getByTestId('scene-viewport');
    await act(async () => { fireEvent.click(viewport, { clientX: 0 }); });
    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0][0]).toBe(-18);
    await act(async () => { fireEvent.click(viewport, { clientX: 390 }); });
    expect(move).toHaveBeenCalledTimes(1);
    await act(async () => { pending.shift()!(); });
    expect(move).toHaveBeenCalledTimes(2);
    expect(move.mock.calls[1][0]).toBe(18);
    await act(async () => { pending.shift()!(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(65); });
    expect(move).toHaveBeenCalledTimes(3);
    expect(move.mock.calls[2][0]).toBe(18);
    await act(async () => { fireEvent.click(screen.getByTestId('scene-move-left')); });
    expect(move).toHaveBeenCalledTimes(3);
    await act(async () => { pending.shift()!(); });
    expect(move).toHaveBeenCalledTimes(4);
    expect(move.mock.calls[3][0]).toBe(-28);
    await act(async () => { pending.shift()!(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(70); });
    expect(move).toHaveBeenCalledTimes(4);
    move.mockRestore();
  });
  it('retains implicit legacy rooms and authoritative floor projection', () => {
    expect(activeSceneRoom({ scene: { platforms: [], connectors: [] } } as unknown as WorldState, 'boy')).toBeUndefined();
    expect(entityInRoom(undefined, undefined, 'boy')).toBe(true);
    expect(entityInRoom('lab', undefined, 'boy', 'lab')).toBe(true);
    expect(projectPlatformY(180, 500, 1.5)).toBe(320);
  });
  it('scrolls continuously across the seam and excludes disconnected rooms', () => {
    const world = makeWorld();
    world.scene!.rooms!.push({ id: 'island', label: 'Island', x_min: 2000, x_max: 2800, platform_ids: ['island-floor'] });
    world.scene!.platforms.push({ id: 'island-floor', x_min: 2000, x_max: 2800, y: 300 });
    world.characters.islander = person('islander', 2200);
    world.character_rooms!.islander = 'island';
    world.characters.boy.position.x = 791;
    world.character_rooms!.boy = 'lab';
    gameStore.setState({ worldState: world });
    modAssetsStore.setState({ manifest: { ...modAssetsStore.getState().manifest!, backgrounds: { pavlov: '/lab.png', pantry: '/pantry.png' } } });
    render(<GameScene width={390} height={800} />);
    const before = Number(screen.getByTestId('scene-world').getAttribute('data-camera-x'));
    const projectedBefore = parseFloat(screen.getByTestId('scene-platform-pantry-floor').style.left);
    expect(screen.getByTestId('scene-background-room-pantry')).toBeTruthy();
    expect(screen.queryByTestId('scene-platform-island-floor')).toBeNull();
    expect(screen.queryByTestId('scene-character-islander')).toBeNull();
    act(() => gameStore.setState({ worldState: { ...world, character_rooms: { ...world.character_rooms, boy: 'pantry' }, characters: { ...world.characters, boy: { ...world.characters.boy, position: { x: 809, y: 300 } } } } }));
    const after = Number(screen.getByTestId('scene-world').getAttribute('data-camera-x'));
    const debug = (window as Window & { __itSceneDebug?: () => { scale: number } }).__itSceneDebug!();
    expect(after - before).toBeCloseTo(-18 * debug.scale);
    expect(parseFloat(screen.getByTestId('scene-platform-pantry-floor').style.left) - projectedBefore).toBeCloseTo(after - before);
    expect(screen.getByTestId('scene-background').getAttribute('data-room-id')).toBe('pantry');
    expect(screen.getByTestId('scene-background-room-lab')).toBeTruthy();
  });
});
