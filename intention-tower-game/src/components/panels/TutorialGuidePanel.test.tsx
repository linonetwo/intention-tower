import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldEvent, WorldState } from '../../types/backend';
import '../../i18n';

const fixture = vi.hoisted(() => ({ state: {
  currentLevelId: 'pavlov', selectedActorId: 'it:entity/pavlov', selectedTargetId: 'it:entity/dog',
  inspectedCharacterId: 'it:entity/dog', uiMode: 'observe', recentEvents: [] as WorldEvent[], worldState: null as WorldState | null,
} }));
vi.mock('../../store/useGameState', () => ({ useGameState: (selector: (state: typeof fixture.state) => unknown) => selector(fixture.state) }));
import { TutorialGuidePanel } from './TutorialGuidePanel';

beforeEach(() => {
  fixture.state.currentLevelId = 'pavlov';
  fixture.state.selectedActorId = 'it:entity/pavlov';
  fixture.state.selectedTargetId = 'it:entity/dog';
  fixture.state.uiMode = 'observe';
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

});

describe('Gosling tutorial follows real imprinting objectives', () => {
  it('does not advance imprinting from repeated approach and sound commands', () => {
    fixture.state.currentLevelId = 'gosling';
    fixture.state.selectedActorId = 'it:entity/lorenz';
    fixture.state.selectedTargetId = 'it:entity/gosling';
    fixture.state.uiMode = 'micro';
    fixture.state.recentEvents = Array.from({ length: 12 }, (_, index) => ({ CommandExecuted: {
      actor_id: 'lorenz', target_id: 'gosling', command_id: index % 2 ? 'make-sound' : 'approach-gosling',
    } }));
    render(<TutorialGuidePanel />);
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
  it('follows actual movement, the dog’s graph tab and return to the lab', async () => {
    const pavlov = { id: 'pavlov', position: { x: 100 }, mind_graph: { edges: {} } };
    fixture.state.worldState = { characters: { pavlov }, pending_commands: [], progress: { objectives: [] } } as unknown as WorldState;
    const view = (panel: boolean, graph = false) => <>
      <div data-tutorial="scene-joystick" />
      {panel && <div data-tutorial="actor-panel"><button data-tutorial="graph-tab" aria-selected={graph} /></div>}
      <TutorialGuidePanel />
    </>;
    const { rerender } = render(view(false));
    const target = () => screen.getByTestId('tutorial-spotlight').dataset.target;
    expect(target()).toBe('scene-character-pavlov');
    rerender(view(true));
    await waitFor(() => expect(target()).toBe('actor-toggle'));
    rerender(view(false));
    await waitFor(() => expect(target()).toBe('scene-joystick'));
    fireEvent.keyDown(window, { key: 'd' });
    expect(target()).toBe('scene-joystick');
    pavlov.position.x += 8;
    rerender(view(false));
    await waitFor(() => expect(target()).toBe('scene-character-dog'));
    fixture.state.selectedActorId = 'it:entity/dog';
    rerender(view(true));
    await waitFor(() => expect(target()).toBe('graph-tab'));
    rerender(view(true, true));
    await waitFor(() => expect(target()).toBe('actor-toggle'));
    rerender(view(false));
    await waitFor(() => expect(target()).toBe('scene-character-pavlov'));
    fixture.state.selectedActorId = 'pavlov';
    rerender(view(false));
    expect(target()).toBe('command-ring-bell');
  });
  it('shows slow-cue windows after independent fast response when command history expires', () => {
    fixture.state.worldState = { characters: {}, pending_commands: [], progress: { objectives: [{ objective_id: 'verify-bell-response', completed: true }] } } as unknown as WorldState;
    render(<TutorialGuidePanel />);
    expect(screen.getByText(/播放慢声（40次\/分）/)).toBeTruthy();
    expect(screen.getByText(/单步20次/)).toBeTruthy();
    expect(screen.queryByText(/播放快节拍/)).toBeNull();
  });
  it('recognizes full RDF character ids and starts with only the current step', () => {
    render(<TutorialGuidePanel />);
    expect(screen.getByTestId('tutorial-guide').dataset.step).toBe('select');
    expect(screen.queryByText(/播放慢声/)).toBeNull();
    fireEvent.click(screen.getByTestId('tutorial-expand'));
    expect(screen.getByText(/播放慢声/)).toBeTruthy();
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
