import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Interaction } from '../../store/useGameState';
import type { WorldEvent, WorldState } from '../../types/backend';
import '../../i18n';

const fixture = vi.hoisted(() => ({ state: {
  currentLevelId: 'pavlov', selectedActorId: 'it:entity/pavlov', selectedTargetId: 'it:entity/dog',
  interaction: null as Interaction | null, availableCommands: [] as { command_id: string }[],
  inspectedCharacterId: 'it:entity/dog', uiMode: 'observe', recentEvents: [] as WorldEvent[], currentEvents: [] as WorldEvent[], worldState: null as WorldState | null,
} }));
vi.mock('../../store/useGameState', () => ({ useGameState: (selector: (state: typeof fixture.state) => unknown) => selector(fixture.state) }));
import { TutorialGuidePanel } from './TutorialGuidePanel';

beforeEach(() => {
  fixture.state.currentLevelId = 'pavlov';
  fixture.state.selectedActorId = 'it:entity/pavlov';
  fixture.state.selectedTargetId = 'it:entity/dog';
  fixture.state.inspectedCharacterId = 'it:entity/dog';
  fixture.state.uiMode = 'observe';
  fixture.state.interaction = null;
  fixture.state.availableCommands = [];
  fixture.state.recentEvents = [];
  fixture.state.worldState = null;
});

describe('Stage guide visibility', () => {
  it('tracks transformed controls and drops the mask when the control leaves the viewport', async () => {
    const { unmount } = render(<>
      <button data-testid="scene-character-pavlov" />
      <TutorialGuidePanel />
    </>);
    const control = screen.getByTestId('scene-character-pavlov');
    const mask = screen.getByTestId('tutorial-spotlight');
    let x = 70;
    control.getBoundingClientRect = () => new DOMRect(x, 240, 52, 80);
    await waitFor(() => expect(mask.style.left).toBe('65px'));
    expect(mask.hidden).toBe(false);
    x = 105;
    await waitFor(() => expect(mask.style.left).toBe('100px'));
    x = -200;
    await waitFor(() => expect(mask.hidden).toBe(true));
    unmount();
  });

  it('toggles the guide and non-interactive spotlight together', () => {
    const { rerender } = render(<TutorialGuidePanel />);
    expect(screen.getByTestId('tutorial-spotlight').style.pointerEvents).toBe('none');
    rerender(<TutorialGuidePanel enabled={false} />);
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    expect(screen.queryByTestId('tutorial-spotlight')).toBeNull();
  });

  it('does not create guides for non-tutorial levels', () => {
    fixture.state.currentLevelId = 'the-wave';
    render(<TutorialGuidePanel />);
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
  });

  it('points to scene characters and hides both guide and spotlight throughout a conversation', () => {
    fixture.state.currentLevelId = 'internet-addict';
    fixture.state.selectedActorId = 'addict-teen';
    const { rerender } = render(<TutorialGuidePanel />);
    expect(spotlight()).toBe('scene-character-real-friend');
    fixture.state.interaction = { kind: 'person', id: 'real-friend' };
    rerender(<TutorialGuidePanel />);
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    expect(screen.queryByTestId('tutorial-spotlight')).toBeNull();
    fixture.state.inspectedCharacterId = 'real-friend';
    fixture.state.interaction = null;
    rerender(<TutorialGuidePanel />);
    expect(spotlight()).toBe('actor-control');
    expect(screen.getByText(/打开「角色」/)).toBeTruthy();
    fixture.state.selectedActorId = 'real-friend';
    rerender(<TutorialGuidePanel />);
    expect(spotlight()).toBe('scene-character-addict-teen');
  });
});

const spotlight = () => screen.getByTestId('tutorial-spotlight').dataset.target;

it('guides token use and conversation, then highlights only the intact, abandoned board piece', () => {
  fixture.state.currentLevelId = 'trigger-addiction';
  fixture.state.selectedActorId = 'player-agent';
  fixture.state.selectedTargetId = 'enemy-target';
  const token = { owner_id: null as string | null, label: '故事信物' };
  const hand: Record<string, string> = {};
  const held = { objective_id: 'guard-holds-post', completed: false };
  const entered = { objective_id: 'guard-enters-story', completed: false };
  const counts = { 'cast-game-meme': 0 };
  const queue: { command_id: string }[] = [];
  const guard = { id: 'enemy-target', position: { x: 400, y: 300 } };
  const layer = { context_id: 'base-board', stack: [] as { context_id: string; room_id: string; position: typeof guard.position; entered_at_tick: number }[], board_piece_erased_at: null as number | null };
  fixture.state.worldState = {
    level_id: 'trigger-addiction', characters: { 'enemy-target': guard }, items: { token }, left_hand: hand, pending_commands: queue,
    character_rooms: { 'player-agent': 'base-board' }, layered_world: { 'enemy-target': layer },
    command_defs: [{ command_id: 'present-story-token', item_id: 'token' }],
    progress: { status: 'InProgress', objectives: [held, entered], command_counts: counts },
  } as unknown as WorldState;
  const { rerender } = render(<TutorialGuidePanel />);
  expect(spotlight()).toBe('scene-tool-token');
  token.owner_id = 'player-agent';
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('inventory-token');
  hand['player-agent'] = 'token';
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('scene-character-enemy-target');
  queue.push({ command_id: 'present-story-token' });
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('step-button');
  queue.pop();
  held.completed = true;
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('inventory-hand');
  delete hand['player-agent'];
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('scene-character-enemy-target');
  counts['cast-game-meme']++;
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('inventory-token');
  hand['player-agent'] = 'token';
  entered.completed = true;
  rerender(<TutorialGuidePanel />);
  expect(screen.queryByTestId('tutorial-spotlight')).toBeNull();
  layer.stack.push({ context_id: 'base-board', room_id: 'base-board', position: guard.position, entered_at_tick: 5 });
  layer.context_id = 'lower';
  rerender(<TutorialGuidePanel />);
  expect(spotlight()).toBe('scene-board-body-enemy-target');
  layer.board_piece_erased_at = 6;
  rerender(<TutorialGuidePanel />);
  expect(screen.queryByTestId('tutorial-spotlight')).toBeNull();
});

describe('Gosling tutorial follows real imprinting objectives', () => {
  it('does not advance imprinting from repeated approach and sound commands', () => {
    fixture.state.currentLevelId = 'gosling';
    fixture.state.selectedActorId = 'it:entity/lorenz';
    fixture.state.selectedTargetId = 'it:entity/gosling';
    fixture.state.recentEvents = Array.from({ length: 12 }, (_, index) => ({ CommandExecuted: {
      actor_id: 'lorenz', target_id: 'gosling', command_id: index % 2 ? 'make-sound' : 'approach-gosling',
    } }));
    render(<TutorialGuidePanel />);
    expect(spotlight()).toBe('scene-character-gosling');
    expect(screen.getByText('1/4')).toBeTruthy();
    expect(screen.getByText(/关键期内「靠近雏鹅」/)).toBeTruthy();
  });

  it('advances from fixed target to actual separation and pursuit only via backend objectives', () => {
    fixture.state.currentLevelId = 'gosling';
    fixture.state.selectedActorId = 'lorenz'; fixture.state.selectedTargetId = 'gosling'; fixture.state.uiMode = 'micro';
    const objective = (id: string, completed: boolean) => ({ objective_id: id, label: id, completed, condition: {}, required: true, completed_at_tick: completed ? 1 : null });
    fixture.state.worldState = { characters: {}, pending_commands: [], progress: { objectives: [objective('critical-period-contact', true), objective('observe-imprinting', false), objective('verify-following', false)] } } as unknown as WorldState;
    const { rerender } = render(<TutorialGuidePanel />);
    expect(screen.getByText('2/4')).toBeTruthy();
    expect(screen.getByText(/印刻后立即让洛伦兹向左远离/)).toBeTruthy();
    fixture.state.worldState.progress.objectives[1].completed = true;
    rerender(<TutorialGuidePanel />);
    expect(screen.getByText('3/4')).toBeTruthy();
    expect(screen.getByText(/只认真实目标完成/)).toBeTruthy();
    fixture.state.worldState.progress.objectives[2].completed = true;
    rerender(<TutorialGuidePanel />);
    expect(screen.getByText('4/4')).toBeTruthy();
  });
});
afterEach(cleanup);

describe('Smart cat tutorial uses real behavioral objectives', () => {
  it('requires the matching supply before a paired demonstration and points to Billi for a reward', () => {
    fixture.state.currentLevelId = 'smart-cat';
    fixture.state.selectedActorId = 'trainer';
    fixture.state.selectedTargetId = 'cat-billi';
    const hand: Record<string, string> = {};
    const paired = { objective_id: 'demonstrate-button', completed: false };
    const foodDone = { objective_id: 'verify-cat-action', completed: false };
    fixture.state.worldState = {
      level_id: 'smart-cat', paused: true, pending_commands: [], left_hand: hand,
      characters: { 'cat-billi': { mind_graph: { nodes: {
        'renamed-curiosity': { schema_id: 'it:concept/curiosity', value: .3 },
        'renamed-hunger': { schema_id: 'it:concept/hunger', value: .7 },
      } } } },
      items: { food: { owner_id: 'trainer' }, catnip: { owner_id: null } },
      command_defs: [
        { command_id: 'feed', item_id: 'food' }, { command_id: 'feed-after-press', item_id: 'food' },
        { command_id: 'offer-catnip', item_id: 'catnip' },
      ],
      progress: { status: 'InProgress', objectives: [paired, foodDone] },
    } as unknown as WorldState;
    const { rerender } = render(<TutorialGuidePanel />);
    expect(screen.getByTestId('billi-needs').textContent).toMatch(/0\.70.*0\.30/);
    expect(spotlight()).toBe('inventory-food');
    expect(screen.queryByTestId('billi-demonstrate')).toBeNull();
    hand.trainer = 'food';
    rerender(<TutorialGuidePanel />);
    expect(screen.getByTestId('billi-demonstrate')).toBeTruthy();
    paired.completed = true;
    fixture.state.availableCommands = [{ command_id: 'feed-after-press' }];
    rerender(<TutorialGuidePanel />);
    expect(spotlight()).toBe('scene-character-cat-billi');
    foodDone.completed = true;
    rerender(<TutorialGuidePanel />);
    expect(spotlight()).toBe('scene-tool-catnip');
    expect(screen.queryByTestId('billi-demonstrate')).toBeNull();
  });

  it('does not mistake repeated training commands for learned or autonomous behavior', () => {
    fixture.state.currentLevelId = 'smart-cat';
    fixture.state.selectedActorId = 'trainer';
    fixture.state.selectedTargetId = 'cat-billi';
    fixture.state.recentEvents = Array.from({ length: 20 }, () => ({ CommandExecuted: {
      actor_id: 'trainer', target_id: 'cat-billi', command_id: 'feed-cat',
    } }));
    render(<TutorialGuidePanel />);
    expect(screen.getByText('1/5')).toBeTruthy();
    expect(screen.getByText(/主人按键只是示范/)).toBeTruthy();
  });

  it('advances only when pairing, rewarded actions and autonomous action are verified', () => {
    fixture.state.currentLevelId = 'smart-cat';
    fixture.state.selectedActorId = 'it:entity/trainer';
    fixture.state.selectedTargetId = 'it:entity/cat-billi';
    fixture.state.worldState = { characters: {}, pending_commands: [], progress: { objectives: [
      { objective_id: 'demonstrate-button', completed: true },
      { objective_id: 'reinforce-correct-action', completed: false },
      { objective_id: 'verify-cat-action', completed: false },
      { objective_id: 'verify-catnip-choice', completed: false },
    ] } } as unknown as WorldState;
    const { rerender } = render(<TutorialGuidePanel />);
    expect(screen.getByText('2/5')).toBeTruthy();
    fixture.state.worldState.progress.objectives[1].completed = true;
    rerender(<TutorialGuidePanel />);
    expect(screen.getByText('3/5')).toBeTruthy();
    expect(screen.getByText(/让饥饿占上风/)).toBeTruthy();
    fixture.state.worldState.progress.objectives[2].completed = true;
    rerender(<TutorialGuidePanel />);
    expect(screen.getByText('4/5')).toBeTruthy();
    expect(screen.getByText(/示范猫薄荷键/)).toBeTruthy();
    fixture.state.worldState.progress.objectives[3].completed = true;
    rerender(<TutorialGuidePanel />);
    expect(screen.getByText('5/5')).toBeTruthy();
  });
});

describe('Pavlov tutorial evidence and unobstructed graph', () => {
  it('guides actual movement and ringing while the dog’s graph stays open', async () => {
    const pavlov = { id: 'pavlov', position: { x: 100 }, mind_graph: { edges: {} } };
    const fast = { owner_id: null as string | null };
    const hand: Record<string, string> = {};
    fixture.state.worldState = { characters: { pavlov }, items: { 'fast-metronome': fast }, left_hand: hand,
      pending_commands: [], progress: { objectives: [] } } as unknown as WorldState;
    const view = (panel?: string) => <>
      <div data-tutorial="scene-joystick" />
      {panel && <div key={panel} data-tutorial="actor-panel" data-character={panel}><button data-tutorial="graph-tab" aria-selected /></div>}
      <TutorialGuidePanel />
    </>;
    const { rerender } = render(view());
    const target = () => screen.getByTestId('tutorial-spotlight').dataset.target;
    expect(target()).toBe('scene-character-pavlov');
    rerender(view('pavlov'));
    await waitFor(() => expect(target()).toBe('scene-joystick'));
    fireEvent.keyDown(window, { key: 'd' });
    expect(target()).toBe('scene-joystick');
    pavlov.position.x += 8;
    rerender(view('pavlov'));
    await waitFor(() => expect(target()).toBe('scene-character-dog'));
    rerender(view('dog'));
    await waitFor(() => expect(target()).toBe('lab-fast-metronome'));
    fast.owner_id = 'pavlov';
    fixture.state.worldState = { ...fixture.state.worldState };
    rerender(view('dog'));
    expect(target()).toBe('inventory-fast-metronome');
    hand.pavlov = 'fast-metronome';
    fixture.state.worldState = { ...fixture.state.worldState };
    rerender(view('dog'));
    expect(target()).toBe('scene-character-dog');
  });
  it('shows slow-cue windows after independent fast response when command history expires', () => {
    fixture.state.worldState = { characters: {}, items: {}, left_hand: {}, pending_commands: [], progress: { objectives: [{ objective_id: 'verify-bell-response', completed: true }] } } as unknown as WorldState;
    render(<TutorialGuidePanel />);
    expect(screen.getByTestId('tutorial-spotlight').dataset.target).toBe('lab-slow-metronome');
    expect(screen.getByText(/蓝色慢拍.*0\/2/)).toBeTruthy();
  });
  it('recognizes full RDF character ids and starts with only the current step', () => {
    render(<TutorialGuidePanel />);
    expect(screen.getByTestId('tutorial-guide').dataset.step).toBe('select');
    expect(screen.queryByText(/蓝色慢拍/)).toBeNull();
    fireEvent.click(screen.getByTestId('tutorial-expand'));
    expect(screen.getByText(/蓝色慢拍/)).toBeTruthy();
  });

  it('does not complete learning or verification from repeated commands', () => {
    fixture.state.recentEvents = Array.from({ length: 10 }, (_, index) => ({ CommandExecuted: {
      actor_id: 'pavlov', target_id: 'dog', command_id: index % 2 ? 'feed' : 'ring-bell',
    } }));
    const { rerender } = render(<TutorialGuidePanel />);
    expect(screen.getByTestId('tutorial-guide').dataset.step).toBe('ring');
    fixture.state.uiMode = 'graph';
    rerender(<TutorialGuidePanel />);
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
  });
});
