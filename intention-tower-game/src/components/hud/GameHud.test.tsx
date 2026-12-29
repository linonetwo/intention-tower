import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GamePage } from '../GamePage';
import { gameStore } from '../../store/useGameState';
import { modAssetsStore } from '../../store/useModAssets';
import type { WorldState } from '../../types/backend';

vi.mock('../scene/GameScene', () => ({
  GameScene: ({ itemsVisible, onActorSelect }: { itemsVisible: boolean; onActorSelect: () => void }) =>
    <button data-testid="select-boy" data-items={itemsVisible} onClick={onActorSelect} />,
}));
vi.mock('../panels/TutorialGuidePanel', () => ({
  TutorialGuidePanel: ({ enabled }: { enabled: boolean }) => enabled ? <div data-testid="guide" /> : null,
}));

const parts = { torso: '/torso.png', upperArm: '/arm.png', forearm: '/forearm.png', thigh: '/thigh.png', shin: '/shin.png' };

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const world = {
    level_id: 'internet-addict', tick: 0, paused: true, progress: { status: 'InProgress', objectives: [] },
    command_defs: [], pending_commands: [], left_hand: {},
    characters: { boy: { id: 'boy', label: 'Boy', mind_graph: { nodes: {}, edges: {} } } },
    items: { book: { id: 'book', label: 'Book', owner_id: 'boy' }, ball: { id: 'ball', label: 'Ball', owner_id: 'dog' } },
  } as unknown as WorldState;
  gameStore.setState({ worldState: world, selectedActorId: 'boy', inspectedCharacterId: 'boy' });
  modAssetsStore.setState({ selectedOutfits: {}, manifest: { id: 'test', backgrounds: {}, paperDoll: {
    version: 1, heads: { boy: '/head.png' }, outfits: { student: parts, teal: parts },
    characters: { boy: { headId: 'boy', outfitId: 'student' } },
  } } });
  render(<MemoryRouter><GamePage /></MemoryRouter>);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem('it-paper-doll-outfits');
});

it('keeps command choices, log and tutorial controls independent', () => {
  expect(screen.queryByTestId('event-log')).toBeNull();
  expect(screen.queryByTestId('story-card')).toBeNull();
  expect(screen.getByTestId('scene-actions')).toBeTruthy();
  expect(screen.getByTestId('guide')).toBeTruthy();
  expect(screen.getByTestId('game-dock').contains(screen.getByTestId('step-tick'))).toBe(true);
  fireEvent.click(screen.getByTestId('toggle-log'));
  expect(screen.getByTestId('event-log')).toBeTruthy();
  fireEvent.click(screen.getByTestId('toggle-hints'));
  expect(screen.queryByTestId('guide')).toBeNull();
  fireEvent.click(screen.getByTestId('toggle-log'));
  expect(screen.queryByTestId('event-log')).toBeNull();
  expect(screen.getByTestId('dialogue-hud')).toBeTruthy();
});

it('reopens on actor reselect, changes only cosmetics and keeps the active tab in full screen', () => {
  const world = gameStore.getState().worldState;
  fireEvent.click(screen.getByTestId('select-boy'));
  expect(screen.queryByTestId('actor-control')).toBeNull();
  expect(screen.getAllByRole('tab')).toHaveLength(3);
  expect(screen.getByTestId('mode-graph').getAttribute('aria-selected')).toBe('true');
  fireEvent.click(screen.getByTestId('scene-wardrobe'));
  fireEvent.click(screen.getByTestId('scene-outfit-teal'));
  expect(modAssetsStore.getState().selectedOutfits.boy).toBe('teal');
  expect(gameStore.getState().worldState).toBe(world);
  fireEvent.click(screen.getByTestId('actor-items'));
  expect(screen.getByText(/Book/)).toBeTruthy();
  expect(screen.queryByText(/Ball/)).toBeNull();
  fireEvent.click(screen.getByTestId('scene-toggle-items'));
  expect(screen.getByTestId('select-boy').getAttribute('data-items')).toBe('true');
  fireEvent.click(screen.getByTestId('toggle-actor'));
  expect(screen.queryByTestId('actor-panel')).toBeNull();
  fireEvent.click(screen.getByTestId('select-boy'));
  fireEvent.click(screen.getByTestId('mode-graph'));
  fireEvent.click(screen.getByTestId('actor-fullscreen'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByTestId('mode-graph').getAttribute('aria-selected')).toBe('true');
});

it('shows the last conversation partner’s graph but only offers control for a free character', ({ onTestFinished }) => {
  const state = gameStore.getState();
  const world = state.worldState!;
  onTestFinished(() => gameStore.setState(state));
  act(() => {
    gameStore.setState({ refreshCommands: vi.fn(), worldState: {
      ...world, scene: { ...world.scene, confined_characters: { dog: 'pen' } } as WorldState['scene'],
      characters: { ...world.characters, dog: { ...world.characters.boy, id: 'dog' }, friend: { ...world.characters.boy, id: 'friend' } },
    } });
  });
  for (const id of ['dog', 'friend']) {
    act(() => { state.openInteraction('person', id); state.closeInteraction(); });
    fireEvent.click(screen.getByTestId('toggle-actor'));
    expect(screen.getByTestId('actor-panel').dataset.character).toBe(id);
    expect(screen.getByTestId('mode-graph').getAttribute('aria-selected')).toBe('true');
    expect(gameStore.getState().selectedActorId).toBe('boy');
    if (id === 'dog') {
      expect(screen.queryByTestId('actor-control')).toBeNull();
      fireEvent.click(screen.getByTestId('toggle-actor'));
    }
  }
  fireEvent.click(screen.getByTestId('actor-control'));
  expect(gameStore.getState().selectedActorId).toBe('friend');
  expect(screen.queryByTestId('actor-panel')).toBeNull();
});
