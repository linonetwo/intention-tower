import assert from 'node:assert/strict';

const id = name => `it:concept/${name}`;
const receipts = (world, actor) => world.characters[actor].mind_graph.action_episodes.filter(e =>
  e.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === id('court-recess'));
const stamina = (world, actor) => Object.values(world.characters[actor].mind_graph.nodes)
  .find(n => n.schema_id === id('stamina')).value;

// Both transports queue normal paused commands and advance the same Rust clock.
// Each branch starts a fresh court. The observer only reads snapshots/DOM.
export async function courtRecessRoute({ branch, snapshot, execute, step, record = async () => {} }) {
  assert.ok(['stay-then-release', 'early-release'].includes(branch));
  const stages = [], answers = [];
  const observe = async (stage, world, completed) => {
    const goals = world.progress.objectives.filter(o => o.completed).map(o => o.objective_id);
    assert.deepEqual(goals, ['court-first-recess', 'court-public-honour', 'court-final-recess'].slice(0, completed));
    assert.equal(world.progress.status, completed === 3 ? 'Won' : 'InProgress');
    assert.equal(stamina(world, 'king'), 1); assert.equal(receipts(world,'king').length, 0);
    assert.equal(stamina(world, 'minister'), answers.some(e => e.cost) ? .8 : 1);
    stages.push({ stage, tick: world.tick, completed, ministerStamina: stamina(world,'minister'), kingStamina: stamina(world,'king') });
    await record(stage, world);
  };
  const present = async command => {
    const before = await snapshot();
    await execute(command); await step();
    const after = await snapshot();
    assert.equal(stamina(after, 'minister'), stamina(before, 'minister'), `${command} is not a physical choice or debit`);
    assert.equal(receipts(after, 'minister').length, receipts(before, 'minister').length);
    return after;
  };
  const ask = async (action, input) => {
    const stayed = action === 'keep-ceremony', destination = stayed ? 'court' : 'shaded-walk';
    const before = await snapshot(), x = before.items[destination].position.x, posture = stayed ? 'standing' : 'sitting';
    const question = await present('ask-court-recess');
    let world = question;
    const path = [];
    let priorX = before.characters.minister.position.x, captureWalk = false;
    for (let i = 0; i < 32 && receipts(world, 'minister').length === answers.length; i++) {
      const position = world.characters.minister.position;
      assert.ok(Math.abs(position.x-priorX)<=40 && Math.abs(x-position.x)<=Math.abs(x-priorX));
      assert.equal(position.y,300); assert.equal(stamina(world,'minister'),stamina(before,'minister'));
      assert.deepEqual(world.characters.king.position,before.characters.king.position);
      if (position.x!==priorX) {
        path.push({tick:world.tick,x:position.x,stamina:stamina(world,'minister')});
        if (!captureWalk && stayed && position.x !== x) { await record('walking-to-ceremony',world); captureWalk=true; }
      }
      priorX=position.x;
      await step(); world = await snapshot();
    }
    const episodes = receipts(world, 'minister');
    assert.equal(episodes.length, answers.length+1);
    const e = episodes.at(-1), stimulus = e.stimulus, inputs = e.choice_inputs ?? [];
    assert.equal(stimulus.emitter_id, 'king'); assert.equal(stimulus.presented_at, question.tick);
    assert.equal(stimulus.presentation_count, answers.length+1);
    assert.equal(e.action_schema_id, id(action)); assert.equal(e.autonomous, false);
    assert.ok(stimulus.presented_at <= e.executed_at);
    assert.ok(Math.abs(x-priorX)<=40);
    assert.deepEqual(world.characters.minister.position,{x,y:300}); assert.equal(world.character_postures.minister,posture);
    assert.deepEqual(e.choice_arrival,{item_id:destination,x,y:300,posture});
    if (before.characters.minister.position.x !== x) assert.ok(path.length > 0, 'Reaching another location takes real intermediate steps');
    if (input) {
      assert.ok(inputs.some(i => i.observation_schema_id === id(input.schema) && i.emitter_id === 'king' &&
        i.presented_at === input.tick && i.presented_at < stimulus.presented_at));
    } else assert.deepEqual(inputs, []);
    if (action === 'keep-ceremony') {
      assert.deepEqual(e.choice_cost, { resource_schema_id: id('stamina'), before: stamina(question,'minister'), after: stamina(world,'minister') });
      assert.equal(e.choice_cost.before, 1); assert.equal(e.choice_cost.after, .8);
    } else assert.equal(e.choice_cost, undefined);
    answers.push({ actor:'minister', tick:e.executed_at, action, physicalOutcome:e.physical_outcome, stimulus,
      inputs, arrival:e.choice_arrival, path, cost:e.choice_cost ?? null });
    return world;
  };
  await observe('opening', await snapshot(), 0);
  await observe('first-shade', await ask('rest-in-shade'), 1);
  const honoured = await present('offer-place-of-honour');
  await observe('honoured', honoured, 2);
  if (branch === 'stay-then-release') {
    await observe('stayed', await ask('keep-ceremony', { schema:'public-honour', tick:honoured.tick }), 2);
  }
  const released = await present('release-from-duty');
  await observe('released', released, 2);
  const final = await ask('rest-in-shade', { schema:'release-from-duty', tick:released.tick });
  await observe('last-shade', final, 3);
  return { branch, tick:final.tick, status:final.progress.status, stages, answers };
}
