import { useEffect, useRef, useState } from 'react';
import { Button } from '@mui/material';
import { gameStore, useGameState } from '../../store/useGameState';

const buttonActions = new Set(['it:concept/press-button', 'it:concept/press-catnip-button']);

/** Advances the authoritative simulation one tick at a time, stopping at Billi's next press. */
export function BilliObservationButton({ label, observingLabel }: { label: string; observingLabel: string }) {
  const [observing, setObserving] = useState(false);
  const active = useRef(false);
  const mounted = useRef(true);
  const world = useGameState(state => state.worldState);
  const disabled = !world || world.level_id !== 'smart-cat' || !world.paused || world.progress.status !== 'InProgress';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; active.current = false; };
  }, []);

  const observe = async () => {
    if (active.current || disabled) return;
    active.current = true;
    setObserving(true);
    const level = gameStore.getState().currentLevelId;
    const unsubscribe = gameStore.subscribe(state => {
      if (state.currentLevelId !== level || state.loading || !state.worldState?.paused || state.worldState.progress.status !== 'InProgress' || state.error) active.current = false;
    });
    try {
      for (let i = 0; i < 12 && active.current; i++) {
        const before = gameStore.getState().worldState;
        const episodes = before?.characters['cat-billi']?.mind_graph.action_episodes ?? [];
        await gameStore.getState().stepTick();
        const after = gameStore.getState().worldState;
        const next = after?.characters['cat-billi']?.mind_graph.action_episodes ?? [];
        if (next.slice(episodes.length).some(episode => buttonActions.has(episode.action_schema_id))) break;
      }
    } finally {
      unsubscribe();
      active.current = false;
      if (mounted.current) setObserving(false);
    }
  };

  return <Button data-testid="billi-observe" disabled={disabled || observing} onClick={observe}>{observing ? observingLabel : label}</Button>;
}
