import assert from 'node:assert/strict';

const seller = 'player-capitalist', desire = 'it:concept/desire-for-product';
const buyers = [1, 2, 3, 4, 5].map(n => `citizen-${n}`);
const neighbors = [1, 2, 3, 4, 5].map(n => `riverside-${n}`);
const owned = (world, id) => world.economy.holdings[id]?.product ?? 0;
const episodes = (world, id) => world.characters[id].mind_graph.action_episodes
  .filter(e => e.physical_outcome?.type === 'PurchaseProduct');
const wants = (world, id) => Object.values(world.characters[id].mind_graph.nodes)
  .some(n => n.schema_id === desire && n.active && n.value > 0);

// Both transports queue ordinary player commands. All customer actions are
// played by Rust on ticks; neither transport simulates a transaction.
export async function crowdRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [];
  const inspect = async (name, world) => {
    const { markets: { product: market }, assets: { product: asset }, accounts, transactions } = world.economy;
    assert.equal(world.items.product.quantity, asset.supply);
    assert.equal(owned(world, seller), asset.supply);
    for (const id of neighbors) {
      assert.equal(world.character_rooms[id], 'riverside');
      assert.equal(wants(world, id), false); assert.equal(owned(world, id), 0);
      assert.equal(episodes(world, id).length, 0);
      assert.equal(accounts[id], initial.economy.accounts[id]);
    }
    const summary = { name, tick: world.tick, status: world.progress.status, demand: asset.demand,
      opened: market.opened, produced: market.units_produced, stock: asset.supply, spent: market.costs_incurred,
      sellerCash: accounts[seller], sales: transactions.length, localWants: buyers.filter(id => wants(world, id)) };
    stages.push(summary);
    await record(name, world);
    return summary;
  };
  const initial = await snapshot(), opening = initial.economy.accounts;
  const command = async id => { await execute(id); await step(); return snapshot(); };
  assert.deepEqual(buyers.map(id => opening[id]), [8, 9, 10, 12, 14]);
  assert.equal(initial.economy.assets.product.unit_price, 8);
  const before = await inspect('opening', initial);
  assert.deepEqual([before.demand, before.opened, before.stock, before.spent, before.sellerCash, before.sales],
    [0, false, 0, 0, 18, 0]);

  await command('place-billboard');
  // A quiet, stockless observation separates wanting bread from buying it.
  await step();
  const advertised = await snapshot(), latent = await inspect('advertised', advertised);
  assert.deepEqual([latent.demand, latent.opened, latent.stock, latent.sales], [5, false, 0, 0]);
  assert.deepEqual(latent.localWants, buyers); assert.deepEqual(advertised.economy.accounts, opening);
  const opened = await command('build-factory'), factory = await inspect('factory-open', opened);
  assert.deepEqual([factory.opened, factory.stock, factory.produced, factory.spent, factory.sellerCash, factory.sales],
    [true, 0, 0, 8, 10, 0]);
  assert.equal(factory.status, 'InProgress');
  for (const world of [initial, advertised, opened]) for (const id of buyers) {
    assert.equal(episodes(world, id).length, 0); assert.equal(owned(world, id), 0);
    assert.equal(world.economy.accounts[id], opening[id]);
  }

  let world = await command('produce-batch');
  const batch = await inspect('batch', world);
  assert.deepEqual([batch.produced, batch.stock, batch.sales, batch.spent, batch.sellerCash, batch.status],
    [5, 5, 0, 18, 0, 'InProgress']);
  while (world.progress.status === 'InProgress' && world.tick - batch.tick < 20) {
    await step(); world = await snapshot();
  }
  assert.equal(world.progress.status, 'Won');
  const paid = await inspect('sold-out', world);
  assert.deepEqual([paid.stock, paid.sales, paid.sellerCash], [0, 5, 40]);
  const receipts = buyers.map(id => {
    const matching = world.economy.transactions.filter(t => t.buyer_id === id);
    assert.equal(matching.length, 1); const [transaction] = matching;
    assert.ok(transaction.tick > batch.tick, 'Residents buy from an actual batch on a later tick');
    assert.equal(transaction.quantity, 1); assert.equal(transaction.total_price, 8);
    assert.equal(transaction.item_id, 'product'); assert.equal(transaction.seller_id, seller);
    assert.equal(owned(world, id), 1); assert.equal(world.economy.accounts[id], opening[id] - 8);
    const actions = episodes(world, id); assert.equal(actions.length, 1); const [episode] = actions;
    assert.equal(episode.autonomous, true); assert.equal(episode.stimulus, null);
    assert.equal(episode.executed_at, transaction.tick);
    assert.deepEqual(episode.physical_outcome, { type: 'PurchaseProduct', item_id: 'product', seller_id: seller,
      total_price: 8, desire_schema_id: desire });
    return { actor: id, beforeCash: opening[id], afterCash: world.economy.accounts[id], owned: owned(world, id),
      transaction, executedAt: episode.executed_at, action: episode.action_schema_id, autonomous: episode.autonomous,
      stimulus: episode.stimulus, physicalOutcome: episode.physical_outcome };
  });
  const revenue = receipts.reduce((sum, r) => sum + r.transaction.total_price, 0);
  const net = revenue - paid.spent;
  assert.equal(net, 22); assert.equal(net, paid.sellerCash - before.sellerCash);
  return { tick: world.tick, status: paid.status, stages, receipts, revenue, openingCost: factory.spent,
    batchCost: paid.spent - factory.spent, net, unaffectedNeighbors: neighbors.map(id => ({ actor: id, cash: world.economy.accounts[id] })) };
}
