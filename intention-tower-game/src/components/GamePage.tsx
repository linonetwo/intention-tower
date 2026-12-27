import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Box, Snackbar, Alert } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useGameState, gameStore } from '../store/useGameState';
import { progressStore } from '../store/useLevelProgress';

// HUD components
import { TimeControlsHud, type HudPanel } from './hud/TimeControlsHud';
import { ActorStatusBar } from './hud/ActorStatusBar';
import { EventStrip } from './hud/EventStrip';
import { DialogueBox } from './hud/DialogueBox';
import { LabControls } from './hud/LabControls';
import { ObjectiveHud } from './hud/ObjectiveHud';

// Overlay components
import { MindGraphOverlay } from './overlay/MindGraphOverlay';
import { SceneContextMenu } from './overlay/SceneContextMenu';
import { LevelOutcomeOverlay } from './overlay/LevelOutcomeOverlay';

// Scene
import { GameScene } from './scene/GameScene';

// Tutorial
import { TutorialGuidePanel } from './panels/TutorialGuidePanel';

// Hooks
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useModAssets } from '../store/useModAssets';
import { useTranslation } from 'react-i18next';

export const GamePage: React.FC = () => {
  const { t } = useTranslation();
  const manifest = useModAssets(s => s.manifest);
  const artError = useModAssets(s => s.error);
  const [readyLevel, setReadyLevel] = useState<string | null>(null);
  const navigate = useNavigate();
  const worldState = useGameState((s) => s.worldState);
  const error = useGameState((s) => s.error);
  const clearError = useGameState((s) => s.clearError);
  const currentLevelId = useGameState((s) => s.currentLevelId);
  const actorId = useGameState(s => s.selectedActorId);
  const graphMode = useGameState(s => s.uiMode === 'graph');
  const [panel, setPanel] = useState<HudPanel>(null);
  const [itemsVisible, setItemsVisible] = useState(false);
  const [hints, setHints] = useState(true);
  const previousSelection = useRef({ currentLevelId, actorId });

  useEffect(() => {
    const previous = previousSelection.current;
    if (currentLevelId !== previous.currentLevelId) {
      setPanel(null);
      setItemsVisible(false);
    } else if (actorId !== previous.actorId) {
      setPanel(actorId ? 'actor' : null);
    }
    previousSelection.current = { currentLevelId, actorId };
  }, [currentLevelId, actorId]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });

  // Unified keyboard shortcuts
  useKeyboardShortcuts();

  // Track level progress
  useEffect(() => {
    if (currentLevelId) {
      progressStore.getState().markPlayed(currentLevelId);
    }
  }, [currentLevelId]);

  useEffect(() => {
    if (!manifest) return;
    const images = containerRef.current!.querySelectorAll<HTMLImageElement>('[data-testid="scene-viewport"] img');
    let current = true;
    Promise.allSettled(Array.from(images, image => image.decode())).then(() => {
      if (current) setReadyLevel(currentLevelId);
    });
    return () => { current = false; };
  }, [manifest, currentLevelId]);

  useEffect(() => {
    const tick = worldState?.tick;
    if (currentLevelId && tick != null && tick > 0) {
      progressStore.getState().updateTick(currentLevelId, tick);
    }
  }, [currentLevelId, worldState?.tick]);

  useEffect(() => {
    if (currentLevelId && worldState?.progress.status === 'Won') {
      progressStore.getState().markCompleted(currentLevelId);
    }
  }, [currentLevelId, worldState?.progress.status]);

  // Redirect if no world state
  useEffect(() => {
    if (!worldState) navigate('/');
  }, [navigate, worldState]);

  // Cleanup tick loop on unmount
  useEffect(() => {
    return () => { gameStore.getState().stopTickLoop(); };
  }, []);

  // Resize canvas to fill container
  const updateSize = useCallback(() => {
    if (containerRef.current) {
      const { clientWidth, clientHeight } = containerRef.current;
      setCanvasSize({ width: clientWidth, height: clientHeight });
    }
  }, []);

  useEffect(() => {
    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [updateSize]);

  const isLab = worldState?.level_id === 'pavlov';
  const timeControls = <TimeControlsHud panel={panel} onPanel={setPanel} hints={hints} onHints={setHints} />;

  return (
    <Box
      ref={containerRef}
      sx={{
        width: '100vw',
        height: '100dvh',
        position: 'relative',
        overflow: 'hidden',
        bgcolor: '#efe5cf',
        color: '#584431',
      }}
    >
      {!artError && (!manifest || readyLevel !== currentLevelId) &&
        <Box role="status" data-testid="scene-loading" sx={{ position: 'absolute', inset: 0, zIndex: 100, display: 'grid', placeItems: 'center', bgcolor: '#fff6de' }}>{t('app.loading')}</Box>}
      {/* ── Layer 0: world stage; safe area excludes status and dialogue HUDs ── */}
      <Box sx={{ position: 'absolute', inset: 0, zIndex: 1 }}>
        <GameScene width={canvasSize.width} height={canvasSize.height}
          itemsVisible={itemsVisible} onActorSelect={() => setPanel('actor')} />
      </Box>

      {/* ── Layer 1: HUD overlay (pointer-events: none container) ── */}
      <Box sx={{
        position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none',
        display: 'grid', gridTemplateRows: 'minmax(0, 1fr) auto', gridTemplateColumns: '100%',
        '& [data-testid="dialogue-hud"]': isLab ? {
          // At 360px: 198px inventory + 6px gap + 144px clock + two 6px margins.
          gridRow: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center',
          gap: '6px', pt: '6px', pb: 'calc(6px + env(safe-area-inset-bottom))',
          pl: 'max(6px, env(safe-area-inset-left))', pr: 'max(6px, env(safe-area-inset-right))',
          // Leave the wrapper static so the top bar stays anchored to the viewport.
          '& [data-testid="game-dock"]': { position: 'relative', inset: 'auto', flexShrink: 0 },
        } : {
          position: 'relative', gridRow: 2, boxSizing: 'border-box', marginRight: 'calc(304px + env(safe-area-inset-right))',
          minHeight: 'calc(66px + env(safe-area-inset-bottom))',
          '@media (max-width: 700px)': {
            marginRight: 0, pb: 'calc(66px + env(safe-area-inset-bottom))',
            maxHeight: 'calc(30dvh + 66px + env(safe-area-inset-bottom))',
          },
        },
        // Keep command choices mounted; history belongs only to the log panel.
        '& [data-testid="dialogue-events"]': { display: 'none' },
        '@media (max-width: 660px)': {
          '&:has([data-testid="tutorial-guide"]) > [data-testid="objective-hud"]': { display: 'none' },
        },
        '&:has([data-testid="actor-panel"]) [data-testid="tutorial-spotlight"]': {
          boxShadow: '0 0 0 3px #ffbd41, 0 0 16px 3px #ffdd77 !important',
        },
      }}>
        {!isLab && timeControls}
        {!graphMode && panel === 'actor' && <ActorStatusBar itemsVisible={itemsVisible}
          onItemsVisible={setItemsVisible} onClose={() => setPanel(null)} />}
        {panel === 'log' && <EventStrip onClose={() => setPanel(null)} />}
        <ObjectiveHud />
        {isLab
          ? <Box data-testid="dialogue-hud" data-expanded="true">
              <LabControls />
              {timeControls}
            </Box>
          : <DialogueBox />}
        <TutorialGuidePanel enabled={hints} />
      </Box>

      {/* ── Layer 2: Graph overlay (when graph mode active) ── */}
      <MindGraphOverlay />

      {/* ── Layer 3: Context menus ── */}
      {!isLab && <SceneContextMenu />}

      {/* ── Terminal level result ── */}
      <LevelOutcomeOverlay />

      {/* ── Error snackbar ── */}
      <Snackbar
        open={!!error}
        autoHideDuration={5000}
        onClose={clearError}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity="error" onClose={clearError} sx={{ width: '100%' }}>
          {error}
        </Alert>
      </Snackbar>
    </Box>
  );
};
