import React, { useMemo, useEffect, useRef, useState } from 'react';
import { Box, Chip, Paper, Typography, IconButton, useMediaQuery } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { eventPayload, eventType } from '../../types/backend';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { BilliObservationButton } from './BilliObservationButton';

interface GuideStep {
  id: string;
  done: boolean;
  text: string;
  /** data-tutorial attribute value to highlight */
  highlightTarget?: string;
}

const TUTORIAL_LEVELS = new Set(['pavlov', 'smart-cat', 'gosling', 'internet-addict', 'trigger-addiction', 'illusion-trap']);
export const SHORT_LANDSCAPE_QUERY = '(min-width: 600px) and (max-width: 1100px) and (max-height: 500px)';
const shortId = (id: string | null) => id?.split('/').pop() ?? '';

// CSS keyframe injected once for the tutorial highlight class
let _styleInjected = false;
function ensureHighlightStyle() {
  if (_styleInjected || typeof document === 'undefined') return;
  _styleInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    [data-tutorial] {
      transition: box-shadow 0.3s, border-color 0.3s;
    }
    .tutorial-highlight {
      animation: tutorial-pulse 1.4s ease-in-out infinite;
      outline: 2px solid rgba(255,167,38,0.8) !important;
      outline-offset: 2px;
    }
    @keyframes tutorial-pulse {
      0%   { box-shadow: 0 0 0 0 rgba(255, 167, 38, 0.7); }
      60%  { box-shadow: 0 0 0 8px rgba(255, 167, 38, 0.0); }
      100% { box-shadow: 0 0 0 0 rgba(255, 167, 38, 0.0); }
    }
  `;
  document.head.appendChild(style);
}

export const TutorialGuidePanel: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t } = useTranslation();
  const layout = useResponsiveLayout();
  const shortLandscape = useMediaQuery(SHORT_LANDSCAPE_QUERY);
  const currentLevelId = useGameState((s) => s.currentLevelId);
  const selectedActorId = useGameState((s) => s.selectedActorId);
  const selectedTargetId = useGameState((s) => s.selectedTargetId);
  const inspectedCharacterId = useGameState((s) => s.inspectedCharacterId);
  const recentEvents = useGameState((s) => s.recentEvents);
  const worldState = useGameState((s) => s.worldState);
  const uiMode = useGameState((s) => s.uiMode);
  const [expanded, setExpanded] = useState(false);
  const visible = !!currentLevelId && TUTORIAL_LEVELS.has(currentLevelId) && (embedded || uiMode !== 'graph') && (embedded || !shortLandscape);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stepEls = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => { ensureHighlightStyle(); }, []);

  const commandHistory = useMemo(() => {
    return recentEvents
      .filter((event) => eventType(event) === 'CommandExecuted')
      .map((event) => eventPayload(event).command_id as string);
  }, [recentEvents]);

  const hasRing = commandHistory.includes('ring-bell') || (worldState?.pending_commands ?? []).some((command) => command.command_id === 'ring-bell' && shortId(command.target_id) === 'dog');
  const hasFeed = commandHistory.some((id) => id.includes('feed')) || (worldState?.pending_commands ?? []).some((command) => command.command_id === 'feed' && shortId(command.target_id) === 'dog');
  const dog = Object.values(worldState?.characters ?? {}).find((character) => shortId(character.id) === 'dog');
  const cueRegistered = Object.values(dog?.mind_graph.nodes ?? {}).some((node) => node.schema_id === 'it:concept/hear-metronome');
  const foodActive = Object.values(dog?.mind_graph.nodes ?? {}).some((node) => node.schema_id === 'it:concept/see-food' && node.active);
  const objectiveDone = (id: string) => worldState?.progress.objectives.some((objective) => objective.objective_id === id && objective.completed) ?? false;
  const pairedDone = objectiveDone('pair-bell-and-food');
  const edgeDone = objectiveDone('learn-conditioned-edge');
  const responseDone = objectiveDone('verify-bell-response');
  const quietProbes = Object.values(dog?.mind_graph.conditioning_stats ?? {}).filter(stats => stats.source_schema_id === 'it:concept/hear-slow-metronome' && stats.target_schema_id === 'it:concept/salivate' && stats.trained_source_schema_id === 'it:concept/hear-metronome').reduce((sum, stats) => sum + stats.quiet_probes, 0);
  const imprintContactDone = objectiveDone('critical-period-contact');
  const imprintFollowingDone = objectiveDone('observe-imprinting');
  const imprintVerified = objectiveDone('verify-following');
  const catPaired = objectiveDone('demonstrate-button');
  const catRewarded = objectiveDone('reinforce-correct-action');
  const catAutonomous = objectiveDone('verify-cat-action');
  const catnipAutonomous = objectiveDone('verify-catnip-choice');
  const teenBaseline = objectiveDone('observe-game-choice');
  const teenStudy = objectiveDone('choose-real-study');
  const teenStable = objectiveDone('stable-real-choice');
  const guardHeld = objectiveDone('guard-holds-post');
  const guardEntered = objectiveDone('guard-enters-story');
  const boardErased = objectiveDone('board-piece-erased');
  const stayed = objectiveDone('stay-in-dream');
  const dreamer = worldState?.scene?.layered_world?.initially_immersed_actor_id;
  const dreamState = dreamer ? worldState?.layered_world?.[dreamer] : null;
  const woke = !!dreamer && dreamState?.context_id === 'waking-room' && dreamState.stack.length === 0 &&
    dreamState.transitions.some(tr => tr.kind === 'returned' && tr.to_room === 'waking-room' && !!tr.source_action_id);
  const recalled = woke || (!!dreamer && stayed && (worldState?.characters[dreamer]?.mind_graph.nodes['tp-memory-access']?.value ?? 0) > 0);
  const verifiedDanger = objectiveDone('escape-and-observe');
  const catGraph = worldState?.characters['cat-billi']?.mind_graph;
  const paidPresses = (schema: string) => catGraph?.action_episodes?.filter(e => e.action_schema_id === schema && (e.reinforcement_dopamine_spent ?? 0) > 0).length ?? 0;
  const paidFood = paidPresses('it:concept/press-button');
  const paidCatnip = paidPresses('it:concept/press-catnip-button');
  const catnipPairs = Object.values(catGraph?.conditioning_stats ?? {}).find(s => s.source_schema_id === 'it:concept/hear-catnip-button-sound' && s.target_schema_id === 'it:concept/press-catnip-button')?.paired_trials ?? 0;
  const currentButtonPaired = catAutonomous ? catnipPairs >= 3 : catPaired;
  const settled = recentEvents.some((event) => 'LearningUpdated' in event && shortId(event.LearningUpdated.character_id) === 'dog' && event.LearningUpdated.reward > 0);

  const conditionedWeight = useMemo(() => {
    if (!worldState) return 0;
    for (const character of Object.values(worldState.characters)) {
      for (const edge of Object.values(character.mind_graph.edges)) {
        if (shortId(character.id) === 'dog' && edge.learnable && edge.learn_type === 'Classical') {
          const srcNode = character.mind_graph.nodes[edge.source_instance_id];
          const targetNode = character.mind_graph.nodes[edge.target_instance_id];
          if (srcNode?.schema_id === 'it:concept/hear-metronome' && targetNode?.schema_id === 'it:concept/salivate') {
            return edge.weight;
          }
        }
      }
    }
    return 0;
  }, [worldState]);

  const steps = useMemo<GuideStep[]>(() => {
    if (currentLevelId === 'pavlov') {
      return [
        {
          id: 'select',
          done: shortId(selectedActorId) === 'pavlov' && shortId(selectedTargetId) === 'dog',
          text: t('tutorial.pavlov.step.select'),
          highlightTarget: 'actor-selector',
        },
        {
          id: 'inspect-dog',
          done: shortId(inspectedCharacterId) === 'dog',
          text: t('tutorial.pavlov.step.inspect-dog'),
          highlightTarget: 'character-dog',
        },
        {
          id: 'ring',
          done: hasRing,
          text: t('tutorial.pavlov.step.ring'),
          highlightTarget: 'command-ring-bell',
        },
        {
          id: 'unpause',
          done: cueRegistered,
          text: t('tutorial.pavlov.step.unpause'),
          highlightTarget: 'step-button',
        },
        {
          id: 'pair',
          done: hasFeed,
          text: t('tutorial.pavlov.step.pair'),
          highlightTarget: 'command-feed',
        },
        {
          id: 'settle',
          done: settled || pairedDone,
          text: t('tutorial.pavlov.step.settle'),
          highlightTarget: 'step-button',
        },
        {
          id: 'repeat',
          done: pairedDone && edgeDone,
          text: t('tutorial.pavlov.step.repeat', { weight: conditionedWeight.toFixed(2) }),
          highlightTarget: conditionedWeight > 0 ? 'command-feed' : 'command-ring-bell',
        },
        {
          id: 'wait-food',
          done: pairedDone && edgeDone && !foodActive,
          text: t('tutorial.pavlov.step.wait-food'),
          highlightTarget: 'step-button',
        },
        {
          id: 'verify',
          done: responseDone,
          text: t('tutorial.pavlov.step.verify', { weight: conditionedWeight.toFixed(2) }),
        },
        { id: 'slow-probe', done: quietProbes >= 2, text: t('tutorial.pavlov.step.slow-probe', { count: quietProbes }), highlightTarget: responseDone ? 'command-ring-slow-metronome' : 'command-ring-bell' },
      ];
    }

    if (currentLevelId === 'illusion-trap') {
      const callerReady = selectedActorId === 'illusionist' && selectedTargetId === dreamer;
      return [
        { id: 'dream-stay', done: stayed, text: t(callerReady || stayed ? 'illusion.guide.call' : 'illusion.guide.caller'), highlightTarget: callerReady ? 'command-call-name' : 'actor-selector' },
        { id: 'dream-memory', done: recalled, text: t('illusion.guide.memory'), highlightTarget: 'command-trigger-memory-fragment' },
        { id: 'dream-wake', done: woke, text: t('illusion.guide.again'), highlightTarget: 'command-call-name' },
        { id: 'dream-observe', done: verifiedDanger, text: t(selectedActorId === dreamer ? 'illusion.guide.inspect' : 'illusion.guide.control'), highlightTarget: selectedActorId === dreamer ? 'illusion-alarm' : 'illusion-control' },
      ];
    }
    if (currentLevelId === 'trigger-addiction') {
      return [
        { id: 'guard-select', done: shortId(selectedActorId) === 'player-agent' && shortId(selectedTargetId) === 'enemy-target', text: t('tutorial.trigger-addiction.select'), highlightTarget: 'actor-selector' },
        { id: 'guard-baseline', done: guardHeld, text: t('tutorial.trigger-addiction.baseline'), highlightTarget: 'command-present-story-token' },
        { id: 'guard-story', done: guardEntered, text: t('tutorial.trigger-addiction.story'), highlightTarget: 'command-cast-game-meme' },
        { id: 'guard-piece', done: boardErased, text: t('tutorial.trigger-addiction.piece'), highlightTarget: 'command-erase-board-piece' },
      ];
    }
    if (currentLevelId === 'internet-addict') {
      return [
        { id: 'teen-select', done: shortId(selectedActorId) === 'real-friend' && shortId(selectedTargetId) === 'addict-teen', text: t('tutorial.internet-addict.select'), highlightTarget: 'actor-selector' },
        { id: 'teen-baseline', done: teenBaseline, text: t('tutorial.internet-addict.baseline'), highlightTarget: 'command-game-invitation' },
        { id: 'teen-study', done: teenStudy, text: t('tutorial.internet-addict.study'), highlightTarget: 'command-cut-game-connection' },
        { id: 'teen-stable', done: teenStable, text: t('tutorial.internet-addict.stable'), highlightTarget: 'command-game-invitation' },
      ];
    }
    if (currentLevelId === 'smart-cat') {
      return [
        { id: 'cat-select', done: shortId(selectedActorId) === 'trainer' && shortId(selectedTargetId) === 'cat-billi', text: t('tutorial.smart-cat.step.1'), highlightTarget: 'actor-selector' },
        { id: 'cat-pair', done: catPaired, text: t('tutorial.smart-cat.step.2') },
        { id: 'cat-reward', done: catRewarded, text: t('tutorial.smart-cat.step.3', { count: paidFood }) },
        { id: 'cat-autonomous', done: catAutonomous, text: t('tutorial.smart-cat.step.4', { count: paidFood }) },
        { id: 'catnip', done: catnipAutonomous, text: catnipPairs < 3 ? t('tutorial.smart-cat.catnip-pair', { count: catnipPairs }) : t('tutorial.smart-cat.catnip-choice', { count: paidCatnip }) },
      ];
    }

    return [
      { id: 'gosling-select', done: shortId(selectedActorId) === 'lorenz' && shortId(selectedTargetId) === 'gosling' && uiMode === 'micro', text: t('tutorial.gosling.step.1'), highlightTarget: 'actor-selector' },
      { id: 'gosling-imprint', done: imprintContactDone, text: t('tutorial.gosling.step.2'), highlightTarget: 'command-approach-gosling' },
      { id: 'gosling-separate', done: imprintFollowingDone, text: t('tutorial.gosling.step.3'), highlightTarget: 'command-move-away' },
      { id: 'gosling-follow', done: imprintVerified, text: t('tutorial.gosling.step.4'), highlightTarget: 'step-button' },
    ];
  }, [
    catPaired,
    catRewarded,
    catAutonomous,
    catnipAutonomous,
    teenBaseline,
    teenStudy,
    teenStable,
    guardHeld,
    guardEntered,
    boardErased,
    dreamer, stayed, recalled, woke, verifiedDanger,
    paidFood,
    paidCatnip,
    catnipPairs,
    conditionedWeight,
    currentLevelId,
    cueRegistered,
    foodActive,
    pairedDone,
    edgeDone,
    responseDone,
    quietProbes,
    imprintContactDone,
    imprintFollowingDone,
    imprintVerified,
    uiMode,
    settled,
    hasFeed,
    hasRing,
    inspectedCharacterId,
    selectedActorId,
    selectedTargetId,
    t,
  ]);

  // Highlight the target element of the first incomplete step
  const activeStep = currentLevelId === 'pavlov' && responseDone
    ? steps.find(step => step.id === 'slow-probe' && !step.done)
    : steps.find((s) => !s.done);
  useEffect(() => {
    document.querySelectorAll('.tutorial-highlight').forEach((el) => {
      el.classList.remove('tutorial-highlight');
    });
    if (visible && activeStep?.highlightTarget) {
      const el = document.querySelector(`[data-tutorial="${activeStep.highlightTarget}"]`);
      if (el) el.classList.add('tutorial-highlight');
    }
    return () => {
      document.querySelectorAll('.tutorial-highlight').forEach((el) => {
        el.classList.remove('tutorial-highlight');
      });
    };
  }, [activeStep?.highlightTarget, visible]);

  // Auto-scroll the active step into view
  useEffect(() => {
    if (!activeStep) return;
    const el = stepEls.current.get(activeStep.id);
    if (el) {
      el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeStep?.id]);

  if (!visible) {
    return null;
  }

  const doneCount = steps.filter((step) => step.done).length;
  const panelTop = 72;
  const panelLeft = 12;
  const panelRight = layout.isMobile ? 8 : undefined;

  return (
    <Box
      data-testid='tutorial-guide'
      sx={{
        position: embedded ? 'relative' : 'absolute',
        top: embedded ? undefined : panelTop,
        left: embedded ? undefined : panelLeft,
        right: embedded ? undefined : panelRight,
        zIndex: 18,
        width: embedded ? '100%' : layout.isMobile ? 'auto' : 280,
        mb: embedded ? 2 : 0,
        pointerEvents: 'auto',
      }}
    >
      <Paper
        elevation={0}
        sx={{
          p: expanded ? 1 : 0.65,
          bgcolor: '#fffdf4',
          border: '2px solid #ead9ab',
          borderRadius: 3,
          boxShadow: '0 5px 0 #ead9ab, 0 10px 24px rgba(104,85,41,0.12)',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: expanded ? 0.6 : 0 }}>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: '#594628' }}>
            {t('tutorial.title')}
          </Typography>
          <Chip
            size='small'
            label={t('tutorial.progress', { done: doneCount, total: steps.length })}
            sx={{ height: 22, fontSize: 11, fontWeight: 800, color: '#655329', bgcolor: '#ffeab0' }}
          />
          <IconButton size='small' data-testid='tutorial-expand' aria-label={expanded ? t('tutorial.collapse') : t('tutorial.expand')} onClick={() => setExpanded((value) => !value)}>
            {expanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
          </IconButton>
        </Box>

      {/* Scrollable steps list — auto-scrolls to active step */}
        <Box
          ref={scrollRef}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.4,
            maxHeight: expanded ? 220 : 90,
            overflowY: 'auto',
            pr: 0.3,
            '&::-webkit-scrollbar': { width: 3 },
            '&::-webkit-scrollbar-thumb': { bgcolor: '#dac89f', borderRadius: 2 },
            '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
          }}
        >
          {(expanded ? steps : [activeStep ?? steps[steps.length - 1]]).map((step) => {
            const isActive = step === activeStep;
            return (
              <Box
                key={step.id}
                ref={(el: HTMLDivElement | null) => {
                  if (el) stepEls.current.set(step.id, el);
                  else stepEls.current.delete(step.id);
                }}
                sx={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 0.8,
                  px: 0.5,
                  py: expanded ? 0.4 : 0.2,
                  borderRadius: 2,
                  bgcolor: step.done
                    ? '#edf5d9'
                    : isActive
                      ? '#fff0c6'
                      : 'transparent',
                  border: isActive ? '1px solid rgba(255,167,38,0.35)' : '1px solid transparent',
                }}
              >
                <Box sx={{ mt: 0.15, flexShrink: 0 }}>
                  {step.done
                    ? <CheckCircleIcon sx={{ fontSize: 14, color: '#638337' }} />
                    : isActive
                      ? <ArrowForwardIcon sx={{ fontSize: 13, color: '#a46815' }} />
                      : <RadioButtonUncheckedIcon sx={{ fontSize: 13, color: '#9b947f' }} />}
                </Box>
                <Typography title={step.text} sx={{ fontSize: 11, color: step.done ? '#536a32' : isActive ? '#735019' : '#746b59', lineHeight: 1.5 }}>
                  {step.text}
                </Typography>
              </Box>
            );
          })}
        </Box>
        {currentLevelId === 'smart-cat' && catGraph && <>
          <Typography sx={{ px: 0.6, color: '#674529', fontSize: 13 }} data-testid="billi-needs">
            {t('tutorial.smart-cat.needs', { hunger: catGraph.nodes['cat-hunger'].value.toFixed(2), curiosity: catGraph.nodes['cat-curiosity'].value.toFixed(2) })}
          </Typography>
          <BilliObservationButton label={t('tutorial.smart-cat.observe')} observingLabel={t('tutorial.smart-cat.observing')}
            lesson={shortId(selectedActorId) === 'trainer' && shortId(selectedTargetId) === 'cat-billi' && !(catAutonomous && catnipAutonomous) ? {
              demonstrate: catAutonomous ? 'demonstrate-catnip-press' : 'demonstrate-press',
              supply: catAutonomous ? 'offer-catnip' : 'feed',
              hasPairings: currentButtonPaired,
              label: t(currentButtonPaired ? 'tutorial.smart-cat.model' : 'tutorial.smart-cat.pair', {
                button: t(catAutonomous ? 'tutorial.smart-cat.catnip' : 'tutorial.smart-cat.food'),
              }),
            } : undefined} />
        </>}
      </Paper>
    </Box>
  );
};
