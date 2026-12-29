import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameScene } from './GameScene';
import { InkShopProps } from './InkShopProps';
import { gameStore } from '../../store/useGameState';
import { modAssetsStore } from '../../store/useModAssets';
import type { WorldState } from '../../types/backend';
import { activeSceneRoom, entityInRoom, projectPlatformY } from './sceneGeometry';

vi.mock('../../hooks/useResponsiveLayout', () => ({ useResponsiveLayout: () => ({ dialogueHeight: 25, isMobile: true }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n', () => ({ translateLabel: (label: string) => label, t: (key: string) => key }));

const person = (id: string, x: number) => ({ id, label: id, position: { x, y: 300 }, mind_graph: { character_id: id, nodes: {}, edges: {} } });
const makeWorld = () => ({ level_id: 'water-is-poison', tick: 42, characters: { boy: person('boy', 950), dog: person('dog', 200) }, items: {}, character_rooms: { boy: 'pantry', dog: 'lab' }, item_rooms: {}, progress: { status: 'InProgress' }, scene: {
  rooms: [{ id: 'lab', label: 'Laboratory', x_min: 0, x_max: 800, platform_ids: ['lab-floor'] }, { id: 'pantry', label: 'Pantry', x_min: 800, x_max: 1600, platform_ids: ['pantry-floor'], background_key: 'pantry' }],
  platforms: [{ id: 'lab-floor', x_min: 0, x_max: 800, y: 300 }, { id: 'pantry-floor', x_min: 800, x_max: 1600, y: 300 }], connectors: [], portals: [{ id: 'door', from_room: 'lab', to_room: 'pantry', from_platform: 'lab-floor', to_platform: 'pantry-floor', x: 800 }],
} } as unknown as WorldState);
const parts = { torso: '/torso.png', upperArm: '/arm.png', forearm: '/forearm.png', thigh: '/thigh.png', shin: '/shin.png' };
beforeEach(() => {
  const world = makeWorld();
  gameStore.setState({ worldState: world, currentLevelId: world.level_id, selectedActorId: 'boy', selectedTargetId: 'dog' });
  modAssetsStore.setState({ selectedOutfits: {}, manifest: { id: 'test', backgrounds: { pantry: '/pantry.png' }, backgroundsMetadata: { pantry: { width: 1536, height: 1024, floorY: 850 } }, paperDoll: { version: 1, heads: { boy: '/head.png' }, outfits: { student: parts, teal: { ...parts, torso: '/teal.png' } }, characters: { boy: { headId: 'boy', outfitId: 'student' } } } } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('continuous multi-room scene', () => {
  it('renders only real ink stock and live advertisements, with authored fixed writing seats', () => {
    const world={...makeWorld(),level_id:'consumerism-magic',tick:10,items:Object.fromEntries([['magic-workshop',105],['magic-product',410],['magic-billboard',300],['meme-workbench',650]].map(([id,x])=>[id,{position:{x,y:267}}])),
      economy:{assets:{'magic-product':{supply:2,owner_id:'magic-merchant'}},markets:{'magic-product':{desire_schema_id:'ad',refill:{sign_id:'magic-billboard',shuttered_at:8,ad_lit_until:14}}}},
      characters:{'citizen-1':{id:'citizen-1',mind_graph:{nodes:{write:{action:{at_item:{item_id:'meme-workbench',offset_x:-55,posture:'sitting'}}}}}}}} as unknown as WorldState;
    const props={world,visible:()=>true,worldScale:1,artScale:1,cameraX:0,projectY:()=>300};
    const {rerender}=render(<InkShopProps {...props}/>);
    expect(screen.getByTestId('scene-ink-stock').getAttribute('data-stock')).toBe('2');
    expect(screen.getByTestId('scene-ink-bottle-1')).toBeTruthy();
    expect(screen.getByTestId('scene-ink-billboard').getAttribute('data-lit')).toBe('true');
    expect(screen.getByTestId('scene-ink-seat-citizen-1').getAttribute('data-world-x')).toBe('595');
    expect(screen.getByTestId('scene-ink-writing-desk').style.zIndex).toBe('299');
    expect(screen.getByTestId('scene-ink-writing-desk').style.clipPath).toBe('inset(0 0 76% 0)');
    expect(screen.getByTestId('scene-ink-desk-apron').style.zIndex).toBe('302');
    expect(screen.getByTestId('scene-ink-desk-apron').style.clipPath).toBe('inset(24% 0 0 0)');
    world.economy.assets['magic-product'].supply=0;
    world.economy.markets!['magic-product'].refill!.shuttered_at=10;
    world.economy.markets!['magic-product'].refill!.ad_lit_until=undefined;
    rerender(<InkShopProps {...props}/>);
    expect(screen.queryByTestId('scene-ink-bottle-0')).toBeNull();
    expect(screen.getByTestId('scene-ink-billboard').getAttribute('data-lit')).toBe('false');
    world.economy.markets!['magic-product'].refill!.ad_lit_until=16;world.tick=11;
    rerender(<InkShopProps {...props}/>);
    expect(screen.getByTestId('scene-ink-billboard').getAttribute('data-lit')).toBe('true');
    world.tick=16;
    rerender(<InkShopProps {...props}/>);
    expect(screen.getByTestId('scene-ink-billboard').getAttribute('data-lit')).toBe('false');
  });
  it('grounds guild equipment at authored markers and changes only the authoritative fitted plate', () => {
    const world=makeWorld(); world.level_id='ideology';
    world.lamp_lab={plate:'worn',trials:[]} as unknown as WorldState['lamp_lab'];
    world.items=Object.fromEntries([['guild-lectern',220],['lamp-bench',435],['raw-notebook',650]].map(([id,x])=>[id,{id,position:{x,y:267}}])) as WorldState['items'];
    gameStore.setState({worldState:world,currentLevelId:'ideology'});
    render(<GameScene width={1000} height={800}/>);
    const lamp=screen.getByTestId('scene-guild-lamp-bench');
    expect(lamp.getAttribute('data-world-x')).toBe('435');
    expect(lamp.getAttribute('data-world-y')).toBe('300');
    expect(lamp.style.pointerEvents).toBe('none');
    expect(lamp.getAttribute('src')).toContain('guild-lamp-worn.png');
    expect(screen.queryByTestId('scene-guild-reading')).toBeNull();
    const trial={id:1,tick:42,caster_id:'boy',station_id:'lamp-bench',plate:'worn' as const,marks:2,observer_ids:[]};
    const measured={...world,lamp_lab:{...world.lamp_lab!,trials:[trial],reading_id:1}};
    act(()=>gameStore.setState({worldState:measured}));
    expect(screen.getByTestId('scene-guild-reading').children).toHaveLength(2);
    act(()=>gameStore.setState({worldState:{...measured,tick:45}}));
    expect(screen.queryByTestId('scene-guild-reading')).toBeNull();
    const swapped={...measured,lamp_lab:{...measured.lamp_lab,plate:'restored' as const,reading_id:undefined}};
    act(()=>gameStore.setState({worldState:swapped}));
    expect(screen.queryByTestId('scene-guild-reading')).toBeNull();
    act(()=>gameStore.setState({worldState:{...swapped,lamp_lab:{...swapped.lamp_lab,plate:'worn'}}}));
    expect(screen.queryByTestId('scene-guild-reading')).toBeNull();
    act(()=>gameStore.setState({worldState:{...swapped,tick:43,lamp_lab:{...swapped.lamp_lab,reading_id:2,trials:[trial,{...trial,id:2,tick:43,plate:'restored',marks:4}]}}}));
    expect(screen.getByTestId('scene-guild-reading').children).toHaveLength(4);
    act(()=>gameStore.setState({worldState:{...world,lamp_lab:{...world.lamp_lab!,plate:'restored'}}}));
    expect(lamp.getAttribute('src')).toContain('guild-lamp-restored.png');
    expect(screen.getByTestId('scene-guild-raw-notebook').getAttribute('data-world-x')).toBe('650');
    act(()=>gameStore.setState({worldState:{...world,level_id:'pavlov'}}));
    expect(screen.queryByTestId('scene-guild-lamp-bench')).toBeNull();
  });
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
    expect(screen.queryByTestId('scene-joystick')).toBeNull();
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
        expect(debug().ground + 202).toBeLessThanOrEqual(802);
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
  it.each([
    ['face-saving', 'king', 555, 'minister', 245],
    ['water-is-poison', 'hines', 200, 'subject', 400],
    ['antimeme-division', 'antimeme-agent', 300, 'bystander', 500],
  ] as const)('frames both participants in %s on a tall phone', (level, actor, x, target, tx) => {
    const world = makeWorld();
    world.level_id = level;
    world.characters = { [actor]: person(actor, x), [target]: person(target, tx) };
    world.character_rooms = { [actor]: 'lab', [target]: 'lab' };
    gameStore.setState({ worldState: world, currentLevelId: level, selectedActorId: actor, selectedTargetId: target });
    render(<GameScene width={390} height={844} />);
    const center = (id: string) => parseFloat(screen.getByTestId(`scene-character-${id}`).style.left);
    expect(Math.min(center(actor), center(target))).toBeGreaterThan(44);
    expect(Math.max(center(actor), center(target))).toBeLessThan(390 - 44);
    const size = screen.getByTestId(`scene-character-${actor}`).style.height;
    act(() => gameStore.setState({ selectedActorId: target, selectedTargetId: actor }));
    expect(screen.getByTestId(`scene-character-${actor}`).style.height).toBe(size);
  });
  it('keeps following the moving merchant to distant items instead of locking to the customer', () => {
    const world = makeWorld();
    world.level_id = 'consumerism-magic';
    world.economy = { markets: {}, assets: {} } as WorldState['economy'];
    world.characters = { 'magic-merchant': person('magic-merchant', 95), 'citizen-1': person('citizen-1', 235) };
    world.character_rooms = { 'magic-merchant': 'lab', 'citizen-1': 'lab' };
    gameStore.setState({ worldState: world, currentLevelId: world.level_id, selectedActorId: 'magic-merchant', selectedTargetId: 'citizen-1' });
    render(<GameScene width={390} height={844} />);
    const floor = screen.getByTestId('scene-platform-lab-floor');
    const width = floor.style.width;
    act(() => gameStore.setState({ worldState: { ...world, characters: { ...world.characters, 'magic-merchant': person('magic-merchant', 740) } } }));
    expect(floor.style.width).toBe(width);
    expect(parseFloat(screen.getByTestId('scene-character-magic-merchant').style.left)).toBeCloseTo(195);
  });
  function setupLab() {
    const world = makeWorld();
    world.level_id = 'pavlov';
    world.scene!.platforms.push({ id: 'lab_table', x_min: 240, x_max: 632, y: 232 });
    world.scene!.rooms![0].platform_ids.push('lab_table');
    world.scene!.confined_characters = { dog: 'lab_table', 'control-dog': 'lab_table' };
    const dog = (id: string, x: number) => ({ ...person(id, x), position: { x, y: 232 } });
    world.characters = { pavlov: person('pavlov', 200), dog: dog('dog', 400), 'control-dog': dog('control-dog', 548) };
    world.character_rooms = { pavlov: 'lab', dog: 'lab', 'control-dog': 'lab' };
    world.left_hand = {};
    world.pending_commands = [];
    gameStore.setState({ worldState: world, currentLevelId: world.level_id, selectedActorId: 'pavlov', selectedTargetId: 'dog' });
    modAssetsStore.setState({ manifest: { ...modAssetsStore.getState().manifest!, spritesByCharacter: { dog: { src: '/dog.png', height: 54 } } } });
    return world;
  }
  it('inspects either caged dog without transferring control or retargeting to Pavlov', () => {
    setupLab();
    vi.spyOn(gameStore.getState(), 'refreshCommands').mockResolvedValue();
    const inspect = vi.fn();
    render(<GameScene width={1440} height={900} onActorSelect={inspect} />);
    expect(screen.queryByTestId('scene-select-target')).toBeNull();
    const camera = screen.getByTestId('scene-world').dataset.cameraX;
    for (const id of ['control-dog', 'dog']) {
      const subject = screen.getByTestId(`scene-character-${id}`);
      expect(screen.getByTestId(`scene-character-sprite-${id}`).getAttribute('src')).toContain('/dog.png');
      fireEvent.click(subject);
      expect(subject.getAttribute('aria-pressed')).toBe('true');
      expect(gameStore.getState()).toMatchObject({ selectedActorId: 'pavlov', selectedTargetId: id, inspectedCharacterId: id });
      expect(screen.getByTestId('scene-world').dataset.cameraX).toBe(camera);
    }
    expect(inspect).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTestId('scene-character-pavlov'), { shiftKey: true });
    expect(gameStore.getState()).toMatchObject({ selectedActorId: 'pavlov', selectedTargetId: 'dog', inspectedCharacterId: 'pavlov' });
  });
  it('picks up only on the bench, then routes held tools to one dog or both', ({ onTestFinished }) => {
    const world = setupLab();
    const tool = (id: string, x: number) => ({ id, label: id, position: { x, y: 232 }, owner_id: null,
      schema_type: 'schema:Product', abstract_type: null, quantity: 1, unit_price: 0 });
    world.items = { 'fast-metronome': tool('fast-metronome', 264), 'slow-metronome': tool('slow-metronome', 312), meat: tool('meat', 482) };
    const inspect = vi.fn();
    const { takeItem, equipItem, useHeldItemOn, selectTarget } = gameStore.getState();
    onTestFinished(() => gameStore.setState({ takeItem, equipItem, useHeldItemOn, selectTarget }));
    const take = vi.fn(), equip = vi.fn(), use = vi.fn(), select = vi.fn();
    gameStore.setState({ takeItem: take, equipItem: equip, useHeldItemOn: use, selectTarget: select });
    render(<GameScene width={360} height={740} itemsVisible onActorSelect={inspect} />);
    expect(screen.queryByTestId('lab-table-both')).toBeNull();
    for (const id of Object.keys(world.items)) {
      expect(screen.queryByTestId(`scene-item-${id}`)).toBeNull();
      fireEvent.click(screen.getByTestId(`lab-${id}`));
      expect(take).toHaveBeenLastCalledWith(id);
    }
    expect(take).toHaveBeenCalledTimes(3);
    expect(equip).not.toHaveBeenCalled();
    expect(use).not.toHaveBeenCalled();
    const items = Object.fromEntries(Object.entries(world.items).map(([id, item]) => [id, { ...item, owner_id: 'pavlov' }]));
    const hold = (id?: string) => act(() => gameStore.setState({ worldState: { ...world, items, left_hand: { pavlov: id } } }));
    hold();
    expect(screen.queryByTestId('lab-fast-metronome')).toBeNull();
    expect(screen.queryByTestId('lab-table-both')).toBeNull();
    hold('meat');
    expect(screen.queryByTestId('lab-table-both')).toBeNull();
    expect(screen.getByTestId('lab-cage').dataset.aiming).toBe('true');
    fireEvent.contextMenu(screen.getByTestId('scene-character-dog'));
    expect(use).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledWith('dog');
    expect(inspect).toHaveBeenCalledTimes(1);
    select.mockClear();
    inspect.mockClear();
    fireEvent.click(screen.getByTestId('scene-character-control-dog'));
    expect(use).toHaveBeenCalledWith('control-dog');
    expect(inspect).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
    hold('fast-metronome');
    fireEvent.click(screen.getByTestId('lab-table-both'));
    expect(use).toHaveBeenLastCalledWith(null);
    act(() => gameStore.setState({ worldState: { ...world, character_rooms: { ...world.character_rooms, pavlov: 'pantry' },
      items: { ...items, meat: world.items.meat }, left_hand: { pavlov: 'fast-metronome' } } }));
    expect(screen.queryByTestId('lab-meat')).toBeNull();
    expect(screen.queryByTestId('lab-table-both')).toBeNull();
    expect(screen.getByTestId('lab-cage').dataset.aiming).toBe('false');
    const dog = screen.getByTestId('scene-character-dog');
    expect(dog.getAttribute('title')).toBeNull();
    fireEvent.click(dog);
    expect(select).toHaveBeenCalledWith('dog');
    expect(inspect).toHaveBeenCalledTimes(2);
    expect(use).toHaveBeenCalledTimes(2);
    hold('slow-metronome');
    expect(screen.queryByTestId('lab-table-both')).toBeNull();
    hold();
    expect(screen.getByTestId('lab-cage').dataset.aiming).toBe('false');
    act(() => gameStore.setState({ worldState: { ...world, items, pending_commands: [
      { actor_id: 'pavlov', command_id: 'probe-both', target_id: null },
    ] } }));
    expect(screen.getAllByRole('status', { name: 'command.queued' })).toHaveLength(2);
  });
  it('notifies the HUD on actor reselection, but not target selection', () => {
    const onActorSelect = vi.fn();
    const refresh = vi.spyOn(gameStore.getState(), 'refreshCommands').mockResolvedValue();
    try {
      render(<GameScene width={390} height={800} onActorSelect={onActorSelect} />);
      fireEvent.click(screen.getByTestId('scene-character-boy'));
      fireEvent.click(screen.getByTestId('scene-select-target'));
      fireEvent.click(screen.getByTestId('scene-character-dog'));
      expect(onActorSelect).toHaveBeenCalledOnce();
      expect(gameStore.getState()).toMatchObject({ selectedActorId: 'boy', selectedTargetId: 'dog' });
    } finally { refresh.mockRestore(); }
  });
  it('opens person interactions locally, honors explicit targeting and allows use on self', ({ onTestFinished }) => {
    const world = makeWorld();
    world.characters.friend = person('friend', 1080);
    world.character_rooms = { ...world.character_rooms, friend: 'pantry' };
    world.items.water = { id: 'water', label: 'Water', position: { x: 950, y: 300 }, owner_id: 'boy',
      schema_type: 'schema:Product', abstract_type: null, quantity: 1, unit_price: 0 };
    const { openInteraction, useHeldItemOn, selectTarget } = gameStore.getState();
    onTestFinished(() => gameStore.setState({ openInteraction, useHeldItemOn, selectTarget }));
    const open = vi.fn(), use = vi.fn(), target = vi.fn(), inspect = vi.fn();
    gameStore.setState({ worldState: world, openInteraction: open, useHeldItemOn: use, selectTarget: target });
    render(<GameScene width={960} height={720} onActorSelect={inspect} />);
    const friend = screen.getByTestId('scene-character-friend');
    fireEvent.click(friend);
    expect(open).toHaveBeenCalledWith('person', 'friend');
    expect(gameStore.getState().selectedActorId).toBe('boy');
    expect(inspect).not.toHaveBeenCalled();
    act(() => gameStore.setState({ worldState: { ...world, left_hand: { boy: 'water' } } }));
    expect(screen.getByTestId('scene-held-item')).toBeTruthy();
    fireEvent.click(friend, { shiftKey: true });
    expect(target).toHaveBeenCalledWith('friend');
    fireEvent.click(friend);
    fireEvent.click(screen.getByTestId('scene-character-boy'));
    fireEvent.click(screen.getByTestId('scene-character-dog'));
    expect(use.mock.calls).toEqual([['friend'], ['boy']]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(inspect).toHaveBeenCalledTimes(1);
    fireEvent.contextMenu(friend);
    expect(open).toHaveBeenLastCalledWith('person', 'friend');
    fireEvent.contextMenu(screen.getByTestId('scene-character-boy'));
    expect(open).toHaveBeenLastCalledWith('actions', 'boy');
    fireEvent.contextMenu(screen.getByTestId('scene-character-dog'));
    expect(open).toHaveBeenCalledTimes(3);
    expect(inspect).toHaveBeenCalledTimes(2);
    expect(use).toHaveBeenCalledTimes(2);
  });
  it('separates co-located tools and fixtures without showing remote controls', ({ onTestFinished }) => {
    const world = makeWorld();
    const ids = ['water', 'wet-bread', 'bread-oven', 'dry-food', 'hines-water'];
    world.items = Object.fromEntries(ids.map(id => [id, { id, label: id, position: { x: 950, y: 300 },
      owner_id: null, schema_type: 'schema:Product', abstract_type: null, quantity: 1, unit_price: 0 }]));
    world.items['dry-food'].quantity = 0;
    world.item_rooms = { water: 'pantry', 'wet-bread': 'pantry', 'bread-oven': 'pantry', 'dry-food': 'pantry', 'hines-water': 'lab' };
    world.command_defs = ids.map(id => ({ command_id: id === 'bread-oven' ? 'dry-bread' : `use-${id}`,
      item_id: id === 'bread-oven' ? null : id, label: id, targeting: 'NoTarget', hotkey: null, preconditions: [], effect_templates: [] }));
    const { takeItem, openInteraction } = gameStore.getState();
    onTestFinished(() => gameStore.setState({ takeItem, openInteraction }));
    const take = vi.fn(), open = vi.fn();
    gameStore.setState({ worldState: world, takeItem: take, openInteraction: open });
    render(<GameScene width={360} height={720} />);
    const buttons = ['tool-water', 'tool-wet-bread', 'fixture-bread-oven'].map(id => screen.getByTestId(`scene-${id}`));
    expect(screen.queryByTestId('scene-tool-dry-food')).toBeNull();
    expect(screen.queryByTestId('scene-tool-hines-water')).toBeNull();
    for (const [i, button] of buttons.entries()) {
      for (const other of buttons.slice(0, i)) {
        const dx = parseFloat(button.style.left) - parseFloat(other.style.left);
        const dy = parseFloat(button.style.top) - parseFloat(other.style.top);
        expect(Math.max(Math.abs(dx), Math.abs(dy))).toBeGreaterThanOrEqual(44);
      }
      fireEvent.click(button);
    }
    expect(take.mock.calls).toEqual([['water'], ['wet-bread']]);
    expect(open).toHaveBeenCalledWith('fixture', 'bread-oven');
  });
  it('reserves touch space above the HUD and renders passive item markers only on request', () => {
    const world = makeWorld();
    world.items.clue = { id: 'clue', label: 'Clue', position: { x: 950, y: 300 } } as WorldState['items'][string];
    world.item_rooms = { clue: 'pantry' };
    gameStore.setState({ worldState: world });
    const { rerender } = render(<GameScene width={320} height={640} />);
    const dock = screen.getByTestId('scene-selected-info');
    const stick = screen.getByTestId('scene-joystick');
    expect(dock.contains(stick)).toBe(true);
    expect(dock.parentElement).toBe(screen.getByTestId('scene-canvas'));
    expect(screen.getByTestId('scene-viewport').contains(dock)).toBe(false);
    expect(parseFloat(dock.style.paddingLeft)).toBeGreaterThan(parseFloat(stick.style.width));
    expect(screen.queryByTestId('scene-item-clue')).toBeNull();
    for (const button of dock.querySelectorAll('button')) {
      expect(button.style.minWidth).toBe('44px');
      expect(button.style.minHeight).toBe('44px');
    }
    rerender(<GameScene width={640} height={320} itemsVisible />);
    expect(stick.style.width).toBe('64px');
    fireEvent.click(screen.getByTestId('scene-item-clue'));
    expect(screen.getByTestId('scene-item-detail-clue')).toBeTruthy();
  });
  it('follows authoritative occupancy without resetting tick or selecting another level', () => {
    render(<GameScene width={390} height={800} />);
    act(() => gameStore.setState({ worldState: { ...makeWorld(), character_rooms: { boy: 'lab', dog: 'lab' } } }));
    expect(screen.getByTestId('scene-room-title').textContent).toBe('Laboratory');
    expect(screen.getByTestId('scene-character-dog')).toBeTruthy();
    expect(gameStore.getState().worldState?.tick).toBe(42);
    expect(gameStore.getState().currentLevelId).toBe('water-is-poison');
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
  it('ignores empty ground clicks and uses the stick instead of duplicate touch arrows', async () => {
    const move = vi.spyOn(gameStore.getState(), 'moveSelectedActor').mockResolvedValue();
    render(<GameScene width={390} height={800} />);
    await act(async () => { fireEvent.click(screen.getByTestId('scene-viewport'), { clientX: 10 }); });
    expect(move).not.toHaveBeenCalled();
    expect(screen.getByTestId('scene-joystick')).toBeTruthy();
    expect(screen.queryByTestId('scene-move-left')).toBeNull();
    expect(screen.queryByTestId('scene-move-right')).toBeNull();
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
    modAssetsStore.setState({ manifest: { ...modAssetsStore.getState().manifest!, backgrounds: { [world.level_id]: '/lab.png', pantry: '/pantry.png' } } });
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
