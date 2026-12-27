import { useMemo, useEffect, useRef, useState } from 'react';
import { Box, Paper, Typography, IconButton } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { fastAssociation, labDog } from '../../store/pavlov';
import { isAtLab } from '../../store/inventory';
import { TutorialSpotlight } from './TutorialGuidePanelSpotlight';
import { BilliObservationButton } from './BilliObservationButton';

interface GuideStep {
  id: string;
  done: boolean;
  text: string;
  /** data-tutorial attribute value to highlight */
  highlightTarget?: string;
}

const TUTORIAL_LEVELS = new Set(['pavlov', 'smart-cat', 'gosling', 'internet-addict', 'trigger-addiction', 'illusion-trap']);
const shortId = (id: string | null) => id?.split('/').pop() ?? '';

export function TutorialGuidePanel({ enabled = true }: { enabled?: boolean }) {
  const level = useGameState(s => s.currentLevelId);
  if (!level || !TUTORIAL_LEVELS.has(level)) return null;
  return <Guide key={level} currentLevelId={level} enabled={enabled} />;
}

function Guide({ currentLevelId, enabled }: { currentLevelId: string; enabled: boolean }) {
  const { t } = useTranslation();
  const selectedActorId = useGameState((s) => s.selectedActorId);
  const selectedTargetId = useGameState((s) => s.selectedTargetId);
  const recentEvents = useGameState((s) => s.recentEvents);
  const sharedBeat = useGameState(s => s.currentEvents.some(event =>
    'CommandExecuted' in event && event.CommandExecuted.command_id === 'probe-both'));
  const worldState = useGameState((s) => s.worldState);
  const uiMode = useGameState((s) => s.uiMode);
  const [expanded, setExpanded] = useState(false);
  const guide = useRef<HTMLDivElement>(null);
  const stepEls = useRef<Map<string, HTMLDivElement>>(new Map());

  const pending = worldState?.pending_commands.find(cmd => shortId(cmd.target_id) === 'dog' || cmd.command_id === 'probe-both')?.command_id;
  const pavlov = Object.values(worldState?.characters ?? {}).find(c => shortId(c.id) === 'pavlov');
  const dog = Object.values(worldState?.characters ?? {}).find((character) => shortId(character.id) === 'dog');
  const fastActive = Object.values(dog?.mind_graph.nodes ?? {}).some(node => node.schema_id === 'it:concept/hear-metronome' && node.active);
  const slowActive = Object.values(dog?.mind_graph.nodes ?? {}).some(node => node.schema_id === 'it:concept/hear-slow-metronome' && node.active);
  const foodActive = Object.values(dog?.mind_graph.nodes ?? {}).some((node) => node.schema_id === 'it:concept/see-food' && node.active);
  const comparisonBusy = currentLevelId === 'pavlov' && [dog, worldState?.characters['control-dog']].some(subject =>
    Object.values(subject?.mind_graph.nodes ?? {}).some(node => node.active && (
      node.schema_id === 'it:concept/see-food' || (node.schema_id === 'it:concept/salivate' && node.node_type === 'Action')
    )));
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
  const x = pavlov?.position.x;
  const [startX] = useState(x);
  const [moved, setMoved] = useState(false);
  const [selected, setSelected] = useState(false);
  const [visitedGraph, setVisitedGraph] = useState(false);
  const [joystick, setJoystick] = useState(false);
  const actor = shortId(selectedActorId);
  useEffect(() => {
    if (actor === 'pavlov' && startX != null && x != null && x !== startX) setMoved(true);
  }, [actor, x, startX]);
  useEffect(() => {
    if (currentLevelId !== 'pavlov') return;
    const sync = () => {
      const panel = document.querySelector('[data-tutorial="actor-panel"]');
      setJoystick(!!document.querySelector('[data-tutorial="scene-joystick"]'));
      if (panel?.getAttribute('data-character') === 'pavlov') setSelected(true);
      if (panel?.getAttribute('data-character') === 'dog' && panel.querySelector('[data-tutorial="graph-tab"][aria-selected="true"]')) setVisitedGraph(true);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['aria-selected'] });
    return () => observer.disconnect();
  }, [actor, currentLevelId]);
  const { paired, weight: conditionedWeight } = dog ? fastAssociation(dog.mind_graph) : { paired: 0, weight: 0 };
  const probing = dog?.mind_graph.conditioning_trials?.some(trial => trial.target_schema_id === 'it:concept/salivate') ?? false;
  const started = pairedDone || edgeDone || responseDone || paired > 0 || probing || fastActive || foodActive || !!pending ||
    recentEvents.some(event => 'CommandExecuted' in event && shortId(event.CommandExecuted.actor_id) === 'pavlov' &&
      shortId(event.CommandExecuted.target_id) === 'dog');
  const paused = worldState?.paused ?? true;

  const steps = useMemo<GuideStep[]>(() => {
    if (currentLevelId === 'pavlov') {
      const held = worldState?.left_hand.pavlov;
      const introDone = started || visitedGraph || !!held;
      const trained = pairedDone && edgeDone || responseDone;
      const waiting = !!pending || probing || fastActive || slowActive || foodActive || comparisonBusy;
      const step = (id: string, done: boolean, highlightTarget: string, key = id): GuideStep => ({
        id, done, highlightTarget, text: t(`tutorial.pavlov.step.${key}`, {
          weight: conditionedWeight.toFixed(2), paired, count: quietProbes,
        }),
      });
      const pairDone = paired > 0 || trained || pairedDone;
      const useTool = (id: string, done: boolean, item: string, key = id) => {
        if (!done && worldState?.items[item]?.owner_id !== 'pavlov') {
          return step(id, false, `lab-${item}`, `take-${item}`);
        }
        if (!done && held !== item) return step(id, false, `inventory-${item}`, `equip-${item}`);
        return step(id, done, id === 'verify' ? 'lab-table-both' : 'scene-character-dog', key);
      };
      return [
        step('select', introDone || moved || (selected && actor === 'pavlov'), 'scene-character-pavlov'),
        step('move', introDone || moved, joystick ? 'scene-joystick' : 'scene-movement', joystick ? 'joystick' : 'move'),
        step('inspect-dog', introDone, 'scene-character-dog'),
        step('pause', paused, 'time-controls'),
        useTool('ring', pairDone || fastActive || !!pending, 'fast-metronome'),
        step('unpause', pairDone || fastActive || pending === 'feed', 'step-button'),
        useTool('pair', pairDone || pending === 'feed', 'meat'),
        step('settle', pairDone, 'step-button'),
        pending || foodActive ? step('repeat', trained, 'step-button', pending ? 'advance' : 'wait-food')
          : fastActive ? useTool('repeat', trained, 'meat', 'feed-again') : useTool('repeat', trained, 'fast-metronome'),
        waiting ? step('verify', responseDone, 'step-button', 'wait-fast') : useTool('verify', responseDone, 'fast-metronome'),
        waiting ? step('slow-probe', quietProbes >= 2, 'step-button', 'wait-slow')
          : useTool('slow-probe', quietProbes >= 2, 'slow-metronome'),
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
    actor, started, moved, selected, visitedGraph, joystick, worldState,
    paired, probing, paused, pending, fastActive, slowActive,
    foodActive, comparisonBusy,
    pairedDone,
    edgeDone,
    responseDone,
    quietProbes,
    imprintContactDone,
    imprintFollowingDone,
    imprintVerified,
    uiMode,
    selectedActorId,
    selectedTargetId,
    t,
  ]);

  let activeStep = steps.find(s => !s.done);
  if (currentLevelId === 'pavlov' && worldState?.character_rooms && !isAtLab(worldState, actor)) {
    activeStep = { id: 'return', done: false, highlightTarget: joystick ? 'scene-joystick' : 'scene-movement', text: t('lab.return') };
  } else if (sharedBeat && worldState && currentLevelId === 'pavlov') {
    const reaction = (id: string) => {
      const dog = labDog(worldState, id);
      return t(dog.salivating ? 'lab.salivating' : dog.heard ? 'lab.heard' : 'lab.quiet');
    };
    activeStep = { id: 'compare', done: false, highlightTarget: worldState.left_hand.pavlov ? 'inventory-hand' : 'step-button',
      text: t('tutorial.pavlov.step.compare', { a: reaction('dog'), b: reaction('control-dog') }) };
  }

  // Auto-scroll the active step into view
  useEffect(() => {
    if (!expanded || !activeStep) return;
    const el = stepEls.current.get(activeStep.id);
    if (el) {
      el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeStep?.id, expanded]);

  if (!enabled || uiMode === 'graph' || (worldState?.progress.status && worldState.progress.status !== 'InProgress')) {
    return null;
  }

  const doneCount = steps.filter((step) => step.done).length;
  return (<>
    <Box
      ref={guide}
      data-testid='tutorial-guide'
      data-step={activeStep?.id}
      sx={{
        position: 'absolute', top: 74, left: 'max(8px, env(safe-area-inset-left))',
        zIndex: 26,
        width: 'min(340px, 100% - 16px - env(safe-area-inset-left) - env(safe-area-inset-right))',
        pointerEvents: 'none',
        ...(currentLevelId === 'pavlov' && !expanded && {
          '@media (max-width: 740px), (max-height: 540px)': {
            top: '0 !important', left: 56, width: 'calc(100% - 56px)',
            '& > .MuiPaper-root': { display: 'flex', flexDirection: 'row-reverse', alignItems: 'center', minHeight: 58, px: .5, pb: 0, borderRadius: 0 },
            '& > .MuiPaper-root > :first-child > .MuiTypography-root': { display: 'none' },
            '& > .MuiPaper-root > :last-child': { flex: 1 },
            '& .MuiTypography-root': { fontSize: 14, lineHeight: 1.3 },
          },
        }),
        '& button': { pointerEvents: 'auto', minWidth: 44, minHeight: 44 },
      }}
    >
      <Paper
        elevation={0}
        sx={{
          px: 1.5, pb: 1.25,
          bgcolor: '#fffdf4',
          borderRadius: 3,
          boxShadow: '0 4px 18px #49351a26',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: expanded ? 0.6 : 0 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#594628', flex: 1 }}>
            {t('tutorial.title')}
          </Typography>
          <Typography sx={{ fontSize: 14, color: '#655329' }}>{t('tutorial.progress', { done: doneCount, total: steps.length })}</Typography>
          <IconButton size='small' aria-expanded={expanded} data-testid='tutorial-expand' aria-label={expanded ? t('tutorial.collapse') : t('tutorial.expand')} onClick={() => setExpanded((value) => !value)}>
            {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
        </Box>

      {/* Scrollable steps list — auto-scrolls to active step */}
        <Box
          aria-live={expanded ? 'off' : 'polite'}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.4,
            maxHeight: expanded ? 'min(320px, 45dvh)' : undefined,
            overflowY: expanded ? 'auto' : undefined,
            pointerEvents: expanded ? 'auto' : 'none',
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
                  bgcolor: expanded && isActive ? '#fff0c6' : 'transparent',
                }}
              >
                <Box sx={{ mt: 0.15, flexShrink: 0 }}>
                  {step.done
                    ? <CheckCircleIcon sx={{ fontSize: 14, color: '#638337' }} />
                    : isActive
                      ? <ArrowForwardIcon sx={{ fontSize: 13, color: '#a46815' }} />
                      : <RadioButtonUncheckedIcon sx={{ fontSize: 13, color: '#9b947f' }} />}
                </Box>
                <Typography sx={{ fontSize: 15, color: step.done ? '#536a32' : isActive ? '#543918' : '#675b48', lineHeight: 1.45 }}>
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
    {activeStep?.highlightTarget && <TutorialSpotlight key={activeStep.highlightTarget} guide={guide} target={activeStep.highlightTarget} />}
  </>);
}
