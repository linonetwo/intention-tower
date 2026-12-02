import assert from 'node:assert/strict';

// Both drivers execute actual commands and authoritative ticks. The browser
// driver supplies the visible twelve-tick, stop-on-new-press observation button.
export async function billiChoiceRoute({ snapshot, execute, observe, demonstrate, record = async () => {} }) {
  const stages = [], observations = [];
  const graph = world => world.characters['cat-billi'].mind_graph;
  const act = execute;
  const wait = async () => {
    const before = await snapshot(); await observe(); const after = await snapshot();
    observations.push({ from: before.tick, to: after.tick });
    assert.ok(after.tick > before.tick && after.tick - before.tick <= 12);
  };
  const capture = async label => {
    const world = await snapshot();
    const g = graph(world);
    const stage = { label, tick: world.tick, status: world.progress.status,
      needs: { hunger: g.nodes['cat-hunger'].value, curiosity: g.nodes['cat-curiosity'].value },
      actions: ['cat-press-button', 'cat-press-catnip-button'].map(id => ({ id, value: g.nodes[id].value, selected: g.nodes[id].action.selected })),
      edges: Object.values(g.edges).filter(e => e.learnable && ['cat-press-button', 'cat-press-catnip-button'].includes(e.target_instance_id)).map(e => ({ from: e.source_instance_id, to: e.target_instance_id, type: e.learn_type, weight: e.weight })),
      episodes: g.action_episodes.filter(e => e.rewarded_at != null || (e.autonomous && e.need_choice)).map(e => ({ action: e.action_schema_id, tick: e.executed_at, autonomous: e.autonomous, need_choice: e.need_choice, rewarded_at: e.rewarded_at, dopamine_spent: e.reinforcement_dopamine_spent })) };
    stages.push(stage); await record(stage, world);
  };
  for (const route of [
    { name: 'food', need: 'cat-hunger', other: 'cat-curiosity', action: 'it:concept/press-button', node: 'cat-press-button', demonstrate: 'demonstrate-press', supply: 'feed', reward: 'feed-after-press', relieveOther: 'offer-catnip', objective: 'verify-cat-action' },
    { name: 'catnip', need: 'cat-curiosity', other: 'cat-hunger', action: 'it:concept/press-catnip-button', node: 'cat-press-catnip-button', demonstrate: 'demonstrate-catnip-press', supply: 'offer-catnip', reward: 'reward-catnip-press', relieveOther: 'feed', objective: 'verify-catnip-choice' },
  ]) {
    const complete = world => world.progress.objectives.find(o => o.objective_id === route.objective)?.completed;
    for (let pair = 0; pair < 3; pair++) {
      if (demonstrate) await demonstrate({ pairing: true, route: route.name });
      else { await act(route.demonstrate); await act(route.supply); await wait(); }
    }
    await capture(`${route.name}-paired`);
    for (let trial = 0; trial < 20; trial++) {
      let world = await snapshot();
      for (let attempt = 0; attempt < 20 && !complete(world); attempt++) {
        const g = graph(world);
        if (g.nodes[route.need].value >= .65 && g.nodes[route.need].value > g.nodes[route.other].value && !g.nodes[route.node].action.selected) break;
        if (g.nodes[route.other].value >= g.nodes[route.need].value) await act(route.relieveOther);
        await wait(); world = await snapshot();
      }
      if (complete(world)) break;
      const g = graph(world);
      assert.ok(g.nodes[route.need].value >= .65 && g.nodes[route.need].value > g.nodes[route.other].value && !g.nodes[route.node].action.selected, `${route.name}: no naturally ready trial`);
      const before = g.action_episodes.length;
      if (demonstrate) await demonstrate({ pairing: false, route: route.name });
      else await act(route.demonstrate);
      let response = await snapshot();
      if (!graph(response).action_episodes.slice(before).some(e => e.action_schema_id === route.action)) { await wait(); response = await snapshot(); }
      assert.ok(graph(response).action_episodes.slice(before).some(e => e.action_schema_id === route.action), `${route.name}: real matching press required before reward`);
      if (complete(response)) break;
      await act(route.reward);
      const rewarded = graph(await snapshot()).action_episodes.filter(e => e.action_schema_id === route.action).at(-1);
      assert.ok(rewarded.rewarded_at != null && rewarded.reinforcement_dopamine_spent > 0, `${route.name}: matching paid reinforcement`);
      await wait();
    }
    const finished = await snapshot();
    assert.ok(complete(finished), `${route.name}: need-dominant autonomous choice objective incomplete`);
    const choice = graph(finished).action_episodes.find(e => e.action_schema_id === route.action && e.autonomous && e.need_choice?.need.value >= .65 && e.need_choice.need.value > (e.need_choice.alternative?.value ?? -1));
    assert.ok(choice, `${route.name}: actual dominant-need receipt`);
    await capture(`${route.name}-autonomous`);
  }
  const final = await snapshot(); assert.equal(final.progress.status, 'Won');
  const commands = final.progress.command_counts;
  return { tick: final.tick, status: final.progress.status, commands, commandCount: Object.values(commands).reduce((a, b) => a + b, 0), observationCount: observations.length, observations, stages };
}
