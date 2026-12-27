import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { gameStore } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { DialogueBox } from './DialogueBox';

afterEach(cleanup);

it('lets the king ask a question without taking a turn or issuing unrelated commands', () => {
  const world = {
    level_id: 'face-saving', tick: 0, progress: { status: 'InProgress', objectives: [] },
    characters: { king: { label: 'King' }, minister: { label: 'Minister' } },
    left_hand: {}, pending_commands: [],
  } as unknown as WorldState;
  gameStore.setState({
    worldState: world, selectedActorId: 'king', selectedTargetId: 'minister',
    interaction: { kind: 'person', id: 'minister' },
    availableCommands: [
      { command_id: 'ask-court-recess', targeting: 'RequiresTarget' },
      { command_id: 'self', targeting: 'NoTarget' },
      { command_id: 'tool', targeting: 'RequiresTarget', item_id: 'bell' },
    ] as ReturnType<typeof gameStore.getState>['availableCommands'],
  });
  render(<DialogueBox onInspect={vi.fn()} />);
  const line = screen.getByTestId('story-line');
  const opening = line.textContent;
  fireEvent.click(screen.getByTestId('story-ask'));
  expect(line.textContent).not.toBe(opening);
  fireEvent.click(screen.getByTestId('story-next'));
  expect(line.textContent).toBe(opening);
  expect(gameStore.getState().worldState).toBe(world);
  expect(screen.getByTestId('command-ask-court-recess')).toBeTruthy();
  expect(screen.queryAllByTestId(/^command-/)).toHaveLength(1);
});
