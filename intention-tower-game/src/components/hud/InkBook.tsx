import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { translateLabel } from '../../i18n';
import type { WorldState } from '../../types/backend';

const item = 'magic-product', patrons = ['citizen-1', 'citizen-2', 'citizen-3'];
export function InkBook({ world, closing = false }: { world: WorldState; closing?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const actor = useGameState(s => s.selectedActorId), target = useGameState(s => s.selectedTargetId);
  const commands = useGameState(s => s.availableCommands);
  const pickActor = useGameState(s => s.selectActor), pickTarget = useGameState(s => s.selectTarget);
  const market = world.economy.markets?.[item], asset = world.economy.assets[item], refill = market?.refill;
  if (!market || !refill || !asset?.owner_id) return null;
  const maker = asset.owner_id;
  const short = (id: string) => patrons.includes(id) ? t(`ink.${id}`) : translateLabel(world.characters[id]?.label ?? id);
  const sales = world.economy.transactions.filter(row => row.item_id === item && row.seller_id === maker);
  const seal = (id: string) => {
    const graph = world.characters[id]?.mind_graph;
    const edge = graph && Object.values(graph.edges).find(edge => {
      const source = graph.nodes[edge.source_instance_id], effect = graph.nodes[edge.target_instance_id]?.action?.physical_effect;
      return source?.schema_id === refill.brand_schema_id && source.meme?.is_identity && edge.polarity === 'Excitatory' && edge.weight > 0 && effect?.type === 'PurchaseProduct' && effect.item_id === item;
    });
    return edge && graph.nodes[edge.source_instance_id];
  };
  const opening = refill.last_opening;
  const can = (id: string) => commands?.some(c => c.command_id === id);
  // Explain the two writers' visible receipts and wallets; command availability
  // remains the authority on whether the selected person can be given a seal.
  const writers = patrons.filter(id => world.characters[id]?.mind_graph.action_episodes?.some(e =>
    e.physical_outcome?.type === 'UsedProduct' && e.physical_outcome.item_id === item));
  const funded = writers.filter(id => world.economy.accounts[id] >= asset.unit_price);
  const sealed = patrons.find(id => seal(id));
  const stockedOpening = opening && opening.available_units >= 1 && refill.shuttered_at != null && opening.tick > refill.shuttered_at;
  const completed = (id: string) => world.progress.objectives.some(o => o.objective_id === id && o.completed);
  const hint = actor !== maker ? 'ink.pickMaker' : market.units_produced === 0 ? 'ink.mix' : !completed('ink-first-sales') ? 'ink.invite' :
    !completed('ink-first-use') ? 'ink.waitUse' : !sealed && funded.length < 2 ?
      (patrons.some(id => !writers.includes(id) && (world.economy.holdings[id]?.[item] ?? 0) > 0) ? 'ink.waitUse' :
        !asset.supply ? 'ink.thirdRestock' : 'ink.thirdInvite') :
    can('shutter-ad') && (!can('open-refill-counter') || refill.shuttered_at == null) ? 'ink.shutter' : !asset.supply ? 'ink.restock' :
    !stockedOpening ? 'ink.openHint' : sealed ? (
      seal(sealed)!.created_at < opening.tick && opening.observer_ids.includes(sealed) &&
      Object.values(world.characters[sealed].mind_graph.nodes).some(n => n.schema_id === refill.opening_schema_id && n.active &&
        n.created_at === opening.tick && n.ttl != null && world.tick - n.created_at < n.ttl) ? 'ink.watchReturn' : 'ink.returnHint') :
    can('enhance-brand') ? 'ink.sealHint' : 'ink.selectWriter';
  const shelf = t('ink.shelf', { stock: asset.supply, price: asset.unit_price });
  const ledger = <>
    <Typography sx={{ fontWeight: 750 }}>{shelf}</Typography>
    <Typography>{t('ink.made', { units: market.units_produced, cost: market.costs_incurred, revenue: sales.reduce((sum, s) => sum + s.total_price, 0), cash: world.economy.accounts[maker] })}</Typography>
    {refill.shuttered_at != null && <Typography>{t('ink.shuttered', { tick: refill.shuttered_at })}</Typography>}
    {opening && <Typography data-testid="ink-opening">{t('ink.opened', { tick: opening.tick, units: opening.available_units, names: opening.observer_ids.map(short).join(t('guild.separator')) || '—' })}</Typography>}
    {patrons.map(id => {
      const graph = world.characters[id]?.mind_graph;
      if (!graph) return null;
      const purchases = sales.filter(s => s.buyer_id === id);
      const episodes = graph.action_episodes ?? [];
      return <Box key={id} data-testid={`ink-customer-${id}`} sx={{ mt: .8, pt: .5, borderTop: '1px dotted #b59e80' }}>
        <Typography sx={{ fontWeight: 700 }}>{translateLabel(world.characters[id].label)}{seal(id) && ` · ${t('ink.seal')}`}</Typography>
        <Typography>{t('ink.pocket', { coins: world.economy.accounts[id], units: world.economy.holdings[id]?.[item] ?? 0 })}</Typography>
        {[...purchases.map((sale, i) => {
          const e = episodes.find(e => e.executed_at === sale.tick && e.physical_outcome?.type === 'PurchaseProduct' &&
            e.physical_outcome.item_id === item && e.physical_outcome.seller_id === maker && e.physical_outcome.total_price === sale.total_price);
          const cause = e?.physical_outcome?.type === 'PurchaseProduct' ? e.physical_outcome.desire_schema_id : null;
          return { tick: sale.tick, line: <Typography key={`sale:${i}`} data-testid="ink-sale">{t(cause === refill.brand_schema_id ? 'ink.returnSale' : cause === market.desire_schema_id ? 'ink.firstSale' : 'ink.sale', { tick: sale.tick, cost: sale.total_price })}</Typography> };
        }), ...episodes.flatMap((e, i) => {
          const p = e.physical_outcome;
          return p?.type === 'UsedProduct' && p.item_id === item ? [{ tick: e.executed_at, line: <Typography key={`use:${i}`} data-testid="ink-use">{t('ink.used', { tick: e.executed_at, purchase: p.purchased_at, before: p.quantity_before, after: p.quantity_after })}</Typography> }] : [];
        })].sort((a,b) => a.tick-b.tick).map(row => row.line)}
      </Box>;
    })}
    {world.legacy_consumer_book && <Typography sx={{ mt: 1, fontStyle: 'italic' }}>{t('ink.archive')}</Typography>}
  </>;
  if (closing) return <Box data-testid="ink-outcome" sx={{ '& p': { fontSize: 14, lineHeight: 1.5 }, mb: 1 }}>{ledger}</Box>;
  return <Box data-testid="ink-note" sx={{ p: .75, bgcolor: '#fff4df', borderTop: '1px solid #c7b08d', '& button': { minHeight: 44, minWidth: 44, px: .25, color: '#59412d', fontSize: 12, textTransform: 'none' } }}>
    <Typography sx={{ fontSize: 12, fontWeight: 750 }}>{shelf}</Typography><Typography sx={{ fontSize: 12 }}>{t(hint, { price: asset.unit_price, names: funded.map(short).join(t('guild.separator')) })}</Typography>
    <Box sx={{ display: 'flex', flexWrap: 'wrap' }}>{patrons.map(id => <Button key={id} data-testid={`ink-target-${id}`} aria-label={t('ink.select', { name: translateLabel(world.characters[id]?.label ?? id) })}
      aria-pressed={actor === maker && target === id} sx={{ bgcolor: actor === maker && target === id ? '#e8d5b1' : 'transparent' }} onClick={() => { if (target !== id) pickTarget(id); if (actor !== maker) pickActor(maker); }}>{short(id)}</Button>)}
      <Button data-testid="ink-open-book" onClick={() => setOpen(true)}>{t('ink.book')}</Button></Box>
    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="ink-book-title" PaperProps={{ sx: { bgcolor: '#fff7e7', color: '#57402d', width: 'min(430px,92vw)', m: 1.5 } }}>
      <DialogTitle id="ink-book-title">{t('ink.book')}</DialogTitle><DialogContent data-testid="ink-book" sx={{ '& p': { fontSize: 14, lineHeight: 1.5 } }}>{ledger}</DialogContent>
      <DialogActions><Button data-testid="ink-close-book" sx={{ minHeight: 44 }} onClick={() => setOpen(false)}>{t('app.close')}</Button></DialogActions>
    </Dialog>
  </Box>;
}
