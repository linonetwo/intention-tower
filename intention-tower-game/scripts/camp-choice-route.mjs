import assert from 'node:assert/strict';

const a = 'soldier-1', b = 'soldier-2', chen = 'chen-sheng', wu = 'wu-guang';
const id = name => `it:concept/${name}`;
const opportunity = id('camp-choice'), notice = id('certain-death-if-late'), option = id('uncertain-future');
const choices = (world, actor) => world.characters[actor].mind_graph.action_episodes.filter(e =>
  e.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === opportunity);

// The same route drives real buttons and the authoritative MCP. No graph,
// save, selected character, time or choice receipt is injected.
export async function campChoiceRoute({ snapshot, execute, step, record = async () => {} }) {
  const stages = [], decisions = [];
  const play = async (command, speaker, target) => { await execute(command, speaker, target); await step(); return snapshot(); };
  const check = async (stage, world, expected) => {
    const goals = world.progress.objectives.filter(o => o.completed).map(o => o.objective_id);
    assert.deepEqual(goals, ['camp-first-report', 'camp-risk-comparison', 'camp-changed-choice'].slice(0, expected), stage);
    assert.equal(world.progress.status, expected === 3 ? 'Won' : 'InProgress');
    assert.equal(choices(world, 'soldier-3').length, 0, 'The unaddressed third soldier has no choice receipt');
    stages.push({ stage, tick: world.tick, goals });
    await record(stage, world);
  };
  const ask = async (target, action, baseline) => {
    const count = choices(await snapshot(), target).length;
    let world = await play('ask-camp-choice', chen, target);
    for (let i = 0; i < 6 && choices(world, target).length === count; i++) { await step(); world = await snapshot(); }
    const actions = choices(world, target);
    assert.equal(actions.length, count + 1, `${target}: exactly one new decision after neutral question`);
    const episode = actions.at(-1);
    assert.equal(episode.action_schema_id, id(action)); assert.equal(episode.stimulus.emitter_id, chen);
    assert.equal(episode.autonomous, false, 'A neutral roll call prompted this independently selected answer');
    assert.ok(episode.stimulus.presentation_count > 0);
    const inputs = episode.choice_inputs ?? [];
    if (baseline) {
      assert.deepEqual(inputs.map(i => [i.observation_schema_id, i.emitter_id]).sort(),
        [[notice, chen], [option, wu]].sort());
      const rain = inputs.find(i => i.observation_schema_id === notice), other = inputs.find(i => i.observation_schema_id === option);
      assert.ok([rain, other].every(i => baseline.executed_at < i.presented_at && i.presented_at < episode.stimulus.presented_at));
      assert.ok(episode.stimulus.presented_at <= episode.executed_at);
    } else assert.deepEqual(inputs, []);
    decisions.push({ actor: target, tick: episode.executed_at, action: episode.action_schema_id, autonomous: episode.autonomous,
      stimulus: episode.stimulus, choiceInputs: inputs, physicalOutcome: episode.physical_outcome });
    return { world, episode };
  };
  const initial = await snapshot();
  await check('opening', initial, 0);
  const first = await ask(a, 'surrender'); await check('initial-report', first.world, 1);

  // B can experience the entire alternative himself, but his real decision
  // cannot complete a goal about A. C remains an unprompted comparison.
  const bystander = await ask(b, 'surrender');
  await play('discuss-uncertain-future', wu, b); await play('read-delay-notice', chen, b);
  const other = await ask(b, 'rebel', bystander.episode);
  assert.deepEqual(choices(other.world, a), choices(first.world, a));
  await check('other-soldier-declines', other.world, 1);
  const informed = await play('read-delay-notice', chen, a);
  await check('heard-notice', informed, 1);
  let compared = await play('discuss-uncertain-future', wu, a);
  for (let i = 0; i < 4 && !compared.progress.objectives.find(o => o.objective_id === 'camp-risk-comparison')?.completed; i++) {
    await step(); compared = await snapshot();
  }
  assert.deepEqual(choices(compared, a), choices(first.world, a), 'Hearing a proposal is not a second physical choice');
  await check('compared-not-decided', compared, 2);
  const final = await ask(a, 'rebel', first.episode);
  await check('changed-choice', final.world, 3);
  return { status: final.world.progress.status, tick: final.world.tick, stages, decisions,
    commandCounts: final.world.progress.command_counts };
}
