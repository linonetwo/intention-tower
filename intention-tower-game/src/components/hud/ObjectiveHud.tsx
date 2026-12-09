import React, { useMemo, useState } from 'react';
import {
  Box, Chip, Collapse, IconButton, LinearProgress, Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { translateLabel } from '../../i18n';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { waveObservationEnded } from './eventPresentation';
import { BakeryBook } from './BakeryBook';
import { CampRoll } from './CampRoll';
import { CourtNote } from './CourtNote';
import { GuildNote } from './GuildNote';
import { InkBook } from './InkBook';
import { WaysideNote } from './WaysideNote';

/** Compact, backend-driven checklist shared by every level. */
export const ObjectiveHud: React.FC = () => {
  const { t } = useTranslation();
  const layout = useResponsiveLayout();
  const progress = useGameState((state) => state.worldState?.progress);
  const bakery = useGameState(({ worldState }) => worldState?.level_id === 'crowd' ? worldState : null);
  const camp = useGameState(({ worldState }) => worldState?.level_id === 'chen-sheng-uprising' ? worldState : null);
  const court = useGameState(({ worldState }) => worldState?.level_id === 'face-saving' ? worldState : null);
  const guild = useGameState(({ worldState }) => worldState?.level_id === 'ideology' ? worldState : null);
  const ink = useGameState(({ worldState }) => worldState?.level_id === 'consumerism-magic' ? worldState : null);
  const wayside = useGameState(({ worldState }) => worldState?.wayside ? worldState : null);
  const ended = useGameState(({ worldState }) => worldState?.progress.status === 'Lost' && waveObservationEnded(worldState.level_id, worldState.progress.outcome_label));
  const remaining = useGameState(({ worldState: world }) => {
    if (world?.level_id !== 'the-wave' || world.progress.status !== 'InProgress') return null;
    const at = world.dismissed_groups?.['the-wave'];
    const rule = world.progress.failure_rules?.find(r => r.rule_id === 'observation-window-ended')?.condition;
    return at != null && rule?.type === 'ticksAfterGroupDismissal' && typeof rule.minTicks === 'number'
      ? Math.max(0, at + rule.minTicks - world.tick) : null;
  });
  const notebookOpen = useGameState((state) => state.sceneNotebookOpen);
  const [expanded, setExpanded] = useState(false);

  const counts = useMemo(() => {
    const required = progress?.objectives.filter((objective) => objective.required) ?? [];
    return {
      completed: required.filter((objective) => objective.completed).length,
      total: required.length,
    };
  }, [progress]);

  if (notebookOpen || !progress || ended || counts.total === 0) return null;

  const ratio = counts.total > 0 ? (counts.completed / counts.total) * 100 : 0;

  return (
    <Box
      data-testid="objective-hud"
      sx={{
        position: 'absolute',
        top: 68,
        right: 8,
        width: layout.isMobile ? 'min(240px, 65vw)' : 280,
        bgcolor: 'rgba(255,248,232,0.94)',
        backdropFilter: 'blur(8px)',
        border: '1px solid rgba(154,113,62,0.42)',
        borderRadius: 1.5,
        pointerEvents: 'auto',
        overflow: 'hidden',
        zIndex: 13,
      }}
    >
      <Box
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setExpanded(value => !value); } }}
        sx={{ display: 'flex', minHeight: 44, alignItems: 'center', gap: 0.75, px: 1.25, py: 0.25, cursor: 'pointer' }}
      >
        <Typography sx={{ flex: 1, fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>
          {t('objective.title')}
        </Typography>
        <Chip
          label={t('objective.progress', counts)}
          size="small"
          sx={{ height: 18, fontSize: 9, bgcolor: 'rgba(154,113,62,0.18)' }}
        />
        <IconButton size="small" aria-label={t('objective.toggle')} sx={{ p: 0.15, color: '#57412b' }}>
          <ExpandMoreIcon
            sx={{ fontSize: 16, transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
          />
        </IconButton>
      </Box>
      <LinearProgress
        variant="determinate"
        value={ratio}
        sx={{ height: 2, bgcolor: 'rgba(149,112,64,0.05)', '& .MuiLinearProgress-bar': { bgcolor: '#8c9c56' } }}
      />
      <Collapse in={expanded}>
        <Box sx={{ px: 1.25, py: 0.8, display: 'flex', flexDirection: 'column', gap: 0.65, maxHeight: '20dvh', overflowY: 'auto' }}>
          {progress.objectives.map((objective) => (
            <Box key={objective.objective_id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.65 }}>
              {objective.completed
                ? <CheckCircleIcon sx={{ mt: 0.1, fontSize: 15, color: '#567044' }} />
                : <RadioButtonUncheckedIcon sx={{ mt: 0.1, fontSize: 15, color: '#786044' }} />}
              <Typography
                data-testid={`objective-label-${objective.objective_id}`}
                sx={{
                  fontSize: 10.5,
                  lineHeight: 1.45,
                  color: objective.completed ? '#567044' : '#57412b',
                  textDecoration: objective.completed ? 'line-through' : 'none',
                }}
              >
                {translateLabel(objective.label)}
                {!objective.required && ` · ${t('objective.optional')}`}
              </Typography>
            </Box>
          ))}
        </Box>
      </Collapse>
      {bakery && <BakeryBook world={bakery} compact />}
      {camp && camp.progress.status === 'InProgress' && <CampRoll world={camp} />}
      {court && court.progress.status === 'InProgress' && <CourtNote world={court} />}
      {guild && guild.progress.status === 'InProgress' && <GuildNote world={guild} />}
      {ink?.progress.status === 'InProgress' && <InkBook world={ink} />}
      {wayside?.progress.status === 'InProgress' && <WaysideNote world={wayside} />}
      {remaining != null && <Typography data-testid="wave-observation-remaining" sx={{ px: 1.25, py: .65, fontSize: 12, color: '#594628' }}>
        {t('wave.observationRemaining', { remaining })}
      </Typography>}
    </Box>
  );
};
