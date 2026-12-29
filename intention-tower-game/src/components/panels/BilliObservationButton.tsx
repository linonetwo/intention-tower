import { useEffect, useRef, useState } from 'react';
import { Button } from '@mui/material';
import { presentationId } from '../../data/levels/allLevels';
import { gameStore, useGameState } from '../../store/useGameState';

const buttonActions = new Set(['it:concept/press-button', 'it:concept/press-catnip-button']);

/** Advances the authoritative simulation one tick at a time, stopping at Billi's next press. */
export function BilliObservationButton({ label, observingLabel, lesson }: { label: string; observingLabel: string; lesson?: { demonstrate: string; supply: string; label: string; hasPairings: boolean } }) {
  const [observing, setObserving] = useState(false);
  const active = useRef(false);
  const mounted = useRef(true);
  const world = useGameState(state => state.worldState);
  const disabled = !world || presentationId(world.level_id) !== 'smart-cat' || !world.paused || world.progress.status !== 'InProgress';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; active.current = false; };
  }, []);

  const observe = async (demonstrate = false) => {
    if (active.current || disabled) return;
    active.current = true;
    setObserving(true);
    const level = gameStore.getState().currentLevelId;
    const unsubscribe = gameStore.subscribe(state => {
      if (state.currentLevelId !== level || state.loading || !state.worldState?.paused || state.worldState.progress.status !== 'InProgress' || state.error) active.current = false;
    });
    try {
      const detectPress = async (action: () => Promise<void>) => {
        const episodes = gameStore.getState().worldState?.characters['cat-billi']?.mind_graph.action_episodes ?? [];
        const previous = new Set(episodes.map(episode => `${episode.action_id}:${episode.executed_at}`));
        await action();
        const after = gameStore.getState().worldState;
        const next = after?.characters['cat-billi']?.mind_graph.action_episodes ?? [];
        return next.some(episode => buttonActions.has(episode.action_schema_id) && !previous.has(`${episode.action_id}:${episode.executed_at}`));
      };
      let pressed = false;
      if (demonstrate && lesson) {
        for (const command of [lesson.demonstrate, ...(!lesson.hasPairings ? [lesson.supply] : [])]) {
          if (!active.current) break;
          const autoStep = gameStore.getState().autoStepOnCommand;
          pressed = await detectPress(() => gameStore.getState().executeCommand(command)) || pressed;
          if (active.current && !autoStep) pressed = await detectPress(() => gameStore.getState().stepTick()) || pressed;
        }
      }
      for (let i = 0; i < 12 && active.current && !pressed; i++) {
        pressed = await detectPress(() => gameStore.getState().stepTick());
      }
    } finally {
      unsubscribe();
      active.current = false;
      if (mounted.current) setObserving(false);
    }
  };

  return <><Button size="small" data-testid="billi-observe" disabled={disabled || observing} onClick={() => observe()}>{observing ? observingLabel : label}</Button>{lesson && <Button size="small" data-testid="billi-demonstrate" disabled={disabled || observing} onClick={() => observe(true)}>{lesson.label}</Button>}</>;
}
