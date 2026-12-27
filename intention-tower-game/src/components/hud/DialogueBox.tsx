import Box from '@mui/material/Box';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { fixtureFor } from '../../store/inventory';
import { gameStore, useGameState } from '../../store/useGameState';
import { useModAssets } from '../../store/useModAssets';
import { StoryCard } from './StoryCard';

// Only these characters speak the authored part. A classmate cannot speak for the teacher.
const speakers: Record<string, string[]> = {
  'face-saving': ['minister'],
  'chen-sheng-uprising': ['soldier-1', 'soldier-2', 'soldier-3'],
  'the-wave': ['tim', 'student-a', 'student-b'],
  'internet-addict': ['addict-teen'],
  ideology: ['believer', 'skeptic'],
  'illusion-trap': ['trapped-person'],
  'water-is-poison': ['subject'],
  'destroy-hive-mind': ['luddite-1', 'luddite-2'],
  'antimeme-division': ['bystander'],
  'postmodern-vagrant': ['friend', 'vagrant-leader'],
};

export function DialogueBox({ onInspect }: { onInspect: () => void }) {
  const { t, i18n } = useTranslation();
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
  const commands = available.filter(cmd => {
    if (kind === 'tool') return cmd.item_id === held && (cmd.targeting !== 'NoTarget' || actor === id);
    if (cmd.item_id) return false;
    const fixture = fixtureFor[cmd.command_id];
    if (station) return fixture === id;
    if (fixture) return false;
    return kind === 'person' ? cmd.targeting !== 'NoTarget' : true;
  });
  const choices = commands.map(cmd => {
    const key = `story.choice.${cmd.command_id}`;
    const pending = world.pending_commands.some(c => c.actor_id === actor && c.command_id === cmd.command_id
      && (c.target_id === null || c.target_id === id));
    return { id: `command-${cmd.command_id}`, pending,
      label: i18n.exists(key) ? t(key, names) : translateLabel(cmd.label),
      onPick: () => { void state.toggleCommand(cmd.command_id); } };
  });

  const prefix = `story.${world.level_id}`;
  const talk = kind === 'person' && speakers[world.level_id]?.includes(id);
  let prompt = station ? 'story.station' : kind === 'actions' ? 'story.pick'
    : kind === 'tool' && !commands.length ? 'story.cannotUse' : 'story.meet';
  if (talk) {
    const last = world.progress.objectives.filter(o => o.completed && i18n.exists(`${prefix}.after.${o.objective_id}`)).at(-1);
    prompt = last ? `${prefix}.after.${last.objective_id}` : `${prefix}.opening`;
    if (context.line) {
      choices.unshift({ id: 'story-next', label: t('story.next'), pending: false, onPick: () => state.speak('') });
    } else if (i18n.exists(`${prefix}.ask`)) {
      choices.push({ id: 'story-ask', label: t(`${prefix}.ask`, names), pending: false,
        onPick: () => state.speak(`${prefix}.answer`) });
    }
  }
  const line = choices.some(c => c.pending) ? 'story.queued' : context.line || prompt;
  if (!station) {
    choices.push({ id: 'story-inspect', label: t('story.inspect'), pending: false,
      onPick: () => { state.closeInteraction(); state.inspectCharacter(id); onInspect(); } });
    if (actor !== id && !world.scene?.confined_characters?.[id]) {
      choices.push({ id: 'story-control', label: t('story.switch', names), pending: false,
        onPick: () => state.selectActor(id) });
    }
  }

  return <Box sx={{
    position: 'absolute', zIndex: 16, left: 12, top: 70, width: 'min(550px, 53vw)',
    maxHeight: 'min(48dvh, 400px)', display: 'flex', flexDirection: 'column',
    '@media (max-width: 740px)': { left: 6, width: 'calc(100% - 12px)', maxHeight: 'min(42dvh, 340px)' },
    '@media (max-height: 540px) and (orientation: landscape)': {
      left: 'auto', right: 6, width: 'min(400px, 51vw)', maxHeight: 'calc(100dvh - 145px)',
    },
  }}>
    <StoryCard speaker={names.target} portrait={station ? undefined : portraits?.[id]}
      line={t(line, names)} choices={choices} onClose={state.closeInteraction} closeLabel={t('app.close')} />
  </Box>;
}
