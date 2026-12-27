import { cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ state: {
  uiMode: 'observe', selectedActorId: 'lorenz', availableCommands: [] as { command_id: string; hotkey?: string }[],
  worldState: { time_speed: 0, characters: { lorenz: {}, gosling: {} }, scene: { confined_characters: {} as Record<string, string> } },
  setUiMode: vi.fn(), selectActor: vi.fn(), inspectCharacter: vi.fn(),
  setTimeSpeed: vi.fn(), saveGame: vi.fn(), executeCommand: vi.fn(), reset: vi.fn(),
}, navigate: vi.fn(), reload: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => fixture.navigate }));
vi.mock('../store/useGameState', () => ({ gameStore: { getState: () => fixture.state } }));
vi.mock('../store/useModAssets', () => ({ modAssetsStore: { getState: () => ({ reload: fixture.reload }) } }));
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

beforeEach(() => {
  vi.clearAllMocks();
  fixture.state.uiMode = 'observe';
  fixture.state.availableCommands = [];
  fixture.state.worldState.scene.confined_characters = {};
});
afterEach(cleanup);

describe('micro-control shortcuts', () => {
  it.each(['observe', 'micro'])('uses declared hotkeys before speed or slot order in %s', mode => {
    fixture.state.uiMode = mode;
    fixture.state.availableCommands = [
      { command_id: 'ring-bell', hotkey: '1' },
      { command_id: 'ring-slow-metronome', hotkey: '3' },
      { command_id: 'feed', hotkey: '2' },
    ];
    renderHook(useKeyboardShortcuts);
    for (const key of ['1', '2', '3']) fireEvent.keyDown(window, { key });
    expect(fixture.state.executeCommand.mock.calls).toEqual([['ring-bell'], ['feed'], ['ring-slow-metronome']]);
    expect(fixture.state.setTimeSpeed).not.toHaveBeenCalled();
  });

  it('preserves the inspected subject when only the current actor can be controlled', () => {
    fixture.state.worldState.scene.confined_characters = { gosling: 'pen' };
    renderHook(useKeyboardShortcuts);
    for (const key of ['ArrowLeft', 'ArrowRight']) fireEvent.keyDown(window, { key, altKey: true });
    expect(fixture.state.selectActor).not.toHaveBeenCalled();
    expect(fixture.state.inspectCharacter).not.toHaveBeenCalled();
  });

  it('enters Micro with Q or F2, toggles Q back, and never changes the actor', () => {
    renderHook(useKeyboardShortcuts);
    fireEvent.keyDown(window, { key: 'q' });
    expect(fixture.state.setUiMode).toHaveBeenLastCalledWith('micro');
    fixture.state.uiMode = 'micro';
    fireEvent.keyDown(window, { key: 'Q' });
    expect(fixture.state.setUiMode).toHaveBeenLastCalledWith('observe');
    fireEvent.keyDown(window, { key: 'F2' });
    expect(fixture.state.setUiMode).toHaveBeenLastCalledWith('micro');
    expect(fixture.state.selectActor).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'q', repeat: true });
    expect(fixture.state.setUiMode).toHaveBeenCalledTimes(3);
  });

  it('ignores text inputs, editable descendants and modified Q/arrow shortcuts', () => {
    renderHook(useKeyboardShortcuts);
    for (const tag of ['input', 'textarea']) {
      const input = document.createElement(tag);
      document.body.append(input);
      fireEvent.keyDown(input, { key: 'q' });
      input.remove();
    }
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    editor.append(child); document.body.append(editor);
    fireEvent.keyDown(child, { key: 'q' });
    editor.remove();
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) fireEvent.keyDown(window, { key: 'q', [modifier]: true });
    fixture.state.uiMode = 'micro';
    fireEvent.keyDown(window, { key: 'ArrowLeft', ctrlKey: true });
    expect(fixture.state.setUiMode).not.toHaveBeenCalled();
    expect(fixture.state.selectActor).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true, shiftKey: true });
    expect(fixture.reload).toHaveBeenCalledOnce();
  });

  it('preserves intentional save and actor shortcuts', () => {
    fixture.state.uiMode = 'micro';
    renderHook(useKeyboardShortcuts);
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect(fixture.state.saveGame).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true });
    expect(fixture.state.selectActor).toHaveBeenCalledWith('gosling');
  });
});
