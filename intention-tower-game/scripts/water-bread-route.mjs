import assert from 'node:assert/strict';

/** The same authoritative subject completes the bread contrast and water choice. */
export async function waterBreadRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [];
  const need = (world, schema) => Object.values(world.characters.subject.mind_graph.nodes).find(node => node.schema_id === `it:concept/${schema}`).value;
  const capture = async (label, receipt) => {
    const world = await snapshot();
    const stage = { label, tick: world.tick, status: world.progress.status, subject: 'subject',
      inventory: Object.fromEntries(['wet-bread', 'dry-food', 'water'].map(id => [id, world.items[id].quantity])),
      hunger: need(world, 'hunger'), thirst: need(world, 'thirst'), receipt };
    stages.push(stage); await record(stage, world); return stage;
  };
  const waitDecision = async (item, decision, since) => {
    for (let i = 0; i <= 12; i++) {
      const world = await snapshot();
      const episode = world.characters.subject.mind_graph.action_episodes.find(episode => episode.executed_at > since
        && episode.physical_outcome?.type === 'OfferedItem' && episode.physical_outcome.item_id === item && episode.physical_outcome.decision === decision);
      if (episode) return { executedAt: episode.executed_at, actionId: episode.action_id, ...episode.physical_outcome };
      assert.equal(world.progress.status, 'InProgress', `Cannot wait for ${item} ${decision} after terminal result`);
      if (i < 12) await step();
    }
    assert.fail(`Subject did not actually ${decision} ${item}`);
  };
  const initial = await capture('initial');
  assert.equal(initial.inventory['wet-bread'], 1);
  assert.equal(initial.inventory['dry-food'], 0);
  await execute('activate-mind-stamp');
  await capture('stamped');
  const beforeWet = (await snapshot()).tick;
  await execute('offer-wet-bread');
  const refusal = await waitDecision('wet-bread', 'Decline', beforeWet);
  assert.equal(refusal.need_schema_id, 'it:concept/hunger');
  assert.equal(refusal.quantity_before, refusal.quantity_after);
  assert.equal(refusal.need_before, refusal.need_after);
  const wet = await capture('wet-refused', refusal);
  assert.equal(wet.inventory['wet-bread'], initial.inventory['wet-bread']);
  assert.equal(wet.inventory.water, initial.inventory.water);
  await execute('dry-bread');
  const dried = await capture('bread-dried');
  assert.equal(dried.inventory['wet-bread'], wet.inventory['wet-bread'] - 1);
  assert.equal(dried.inventory['dry-food'], wet.inventory['dry-food'] + 1);
  assert.equal(dried.inventory.water, initial.inventory.water);
  const beforeDry = (await snapshot()).tick;
  await execute('offer-dry-food');
  const consumption = await waitDecision('dry-food', 'Consume', beforeDry);
  assert.ok(consumption.executedAt > refusal.executedAt);
  assert.equal(consumption.need_schema_id, 'it:concept/hunger');
  assert.equal(consumption.quantity_after, consumption.quantity_before - 1);
  assert.ok(consumption.need_after < consumption.need_before, 'Only actual eating relieves hunger');
  const eaten = await capture('dry-consumed', consumption);
  assert.equal(eaten.inventory['dry-food'], 0);
  assert.equal(eaten.inventory.water, initial.inventory.water);
  assert.ok(eaten.thirst >= initial.thirst, 'Bread must not satisfy thirst');
  assert.equal(eaten.status, 'InProgress', 'Bread contrast alone does not complete water choice');

  const beforeWater = (await snapshot()).tick;
  await execute('offer-water');
  const waterRefusal = await waitDecision('water', 'Decline', beforeWater);
  assert.equal(waterRefusal.quantity_before, waterRefusal.quantity_after);
  assert.equal(waterRefusal.need_before, waterRefusal.need_after);
  await capture('water-refused', waterRefusal);
  for (let i = 0; i < 7; i++) await execute('attempt-rational-persuasion');
  const beforeDrink = (await snapshot()).tick;
  await execute('offer-water');
  const drink = await waitDecision('water', 'Consume', beforeDrink);
  assert.equal(drink.need_schema_id, 'it:concept/thirst');
  assert.ok(drink.need_after < drink.need_before);
  const final = await capture('water-consumed', drink);
  assert.equal(final.inventory.water, initial.inventory.water - 1);
  assert.equal(final.status, 'Won');
  return { stages, tick: final.tick, status: final.status };
}
