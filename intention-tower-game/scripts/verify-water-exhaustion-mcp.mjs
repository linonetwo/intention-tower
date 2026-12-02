import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const url = process.env.MCP_URL ?? 'http://127.0.0.1:19222/mcp';
let id = 0;
async function call(name, args = {}) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }) });
  const result = await response.json();
  if (result.error) throw Error(JSON.stringify(result.error));
  return JSON.parse(result.result.content.find(c => c.type === 'text').text);
}
async function run(finalWin) {
  await call('load_level', { level_id: 'water-is-poison' });
  await call('set_time_speed', { speed: 0 });
  const initial = await call('snapshot');
  assert.equal(initial.items.water.quantity, 10);
  const events = {};
  const step = async () => { const result = await call('step_tick'); for (const event of result.events ?? []) { const key = Object.keys(event)[0]; events[key] = (events[key] ?? 0) + 1; } };
  const act = async command_id => { const result = await call('execute_command', { command_id, actor_id: 'hines', target_id: 'subject' }); assert.notEqual(result.success, false); await step(); await step(); };
  let world;
  for (let portion = 0; portion < (finalWin ? 9 : 10); portion++) {
    world = await call('snapshot');
    for (let wait = 0; world.characters.subject.mind_graph.nodes['subj-thirst'].value < 0.25; wait++) {
      assert.ok(wait < 1000, 'natural thirst must return'); await step(); world = await call('snapshot');
    }
    const before = world.items.water.quantity;
    await act('offer-water');
    world = await call('snapshot');
    assert.equal(world.items.water.quantity, before - 1);
  }
  if (finalWin) {
    await act('activate-mind-stamp'); await act('offer-water');
    assert.equal((await call('snapshot')).items.water.quantity, 1);
    for (let n = 0; n < 7; n++) await act('attempt-rational-persuasion');
    await act('offer-water');
    world = await call('snapshot');
    assert.equal(world.items.water.quantity, 0);
    assert.equal(world.progress.status, 'InProgress', 'Finished water experiment must leave bread experiment playable');
    for (const objectiveId of ['test-choice', 'counter-with-reason']) assert.ok(world.progress.objectives.find(o => o.objective_id === objectiveId)?.completed);
    // Restore the authored fear condition through the real stamp command;
    // persuasion used for drinking must not stand in for refusal of wet bread.
    await act('activate-mind-stamp');
    await act('offer-wet-bread');
    world = await call('snapshot');
    assert.equal(world.items['wet-bread'].quantity, 1);
    assert.ok(world.characters.subject.mind_graph.action_episodes.some(e => e.physical_outcome?.item_id === 'wet-bread' && e.physical_outcome.decision === 'Decline'));
    await act('dry-bread');
    await act('offer-dry-food');
  }
  world = await call('snapshot');
  assert.equal(world.items.water.quantity, 0);
  assert.equal(world.progress.status, finalWin ? 'Won' : 'Lost');
  return { route: finalWin ? 'nine-consumed-then-refusal-and-final-drink' : 'ten-baseline-consumptions', initialQuantity: 10, tick: world.tick, status: world.progress.status, outcomeLabel: world.progress.outcome_label, quantity: world.items.water.quantity, thirst: world.characters.subject.mind_graph.nodes['subj-thirst'].value, objectives: world.progress.objectives.map(o => ({ id: o.objective_id, completed: o.completed })), decisions: world.characters.subject.mind_graph.action_episodes.filter(e => e.physical_outcome?.type === 'OfferedItem').map(e => ({ tick: e.executed_at, ...e.physical_outcome })), events };
}
const results = [await run(false), await run(true)];
await mkdir('../docs/playtest/water-bread', { recursive: true });
await writeFile('../docs/playtest/water-bread/exhaustion.json', JSON.stringify({ endpoint: url, results }, null, 2) + '\n');
console.log(JSON.stringify(results.map(({ route, tick, status, quantity, events }) => ({ route, tick, status, quantity, events })), null, 2));
