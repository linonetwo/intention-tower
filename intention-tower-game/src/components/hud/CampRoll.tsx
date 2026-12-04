import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';
import { campAnswer } from '../../animation/campChoice';

const considerations = [
  ['it:concept/certain-death-if-late', 'chen-sheng', 'camp.notice'],
  ['it:concept/uncertain-future', 'wu-guang', 'camp.alternative'],
] as const;

export function CampRoll({ world, closing = false }: { world: WorldState; closing?: boolean }) {
  const { t } = useTranslation();
  const actor = useGameState(s => s.selectedActorId), target = useGameState(s => s.selectedTargetId);
  const selectActor = useGameState(s => s.selectActor), selectTarget = useGameState(s => s.selectTarget);
  const soldier = world.characters['soldier-1'];
  if (!soldier) return null;
  const name = (id: string) => translateLabel(world.characters[id]?.label ?? id);
  const choices = (soldier.mind_graph.action_episodes ?? []).filter(campAnswer);
  const seen = considerations.map(([schema, id]) => Object.values(soldier.mind_graph.nodes).some(n =>
    n.active && n.value > 0 && n.schema_id === schema && n.observation?.emitter_id === id && (n.observation.presentation_count ?? 0) > 0));
  const first = world.progress.objectives.some(o => o.objective_id === 'camp-first-report' && o.completed);
  const informed = world.progress.objectives.some(o => o.objective_id === 'camp-risk-comparison' && o.completed);
  const next = !first ? 'camp.first' : !seen[0] ? 'camp.read' : !seen[1] ? 'camp.discuss' : informed ? 'camp.askAgain' : 'camp.wait';
  return <Box data-testid={closing ? 'camp-outcome' : 'camp-roll'} sx={{ px: 1.25, py: .75, bgcolor: '#faf0d9', color: '#57402d', borderTop: '1px solid #c6aa7b', '& p': { fontSize: closing ? 14 : 12, lineHeight: 1.5 } }}>
    <Typography sx={{ fontWeight: 800 }}>{t('camp.title', { name: name(soldier.id) })}</Typography>
    {!closing && <>
      <Typography>{t(next)}</Typography>
      <Box sx={{ display: 'flex', gap: .5 }}>{['chen-sheng', 'wu-guang'].map(id => <Button key={id} data-testid={`camp-speaker-${id}`} aria-pressed={actor === id && target === soldier.id}
        onClick={() => { if (target !== soldier.id) selectTarget(soldier.id); if (actor !== id) selectActor(id); }}
        sx={{ flex: 1, minHeight: 44, minWidth: 44, px: .5, lineHeight: 1.2, color: '#573f29', bgcolor: actor === id && target === soldier.id ? '#ebd6ad' : 'transparent' }}>{name(id)}</Button>)}</Box>
      {considerations.map(([, id, key], index) => seen[index] && <Typography key={id}>{name(id)} · {t(key)}</Typography>)}
    </>}
    {(closing ? choices : choices.slice(-1)).map(e => <Box key={`${e.executed_at}:${e.action_id}`} data-testid="camp-choice-receipt" sx={{ borderTop: '1px dotted #af936a', mt: .4 }}>
      <Typography>{t('camp.receipt', { tick: e.executed_at, name: name(soldier.id), speaker: name(e.stimulus!.emitter_id!), decision: t(e.action_schema_id === 'it:concept/surrender' ? 'camp.report' : 'camp.decline') })}</Typography>
      {closing && considerations.map(([schema, id, key]) => {
        const input = e.choice_inputs?.find(i => i.observation_schema_id === schema && i.emitter_id === id);
        return input && <Typography key={id}>{t('camp.input', { tick: input.presented_at, speaker: name(id), fact: t(key) })}</Typography>;
      })}
    </Box>)}
  </Box>;
}
