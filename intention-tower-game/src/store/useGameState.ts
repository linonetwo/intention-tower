/**
 * Main game state store — single source of truth, driven by backend.
 *
 * All game data comes from the Rust backend via Tauri commands.
 * The frontend is a thin view layer over this store.
 */
import { createStore, useStore } from 'zustand';
import { playMetronomeEvents, stopMetronome } from '../audio/metronome';
import * as api from '../api/tauriApi';
import { t } from '../i18n';
import { storyFor } from '../story/runtime';
import { presentationId } from '../data/levels/allLevels';
import type { WorldState, WorldEvent, CommandDef, SaveMeta } from '../types/backend';
import { deriveSceneMotions, type AcceptWorldOptions, type SceneMotion } from '../animation/motion';

export type Page = 'menu' | 'game';
export type UiMode = 'observe' | 'micro' | 'graph';
export interface Interaction {
  kind: 'person' | 'actions' | 'fixture' | 'tool';
  id: string;
  node?: string;
}

/** Direct movement commits room perceptions outside the tick event stream. */
function movementFeedback(before: WorldState | null, after: WorldState, movement: WorldEvent): WorldEvent[] {
  const perceptions = after.event_log.slice(before?.event_log.length ?? 0)
    .filter(event => 'RoomMemoryChanged' in event).reverse();
  return [...perceptions, movement];
}

interface GameState {
  // Navigation
  page: Page;

  // Level
  currentLevelId: string | null;

  // Backend-driven world state
  worldState: WorldState | null;
  sceneMotions: Record<string, SceneMotion>;

  // Selection
  selectedActorId: string | null;
  selectedTargetId: string | null;
  inspectedCharacterId: string | null; // for mind graph viewer

  // Commands
  availableCommands: CommandDef[];
  interaction: Interaction | null;

  // Events (newest first)
  recentEvents: WorldEvent[];
  currentEvents: WorldEvent[];

  // Tick loop
  tickIntervalId: number | null;

  // Save/Load
  saves: SaveMeta[];

  // UI state
  uiMode: UiMode;
  autoStepOnCommand: boolean;
  loading: boolean;
  sceneNotebookOpen: boolean;
  error: string | null;
}

interface GameActions {
  acceptWorld: (state: WorldState, events?: WorldEvent[], options?: AcceptWorldOptions) => void;
  setPage: (page: Page) => void;
  loadLevel: (levelId: string) => Promise<void>;
  selectActor: (id: string | null) => void;
  selectTarget: (id: string | null) => void;
  inspectCharacter: (id: string | null) => void;
  openInteraction: (kind: Interaction['kind'], id: string) => void;
  closeInteraction: () => void;
  speak: (node: string) => void;
  setUiMode: (mode: UiMode) => void;
  setAutoStepOnCommand: (enabled: boolean) => void;
  refreshCommands: () => Promise<void>;
  takeItem: (itemId: string) => Promise<void>;
  equipItem: (itemId: string | null) => Promise<void>;
  useHeldItemOn: (targetId: string | null) => Promise<void>;
  executeCommand: (commandId: string, targetId?: string | null) => Promise<void>;
  toggleCommand: (commandId: string) => Promise<void>;
  stepTick: () => Promise<void>;
  moveSelectedActor: (deltaX: number, deltaY: number) => Promise<void>;
  setSelectedPosture: (posture: 'standing' | 'sitting') => Promise<void>;
  traverseSelectedConnector: (connectorId: string) => Promise<void>;
  doTick: () => Promise<void>;
  setTimeSpeed: (speed: number) => Promise<void>;
  startTickLoop: () => void;
  stopTickLoop: () => void;
  // Save/Load
  saveGame: (slot?: string) => Promise<void>;
  loadSave: (slot: string) => Promise<void>;
  refreshSaves: () => Promise<void>;
  deleteSave: (slot: string) => Promise<void>;
  clearError: () => void;
  reset: () => void;
}

export type GameStore = GameState & GameActions;
let commandsRequest = 0;
let itemInput = Promise.resolve();

// Resolve the next tap against the preceding tap's committed hand and queue.
function itemTurn(action: () => Promise<void>) {
  itemInput = itemInput.then(action).catch(err => {
    gameStore.setState({ error: t('app.error.executeCommand', { message: String(err) }) });
  });
  return itemInput;
}

async function changeInventory(action: (actor: string) => Promise<WorldState>) {
  const { selectedActorId, acceptWorld, refreshCommands } = gameStore.getState();
  if (!selectedActorId) return;
  acceptWorld(await action(selectedActorId));
  await refreshCommands();
}

async function toggleAction(command: CommandDef, target: string | null) {
  const { worldState, selectedActorId, executeCommand, acceptWorld } = gameStore.getState();
  if (!selectedActorId) return;
  const targetId = command.targeting === 'NoTarget' ? null : target;
  const queued = worldState?.pending_commands.some(c =>
    c.command_id === command.command_id && c.actor_id === selectedActorId && c.target_id === targetId);
  if (!queued) return executeCommand(command.command_id, targetId);
  try {
    await api.cancelPendingCommand(command.command_id, selectedActorId, targetId);
    acceptWorld(await api.snapshot());
  } catch (err) {
    gameStore.setState({ error: t('app.error.executeCommand', { message: String(err) }) });
  }
}

function pickInitialSelection(state: WorldState): {
  actorId: string | null;
  targetId: string | null;
  inspectId: string | null;
} {
  const ids = Object.keys(state.characters).sort((a, b) => a.localeCompare(b));
  if (ids.length === 0) return { actorId: null, targetId: null, inspectId: null };
  const actorId = state.default_actor_id && state.characters[state.default_actor_id]
    ? state.default_actor_id
    : ids[0];
  const targetId = state.default_target_id && state.characters[state.default_target_id]
    ? state.default_target_id
    : ids.find((id) => id !== actorId) ?? null;
  return { actorId, targetId, inspectId: targetId ?? actorId };
}

function installSnapshot(state: WorldState, levelId: string | null) {
  commandsRequest++;
  stopMetronome();
  const initial = pickInitialSelection(state);
  gameStore.setState({
    worldState: state,
    sceneMotions: {},
    sceneNotebookOpen: false,
    currentLevelId: levelId,
    selectedActorId: initial.actorId,
    selectedTargetId: initial.targetId,
    inspectedCharacterId: initial.inspectId,
    interaction: null,
    availableCommands: [],
    uiMode: state.initial_mode ?? 'observe',
    recentEvents: [],
    currentEvents: [],
    page: 'game',
    loading: false,
  });
}

export const gameStore = createStore<GameStore>()((set, get) => ({
  // ── Initial State ──
  page: 'menu',
  currentLevelId: null,
  worldState: null,
  sceneMotions: {},
  selectedActorId: null,
  selectedTargetId: null,
  inspectedCharacterId: null,
  availableCommands: [],
  interaction: null,
  recentEvents: [],
  currentEvents: [],
  tickIntervalId: null,
  saves: [],
  uiMode: 'observe',
  autoStepOnCommand: true,
  loading: false,
  sceneNotebookOpen: false,
  error: null,

  // ── Actions ──

  acceptWorld: (state, events = [], options = {}) => {
    if (get().worldState?.level_id !== state.level_id) stopMetronome();
    else playMetronomeEvents(events, state);
    const meaningful = events.filter(event => !('TickCompleted' in event));
    const { interaction, selectedActorId, worldState: previousWorld } = get();
    let next = interaction;
    if (interaction && selectedActorId) {
      if (state.character_rooms?.[selectedActorId] !== previousWorld?.character_rooms?.[selectedActorId]) next = null;
      else for (const event of meaningful) {
        if (!('CommandExecuted' in event)) continue;
        const cmd = event.CommandExecuted;
        if (cmd.actor_id !== selectedActorId) continue;
        const node = storyFor(state.level_id)?.commands[cmd.command_id]?.reply;
        if (!node) continue;
        if (interaction.kind === 'actions' && !cmd.target_id) next = { ...interaction, node };
        else if (cmd.target_id === interaction.id) next = { kind: 'person', id: interaction.id, node };
      }
    }
    set(previous => ({
      worldState: state,
      interaction: next,
      sceneMotions: deriveSceneMotions(previous.worldState, state, events, previous.sceneMotions, performance.now(), options),
      currentEvents: previous.worldState?.tick === state.tick && previous.worldState.level_id === state.level_id
        ? [...previous.currentEvents, ...meaningful].slice(-500)
        : meaningful,
      recentEvents: [...meaningful, ...previous.recentEvents].slice(0, 500),
    }));
  },

  setPage: (page) => { if (page !== 'game') stopMetronome(); set({ page }); },

  loadLevel: async (levelId) => {
    set({ loading: true, error: null });
    try {
      const state = await api.loadLevel(levelId);
      // Immediately pause so the player can orient before time starts
      await api.setTimeSpeed(0);
      const pausedState = { ...state, time_speed: 0 as 0, paused: true };
      installSnapshot(pausedState, levelId);

      // Auto-refresh commands after loading
      await get().refreshCommands();
      // Don't start tick loop — game starts paused
    } catch (err) {
      set({ error: t('app.error.loadLevel', { message: String(err) }), loading: false });
    }
  },

  selectActor: (id) => {
    set({ selectedActorId: id, inspectedCharacterId: id, availableCommands: [], interaction: null });
    // Fire-and-forget refresh
    get().refreshCommands();
  },

  selectTarget: (id) => {
    set({ selectedTargetId: id, inspectedCharacterId: id ?? get().selectedActorId, availableCommands: [], interaction: null });
    get().refreshCommands();
  },

  inspectCharacter: (id) => {
    set({ inspectedCharacterId: id });
  },

  openInteraction: (kind, id) => {
    set({ interaction: { kind, id }, availableCommands: [],
      ...(kind !== 'fixture' && { selectedTargetId: id, inspectedCharacterId: id }) });
    void get().refreshCommands();
  },
  closeInteraction: () => set({ interaction: null }),
  speak: node => set(s => s.interaction ? {
    interaction: node === '@end' ? null : { ...s.interaction, node: node === '@start' ? undefined : node },
  } : {}),

  setUiMode: (mode) => {
    set({ uiMode: mode });
  },

  setAutoStepOnCommand: (enabled) => {
    set({ autoStepOnCommand: enabled });
  },

  refreshCommands: async () => {
    const request = ++commandsRequest;
    const { selectedActorId, selectedTargetId, worldState } = get();
    if (!selectedActorId || worldState?.progress.status !== 'InProgress') {
      set({ availableCommands: [] });
      return;
    }
    try {
      const cmds = await api.listCommands(selectedActorId, selectedTargetId);
      if (request === commandsRequest) set({ availableCommands: cmds });
    } catch {
      if (request === commandsRequest) set({ availableCommands: [] });
    }
  },

  takeItem: itemId => itemTurn(() => {
    get().closeInteraction();
    return changeInventory(actor => api.takeItem(actor, itemId));
  }),
  equipItem: itemId => itemTurn(() => {
    get().closeInteraction();
    return changeInventory(actor => api.equipItem(actor, itemId));
  }),

  useHeldItemOn: targetId => itemTurn(async () => {
    const { selectedActorId, worldState } = get();
    if (!selectedActorId || !worldState) return;
    const held = worldState.left_hand[selectedActorId];
    if (!held) return;
    if (presentationId(worldState.level_id) !== 'pavlov' && targetId) {
      set({ selectedTargetId: targetId, inspectedCharacterId: targetId, availableCommands: [], interaction: null });
      const available = await api.listCommands(selectedActorId, targetId);
      const current = get();
      if (current.selectedActorId !== selectedActorId || current.selectedTargetId !== targetId ||
          current.worldState?.level_id !== worldState.level_id) return;
      commandsRequest++;
      const choices = available.filter(cmd => cmd.item_id === held
        && (cmd.targeting !== 'NoTarget' || targetId === selectedActorId));
      const direct = choices.length === 1;
      const reply = direct && storyFor(worldState.level_id)?.commands[choices[0].command_id]?.reply;
      set({ availableCommands: available, interaction: direct && !reply ? null : { kind: 'tool', id: targetId } });
      if (direct) await toggleAction(choices[0], targetId);
      return;
    }
    const targeting = targetId === null ? 'NoTarget' : 'RequiresTarget';
    const command = worldState.command_defs.find(c => c.item_id === held && c.targeting === targeting);
    if (!command) return;
    if (targetId) set({ selectedTargetId: targetId, inspectedCharacterId: targetId });
    await toggleAction(command, targetId);
  }),

  executeCommand: async (commandId, targetId = get().selectedTargetId) => {
    const { selectedActorId, autoStepOnCommand, worldState } = get();
    if (!selectedActorId || worldState?.progress.status !== 'InProgress') return;
    try {
      const events = await api.executeCommand(commandId, selectedActorId, targetId);
      // After executing/queueing, refresh the full state
      const state = await api.snapshot();
      get().acceptWorld(state, events);
      if (state.progress.status !== 'InProgress') {
        get().stopTickLoop();
        set({ availableCommands: [] });
      }

      // Auto-step: if paused and autoStep is on, advance one tick so the
      // player immediately sees the effect of the command.
      const ws = get().worldState;
      if (autoStepOnCommand && ws?.paused && ws.progress.status === 'InProgress') {
        await get().stepTick();
      }

      await get().refreshCommands();
    } catch (err) {
      set({ error: t('app.error.executeCommand', { message: String(err) }) });
    }
  },

  toggleCommand: async (commandId) => {
    const { availableCommands, selectedTargetId } = get();
    const command = availableCommands.find(cmd => cmd.command_id === commandId);
    if (command) await toggleAction(command, selectedTargetId);
  },

  stepTick: async () => {
    try {
      const events = await api.stepTick();
      const state = await api.snapshot();
      get().acceptWorld(state, events);
      if (state.progress.status !== 'InProgress') {
        get().stopTickLoop();
        set({ availableCommands: [] });
        return;
      }
      await get().refreshCommands();
    } catch (err) {
      set({ error: t('app.error.executeCommand', { message: String(err) }) });
    }
  },

  moveSelectedActor: async (deltaX, deltaY) => {
    const { selectedActorId, uiMode, worldState } = get();
    if (!selectedActorId || uiMode !== 'micro' || worldState?.progress.status !== 'InProgress') {
      return;
    }
    try {
      const event = await api.moveCharacter(selectedActorId, deltaX, deltaY);
      const state = await api.snapshot();
      get().acceptWorld(state, movementFeedback(get().worldState, state, event));
      // Terminals depend on proximity; other room-local actions change at a seam.
      if (state.scene?.layered_world || worldState.character_rooms?.[selectedActorId] !== state.character_rooms?.[selectedActorId]) await get().refreshCommands();
    } catch (err) {
      set({ error: t('app.error.moveCharacter', { message: String(err) }) });
    }
  },

  setSelectedPosture: async (posture) => {
    const id = get().selectedActorId;
    if (!id || get().worldState?.progress.status !== 'InProgress') return;
    try {
      await api.setCharacterPosture(id, posture);
      get().acceptWorld(await api.snapshot());
    } catch (err) { set({ error: t('app.error.moveCharacter', { message: String(err) }) }); }
  },

  traverseSelectedConnector: async (connectorId) => {
    const id = get().selectedActorId;
    if (!id || get().worldState?.progress.status !== 'InProgress') return;
    const before = get().worldState!;
    const connector = before.scene?.connectors.find(candidate => candidate.id === connectorId);
    const from = before.characters[id].position;
    const fromPlatform = before.scene?.platforms.find(platform => platform.id === connector?.from_platform);
    const toPlatform = before.scene?.platforms.find(platform => platform.id === connector?.to_platform);
    const supportedBy = (platform: typeof fromPlatform) => platform && platform.y === from.y && from.x >= platform.x_min && from.x <= platform.x_max;
    const entryX = supportedBy(fromPlatform) ? connector!.from_x : supportedBy(toPlatform) ? connector!.to_x : undefined;
    try {
      const event = await api.traverseConnector(id, connectorId);
      const state = await api.snapshot();
      get().acceptWorld(state, movementFeedback(before, state, event), connector && entryX !== undefined ? { traversal: { characterId: id, kind: connector.kind, from, via: { x: entryX, y: from.y }, to: state.characters[id].position } } : {});
    } catch (err) { set({ error: t('app.error.moveCharacter', { message: String(err) }) }); }
  },

  doTick: async () => {
    // Skip tick when paused
    const ws = get().worldState;
    if (ws?.paused || ws?.time_speed === 0 || ws?.progress.status !== 'InProgress') return;
    try {
      const dt = 0.5 * Math.max(1, ws?.time_speed ?? 1);
      const events = await api.tick(dt);
      const state = await api.snapshot();
      get().acceptWorld(state, events);
      if (state.progress.status !== 'InProgress') {
        get().stopTickLoop();
        set({ availableCommands: [] });
      }
    } catch {
      // Silently ignore tick errors (e.g. during unmount)
    }
  },

  setTimeSpeed: async (speed) => {
    if (speed > 0 && get().worldState?.progress.status !== 'InProgress') return;
    try {
      await api.setTimeSpeed(speed);
      const state = await api.snapshot();
      get().acceptWorld(state);
      if (speed === 0) {
        get().stopTickLoop();
      } else {
        get().startTickLoop();
      }
    } catch (err) {
      set({ error: t('app.error.setSpeed', { message: String(err) }) });
    }
  },

  startTickLoop: () => {
    const existing = get().tickIntervalId;
    if (existing != null) return;
    const ws = get().worldState;
    if (ws?.paused || ws?.time_speed === 0 || ws?.progress.status !== 'InProgress') return;
    const id = window.setInterval(() => {
      get().doTick();
    }, 500) as unknown as number;
    set({ tickIntervalId: id });
  },

  stopTickLoop: () => {
    const id = get().tickIntervalId;
    if (id != null) {
      window.clearInterval(id);
      set({ tickIntervalId: null });
    }
  },

  // ── Save / Load ──

  saveGame: async (slot?: string) => {
    const levelId = get().currentLevelId ?? 'unknown';
    const tick = get().worldState?.tick ?? 0;
    const slotName = slot ?? `${levelId}-tick${tick}`;
    try {
      await api.saveGame(slotName);
      await get().refreshSaves();
    } catch (err) {
      set({ error: t('app.error.save', { message: String(err) }) });
    }
  },

  loadSave: async (slot: string) => {
    set({ loading: true, error: null });
    try {
      const state = await api.loadSave(slot);
      installSnapshot(state, state.level_id || slot.split('-tick')[0] || null);
      await get().refreshCommands();
      if (state.progress.status === 'InProgress') get().startTickLoop();
    } catch (err) {
      set({ error: t('app.error.loadSave', { message: String(err) }), loading: false });
    }
  },

  refreshSaves: async () => {
    try {
      const saves = await api.listSaves();
      set({ saves });
    } catch {
      set({ saves: [] });
    }
  },

  deleteSave: async (slot: string) => {
    try {
      await api.deleteSave(slot);
      await get().refreshSaves();
    } catch (err) {
      set({ error: String(err) });
    }
  },

  clearError: () => set({ error: null }),

  reset: () => {
    commandsRequest++;
    stopMetronome();
    get().stopTickLoop();
    set({
      page: 'menu',
      interaction: null,
      currentLevelId: null,
      worldState: null,
      sceneMotions: {},
      sceneNotebookOpen: false,
      selectedActorId: null,
      selectedTargetId: null,
      inspectedCharacterId: null,
      availableCommands: [],
      recentEvents: [],
      currentEvents: [],
      saves: [],
      uiMode: 'observe',
      autoStepOnCommand: true,
      loading: false,
      error: null,
    });
  },
}));

/**
 * Typed React hook for reading game state.
 * Uses createStore + useStore pattern to ensure selector types are inferred correctly.
 */
export function useGameState<T>(selector: (state: GameStore) => T): T {
  return useStore(gameStore, selector);
}
