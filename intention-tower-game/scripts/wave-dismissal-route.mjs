import assert from 'node:assert/strict';

const teacher = 'teacher-wenger', group = 'the-wave';
const members = ['tim', 'student-a', 'student-b'];
const gestureEpisodes = graph => graph.action_episodes.filter(e => e.physical_outcome?.type === 'KeptGroupGesture');

// The MCP and the real buttons play the same timed lesson. execute queues an
// ordinary paused command; only step advances time, including after dismissal.
export async function waveDismissalRoute({ snapshot, execute, step, record = async () => {} }) {
  const advance = async count => { for (let i = 0; i < count; i++) await step(); };
  const teach = async (command, target, ticks = 1) => {
    await execute(command, teacher, target); await advance(ticks);
  };
  const instructedPostures = [];
  for (const target of members) {
    for (const command of ['introduce-uniform', 'teach-gesture', 'enforce-discipline']) await teach(command, target);
    for (const [verb, posture] of [['sit', 'sitting'], ['stand', 'standing']]) {
      await teach(`request-${verb}`, target, 4);
      const world = await snapshot(), graph = world.characters[target].mind_graph;
      assert.equal(world.character_postures[target], posture);
      assert.equal(world.characters[target].position.y, 300);
      const episode = graph.action_episodes.find(e => e.action_schema_id === `it:concept/${verb}-on-command` &&
        e.stimulus?.observation_schema_id === `it:concept/instruction-${verb}` && e.stimulus.emitter_id === teacher &&
        e.stimulus.group_context === group && e.physical_outcome?.type === 'ActorPosture' &&
        e.physical_outcome.from !== posture && e.physical_outcome.to === posture);
      assert.ok(episode, `${target}: ${posture} needs an actual instructed transition`);
      if (target === 'student-a') {
        assert.equal(episode.rewarded_at, null);
        instructedPostures.push({ target, posture, episode }); continue;
      }
      await teach('give-approval', target);
      const after = (await snapshot()).characters[target].mind_graph;
      const credited = after.action_episodes.find(e => e.action_id === episode.action_id &&
        e.executed_at === episode.executed_at && e.stimulus?.observation_instance_id === episode.stimulus.observation_instance_id);
      assert.ok(credited?.reward_consumed_at != null && credited.rewarded_at != null && credited.reinforcement_dopamine_spent > 0);
      for (const need of ['loneliness', 'value-deficit']) {
        assert.ok(after.nodes[`${target}-${need}`].value < graph.nodes[`${target}-${need}`].value, `${target}: approval relieves ${need}`);
      }
      instructedPostures.push({ target, posture, episode: credited });
    }
  }
  const before = await snapshot();
  await execute('voice-dissent', 'outsider'); await advance(9);
  const excluded = await snapshot();
  assert.ok(excluded.characters.outsider.mind_graph.nodes['outsider-loneliness'].value >=
    before.characters.outsider.mind_graph.nodes['outsider-loneliness'].value + 0.1);
  const exclusions = ['tim', 'student-b'].map(member => {
    const episode = excluded.characters[member].mind_graph.action_episodes.find(e =>
      e.action_schema_id === 'it:concept/exclude-outsider' && e.stimulus?.emitter_id === 'outsider' &&
      e.stimulus.observation_schema_id === 'it:concept/group-dissent' && e.stimulus.group_context === group &&
      e.physical_outcome?.type === 'SocialExclusion' && e.physical_outcome.target_character_id === 'outsider' &&
      e.physical_outcome.group_id === group && e.physical_outcome.target_need_schema_id === 'it:concept/loneliness' &&
      e.physical_outcome.to - e.physical_outcome.from >= .1 && e.physical_outcome.learned_identity_instance_id &&
      e.physical_outcome.social_edge_id && e.physical_outcome.social_dopamine_spent > 0);
    assert.ok(episode, `${member}: missing paid identity-driven exclusion of the actual dissenter`);
    return { member, episode };
  });
  assert.equal(excluded.progress.status, 'InProgress');
  assert.ok(excluded.progress.objectives.find(o => o.objective_id === 'produce-exclusion')?.completed);
  await record('before-dismissal', excluded);
  await teach('dismiss-wave');
  const dismissed = await snapshot(), dismissedAt = dismissed.dismissed_groups[group];
  assert.equal(dismissedAt, dismissed.tick);
  assert.equal(dismissed.progress.status, 'InProgress', 'Dismissal itself does not prove a gesture');
  assert.ok(Object.values(dismissed.characters).every(c => gestureEpisodes(c.mind_graph).length === 0));
  assert.ok(dismissed.event_log.some(e => e.GroupDismissed?.actor_id === teacher &&
    e.GroupDismissed.group_id === group && e.GroupDismissed.dismissed_at === dismissedAt));
  await record('dismissed', dismissed);
  let final = dismissed, quietSteps = 0;
  while (quietSteps < 12 && final.progress.status === 'InProgress') {
    await advance(1); quietSteps++; final = await snapshot();
    assert.deepEqual(final.progress.command_counts, dismissed.progress.command_counts, 'No new cue or reward in the quiet window');
  }
  assert.equal(final.progress.status, 'Won', 'Only the students’ later actions complete the new objective');
  const gestures = [];
  for (const [actor, character] of Object.entries(final.characters)) {
    const graph = character.mind_graph, episodes = gestureEpisodes(graph);
    assert.equal(episodes.length, ['tim', 'student-b'].includes(actor) ? 1 : 0, `${actor}: paid learners only`);
    for (const episode of episodes) {
      const outcome = episode.physical_outcome;
      assert.equal(episode.action_schema_id, 'it:concept/keep-group-gesture');
      assert.equal(episode.autonomous, true); assert.equal(episode.stimulus, null);
      assert.equal(episode.rewarded_at, null); assert.equal(episode.reinforcement_dopamine_spent, 0);
      assert.ok(episode.executed_at > dismissedAt); assert.equal(outcome.dismissed_at, dismissedAt);
      assert.equal(outcome.group_id, group);
      const edge = graph.edges[outcome.social_edge_id], identity = graph.nodes[outcome.learned_identity_instance_id];
      assert.equal(edge.learn_type, 'Social'); assert.equal(edge.target_instance_id, identity.instance_id);
      assert.equal(identity.meme.group_id, group); assert.equal(identity.meme.is_identity, true);
      assert.ok(outcome.social_dopamine_spent > 0);
      const paidBeforeDismissal = dismissed.characters[actor].mind_graph.edges[outcome.social_edge_id].evidence.social_dopamine_spent;
      assert.equal(outcome.social_dopamine_spent, paidBeforeDismissal, 'The gesture cites learning paid before the quiet window');
      assert.equal(edge.evidence.social_dopamine_spent, paidBeforeDismissal, 'The quiet observation does not pay another reward');
      gestures.push({ actor, episode, learnedNeed: graph.nodes[edge.source_instance_id].schema_id, weight: edge.weight });
    }
  }
  await record('gestures', final);
  return { status: final.progress.status, tick: final.tick, instructedPostures, exclusions, dismissedAt,
    quietSteps, commandsAtDismissal: dismissed.progress.command_counts, gestures };
}

// Continue the unmodified, pre-dismissal save in a different direction. Let
// repeated genuine approvals (not a graph edit) weaken Tim's paid edges.
async function prepareObservationEnd(checkpoint, call) {
  await call('restore_snapshot', { world: checkpoint });
  const advance = async n => { for (let i = 0; i < n; i++) {
    const result = await call('step_tick');
    assert.ok(!(result.events ?? []).some(e => e.CommandRejected), 'No rejected commands in the extended lesson');
  } };
  const execute = async (command_id, target_id, ticks) => {
    const result = await call('execute_command', { command_id, actor_id: teacher, target_id });
    assert.notEqual(result.success, false); await advance(ticks);
  };
  for (let trial = 0; trial < 45; trial++) {
    await execute(trial % 2 ? 'request-stand' : 'request-sit', 'tim', 2);
    await execute('give-approval', 'tim', 1);
  }
  const trained = await call('snapshot');
  const paidWeights = Object.values(trained.characters.tim.mind_graph.edges)
    .filter(e => e.learn_type === 'Social' && e.evidence.social_dopamine_spent > 0)
    .map(e => ({ edge: e.edge_id, weight: e.weight, spent: e.evidence.social_dopamine_spent }));
  assert.equal(paidWeights.length, 2);
  assert.ok(paidWeights.every(e => e.weight < .1), `Tim's paid identity edges after continued training: ${JSON.stringify(paidWeights)}`);
  await execute('dismiss-wave', undefined, 1);
  await advance(11);
  return { world: await call('snapshot'), checkpointTick: checkpoint.tick, paidWeights };
}

export async function waveObservationEndRoute({ checkpoint, call, savedBranch, lastStep = () => call('step_tick'), beforeLast = async () => {} }) {
  const branch = savedBranch ?? await prepareObservationEnd(checkpoint, call);
  if (savedBranch) await call('restore_snapshot', { world: branch.world });
  const penultimate = await call('snapshot'), at = penultimate.dismissed_groups[group];
  assert.equal(penultimate.progress.status, 'InProgress'); assert.equal(penultimate.tick, at + 11);
  await beforeLast(penultimate, branch); await lastStep();
  const ended = await call('snapshot');
  assert.equal(ended.tick, at + 12); assert.equal(ended.progress.status, 'Lost');
  assert.equal(ended.progress.outcome_label, 'level.the-wave.failure.observation-window-ended');
  assert.deepEqual(ended.progress.command_counts, penultimate.progress.command_counts);
  const gestures = Object.entries(ended.characters).flatMap(([actor, c]) => gestureEpisodes(c.mind_graph).map(episode => ({ actor, episode })));
  assert.deepEqual(gestures.map(g => g.actor), ['student-b']);
  const { episode } = gestures[0];
  assert.equal(episode.autonomous, true); assert.equal(episode.stimulus, null);
  assert.equal(episode.physical_outcome.dismissed_at, at); assert.ok(episode.executed_at > at && episode.executed_at < ended.tick);
  return { checkpointTick: branch.checkpointTick, extraInstructions: 45, extraApprovals: 45, paidWeights: branch.paidWeights,
    dismissedAt: at, beforeFinal: { tick: penultimate.tick, status: penultimate.progress.status },
    tick: ended.tick, status: ended.progress.status, outcome: ended.progress.outcome_label, gestures };
}
