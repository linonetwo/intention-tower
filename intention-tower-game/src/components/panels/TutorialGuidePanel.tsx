import { useEffect, useRef, useState } from 'react';
import { Box, Paper, Typography, IconButton } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useTranslation } from 'react-i18next';
import { presentationId } from '../../data/levels/allLevels';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import { fastAssociation, labDog } from '../../store/pavlov';
import { fixtureFor, isAtLab } from '../../store/inventory';
import type { MindGraph } from '../../types/backend';
import { boardBodySnapshot } from '../scene/BoardBody';
import { TutorialSpotlight } from './TutorialGuidePanelSpotlight';
import { BilliObservationButton } from './BilliObservationButton';

interface GuideStep {
  id: string;
  done: boolean;
  text: string;
  highlightTarget?: string;
}

const TUTORIAL_LEVELS = new Set(['pavlov', 'smart-cat', 'gosling', 'internet-addict', 'trigger-addiction', 'illusion-trap']);
const shortId = (id: string | null) => id?.split('/').pop() ?? '';
const nodeValue = (graph: MindGraph | undefined, schema: string) =>
  Object.values(graph?.nodes ?? {}).find(node => node.schema_id === schema)?.value;

export function TutorialGuidePanel({ enabled = true }: { enabled?: boolean }) {
  const level = useGameState(s => s.currentLevelId);
  const presentation = presentationId(level);
  if (!level || !TUTORIAL_LEVELS.has(presentation)) return null;
  return <Guide key={level} currentLevelId={level} presentation={presentation} enabled={enabled} />;
}

function Guide({ currentLevelId, presentation, enabled }: { currentLevelId: string; presentation: string; enabled: boolean }) {
  const { t } = useTranslation();
  const selectedActorId = useGameState((s) => s.selectedActorId);
  const selectedTargetId = useGameState((s) => s.selectedTargetId);
  const inspected = useGameState(s => shortId(s.inspectedCharacterId));
  const inDialogue = useGameState(s => !!s.interaction);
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
  const comparisonBusy = presentation === 'pavlov' && [dog, worldState?.characters['control-dog']].some(subject =>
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
  const recalled = woke || (!!dreamer && stayed && (nodeValue(worldState?.characters[dreamer]?.mind_graph, 'it:concept/memory-access') ?? 0) > 0);
  const verifiedDanger = objectiveDone('escape-and-observe');
  const catGraph = worldState?.characters['cat-billi']?.mind_graph;
  const hunger = nodeValue(catGraph, 'it:concept/hunger');
  const curiosity = nodeValue(catGraph, 'it:concept/curiosity');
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
  const held = worldState?.left_hand?.[actor];
  const itemFor = (id: string) => worldState?.command_defs?.find(cmd => cmd.command_id === id)?.item_id;
  const catSupply = catAutonomous ? 'offer-catnip' : 'feed';
  const catItem = itemFor(catSupply);
  const catSelected = actor === 'trainer' && shortId(selectedTargetId) === 'cat-billi';
  const catReward = catAutonomous ? 'reward-catnip-press' : 'feed-after-press';
  const canReward = useGameState(s => s.availableCommands?.some(cmd => cmd.command_id === catReward));
  useEffect(() => {
    if (actor === 'pavlov' && startX != null && x != null && x !== startX) setMoved(true);
  }, [actor, x, startX]);
  useEffect(() => {
    if (presentation !== 'pavlov') return;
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
  }, [actor, presentation]);
  const { paired, weight: conditionedWeight } = dog ? fastAssociation(dog.mind_graph) : { paired: 0, weight: 0 };
  const probing = dog?.mind_graph.conditioning_trials?.some(trial => trial.target_schema_id === 'it:concept/salivate') ?? false;
  const started = pairedDone || edgeDone || responseDone || paired > 0 || probing || fastActive || foodActive || !!pending ||
    recentEvents.some(event => 'CommandExecuted' in event && shortId(event.CommandExecuted.actor_id) === 'pavlov' &&
      shortId(event.CommandExecuted.target_id) === 'dog');
  const paused = worldState?.paused ?? true;

  function guideSteps(): GuideStep[] {
    if (presentation === 'pavlov') {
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

    // Only the first unfinished step needs live instructions about the current hand.
    let guiding = true;
    const step = (id: string, done: boolean, highlightTarget: string | undefined, text: string): GuideStep => {
      if (!done) guiding = false;
      return { id, done, highlightTarget, text };
    };
    const name = (id: string) => translateLabel(worldState?.characters[id]?.label ?? `level.${currentLevelId}.character.${id}.label`);
    const stow = (id: string) => step(id, false, 'inventory-hand', t('guide.stow'));
    const control = (id: string, who: string, done = actor === who) => {
      if (!done && inspected === who) return step(id, false, 'actor-control', t('guide.controlPanel', { name: name(who) }));
      if (!done && held) return stow(id);
      return step(id, done, `scene-character-${who}`, t('guide.control', { name: name(who) }));
    };
    const action = (id: string, done: boolean, command: string, target: string | null, text: string, inGuide = false) => {
      if (done || !guiding) return { id, done, text };
      if (paused && worldState?.pending_commands.length) return step(id, false, 'step-button', t('story.queued'));
      if (command === 'erase-board-piece') {
        const body = boardBodySnapshot(worldState);
        return step(id, false, body?.canInteract ? `scene-board-body-${body.actorId}` : undefined, text);
      }
      const item = itemFor(command);
      if (item) {
        const tool = worldState?.items[item];
        const label = translateLabel(tool?.label ?? item);
        if (tool?.owner_id !== actor) return step(id, false, `scene-tool-${item}`, t('scene.pickUp', { item: label }));
        if (held !== item) return step(id, false, `inventory-${item}`, t('guide.equip', { item: label }));
      }
      if (inGuide) return step(id, false, undefined, text);
      const fixture = fixtureFor[command];
      if (fixture) return step(id, done, `scene-fixture-${fixture}`, t('guide.fixture', { item: translateLabel(worldState?.items[fixture]?.label ?? fixture), text }));
      if (!target) return step(id, done, 'scene-actions', t('guide.actions', { text }));
      if (!item && held) return stow(id);
      return step(id, done, `scene-character-${target}`, t('guide.target', { name: name(target), text }));
    };

    if (presentation === 'illusion-trap') {
      const person = dreamer ?? 'trapped-person';
      return [
        control('dream-caller', 'illusionist', woke || actor === 'illusionist'),
        action('dream-stay', stayed, 'call-name', person, t('illusion.guide.call')),
        action('dream-memory', recalled, 'trigger-memory-fragment', person, t('illusion.guide.memory')),
        action('dream-wake', woke, 'call-name', person, t('illusion.guide.again')),
        step('dream-observe', verifiedDanger, actor === person ? 'illusion-alarm' : 'illusion-control', t(actor === person ? 'illusion.guide.inspect' : 'illusion.guide.control')),
      ];
    }
    if (presentation === 'trigger-addiction') {
      const cast = !!worldState?.progress.command_counts?.['cast-game-meme'];
      return [
        control('guard-select', 'player-agent'),
        action('guard-baseline', guardHeld, 'present-story-token', 'enemy-target', t('tutorial.trigger-addiction.baseline')),
        action('guard-story', guardEntered, cast ? 'present-story-token' : 'cast-game-meme', 'enemy-target', t(cast ? 'guide.tokenAgain' : 'tutorial.trigger-addiction.story')),
        action('guard-piece', boardErased, 'erase-board-piece', 'enemy-target', t('guide.boardPiece')),
      ];
    }
    if (presentation === 'internet-addict') {
      return [
        control('teen-select', 'real-friend'),
        action('teen-baseline', teenBaseline, 'game-invitation', 'addict-teen', t('guide.invite')),
        action('teen-study', teenStudy, 'show-real-world', 'addict-teen', t('tutorial.internet-addict.study')),
        action('teen-stable', teenStable, 'game-invitation', 'addict-teen', t('tutorial.internet-addict.stable')),
      ];
    }
    if (presentation === 'smart-cat') {
      const select = actor !== 'trainer' ? control('cat-select', 'trainer')
        : !catSelected && held ? stow('cat-select')
        : step('cat-select', catSelected, 'scene-character-cat-billi', t('guide.selectCat'));
      const lesson = (id: string, done: boolean, text: string) => {
        if (guiding && !done && currentButtonPaired && canReward) {
          return action(id, false, catReward, 'cat-billi', t('guide.reward', { reward: t(`command.${catReward}.label`) }));
        }
        return action(id, done, catSupply, 'cat-billi', text, true);
      };
      return [
        select,
        lesson('cat-pair', catPaired, t('tutorial.smart-cat.step.2')),
        lesson('cat-reward', catRewarded, t('tutorial.smart-cat.step.3', { count: paidFood })),
        lesson('cat-autonomous', catAutonomous, t('tutorial.smart-cat.step.4', { count: paidFood })),
        lesson('catnip', catnipAutonomous, catnipPairs < 3 ? t('tutorial.smart-cat.catnip-pair', { count: catnipPairs }) : t('tutorial.smart-cat.catnip-choice', { count: paidCatnip })),
      ];
    }

    return [
      control('gosling-select', 'lorenz'),
      action('gosling-imprint', imprintContactDone, 'approach-gosling', 'gosling', t('tutorial.gosling.step.2')),
      action('gosling-separate', imprintFollowingDone, 'move-away', 'gosling', t('guide.separate')),
      step('gosling-follow', imprintVerified, 'step-button', t('tutorial.gosling.step.4')),
    ];
  }

  const steps = guideSteps();
  let activeStep = steps.find(s => !s.done);
  if (presentation === 'pavlov' && worldState?.character_rooms && !isAtLab(worldState, actor)) {
    activeStep = { id: 'return', done: false, highlightTarget: joystick ? 'scene-joystick' : 'scene-movement', text: t('lab.return') };
  } else if (sharedBeat && worldState && presentation === 'pavlov') {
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

  if (!enabled || inDialogue || uiMode === 'graph' || (worldState?.progress.status && worldState.progress.status !== 'InProgress')) {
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
        ...(presentation === 'pavlov' && !expanded && {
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
        {presentation === 'smart-cat' && catGraph && <>
          {hunger != null && curiosity != null && <Typography sx={{ px: 0.6, color: '#674529', fontSize: 13 }} data-testid="billi-needs">
            {t('tutorial.smart-cat.needs', { hunger: hunger.toFixed(2), curiosity: curiosity.toFixed(2) })}
          </Typography>}
          <BilliObservationButton label={t('tutorial.smart-cat.observe')} observingLabel={t('tutorial.smart-cat.observing')}
            lesson={catSelected && (currentButtonPaired || !catItem || held === catItem) && !(catAutonomous && catnipAutonomous) ? {
              demonstrate: catAutonomous ? 'demonstrate-catnip-press' : 'demonstrate-press',
              supply: catSupply,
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
