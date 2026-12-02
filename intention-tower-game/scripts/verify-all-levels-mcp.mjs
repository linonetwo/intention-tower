import assert from 'node:assert/strict';
import { readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { layeredRoute } from './layered-route.mjs';
import { waterBreadRoute, hinesSelfExperimentRoute } from './water-bread-route.mjs';

const endpoint = process.env.MCP_URL ?? 'http://127.0.0.1:9222/mcp';
const output = resolve(process.env.EVIDENCE_DIR ?? 'verification-evidence');
let sequence = 1;
const results = [];
const failures = [];

async function call(name, args = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: sequence++,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const envelope = await response.json();
  if (envelope.error) {
    const error = new Error(`${name}: ${envelope.error.message}`);
    error.details = envelope.error;
    throw error;
  }
  const text = envelope.result?.content?.find((item) => item.type === 'text')?.text;
  if (text == null) throw new Error(`${name}: missing text result`);
  const result = JSON.parse(text);
  if (name === 'execute_command' && result.success === false) {
    const error = new Error(`${name}: ${args.command_id} did not apply a real effect`);
    error.details = result;
    throw error;
  }
  // Paused commands are only queued by execute_command. Their authoritative
  // rejection appears on the next step, not in the initial success response.
  if (name === 'step_tick') {
    const rejected = (result.events ?? []).filter(event => event.CommandRejected);
    if (rejected.length > 0) {
      const error = new Error(`${name}: queued command rejected: ${rejected.map(event => event.CommandRejected.command_id).join(', ')}`);
      error.details = result;
      throw error;
    }
  }
  return result;
}

function collectCommandRequirements(condition, output) {
  if (!condition || typeof condition !== 'object') return;
  if (condition.type === 'commandUsed') {
    const existing = output.get(condition.commandId) ?? { minCount: 0, distinctTargets: 0 };
    existing.minCount = Math.max(existing.minCount, condition.minCount ?? 1);
    existing.distinctTargets = Math.max(existing.distinctTargets, condition.distinctTargets ?? 0);
    output.set(condition.commandId, existing);
  }
  for (const child of condition.conditions ?? []) collectCommandRequirements(child, output);
}

async function findTarget(world, commandId, actorId, distinctTargets) {
  const command = world.command_defs.find((candidate) => candidate.command_id === commandId);
  if (!command) throw new Error(`${world.level_id}: missing ${commandId}`);
  if (command.targeting === 'NoTarget') {
    const available = await call('list_commands', { actor_id: actorId });
    return available.some((candidate) => candidate.command_id === commandId) ? null : undefined;
  }

  const used = new Set(world.progress.command_targets[commandId] ?? []);
  const ids = Object.keys(world.characters);
  const candidates = [
    world.default_target_id,
    ...ids.filter((id) => id !== actorId),
    actorId,
  ].filter((id, index, all) => id && all.indexOf(id) === index);

  for (const targetId of candidates) {
    if (distinctTargets > 0 && used.has(targetId)) continue;
    const available = await call('list_commands', { actor_id: actorId, target_id: targetId });
    if (available.some((candidate) => candidate.command_id === commandId)) return targetId;
  }
  // Once the distinct quota is met, reusing the semantically valid default is fine.
  if (used.size >= distinctTargets) {
    for (const targetId of candidates) {
      const available = await call('list_commands', { actor_id: actorId, target_id: targetId });
      if (available.some((candidate) => candidate.command_id === commandId)) return targetId;
    }
  }
  return undefined;
}

async function playLevel(levelId) {
  await call('load_level', { level_id: levelId });
  await call('set_time_speed', { speed: 0 });
  if ((await call('snapshot')).scene?.layered_world) {
    const actor = (await call('snapshot')).default_actor_id;
    const world = await layeredRoute({
      snapshot: () => call('snapshot'),
      available: () => call('list_commands', { actor_id: actor }),
      walk: async destination => {
        for (let step = 0; step < 500; step++) {
          const world = await call('snapshot'), dx = destination - world.characters[actor].position.x;
          if (Math.abs(dx) < .001) return;
          await call('move_character', { character_id: actor, delta_x: Math.max(-40, Math.min(40, dx)), delta_y: 0 });
        }
        throw new Error(`Actual layered walking failed to reach ${destination}`);
      },
      command: async command_id => { await call('execute_command', { command_id, actor_id: actor }); await call('step_tick'); },
    });
    results.push({ levelId, tick: world.tick, status: world.progress.status, layeredWorld: world.layered_world[actor] });
    console.log(`MCP verified ${levelId} with actual nested visits, observations, unwind and finite physical meal`);
    return;
  }
  if (levelId === 'antimeme-division') {
    const actor = 'antimeme-agent';
    const step = async count => { for (let i = 0; i < count; i++) await call('step_tick'); };
    const walk = async destination => {
      for (let i = 0; i < 100; i++) {
        const world = await call('snapshot'), dx = destination - world.characters[actor].position.x;
        if (Math.abs(dx) < .001) return;
        await call('move_character', { character_id: actor, delta_x: Math.max(-40, Math.min(40, dx)), delta_y: 0 });
      }
      throw new Error(`antimeme-division: actual collision-aware movement did not reach ${destination}`);
    };
    const execute = async (command_id, target_id) => {
      await call('execute_command', { command_id, actor_id: actor, ...(target_id ? { target_id } : {}) });
      await step(1);
    };
    await walk(820); await walk(780); await step(6); await walk(820);
    const changed = await call('snapshot');
    assert.equal(changed.room_memory[actor].rooms.archive.forgotten_revisits.length, 1);
    await walk(780);
    await execute('ask-bystander', 'bystander');
    await execute('take-memory-drug');
    await walk(820); await execute('remember-this-place');
    const anchored = (await call('snapshot')).room_memory[actor].rooms.archive;
    assert.ok(anchored.anchored_at_tick != null);
    await walk(780); await step(6); await walk(820); await step(1);
    const won = await call('snapshot'), memory = won.room_memory[actor].rooms.archive;
    assert.equal(won.progress.status, 'Won');
    assert.equal(memory.variant_id, anchored.variant_id);
    assert.equal(memory.generation, anchored.generation);
    assert.equal(memory.witness_recalls.length, 1);
    assert.equal(memory.anchored_revisits.length, 1);
    assert.ok(won.progress.objectives.every(objective => objective.completed));
    results.push({ levelId, tick: won.tick, status: won.progress.status, roomMemory: memory });
    console.log(`MCP verified antimeme-division with forgotten revisit, witness and drug-backed anchored return in ${won.tick} ticks`);
    return;
  }
  if (levelId === 'water-is-poison') {
    const execute = async command_id => {
      await call('execute_command', { command_id, actor_id: 'hines', target_id: ['self-mind-stamp', 'self-drink-water', 'dry-bread'].includes(command_id) ? undefined : 'subject' });
      await call('step_tick');
    };
    const journey = await waterBreadRoute({ snapshot: () => call('snapshot'), execute, step: () => call('step_tick') });
    const selfExperiment = await hinesSelfExperimentRoute({ snapshot: () => call('snapshot'), execute, step: () => call('step_tick') });
    results.push({ levelId, subjectEvidence: journey, ...selfExperiment });
    return;
  }
  if (levelId === 'the-wave') {
    const execute = (command_id, target_id) => call('execute_command', { command_id, actor_id: 'teacher-wenger', target_id });
    const advance = async count => { for (let tick = 0; tick < count; tick++) await call('step_tick'); };
    const outcomes = [];
    for (const target of ['tim', 'student-a', 'student-b']) {
      for (const command of ['introduce-uniform', 'teach-gesture', 'enforce-discipline']) {
        await execute(command, target); await advance(1);
      }
      for (const [command, posture, schema, cue] of [
        ['request-sit', 'sitting', 'it:concept/sit-on-command', 'it:concept/instruction-sit'],
        ['request-stand', 'standing', 'it:concept/stand-on-command', 'it:concept/instruction-stand'],
      ]) {
        await execute(command, target); await advance(4);
        const world = await call('snapshot');
        assert.equal(world.character_postures[target], posture);
        assert.equal(world.characters[target].position.y, 300);
        const episode = world.characters[target].mind_graph.action_episodes.find(episode =>
          episode.action_schema_id === schema && episode.stimulus?.observation_schema_id === cue &&
          episode.stimulus?.emitter_id === 'teacher-wenger' && episode.stimulus?.group_context === 'the-wave' &&
          episode.physical_outcome?.type === 'ActorPosture' && episode.physical_outcome.from !== episode.physical_outcome.to && episode.physical_outcome.to === posture);
        assert.ok(episode, `${target}: missing real instructed ${posture} evidence`);
        const graph = world.characters[target].mind_graph;
        const lonelinessBefore = graph.nodes[`${target}-loneliness`].value;
        const valueDeficitBefore = graph.nodes[`${target}-value-deficit`].value;
        await execute('give-approval', target); await advance(1);
        const approved = await call('snapshot');
        const approvedGraph = approved.characters[target].mind_graph;
        const credited = approvedGraph.action_episodes.find(response =>
          response.action_id === episode.action_id && response.executed_at === episode.executed_at &&
          response.stimulus?.observation_instance_id === episode.stimulus.observation_instance_id);
        assert.ok(credited?.reward_consumed_at != null && credited.rewarded_at != null &&
          credited.reinforcement_dopamine_spent > 0, `${target}: actual instructed action needs paid social credit`);
        assert.ok(approvedGraph.nodes[`${target}-loneliness`].value < lonelinessBefore, `${target}: approval must relieve loneliness`);
        assert.ok(approvedGraph.nodes[`${target}-value-deficit`].value < valueDeficitBefore, `${target}: approval must relieve value deficit`);
        outcomes.push({ target, posture, episode: credited });
      }
    }
    const beforeDissent = await call('snapshot');
    const outsiderBefore = beforeDissent.characters.outsider.mind_graph.nodes['outsider-loneliness'].value;
    await call('execute_command', { command_id: 'voice-dissent', actor_id: 'outsider' });
    await advance(8);
    const world = await call('snapshot');
    assert.ok(world.characters.outsider.mind_graph.nodes['outsider-loneliness'].value >= outsiderBefore + 0.1,
      'real member action must increase the living outsider’s loneliness');
    const exclusions = ['tim', 'student-b'].map(member => {
      const episode = world.characters[member].mind_graph.action_episodes.find(episode =>
        episode.action_schema_id === 'it:concept/exclude-outsider' &&
        episode.stimulus?.emitter_id === 'outsider' &&
        episode.stimulus?.observation_schema_id === 'it:concept/group-dissent' &&
        episode.stimulus?.group_context === 'the-wave' &&
        episode.physical_outcome?.type === 'SocialExclusion' &&
        episode.physical_outcome.target_character_id === 'outsider' &&
        episode.physical_outcome.group_id === 'the-wave' &&
        episode.physical_outcome.target_need_schema_id === 'it:concept/loneliness' &&
        episode.physical_outcome.to - episode.physical_outcome.from >= 0.1 &&
        episode.physical_outcome.learned_identity_instance_id &&
        episode.physical_outcome.social_edge_id && episode.physical_outcome.social_dopamine_spent > 0);
      assert.ok(episode, `${member}: missing real exclusion with paid identity evidence`);
      return { member, episode };
    });
    assert.equal(world.progress.status, 'Won');
    results.push({ levelId, tick: world.tick, status: world.progress.status, instructedPostures: outcomes, exclusions });
    console.log(`MCP verified the-wave with six real instructed posture transitions and two genuine outsider exclusions in ${world.tick} ticks`);
    return;
  }
  if (levelId === 'gosling') {
    const execute = command_id => call('execute_command', { command_id, actor_id: 'lorenz', target_id: 'gosling' });
    const advance = async count => { for (let tick = 0; tick < count; tick++) await call('step_tick'); };
    const initial = await call('snapshot');
    if (initial.characters.gosling.mind_graph.nodes['gosling-imprint-target'].motivation.imprinting_evidence) throw new Error('gosling: initial wiring is not newly acquired imprint evidence');
    await execute('approach-gosling'); await advance(1);
    const acquired = await call('snapshot');
    const imprint = acquired.characters.gosling.mind_graph.nodes['gosling-imprint-target'].motivation;
    if (imprint.target_entity !== 'it:entity/lorenz' || imprint.imprinting_evidence?.dopamine_spent !== 0.2) throw new Error('gosling: actual entity imprint acquisition missing');
    await execute('move-away'); await advance(1);
    const separated = await call('snapshot');
    if (!(separated.characters.lorenz.position.x < acquired.characters.lorenz.position.x)) throw new Error('gosling: move-away did not move the real target');
    await advance(12);
    const followed = await call('snapshot');
    const evidence = followed.characters.gosling.mind_graph.nodes['gosling-imprint-target'].motivation.imprinting_evidence;
    const distance = world => Math.hypot(world.characters.gosling.position.x - world.characters.lorenz.position.x, world.characters.gosling.position.y - world.characters.lorenz.position.y);
    if (followed.progress.status !== 'Won' || !(distance(followed) < distance(separated) && distance(followed) <= 80 && evidence.followed_distance >= 80 && evidence.follow_ticks >= 3 && evidence.max_separation_distance >= 210)) throw new Error('gosling: real fixed-entity following did not satisfy outcomes');
    results.push({ levelId, tick: followed.tick, status: followed.progress.status, imprinting: evidence, separation: distance(separated), finalDistance: distance(followed) });
    console.log(`MCP verified gosling with real entity acquisition and movement in ${followed.tick} ticks`);
    return;
  }
  if (levelId === 'smart-cat') {
    const execute = command_id => call('execute_command', { command_id, actor_id: 'trainer', target_id: 'cat-billi' });
    const advance = async count => { for (let tick = 0; tick < count; tick++) await call('step_tick'); };
    await execute('show-button'); await advance(1);
    for (let trial = 0; trial < 3; trial++) {
      await execute('demonstrate-press'); await advance(1);
      if (trial === 0) {
        const available = await call('list_commands', { actor_id: 'trainer', target_id: 'cat-billi' });
        if (available.some(command => command.command_id === 'feed-after-press')) throw new Error('smart-cat: untrained demonstration falsely selected a cat action');
      }
      await execute('feed'); await advance(1); await advance(11);
    }
    for (let trial = 0; trial < 80; trial++) {
      let ready;
      for (let wait = 0; wait < 300; wait++) {
        ready = await call('snapshot');
        const graph = ready.characters['cat-billi'].mind_graph;
        if (graph.action_episodes.some(episode => episode.autonomous)) break;
        if (graph.nodes['cat-hunger'].value >= .65 && !graph.nodes['cat-press-button'].action.selected) break;
        await advance(1);
      }
      ready = await call('snapshot');
      if (ready.characters['cat-billi'].mind_graph.action_episodes.some(episode => episode.autonomous)) break;
      assert.ok(ready.characters['cat-billi'].mind_graph.nodes['cat-hunger'].value >= .65 && !ready.characters['cat-billi'].mind_graph.nodes['cat-press-button'].action.selected, `smart-cat trial ${trial}: hungry response failed to reset within 300 ticks`);
      const before = ready.characters['cat-billi'].mind_graph.action_episodes.length;
      await execute('demonstrate-press');
      let response;
      for (let wait = 0; wait < 6; wait++) {
        await advance(1); response = await call('snapshot');
        if (response.characters['cat-billi'].mind_graph.action_episodes.length > before) break;
      }
      if (!(response.characters['cat-billi'].mind_graph.action_episodes.length > before)) throw new Error(`smart-cat trial ${trial}: no new actual motor episode`);
      if (response.progress.status === 'Won') break;
      await execute('feed-after-press'); await advance(1);
      const rewarded = await call('snapshot');
      if (rewarded.characters['cat-billi'].mind_graph.action_episodes.at(-1).rewarded_at == null) throw new Error('smart-cat: response did not receive subsequent reward');
      assert.ok(rewarded.characters['cat-billi'].mind_graph.action_episodes.at(-1).reinforcement_dopamine_spent > 0, 'Real reinforcement must pay dopamine');
      if (trial === 0) {
        await call('restore_snapshot', { world: rewarded });
        assert.deepEqual(await call('snapshot'), rewarded, 'Complete motor-episode save restore');
      }
      await advance(12);
    }
    await advance(300);
    const trained = await call('snapshot');
    const edges = Object.values(trained.characters['cat-billi'].mind_graph.edges);
    if (trained.progress.status !== 'Won' || !edges.some(edge => edge.learnable && edge.learn_type === 'Operant' && edge.source_instance_id === 'cat-hunger' && edge.weight > 0) || !trained.characters['cat-billi'].mind_graph.action_episodes.some(episode => episode.autonomous && episode.contexts.some(context => context.schema_id === 'it:concept/hunger' && context.value >= .6))) throw new Error('smart-cat: true unprompted hungry food seeking did not win');
    results.push({ levelId, tick: trained.tick, status: trained.progress.status, learningEdges: edges.filter(edge => edge.learnable) });
    console.log(`MCP verified smart-cat with actual conditioned and selected-action reward in ${trained.tick} ticks`);
    return;
  }
  if (levelId === 'pavlov') {
    const execute = command_id => call('execute_command', { command_id, actor_id: 'pavlov', target_id: 'dog' });
    const advance = async count => { for (let tick = 0; tick < count; tick++) await call('step_tick'); };
    for (let trial = 0; trial < 3; trial++) {
      await execute('ring-bell'); await advance(1);
      await execute('feed'); await advance(11);
    }
    await execute('ring-bell'); await advance(11);
    const beforeSlow = await call('snapshot');
    assert.equal(beforeSlow.progress.status, 'InProgress', 'unplayed slow cue cannot prove discrimination');
    await advance(30);
    for (let probe = 0; probe < 2; probe++) { await execute('ring-slow-metronome'); await advance(20); }
    const trained = await call('snapshot');
    if (trained.progress.status !== 'Won') throw new Error('pavlov: real independent conditioned response did not win');
    results.push({ levelId, tick: trained.tick, status: trained.progress.status, conditioning: trained.characters.dog.mind_graph.conditioning_stats });
    console.log(`MCP verified pavlov with paired training and independent bell in ${trained.tick} ticks`);
    return;
  }
  let world = await call('snapshot');
  const actorId = world.default_actor_id ?? Object.keys(world.characters)[0];
  if (!actorId) throw new Error(`${levelId}: no playable actor`);

  const requirements = new Map();
  for (const objective of world.progress.objectives.filter((candidate) => candidate.required)) {
    collectCommandRequirements(objective.condition, requirements);
  }
  if (requirements.size === 0) throw new Error(`${levelId}: no command-backed objectives`);

  for (let round = 0; round < 40 && world.progress.status === 'InProgress'; round += 1) {
    let executed = false;
    for (const [commandId, requirement] of requirements) {
      const count = world.progress.command_counts[commandId] ?? 0;
      const distinctCount = (world.progress.command_targets[commandId] ?? []).length;
      if (count >= requirement.minCount && distinctCount >= requirement.distinctTargets) continue;

      const targetId = await findTarget(world, commandId, actorId, requirement.distinctTargets);
      if (targetId === undefined) {
        throw new Error(`${levelId}: no valid target for ${commandId} at round ${round}`);
      }
      await call('execute_command', {
        command_id: commandId,
        actor_id: actorId,
        ...(targetId == null ? {} : { target_id: targetId }),
      });
      await call('step_tick');
      executed = true;
      world = await call('snapshot');
      if (world.progress.status !== 'InProgress') break;
    }

    if (!executed && world.progress.status === 'InProgress') {
      if (levelId === 'pavlov') {
        // Feeding lowers hunger by design; recovery time is part of this level,
        // not a reason to spam another command immediately.
        for (let tick = 0; tick < 50; tick += 1) await call('step_tick');
        world = await call('snapshot');
      }
      if (world.progress.status !== 'InProgress') break;
      // A physical predicate may need another reinforcement after the minimum
      // command count. Only repeat commands belonging to incomplete objectives.
      const reinforcement = new Set();
      for (const objective of world.progress.objectives.filter((candidate) => !candidate.completed)) {
        const local = new Map();
        collectCommandRequirements(objective.condition, local);
        for (const commandId of local.keys()) reinforcement.add(commandId);
      }
      if (reinforcement.size === 0) {
        throw new Error(`${levelId}: incomplete objective has no executable route`);
      }
      for (const commandId of reinforcement) {
        const requirement = requirements.get(commandId);
        if (requirement) requirement.minCount += 1;
      }
    }
  }

  if (world.progress.status !== 'Won') {
    const incomplete = world.progress.objectives
      .filter((objective) => !objective.completed)
      .map((objective) => objective.objective_id);
    throw new Error(`${levelId}: status=${world.progress.status}, incomplete=${incomplete.join(',')}`);
  }
  console.log(`MCP verified ${levelId} in ${world.tick} ticks`);
  results.push({ levelId, tick: world.tick, status: world.progress.status });
}

await call('health');
const levelsRoot = resolve('assets/levels');
const levelIds = (await readdir(levelsRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
if (levelIds.length !== 21) throw new Error(`expected 21 levels, found ${levelIds.length}`);
const selectedLevels = process.argv.includes('--water-bread') || process.argv.includes('--hines-self-experiment') ? ['water-is-poison'] : levelIds;
await mkdir(output, { recursive: true });
try {
  for (const levelId of selectedLevels) {
    try {
      await playLevel(levelId);
    } catch (error) {
      let progress;
      let snapshotError;
      try { progress = (await call('snapshot')).progress; }
      catch (diagnosticError) { snapshotError = String(diagnosticError); }
      const failure = {
        levelId,
        error: String(error),
        details: error?.details,
        stack: error?.stack,
        counts: progress?.command_counts,
        targets: progress?.command_targets,
        objectives: progress?.objectives,
        status: progress?.status,
        snapshotError,
      };
      failures.push(failure);
      console.error(`MCP failed ${levelId}: ${JSON.stringify(failure)}`);
    }
  }
} finally {
  await writeFile(resolve(output, 'all-levels.json'), JSON.stringify({ expectedLevels: selectedLevels.length, results, failures }, null, 2));
}
if (failures.length > 0) {
  console.error(`MCP verified ${results.length}/${selectedLevels.length} levels; ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`MCP verified all ${selectedLevels.length} selected levels`);
}
