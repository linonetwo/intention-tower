import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import type { WorldState } from '../../types/backend';

export function GuildNote({ world, closing = false }: { world: WorldState; closing?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const actor = useGameState(s => s.selectedActorId), target = useGameState(s => s.selectedTargetId);
  const selectActor = useGameState(s => s.selectActor), selectTarget = useGameState(s => s.selectTarget);
  const lab = world.lamp_lab;
  if (!lab) return null;
  const { config, trials, comparisons } = lab;
  const name = (id: string) => translateLabel(world.characters[id]?.label ?? id);
  const short = (id: string) => id === config.legacy_id ? t('guild.cen') : id === config.first_generation_id ? t('guild.rui') : name(id);
  const plate = (p: string) => t(`guild.plate.${p}`);
  const answers = (world.characters[config.observer_id]?.mind_graph.action_episodes ?? []).filter(e =>
    e.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === config.question_schema_id &&
    e.stimulus.emitter_id === config.tutor_id && (e.action_schema_id === config.initial_action_schema_id || e.action_schema_id === config.chosen_action_schema_id) && e.choice_arrival);
  const last = trials[trials.length - 1];
  const hint = !answers.length ? 'guild.first' : comparisons.length ? 'guild.askAgain' :
    !last ? 'guild.startTrials' : trials.some(r => r.caster_id !== last.caster_id && r.plate !== last.plate) ? 'guild.different' : 'guild.other';
  const rowText = (r: typeof trials[number]) => t('guild.row', { id: r.id, caster: short(r.caster_id), plate: plate(r.plate), marks: r.marks });
  const ledger = <>
    <Typography sx={{ fontWeight: 700 }}>{t('guild.fitted', { plate: plate(lab.plate) })}</Typography>
    {!trials.length && <Typography>{t('guild.blank')}</Typography>}
    {trials.map(r => <Box key={r.id} data-testid="guild-row" sx={{ py: .55, borderBottom: '1px dotted #bca88c' }}>
      <Typography>{rowText(r)}</Typography>
      <Typography sx={{ fontSize: 12, color: '#6a5948' }}>{t('guild.witness', { tick: r.tick, names: r.observer_ids.map(short).join(t('guild.separator')) || '—' })}</Typography>
    </Box>)}
    {comparisons.map(c => <Typography key={c.tick} data-testid="guild-comparison" sx={{ mt: .7, color: '#3b604c' }}>
      {t('guild.pair', { name: short(c.observer_id), a: c.legacy_trial_id, b: c.first_generation_trial_id, plate: plate(c.plate), before: c.before.toFixed(2), after: c.after.toFixed(2) })}
    </Typography>)}
    {answers.map(e => <Typography key={`${e.executed_at}:${e.action_id}`} data-testid="guild-answer" sx={{ mt: .7 }}>
      {t(e.action_schema_id === config.initial_action_schema_id ? 'guild.lectern' : 'guild.notebook', { name: short(config.observer_id), tick: e.executed_at })}
    </Typography>)}
  </>;
  if (closing) return <Box data-testid="guild-outcome" sx={{ mb: 1 }}>{ledger}</Box>;
  return <Box data-testid="guild-note" sx={{ p: .75, bgcolor: '#fff4df', borderTop: '1px solid #cbb58e', '& button': { minHeight: 44, minWidth: 44, fontSize: 12, px: .7, lineHeight: 1.2, color: '#61452d', textTransform: 'none' } }}>
    <Typography sx={{ fontSize: 12, fontWeight: 700 }}>{t('guild.fitted', { plate: plate(lab.plate) })}</Typography>
    {last && <Typography sx={{ fontSize: 12 }}>{rowText(last)}</Typography>}
    <Typography sx={{ fontSize: 12 }}>{t(hint)}</Typography>
    <Box sx={{ display: 'flex', gap: .25, alignItems: 'stretch' }}>
      {[config.legacy_id, config.first_generation_id].map(id => <Button key={id} data-testid={`guild-target-${id}`} aria-label={t('guild.address', { name: name(id) })} aria-pressed={actor === config.tutor_id && target === id}
        sx={{ bgcolor: actor === config.tutor_id && target === id ? '#e9d3a9' : 'transparent' }} onClick={() => { if (target !== id) selectTarget(id); if (actor !== config.tutor_id) selectActor(config.tutor_id); }}>{short(id)}</Button>)}
      <Button data-testid="guild-open-book" onClick={() => setOpen(true)}>{t('guild.book')}</Button>
    </Box>
    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="guild-book-title" PaperProps={{ sx: { bgcolor: '#fff7e6', color: '#543e2d', width: 'min(420px,92vw)', m: 1.5 } }}>
      <DialogTitle id="guild-book-title">{t('guild.book')}</DialogTitle><DialogContent data-testid="guild-book">{ledger}</DialogContent>
      <DialogActions><Button data-testid="guild-close-book" sx={{ minHeight: 44 }} onClick={() => setOpen(false)}>{t('app.close')}</Button></DialogActions>
    </Dialog>
  </Box>;
}
