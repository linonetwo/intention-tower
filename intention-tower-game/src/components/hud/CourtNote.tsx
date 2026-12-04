import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { courtAnswer } from '../../animation/courtChoice';
import type { WorldState } from '../../types/backend';

export function CourtNote({ world, closing = false }: { world: WorldState; closing?: boolean }) {
  const { t } = useTranslation();
  const graph = world.characters.minister?.mind_graph;
  if (!graph) return null;
  const nodes = Object.values(graph.nodes);
  const stamina = nodes.find(n => n.schema_id === 'it:concept/stamina')?.value;
  const answers = (graph.action_episodes ?? []).filter(courtAnswer);
  const stayed = answers.some(e => e.action_schema_id === 'it:concept/keep-ceremony');
  const done = (id: string) => world.progress.objectives.some(o => o.objective_id === id && o.completed);
  const released = nodes.some(n => n.active && n.schema_id === 'it:concept/release-from-duty' && n.observation?.emitter_id === 'king' && (n.observation.presentation_count ?? 0) > 0);
  const next = !done('court-first-recess') ? 'court.ask' : !done('court-public-honour') ? 'court.honour' : released ? 'court.reask' : 'court.compare';
  return <Box data-testid={closing ? 'court-outcome' : 'court-note'} sx={{ px: 1.25, py: .75, color: '#57402d', backgroundColor: '#fff6df', borderTop: '1px solid #c9b489', '& p': { fontSize: closing ? 14 : 12, lineHeight: 1.5 } }}>
    {stamina != null && <Box data-testid="court-stamina" sx={{ display: 'flex', alignItems: 'center', gap: .75 }}>
      <Typography sx={{ fontWeight: 750 }}>{t('court.stamina', { value: stamina.toFixed(2) })}</Typography>
      <meter aria-label={t('court.meter')} min={0} max={1} value={stamina} style={{ width: 56 }} />
    </Box>}
    {!closing && <Typography>{t(next)}</Typography>}
    {(closing ? answers : answers.slice(-1)).map(e => {
      const cost = e.choice_cost;
      const keepsCeremony = e.action_schema_id === 'it:concept/keep-ceremony';
      const arrival = e.choice_arrival;
      const label = keepsCeremony
        ? (arrival?.item_id === 'court' && arrival.posture === 'standing' ? 'court.atCeremony' : 'court.stayed')
        : (arrival?.item_id === 'shaded-walk' && arrival.posture === 'sitting' ? 'court.inShade' : 'court.rested');
      return <Box key={`${e.executed_at}:${e.action_id}`} data-testid="court-choice-receipt" sx={{ borderTop: '1px dotted #b29c78', mt: .4 }}>
        <Typography>{t(label, { tick: e.executed_at })}</Typography>
        {cost?.resource_schema_id === 'it:concept/stamina' && cost.before > cost.after && <Typography data-testid="court-cost">{t('court.cost', { before: cost.before.toFixed(2), after: cost.after.toFixed(2), delta: (cost.before-cost.after).toFixed(2) })}</Typography>}
      </Box>;
    })}
    {closing && answers.length > 0 && !stayed && <Typography sx={{ mt: .75 }}>{t('court.earlyRelease')}</Typography>}
  </Box>;
}
