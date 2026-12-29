/**
 * useKeyboardShortcuts — unified keyboard shortcut handler.
 * Dispatches keys based on current UiMode (observe / micro / graph).
 */
import { useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { gameStore } from '../store/useGameState';
import type { UiMode } from '../store/useGameState';
import { modAssetsStore } from '../store/useModAssets';
import { inventorySlots } from '../store/inventory';
import { previewLevel } from '../studio/preview';

/**
 * Mode-cycle order: observe → micro → graph → observe
 */
const MODE_CYCLE: UiMode[] = ['observe', 'micro', 'graph'];

export function useKeyboardShortcuts() {
  const navigate = useNavigate();

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Keep typing, browser shortcuts and IME input out of gameplay controls.
    const editable = e.target instanceof Element ? e.target.closest('[contenteditable]') : null;
    if (
      e.defaultPrevented || e.isComposing ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      (editable !== null && editable.getAttribute('contenteditable') !== 'false')
    ) return;

    const key = e.key.toLowerCase();
    const intentionalModifiedShortcut =
      (!e.altKey && (e.ctrlKey || e.metaKey) && (key === 's' || (e.shiftKey && key === 'r'))) ||
      (!e.ctrlKey && !e.metaKey && e.altKey && (key === 'arrowleft' || key === 'arrowright'));
    if ((e.ctrlKey || e.metaKey || e.altKey) && !intentionalModifiedShortcut) return;
    const state = gameStore.getState();
    const { uiMode } = state;

    // ── Global shortcuts (all modes) ──

    // Q controls the currently selected character; switching mode never selects another actor.
    if (key === 'q') {
      e.preventDefault();
      if (!e.repeat) state.setUiMode(uiMode === 'micro' ? 'observe' : 'micro');
      return;
    }

    if (key === 'escape') {
      if (state.interaction) {
        state.closeInteraction();
      } else if (uiMode === 'graph') {
        state.setUiMode('observe');
      } else {
        state.reset();
        navigate('/');
      }
      return;
    }

    // Tab: cycle mode
    if (key === 'tab') {
      e.preventDefault();
      const idx = MODE_CYCLE.indexOf(uiMode);
      const next = MODE_CYCLE[(idx + 1) % MODE_CYCLE.length];
      state.setUiMode(next);
      return;
    }

    // F1/F2/F3: direct mode switch
    if (key === 'f1') { e.preventDefault(); state.setUiMode('observe'); return; }
    if (key === 'f2') { e.preventDefault(); state.setUiMode('micro'); return; }
    if (key === 'f3') { e.preventDefault(); state.setUiMode('graph'); return; }

    // Space → toggle pause (all modes)
    if (key === ' ') {
      e.preventDefault();
      const speed = state.worldState?.time_speed ?? 1;
      state.setTimeSpeed(speed === 0 ? 1 : 0);
      return;
    }

    // Ctrl+S → quick save
    if ((e.ctrlKey || e.metaKey) && key === 's') {
      e.preventDefault();
      if (!previewLevel) state.saveGame();
      return;
    }

    // Ctrl+Shift+R → reload mod textures
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 'r') {
      e.preventDefault();
      void modAssetsStore.getState().reload();
      return;
    }

    // Alt+Left/Right: switch actor
    if (e.altKey && (key === 'arrowleft' || key === 'arrowright')) {
      e.preventDefault();
      const ws = state.worldState;
      if (!ws) return;
      const charIds = Object.keys(ws.characters).filter(id => !ws.scene?.confined_characters?.[id]);
      if (charIds.length === 0) return;
      const currentIdx = charIds.indexOf(state.selectedActorId ?? '');
      const delta = key === 'arrowright' ? 1 : -1;
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + delta + charIds.length) % charIds.length;
      // Reselecting the same actor would replace the inspected subject.
      if (nextIdx !== currentIdx) state.selectActor(charIds[nextIdx]);
      return;
    }

    const { worldState: world, selectedActorId: actor } = state;
    if (uiMode !== 'graph' && world && actor && /^[1-9]$/.test(key)) {
      const slots = inventorySlots(world, actor);
      if (slots.length) {
        e.preventDefault();
        const item = slots[Number(key) - 1];
        if (item && !e.repeat && world.progress.status === 'InProgress') {
          void state.equipItem(world.left_hand[actor] === item.id ? null : item.id);
        }
        return;
      }
    }

    if (/^[0-4]$/.test(key)) void state.setTimeSpeed(Number(key));
  }, [navigate]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}
