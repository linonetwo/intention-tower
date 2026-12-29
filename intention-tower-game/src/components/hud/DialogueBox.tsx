import Box from '@mui/material/Box';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { fixtureFor } from '../../store/inventory';
import { gameStore, useGameState } from '../../store/useGameState';
import { appearanceFor, useModAssets } from '../../store/useModAssets';
import { startNode } from '../../story/model';
import { say, storyFor } from '../../story/runtime';
import { StoryCard } from './StoryCard';

export function DialogueBox() {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const actor = useGameState(s => s.selectedActorId);
  const context = useGameState(s => s.interaction);
  const available = useGameState(s => s.availableCommands);
  const portraits = useModAssets(s => s.manifest?.portraitsByCharacter);
  if (!context || !actor || !world || world.progress.status !== 'InProgress') return null;

  const { id, kind } = context;
  const station = kind === 'fixture';
  const held = world.left_hand[actor];
  const names = {
    actor: translateLabel(world.characters[actor].label),
    target: translateLabel((station ? world.items[id] : world.characters[id]).label),
    item: held ? translateLabel(world.items[held].label) : '',
  };
  const state = gameStore.getState();
  const story = storyFor(world.level_id);
  const completed = world.progress.objectives.filter(o => o.completed).map(o => o.objective_id);
  const node = context.node ?? (story && (kind === 'person' || kind === 'actions')
    ? startNode(story, actor, id, completed) : undefined);
  const passage = node ? story?.nodes[node] : undefined;
  const commands = available.filter(cmd => {
    if (passage?.commands && !passage.commands.includes(cmd.command_id)) return false;
    if (kind === 'tool') return cmd.item_id === held && (cmd.targeting !== 'NoTarget' || actor === id);
    if (cmd.item_id) return false;
    const fixture = fixtureFor[cmd.command_id];
    if (station) return fixture === id;
    if (fixture) return false;
    return kind === 'person' ? cmd.targeting !== 'NoTarget' : true;
  });
  const choices = commands.map(cmd => {
    const label = story?.commands[cmd.command_id]?.label;
    const pending = world.pending_commands.some(c => c.actor_id === actor && c.command_id === cmd.command_id
      && (c.target_id === null || c.target_id === id));
    return { id: `command-${cmd.command_id}`, pending,
      label: label ? say(label, names) : translateLabel(cmd.label),
      onPick: () => { void state.toggleCommand(cmd.command_id); } };
  });

  const prompt = station ? 'story.station' : kind === 'actions' ? 'story.pick'
    : kind === 'tool' && !commands.length ? 'story.cannotUse' : 'story.meet';
  const links = passage?.choices.filter(c => !c.when || completed.includes(c.when)) ?? [];
  for (const [index, choice] of links.entries()) {
    choices.push({ id: `story-choice-${index}`, label: say(choice.label, names), pending: false,
      onPick: () => state.speak(choice.to) });
  }
  if (context.node && !links.length) {
    choices.unshift({ id: 'story-next', label: t('story.next'), pending: false, onPick: () => state.speak('@start') });
  }
  const queued = choices.some(c => c.pending);
  const line = queued ? t('story.queued') : passage ? say(passage.line, names) : t(prompt, names);
  const speaker = queued ? undefined : passage?.speaker;
  const speakerId = speaker === '@actor' ? actor : !speaker || speaker === '@target' ? id : speaker;
  const speakerName = speakerId === '@class' ? t('story.classmate')
    : speakerId === id ? names.target : translateLabel(world.characters[speakerId].label);

  return <Box sx={{
    position: 'absolute', zIndex: 16, left: 12, top: 70, width: 'min(550px, 53vw)',
    maxHeight: 'min(48dvh, 400px)', display: 'flex', flexDirection: 'column',
    '@media (max-width: 740px)': { left: 6, width: 'calc(100% - 12px)', maxHeight: 'min(42dvh, 340px)' },
    '@media (max-height: 540px) and (orientation: landscape)': {
      left: 'auto', right: 6, width: 'min(400px, 51vw)', maxHeight: 'calc(100dvh - 145px)',
    },
  }}>
    <StoryCard speaker={speakerName} portrait={station ? undefined : portraits?.[appearanceFor(world.level_id, speakerId)?.portraitId ?? speakerId]}
      line={line} choices={choices} onClose={state.closeInteraction} closeLabel={t('app.close')} />
  </Box>;
}
