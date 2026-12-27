import CloseIcon from '@mui/icons-material/Close';
import { Box, Dialog, IconButton, Typography } from '@mui/material';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import type { WorldCharacter } from '../../types/backend';
import { MindGraphWorkbench } from '../panels/mindgraph/MindGraphWorkbench';

/** Measure the actual pane: it can be a small tab, a rotated phone or the full viewport. */
export function CharacterGraph({ character, levelId, compact = false }: { character: WorldCharacter; levelId: string; compact?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const recentEvents = useGameState(s => s.recentEvents);
  const currentEvents = useGameState(s => s.currentEvents);
  useLayoutEffect(() => {
    const element = host.current!;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  const mobile = size.width < 800;
  return (
    <Box ref={host} sx={{ height: '100%', minHeight: 0 }}>
      {size.width > 0 && <MindGraphWorkbench
        character={character}
        levelId={levelId}
        recentEvents={recentEvents}
        currentEvents={currentEvents}
        graphWidth={Math.max(240, size.width - (mobile ? 0 : 310))}
        graphHeight={Math.max(180, size.height - (mobile ? 120 : 80))}
        mobile={mobile}
        compact={compact}
      />}
    </Box>
  );
}

/** Keyboard graph mode also supports inspecting a target independently of the actor. */
export function MindGraphOverlay() {
  const { t } = useTranslation();
  const mode = useGameState(s => s.uiMode);
  const setMode = useGameState(s => s.setUiMode);
  const world = useGameState(s => s.worldState);
  const id = useGameState(s => s.inspectedCharacterId);
  if (mode !== 'graph') return null;
  const character = id && world?.characters[id];
  const close = () => setMode('observe');
  return (
    <Dialog open fullScreen aria-label={t('graph.workbench.aria')} onClose={close}
      slotProps={{ paper: { sx: { bgcolor: '#fff8e8' } } }}>
      <IconButton aria-label={t('inspector.close')} onClick={close}
        sx={{ position: 'absolute', top: 4, right: 4, zIndex: 5, color: '#75532e', bgcolor: '#ffe3a3', width: 44, height: 44 }}>
        <CloseIcon />
      </IconButton>
      {character && world
        ? <CharacterGraph character={character} levelId={world.level_id} />
        : <Typography sx={{ m: 'auto' }}>{t('graph.empty')}</Typography>}
    </Dialog>
  );
}
