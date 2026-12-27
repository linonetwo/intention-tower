import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import type { WorldEvent } from '../../../types/backend';
import { graphNodeLabel } from './constants';
import type { GraphNode, NodeChange } from './types';

export type LearningUpdate = Extract<WorldEvent, { LearningUpdated: unknown }>['LearningUpdated'];

export function graphChanges(events: WorldEvent[], actor: string) {
  const nodes = new Map<string, NodeChange>();
  const edges = new Set<string>();
  const phases = new Map<string, Exclude<LearningUpdate['phase'], 'budget_blocked'>>();
  const learning: LearningUpdate[] = [];
  for (const event of events) {
    const node = 'NodeSpawned' in event ? event.NodeSpawned
      : 'NodeValueChanged' in event ? event.NodeValueChanged
      : 'NodeActivated' in event ? event.NodeActivated
      : 'NodeDeactivated' in event ? event.NodeDeactivated
      : 'NodeAttentionChanged' in event ? event.NodeAttentionChanged : null;
    if (node?.character_id === actor) {
      const id = node.instance_id;
      if ('NodeSpawned' in event) nodes.set(id, 'spawn');
      else if (nodes.get(id) !== 'spawn') {
        if ('NodeValueChanged' in event) {
          const { new_value, old_value } = event.NodeValueChanged;
          if (new_value !== old_value) nodes.set(id, new_value > old_value ? 'up' : 'down');
        } else if ('NodeActivated' in event) nodes.set(id, 'up');
        else if ('NodeDeactivated' in event) nodes.set(id, 'down');
        else if (!nodes.has(id)) nodes.set(id, 'attention');
      }
    }
    if ('LearningUpdated' in event && event.LearningUpdated.character_id === actor) {
      const update = event.LearningUpdated;
      learning.push(update);
      if (update.phase === 'budget_blocked') continue;
      phases.set(update.edge_id, update.phase);
      edges.add(update.edge_id);
    }
    if ('EdgeCreated' in event && event.EdgeCreated.character_id === actor) edges.add(event.EdgeCreated.edge_id);
    if ('EdgeWeightChanged' in event && event.EdgeWeightChanged.character_id === actor
      && event.EdgeWeightChanged.new_weight !== event.EdgeWeightChanged.old_weight) edges.add(event.EdgeWeightChanged.edge_id);
  }
  return { nodes, edges, phases, learning: learning.reverse() };
}

// Small, genuinely paid updates must not appear as a free "0.000" change.
const learningNumber = (value: number) => value.toFixed(value !== 0 && Math.abs(value) < 0.001 ? 6 : 3);

export function LearningTrace({ updates, nodes, current = false, compact = false }: {
  updates: LearningUpdate[]; nodes: GraphNode[]; current?: boolean; compact?: boolean;
}) {
  const { t } = useTranslation();
  if (updates.length === 0) return null;
  return (
    <Box data-testid='graph-learning-trace' data-current={current} sx={{
      px: 1, py: .5, bgcolor: current && updates.some(u => u.phase !== 'budget_blocked') ? '#fff1c5' : '#f6f1e6', color: '#60462b',
      flexShrink: 0, fontSize: 13, lineHeight: 1.35, fontVariantNumeric: 'tabular-nums',
      ...(compact && { '@media (max-height: 440px)': { py: .25, lineHeight: 1.15 } }),
    }}>
      {updates.map((update, index) => {
        const blocked = update.phase === 'budget_blocked';
        const color = blocked ? '#924727' : update.phase === 'extinguished' ? '#965124' : update.phase === 'created' ? '#38616a' : '#35633f';
        return (
          <Box key={`${update.edge_id}:${index}`} data-phase={update.phase} sx={{ maxWidth: 760, mx: 'auto' }}>
            <strong title={`${update.edge_id}: ${t(`graph.learning.${update.phase}`)}`} style={{ color: current ? color : '#645a4b' }}>
              {t(current ? 'graph.current' : 'graph.history')} · {t(`graph.learning.${update.phase}`)}
              {!blocked && ` · ${learningNumber(update.old_weight)} → ${learningNumber(update.new_weight)}`}
            </strong>
            {(!compact || (current && blocked)) && <Typography component="span" sx={{ ml: 1, fontSize: 13, color: '#52616b', overflowWrap: 'anywhere' }}>
              {[update.source_id, update.target_id].map((id) => {
                const node = nodes.find((candidate) => candidate.instance_id === id);
                return node && !node.isUnknown ? graphNodeLabel(node) : t('graph.unknown');
              }).join(' → ')}
            </Typography>}
            {(current || !compact) && <Box sx={{ display: 'grid', gridTemplateColumns: blocked ? 'repeat(3, 1fr)' : '1fr 1fr 1fr 1.18fr',
              gap: .5, mt: .25, color: '#514734', overflowWrap: 'anywhere',
              ...(compact && { '@media (max-height: 440px)': { gridTemplateColumns: '1fr 1fr', rowGap: 0, '& b': { display: 'inline !important' } } }),
            }}>
              <span>{t('graph.learning.prediction')} <b style={{ display: 'block' }}>{learningNumber(update.prediction)}</b></span>
              <span>{t('graph.learning.reward')} <b style={{ display: 'block' }}>{learningNumber(update.reward)}</b></span>
              <span>{t('graph.learning.error')} <b style={{ display: 'block', color }}>{update.prediction_error > 0 ? '+' : ''}{learningNumber(update.prediction_error)}</b></span>
              {!blocked && <span>{t('graph.learning.dopamine')} <b style={{ display: 'block' }}>{learningNumber(-update.dopamine_spent)}</b></span>}
            </Box>}
          </Box>
        );
      })}
    </Box>
  );
}
