import assert from 'node:assert/strict';

export async function illusionAwakeningRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [], person = 'trapped-person';
  const state = world => world.layered_world[person];
  const episodes = world => world.characters[person].mind_graph.action_episodes;
  const capture = async (label, episode) => {
    const world = await snapshot(), layer = state(world);
    const stage = { label, tick: world.tick, status: world.progress.status, room: world.character_rooms[person], position: world.characters[person].position, context: layer.context_id, depth: layer.stack.length, transitions: layer.transitions, observations: Object.values(layer.observations), episode };
    stages.push(stage); await record(stage, world); return world;
  };
  const invite = async (label, action) => {
    const before = await snapshot(), count = episodes(before).length;
    await execute('call-name', 'illusionist', person);
    let world = await snapshot();
    for (let i = 0; i < 12 && episodes(world).length === count; i++) { await step(); world = await snapshot(); }
    const responses = episodes(world).slice(count).filter(e => ['it:concept/stay-in-illusion', 'it:concept/break-free'].includes(e.action_schema_id));
    assert.equal(responses.length, 1);
    const episode = responses[0];
    assert.equal(episode.action_schema_id, action); assert.equal(episode.physical_outcome.type, 'Choice');
    assert.equal(episode.stimulus.observation_schema_id, 'it:concept/hear-real-name');
    assert.equal(episode.stimulus.emitter_id, 'illusionist'); assert.ok(episode.executed_at > before.tick);
    return capture(label, { actionId: episode.action_id, action: episode.action_schema_id, executedAt: episode.executed_at, stimulus: episode.stimulus, outcome: episode.physical_outcome });
  };
  let world = await capture('initial');
  assert.equal(world.character_rooms[person], 'dream-room'); assert.equal(state(world).stack.length, 1);
  assert.ok(state(world).transitions.some(t => t.authored_initial));
  assert.equal(world.progress.status, 'InProgress');
  world = await invite('stays-in-illusion', 'it:concept/stay-in-illusion');
  assert.equal(state(world).stack.length, 1); assert.equal(world.progress.status, 'InProgress');
  await execute('trigger-memory-fragment', 'illusionist', person);
  world = await capture('memory-restored');
  assert.equal(state(world).stack.length, 1, 'Memory alone does not exit'); assert.equal(world.progress.status, 'InProgress');
  world = await invite('awakens', 'it:concept/break-free');
  const episode = stages.at(-1).episode, transition = state(world).transitions.find(t => t.kind === 'returned' && t.source_action_id === episode.actionId && t.at_tick === episode.executedAt);
  assert.ok(transition, 'Return is causally tied to actual choice'); assert.equal(transition.authored_initial, false);
  assert.equal(transition.from_room, 'dream-room'); assert.equal(transition.to_room, 'waking-room');
  assert.equal(world.character_rooms[person], 'waking-room'); assert.equal(state(world).stack.length, 0);
  assert.equal(world.progress.status, 'InProgress', 'Return without reality observation is not victory');
  assert.equal(Object.values(state(world).observations).length, 0);
  await execute('observe-real-danger', person, null);
  world = await capture('danger-observed');
  const observation = Object.values(state(world).observations).find(o => o.item_id === 'real-danger');
  assert.ok(observation); assert.equal(observation.room_id, 'waking-room'); assert.equal(observation.depth, 0); assert.equal(observation.is_virtual, false);
  assert.ok(observation.sequence > transition.sequence); assert.ok(observation.observed_at_tick >= transition.at_tick);
  assert.equal(world.character_rooms[person], 'waking-room'); assert.equal(world.progress.status, 'Won');
  assert.ok(world.progress.objectives.every(o => o.completed));
  return { tick: world.tick, status: world.progress.status, commands: world.progress.command_counts, stages };
}
