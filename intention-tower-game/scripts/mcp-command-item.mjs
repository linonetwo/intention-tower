import assert from 'node:assert/strict';

// Availability and execution both check the actor's left hand, even while paused.
export async function prepareCommandItem(call, actor_id, command_id, world) {
  world ??= await call('snapshot');
  const command = world.command_defs.find(candidate => candidate.command_id === command_id);
  assert.ok(command, `${world.level_id}: missing ${command_id}`);
  const { item_id } = command;
  if (item_id == null) return command;

  const item = world.items[item_id];
  assert.ok(item, `${world.level_id}: missing ${item_id} for ${command_id}`);
  if (item.owner_id == null) {
    const taken = await call('take_item', { actor_id, item_id });
    assert.equal(taken.items[item_id].owner_id, actor_id);
    assert.equal(taken.left_hand[actor_id], world.left_hand[actor_id]);
    assert.equal(taken.tick, world.tick);
  } else {
    assert.equal(item.owner_id, actor_id, `${actor_id} cannot use another actor's ${item_id}`);
  }
  if (world.left_hand[actor_id] !== item_id) {
    const equipped = await call('equip_item', { actor_id, item_id });
    assert.equal(equipped.left_hand[actor_id], item_id);
    assert.equal(equipped.tick, world.tick);
  }
  return command;
}
