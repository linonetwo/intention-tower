import React from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ReplayIcon from '@mui/icons-material/Replay';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import HomeIcon from '@mui/icons-material/Home';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { allLevels } from '../../data/levels/allLevels';
import { translateLabel } from '../../i18n';
import { episodeFeedback, presentEvent, waveObservationEnded } from '../hud/eventPresentation';
import { WaveGestureOutcome } from './WaveGestureOutcome';
import { BakeryBook } from '../hud/BakeryBook';
import { CampRoll } from '../hud/CampRoll';
import { CourtNote } from '../hud/CourtNote';
import { GuildNote } from '../hud/GuildNote';
import { InkBook } from '../hud/InkBook';
import { WaysideNote } from '../hud/WaysideNote';

/** Terminal level result. It deliberately cannot be dismissed into a frozen game. */
export const LevelOutcomeOverlay: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const worldState = useGameState((state) => state.worldState);
  const currentLevelId = useGameState((state) => state.currentLevelId);
  const loadLevel = useGameState((state) => state.loadLevel);
  const reset = useGameState((state) => state.reset);
  const status = worldState?.progress.status ?? 'InProgress';
  const roofMended = status === 'Won' && !!worldState?.wayside?.repair;
  const repairActor = worldState?.wayside?.repair?.actor_id;
  const repairMotion = useGameState(s => repairActor ? s.sceneMotions[repairActor] : undefined);
  const [shownMotion, setShownMotion] = React.useState<typeof repairMotion>();
  const revealAfterPatch = roofMended && repairMotion && (repairMotion.clip === 'patch' || repairMotion.destinationTravel?.arrival === 'patch');
  React.useEffect(() => {
    if (!revealAfterPatch || !repairMotion) return;
    const end = repairMotion.startedAt + repairMotion.durationMs + (repairMotion.destinationTravel ? 850 : 0);
    const timer = window.setTimeout(() => setShownMotion(repairMotion), Math.max(0, end - performance.now()));
    return () => window.clearTimeout(timer);
  }, [revealAfterPatch, repairMotion]);
  const observationEnded = status === 'Lost' && waveObservationEnded(currentLevelId, worldState?.progress.outcome_label);
  const inkEnded = status === 'Won' && currentLevelId === 'consumerism-magic' && worldState?.progress.objectives.some(o => o.objective_id === 'ink-return' && o.completed);
  const guildEnded = status === 'Won' && currentLevelId === 'ideology' && worldState?.progress.objectives.some(o => o.objective_id === 'guild-revised-answer' && o.completed);
  const courtEnded = status === 'Won' && currentLevelId === 'face-saving' && worldState?.progress.objectives.some(o => o.objective_id === 'court-final-recess' && o.completed);
  const campChoiceChanged = currentLevelId === 'chen-sheng-uprising' && status === 'Won' &&
    worldState?.progress.objectives.some(o => o.objective_id === 'camp-changed-choice' && o.completed);
  const receipts = !worldState || status === 'InProgress' ? [] : Object.values(worldState.characters).flatMap(character => {
    return (character.mind_graph.action_episodes ?? []).flatMap(episode => {
      if (episode.executed_at !== worldState.progress.completed_at_tick) return [];
      const feedback = episodeFeedback(episode, character.label, worldState);
      return feedback ? [{ id: `${character.id}:${episode.action_id}`, text: feedback.text }] : [];
    });
  });
  if (worldState && status === 'Won' && currentLevelId === 'trigger-addiction') {
    const erase = worldState.event_log.find(event => 'LayeredWorldChanged' in event && event.LayeredWorldChanged.kind === 'board-piece-erased');
    if (erase) receipts.push({ id: 'board-piece-erased', text: presentEvent(erase, worldState).text });
  }
  if (worldState && status === 'Won' && currentLevelId === 'illusion-trap') {
    const actor = worldState.scene?.layered_world?.initially_immersed_actor_id;
    const observation = actor && worldState.layered_world?.[actor]?.observations['waking-room'];
    if (observation && observation.item_id === 'real-danger' && observation.depth === 0 && !observation.is_virtual)
      receipts.push({ id: observation.id, text: t('illusion.alarmReceipt', { tick: observation.observed_at_tick, fact: translateLabel(observation.fact) }) });
  }
  const currentIndex = allLevels.findIndex((level) => level.id === currentLevelId);
  const nextLevel = status === 'Won' && currentIndex >= 0 ? allLevels[currentIndex + 1] : undefined;

  const goToMenu = () => {
    reset();
    navigate('/');
  };

  const replay = async () => {
    if (currentLevelId) await loadLevel(currentLevelId);
  };

  const continueToNext = async () => {
    if (nextLevel) await loadLevel(nextLevel.id);
  };

  return (
    <Dialog
      open={status !== 'InProgress' && (!revealAfterPatch || shownMotion === repairMotion)}
      disableEscapeKeyDown
      aria-labelledby="level-outcome-title"
      PaperProps={{
        sx: {
          width: 'min(92vw, 480px)',
          bgcolor: 'rgba(255,248,232,0.98)',
          backgroundImage: 'linear-gradient(145deg, rgba(154,113,62,0.14), rgba(255,248,232,0.94))',
          border: `1px solid ${observationEnded ? '#8c9ca4' : status === 'Won' ? 'rgba(101,212,138,0.6)': 'rgba(239,83,80,0.55)'}`,
        },
      }}
    >
      <DialogTitle id="level-outcome-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, pb: 1 }}>
        {status === 'Won'
          ? <CheckCircleOutlineIcon sx={{ color: '#65d48a', fontSize: 34 }} />
          : observationEnded ? <VisibilityOutlinedIcon sx={{ color: '#54707d', fontSize: 34 }} /> : <ErrorOutlineIcon sx={{ color: '#ef5350', fontSize: 34 }} />}
        <Box>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>
            {t(roofMended ? 'wayside.title' : inkEnded ? 'ink.title' : guildEnded ? 'guild.title' : courtEnded ? 'court.conclusion' : campChoiceChanged ? 'camp.conclusion' : observationEnded ? 'wave.observationComplete' : status === 'Won' ? 'outcome.won' : 'outcome.lost')}
          </Typography>
          <Typography sx={{ fontSize: 11, color: '#8d93aa' }}>
            {translateLabel(worldState?.level_label ?? currentLevelId ?? '')} · T{worldState?.progress.completed_at_tick ?? worldState?.tick ?? 0}
          </Typography>
        </Box>
      </DialogTitle>
      <DialogContent>
        {roofMended && worldState && <WaysideNote world={worldState} closing />}
        {inkEnded && worldState && <InkBook world={worldState} closing />}
        {guildEnded && worldState && <GuildNote world={worldState} closing />}
        {courtEnded && worldState && <CourtNote world={worldState} closing />}
        {worldState && currentLevelId === 'chen-sheng-uprising' && <CampRoll world={worldState} closing />}
        {worldState && currentLevelId === 'crowd' && <BakeryBook world={worldState} />}
        {worldState && currentLevelId === 'the-wave' && status !== 'InProgress' && <WaveGestureOutcome world={worldState} />}
        {receipts.map(receipt => <Typography key={receipt.id} data-testid="outcome-body-receipt" sx={{ fontSize: 14, color: '#355b43', fontWeight: 700, mb: 1 }}>{receipt.text}</Typography>)}
        <Typography sx={{ fontSize: 13, color: '#6f7179', lineHeight: 1.7 }}>
          {status === 'Won'
            ? t(roofMended ? 'wayside.end' : inkEnded ? 'ink.end' : guildEnded ? 'guild.end' : courtEnded ? 'court.conclusionNote' : campChoiceChanged ? 'camp.conclusionNote' : 'outcome.wonDescription')
            : (translateLabel(worldState?.progress.outcome_label ?? '') || t('outcome.lostDescription'))}
        </Typography>
      </DialogContent>
      <DialogActions sx={{ p: 2, pt: 0, flexWrap: 'wrap', gap: 0.75 }}>
        <Button onClick={goToMenu} startIcon={<HomeIcon />} color="inherit">
          {t('outcome.menu')}
        </Button>
        <Button onClick={() => void replay()} startIcon={<ReplayIcon />} color="inherit">
          {t(observationEnded ? 'wave.repeatObservation' : 'outcome.retry')}
        </Button>
        {nextLevel && (
          <Button onClick={() => void continueToNext()} startIcon={<SkipNextIcon />} variant="contained">
            {t('outcome.next')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
