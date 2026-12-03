import assert from 'node:assert/strict';

export async function triggerDuelRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [], initial = await snapshot();
  const player = initial.characters['player-agent'], guard = initial.characters['enemy-target'];
  const playerRoom = initial.character_rooms['player-agent'], guardRoom = initial.character_rooms['enemy-target'];
  const state = world => world.layered_world['enemy-target'];
  const episodes = world => world.characters['enemy-target'].mind_graph.action_episodes;
  const capture = async (label, episode) => {
    const world = await snapshot();
    assert.deepEqual(world.characters['player-agent'].position, player.position, 'Player remains in the base world');
    assert.equal(world.character_rooms['player-agent'], playerRoom);
    const stage = { label, tick: world.tick, status: world.progress.status, playerRoom, playerPosition: world.characters['player-agent'].position, guardRoom: world.character_rooms['enemy-target'], guardPosition: world.characters['enemy-target'].position,
      health: Object.values(world.characters['enemy-target'].mind_graph.nodes).find(n => n.schema_id === 'it:concept/health').value,
      stack: state(world).stack, erasedAt: state(world).board_piece_erased_at, episode: episode ? { action: episode.action_schema_id, executedAt: episode.executed_at, stimulus: episode.stimulus, outcome: episode.physical_outcome } : undefined };
    stages.push(stage); await record(stage, world); return world;
  };
  const invite = async (label, action) => {
    const before = (await snapshot()), count = episodes(before).length;
    await execute('present-story-token'); let world = await snapshot();
    for (let i = 0; i < 12 && episodes(world).length === count; i++) { await step(); world = await snapshot(); }
    const response = episodes(world).slice(count).filter(e => ['it:concept/guard-post', 'it:concept/play-game'].includes(e.action_schema_id));
    assert.equal(response.length, 1); assert.equal(response[0].action_schema_id, action);
    assert.equal(response[0].stimulus?.observation_schema_id, 'it:concept/story-invitation');
    assert.equal(response[0].stimulus?.emitter_id, 'player-agent');
    assert.ok(response[0].executed_at > before.tick);
    return capture(label, response[0]);
  };
  await capture('initial');
  let world = await invite('holds-post', 'it:concept/guard-post');
  assert.equal(state(world).stack.length, 0); assert.equal(world.character_rooms['enemy-target'], guardRoom);
  await execute('cast-game-meme'); world = await capture('meme-cast');
  assert.equal(state(world).stack.length, 0, 'Meme alone is not actual departure');
  world = await invite('enters-story', 'it:concept/play-game');
  assert.equal(state(world).stack.length, 1);
  assert.deepEqual(state(world).stack[0].position, guard.position);
  assert.equal(state(world).stack[0].room_id, guardRoom);
  assert.notEqual(world.character_rooms['enemy-target'], guardRoom);
  assert.equal(world.progress.status, 'InProgress');
  await execute('erase-board-piece'); world = await capture('piece-erased');
  assert.equal(stages.at(-1).health, 0);
  assert.ok(state(world).board_piece_erased_at != null, 'Actual erasure record, not health alone');
  assert.equal(world.progress.status, 'Won');
  assert.ok(world.progress.objectives.every(o => o.completed));
  return { tick: world.tick, status: world.progress.status, commands: world.progress.command_counts, stages };
}
