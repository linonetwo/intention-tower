import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { presentationId } from '../../data/levels/allLevels';
import { translateLabel } from '../../i18n';
import type { WorldState } from '../../types/backend';

/** Both the street note and the closing book read the current product ledger, never the archived book. */
export function BakeryBook({ world, compact = false }: { world: WorldState; compact?: boolean }) {
  const { t } = useTranslation();
  const market = world.economy.markets?.product;
  const asset = world.economy.assets.product;
  if (presentationId(world.level_id) !== 'crowd' || !market || !asset?.owner_id) return null;
  const sales = world.economy.transactions.filter(row => row.item_id === asset.item_id && row.seller_id === asset.owner_id);
  const income = sales.reduce((sum, row) => sum + row.total_price, 0);
  const net = income - market.costs_incurred;
  return <Box data-testid={compact ? 'bakery-street-note' : 'bakery-book'} sx={{ px: 1.25, py: .7, color: '#57412b', bgcolor: '#fff7e6', borderTop: '1px solid #cdb792', '& p': { fontSize: compact ? 12 : 14, lineHeight: 1.5 } }}>
    <Box sx={{ display: 'flex', gap: .75, alignItems: 'center' }}>
      <img src="/mods/gpt-image-2-pack/sideview/props/honey-bun.png" width={compact ? 27 : 40} height={compact ? 27 : 40} alt="" style={{ objectFit: 'contain' }} />
      <Typography sx={{ fontWeight: 750 }}>{t(market.opened ? 'bakery.open' : 'bakery.closed')}</Typography>
    </Box>
    <Typography>{t('bakery.stock', { demand: asset.demand, stock: asset.supply, sold: sales.reduce((sum, sale) => sum + sale.quantity, 0) })}</Typography>
    <Typography>{t('bakery.net', { income, costs: market.costs_incurred, net })}</Typography>
    {!compact && <>
      <Typography>{t('bakery.cash', { cash: world.economy.accounts[asset.owner_id], produced: market.units_produced, price: asset.unit_price })}</Typography>
      {market.opened && <Typography>{t('bakery.expenses', { opening: market.opening_cost, production: market.costs_incurred - market.opening_cost })}</Typography>}
      <Typography sx={{ mt: 1, fontWeight: 700 }}>{t('bakery.receipts')}</Typography>
      {sales.length === 0 && <Typography>{t('bakery.noSales')}</Typography>}
      {sales.map((sale, i) => {
        const buyer = world.characters[sale.buyer_id];
        const chosen = buyer?.mind_graph.action_episodes?.some(e => e.executed_at === sale.tick && e.autonomous && e.stimulus == null &&
          e.physical_outcome?.type === 'PurchaseProduct' && e.physical_outcome.item_id === sale.item_id &&
          e.physical_outcome.seller_id === sale.seller_id && e.physical_outcome.total_price === sale.total_price);
        return <Typography key={i} data-testid="bakery-sale" sx={{ borderBottom: '1px dotted #cdb792', py: .35 }}>{t(chosen ? 'bakery.chosenSale' : 'bakery.sale', { tick: sale.tick, buyer: translateLabel(buyer?.label ?? sale.buyer_id), qty: sale.quantity, price: sale.total_price })}</Typography>;
      })}
    </>}
  </Box>;
}
