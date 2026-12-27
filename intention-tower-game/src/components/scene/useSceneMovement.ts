import { useLayoutEffect, useMemo } from 'react';
import { gameStore, useGameState } from '../../store/useGameState';
import type { SceneMotion } from '../../animation/motion';
import { activeSceneRoom, connectorReachable } from './sceneGeometry';

export type Direction = 'left' | 'right' | 'up' | 'down';
const keys: Record<string, Direction> = {
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
};
const STEP = 28;
const STEP_MS = 110;
const fallDuration = (height: number) => Math.sqrt(height) * 36;

// Only an explicit movement receipt proves a fall. Loading a save or changing
// context may also change Y, but must never play a physical descent.
export function useSceneFall() {
  const event = useGameState(s => s.recentEvents[0]);
  return useMemo(() => {
    if (!event || !('CharacterMoved' in event)) return;
    const { character_id: id, from_x, from_y, to_x, to_y } = event.CharacterMoved;
    if (to_y <= from_y || to_x === from_x) return;
    const motion: SceneMotion = {
      clip: 'walk', sequence: 1, startedAt: performance.now(), durationMs: fallDuration(to_y - from_y),
      from: { x: from_x, y: from_y }, to: { x: to_x, y: to_y },
      fromPosture: 'standing', toPosture: 'standing', facing: to_x > from_x ? 'right' : 'left',
    };
    return { id, motion };
  }, [event]);
}
const controls = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="combobox"]';
const overlays = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"]';
function blocked(target?: EventTarget | null) {
  return document.hidden || document.querySelector(overlays) || document.activeElement?.closest(controls)
    || (target instanceof Element && target.closest(controls));
}

function verticalConnector(direction: 'up' | 'down') {
  const { worldState: world, selectedActorId: id } = gameStore.getState();
  const position = id && world?.characters[id]?.position;
  const scene = world?.scene;
  if (!position || !scene) return;
  const room = activeSceneRoom(world, id);
  return scene.connectors.find(c => {
    if (room && !room.platform_ids.includes(c.from_platform)) return false;
    if (!connectorReachable(position, c, scene.platforms)) return false;
    const from = scene.platforms.find(p => p.id === c.from_platform)!;
    const to = scene.platforms.find(p => p.id === c.to_platform)!;
    const destination = position.y === from.y ? to : from;
    return direction === 'up' ? destination.y < position.y : destination.y > position.y;
  });
}

type Intent = { direction: Direction; once?: boolean } | { target: number } | { connector: string };

// One pending intent, never a queue of keyboard repeats, pointer events or frames.
function movementController() {
  const held = new Map<string, Direction>();
  let stick: Direction | null = null;
  let intent: Intent | undefined;
  let pending = false;
  let timer: number | undefined;
  let nextStep = 0;
  let active = false;

  function stop() {
    held.clear();
    stick = null;
    intent = undefined;
    window.clearTimeout(timer);
    timer = undefined;
  }

  async function pump() {
    if (!active || pending || !intent || timer !== undefined) return;
    const state = gameStore.getState();
    const id = state.selectedActorId;
    const world = state.worldState;
    const from = id && world?.characters[id]?.position;
    if (!id || !from || world?.progress.status !== 'InProgress' || state.uiMode === 'graph' || blocked()) return stop();
    const wait = nextStep - performance.now();
    if (wait > 0) {
      timer = window.setTimeout(() => { timer = undefined; void pump(); }, Math.ceil(wait));
      return;
    }
    const current = intent;
    let connector: string | undefined;
    let dx = 0;
    if ('connector' in current) connector = current.connector;
    else if ('target' in current) dx = Math.max(-STEP, Math.min(STEP, current.target - from.x));
    else if (current.direction === 'left' || current.direction === 'right') dx = current.direction === 'left' ? -STEP : STEP;
    else connector = verticalConnector(current.direction)?.id;
    if (!connector && Math.abs(dx) < 1) { intent = undefined; return; }

    pending = true;
    nextStep = performance.now() + STEP_MS;
    if (state.uiMode !== 'micro') state.setUiMode('micro');
    if (connector) await state.traverseSelectedConnector(connector);
    else await state.moveSelectedActor(dx, 0);
    pending = false;
    const after = gameStore.getState();
    const to = after.worldState?.characters[id]?.position;
    if (after.selectedActorId !== id || !to || after.uiMode !== 'micro') return stop();
    if (to.y !== from.y) {
      const motion = after.sceneMotions[id];
      if (motion) nextStep = motion.startedAt + motion.durationMs;
      else if (to.y > from.y) nextStep = performance.now() + fallDuration(to.y - from.y);
    }
    if (current === intent && (connector || ('once' in current && current.once) || to.x === from.x ||
        Math.abs(to.x - from.x) > 40 || ('target' in current && (to.y !== from.y || Math.abs(current.target - to.x) < 1)))) {
      intent = undefined;
    }
    void pump();
  }

  function updateDirection() {
    const pressed = Array.from(held.values());
    const direction = stick ?? pressed[pressed.length - 1];
    if (direction) {
      intent = { direction };
      void pump();
    } else {
      intent = undefined;
      window.clearTimeout(timer);
      timer = undefined;
    }
  }
  function keyDown(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    if (!Object.hasOwnProperty.call(keys, key) || event.isComposing || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || gameStore.getState().uiMode === 'graph') return;
    if (!active || event.defaultPrevented || blocked(event.target)) return;
    event.preventDefault();
    if (event.repeat || held.has(key)) return;
    held.set(key, keys[key]);
    updateDirection();
  }
  function keyUp(event: KeyboardEvent) {
    if (held.delete(event.key.toLowerCase())) updateDirection();
  }
  function focus(event: FocusEvent) { if (blocked(event.target)) stop(); }
  function request(next: Intent) { stop(); intent = next; void pump(); }
  return {
    stop,
    enable(value: boolean) { active = value; stop(); },
    walkTo: (target: number) => request({ target }),
    step: (direction: 'left' | 'right') => request({ direction, once: true }),
    traverse: (connector: string) => request({ connector }),
    steer(direction: Direction | null) {
      if (direction === stick) return;
      stick = direction;
      updateDirection();
    },
    listen() {
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);
      window.addEventListener('blur', stop);
      window.addEventListener('focusin', focus);
      window.addEventListener('scene-context-menu', stop);
      document.addEventListener('visibilitychange', stop);
      return () => {
        stop();
        window.removeEventListener('keydown', keyDown);
        window.removeEventListener('keyup', keyUp);
        window.removeEventListener('blur', stop);
        window.removeEventListener('focusin', focus);
        window.removeEventListener('scene-context-menu', stop);
        document.removeEventListener('visibilitychange', stop);
      };
    },
  };
}

export function useSceneMovement(enabled: boolean, actorId: string | null, levelId: string | null, context?: string) {
  const mode = useGameState(s => s.uiMode);
  const movement = useMemo(movementController, []);
  const active = enabled && mode !== 'graph';
  useLayoutEffect(() => movement.listen(), [movement]);
  useLayoutEffect(() => movement.enable(active), [movement, active, actorId, levelId, context]);
  useLayoutEffect(() => { if (mode !== 'micro') movement.stop(); }, [movement, mode]);
  return movement;
}
