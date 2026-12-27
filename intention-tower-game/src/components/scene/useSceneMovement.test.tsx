import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gameStore } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { MicroControlPad } from '../hud/MicroControlPad';
import { useSceneMovement } from './useSceneMovement';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n', () => ({ t: (key: string) => key }));
vi.mock('../../audio/metronome', () => ({}));

const initial = gameStore.getState();
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  vi.useFakeTimers();
  const world = {
    progress: { status: 'InProgress' }, characters: { actor: { position: { x: 120, y: 300 } } },
    scene: {
      platforms: [{ id: 'base', y: 300 }, { id: 'table', y: 232 }],
      connectors: [{ id: 'ladder', from_platform: 'base', from_x: 100, to_platform: 'table', to_x: 100 }],
    },
  } as unknown as WorldState;
  gameStore.setState({
    worldState: world, selectedActorId: 'actor', uiMode: 'observe',
    moveSelectedActor: vi.fn(async dx => {
      const actor = world.characters.actor;
      actor.position = { x: actor.position.x + dx, y: 300 };
    }),
    traverseSelectedConnector: vi.fn(async () => {}),
  });
});
afterEach(() => { cleanup(); gameStore.setState(initial); vi.useRealTimers(); });

it('paces held keys independently of repeat and stops on release, focus change and overlays', async () => {
  const { moveSelectedActor: move } = gameStore.getState();
  renderHook(() => useSceneMovement(true, 'actor', 'pavlov'));
  fireEvent.keyDown(window, { key: 'D' });
  for (let i = 0; i < 20; i++) fireEvent.keyDown(window, { key: 'd', repeat: true });
  await advance(250);
  expect(move).toHaveBeenCalledTimes(3);
  expect(move).toHaveBeenLastCalledWith(28, 0);
  fireEvent.keyUp(window, { key: 'd' });
  await advance(500);
  expect(move).toHaveBeenCalledTimes(3);
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(move).toHaveBeenLastCalledWith(-28, 0);
  const view = render(<input />);
  screen.getByRole('textbox').focus();
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'a' });
  await advance(300);
  view.rerender(<div role="dialog" />);
  fireEvent.keyDown(window, { key: 'd' });
  await advance(300);
  expect(move).toHaveBeenCalledTimes(4);
});

it('only traverses once toward a reachable endpoint and never sends vertical deltas', async () => {
  const { moveSelectedActor, traverseSelectedConnector } = gameStore.getState();
  renderHook(() => useSceneMovement(true, 'actor', 'pavlov'));
  fireEvent.keyDown(window, { key: 's' });
  fireEvent.keyUp(window, { key: 's' });
  expect(traverseSelectedConnector).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  await advance(900);
  expect(traverseSelectedConnector).toHaveBeenCalledExactlyOnceWith('ladder');
  expect(moveSelectedActor).not.toHaveBeenCalled();
});

it('captures a stick drag and discards a reversal released during an outstanding request', async () => {
  let finish!: () => void;
  const move = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  gameStore.setState({ moveSelectedActor: move });
  const { result } = renderHook(() => useSceneMovement(true, 'actor', 'pavlov'));
  render(<MicroControlPad steer={result.current.steer} />);
  const pad = screen.getByTestId('scene-joystick');
  pad.setPointerCapture = vi.fn();
  fireEvent.pointerDown(pad, { pointerId: 4, clientX: 0, clientY: 0, button: 0 });
  expect(move).not.toHaveBeenCalled();
  fireEvent.pointerMove(pad, { pointerId: 4, clientX: -60, clientY: 0 });
  expect(move).toHaveBeenCalledWith(-28, 0);
  fireEvent.pointerMove(pad, { pointerId: 4, clientX: 60, clientY: 0 });
  await advance(400);
  fireEvent.pointerCancel(pad, { pointerId: 4 });
  finish();
  await advance(400);
  expect(move).toHaveBeenCalledTimes(1);
  expect(pad.setPointerCapture).toHaveBeenCalledWith(4);
});
