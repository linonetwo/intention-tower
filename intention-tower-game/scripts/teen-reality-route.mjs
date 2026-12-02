import assert from 'node:assert/strict';

export async function teenRealityRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [];
  const graph = world => world.characters['addict-teen'].mind_graph;
  const choices = world => graph(world).action_episodes.filter(e => ['it:concept/play-game', 'it:concept/real-study'].includes(e.action_schema_id));
  const initial = await snapshot();
  assert.deepEqual(Object.values(graph(initial).nodes).filter(n => n.is_virtual).map(n => n.instance_id).sort(), ['teen-game-achievement', 'teen-game-rank', 'teen-game-social', 'teen-virtual-pleasure']);
  const invite = async (label, expected) => {
    const before = await snapshot(), count = choices(before).length;
    await execute('game-invitation');
    let world = await snapshot();
    for (let wait = 0; wait < 12 && choices(world).length === count; wait++) { await step(); world = await snapshot(); }
    const episodes = choices(world).slice(count);
    assert.equal(episodes.length, 1, 'One invitation produces one actual competing choice');
    assert.equal(episodes[0].action_schema_id, expected);
    assert.ok(episodes[0].executed_at > before.tick);
    assert.equal(episodes[0].physical_outcome?.type, 'Choice');
    assert.equal(episodes[0].stimulus?.observation_schema_id, 'it:concept/game-invitation');
    assert.equal(episodes[0].stimulus?.emitter_id, 'real-friend');
    assert.ok(!stages.some(s => s.episode.stimulus.presented_at === episodes[0].stimulus.presented_at), 'Independent invitation receipt');
    const stage = { label, invitationAfterTick: before.tick, tick: world.tick, status: world.progress.status, episode: { action: episodes[0].action_schema_id, executed_at: episodes[0].executed_at, outcome: episodes[0].physical_outcome, stimulus: episodes[0].stimulus }, objectives: world.progress.objectives.map(o => ({ id: o.objective_id, completed: o.completed })) };
    stages.push(stage); await record(stage, world);
  };
  await invite('baseline-game', 'it:concept/play-game');
  assert.equal((await snapshot()).progress.status, 'InProgress');
  await execute('show-real-world');
  for (const command of ['build-real-meaning', 'cut-game-connection']) { await execute(command); await execute(command); }
  await invite('first-real-study', 'it:concept/real-study');
  assert.equal((await snapshot()).progress.status, 'InProgress');
  await invite('repeat-real-study-1', 'it:concept/real-study');
  assert.equal((await snapshot()).progress.status, 'InProgress');
  await invite('repeat-real-study-2', 'it:concept/real-study');
  const final = await snapshot();
  assert.equal(final.progress.status, 'Won');
  assert.ok(final.progress.objectives.every(o => o.completed));
  return { tick: final.tick, status: final.progress.status, commands: final.progress.command_counts, stages };
}
