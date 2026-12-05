import assert from 'node:assert/strict';

const concept = name => `it:concept/${name}`;
const tutor = 'ideologue', observer = 'believer', newcomer = 'skeptic', edge = 'lineage-to-repeat';
const answers = (w,actor,cue) => w.characters[actor].mind_graph.action_episodes.filter(e =>
  e.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === concept(cue));
const weight = w => w.characters[observer].mind_graph.edges[edge].weight;
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, `Expected ${a} ≈ ${b}`);

// Commands, including plate fittings, all use the real paused tutor and Rust clock.
// The same physical route drives both MCP and Chromium; neither edits a mind or ledger.
export async function guildLampRoute({snapshot,execute,step,record=async()=>{}}) {
  const stages=[], actions=[], original=await snapshot();
  const status=async(stage,w,n)=>{
    const goals=w.progress.objectives.filter(o=>o.completed).map(o=>o.objective_id);
    assert.deepEqual(goals,['guild-first-answer','guild-matched-trials','guild-revised-answer'].slice(0,n));
    assert.equal(w.progress.status,n===3?'Won':'InProgress'); assert.equal(w.lamp_lab.comparisons.length,n>=2?1:0);
    near(weight(w),n>=2?.35:.90);
    for(const id of [tutor,newcomer])assert.equal(w.characters[id].mind_graph.edges[edge]?.weight,original.characters[id].mind_graph.edges[edge]?.weight);
    stages.push({stage,tick:w.tick,goals,weight:weight(w),plate:w.lamp_lab.plate,readingId:w.lamp_lab.reading_id??null,
      trialIds:w.lamp_lab.trials.map(r=>r.id),comparisonCount:w.lamp_lab.comparisons.length});
    await record(stage,w);
  };
  const issue=async(command,target)=>{await execute(command,target);await step();return snapshot();};
  const fit=async plate=>{
    const before=await snapshot(),after=await issue(`fit-${plate}-plate`);
    assert.equal(after.lamp_lab.plate,plate); assert.ok(after.lamp_lab.reading_id==null); assert.deepEqual(after.lamp_lab.trials,before.lamp_lab.trials);
    assert.deepEqual(after.lamp_lab.comparisons,before.lamp_lab.comparisons); near(weight(after),weight(before));
    await record(`fitted-${plate}`,after);
  };
  const action=async(command,actor,cue,schema,item,x)=>{
    const before=await snapshot(), count=answers(before,actor,cue).length, path=[];
    let w=await issue(command,actor),previous=before.characters[actor].position.x;
    const questionTick=w.tick;
    for(let i=0;i<32&&answers(w,actor,cue).length===count;i++){
      assert.deepEqual(w.lamp_lab.trials,before.lamp_lab.trials,'No unsigned reading while an apprentice is walking');
      assert.deepEqual(w.lamp_lab.comparisons,before.lamp_lab.comparisons); near(weight(w),weight(before));
      const p=w.characters[actor].position;
      assert.equal(p.y,300); assert.ok(Math.abs(p.x-previous)<=40 && Math.abs(x-p.x)<=Math.abs(x-previous));
      if(p.x!==previous) {
        path.push({tick:w.tick,x:p.x});
        if (item==='raw-notebook' && Math.abs(x-p.x)<=40 && x!==p.x) await record('approaching-notebook',w);
      }
      previous=p.x; await step(); w=await snapshot();
    }
    const episodes=answers(w,actor,cue); assert.equal(episodes.length,count+1);
    const e=episodes.at(-1); assert.equal(e.action_schema_id,concept(schema));
    assert.equal(e.stimulus.emitter_id,tutor);assert.equal(e.stimulus.presented_at,questionTick);assert.equal(e.autonomous,false);
    assert.equal(e.executed_at,w.tick);assert.ok(Math.abs(x-previous)<=40);
    assert.deepEqual(e.choice_arrival,{item_id:item,x,y:300,posture:'standing'});assert.deepEqual(w.characters[actor].position,{x,y:300});
    if(Math.abs(before.characters[actor].position.x-x)>40)assert.ok(path.length>0,`${actor} actually walked`);
    assert.deepEqual(w.lamp_lab.trials.slice(0,before.lamp_lab.trials.length),before.lamp_lab.trials);
    actions.push({actor,action:e.action_schema_id,tick:e.executed_at,stimulus:e.stimulus,arrival:e.choice_arrival,
      physicalOutcome:e.physical_outcome,trialId:e.lamp_trial_id??null,path});
    return {w,e};
  };
  const trial=async(actor,plate,marks)=>{
    const count=(await snapshot()).lamp_lab.trials.length;
    const {w,e}=await action('try-lamp',actor,'try-lamp','test-lamp','lamp-bench',actor===observer?390:480);
    assert.equal(w.lamp_lab.trials.length,count+1);
    const row=w.lamp_lab.trials.at(-1);
    assert.equal(e.lamp_trial_id,row.id);assert.equal(w.lamp_lab.reading_id,row.id);assert.equal(row.tick,e.executed_at);assert.equal(row.caster_id,actor);
    assert.equal(row.plate,plate);assert.equal(row.marks,marks);assert.equal(row.station_id,'lamp-bench');
    assert.ok(row.observer_ids.includes(observer),'Studied apprentice personally received this reading');
    for(const viewer of row.observer_ids) {
      assert.ok(Object.values(w.characters[viewer].mind_graph.nodes).some(n=>n.schema_id===concept('lamp-reading') &&
        n.observation?.emitter_id===actor && n.observation.modality==='Visual' &&
        n.observation.about===`lamp-bench:trial:${row.id}:${row.marks}-marks`),
      `${viewer}: actual visual measurement from ${actor}, with this specific row and brightness`);
    }
    return w;
  };
  assert.equal(original.lamp_lab.trials.length,0);assert.equal(original.lamp_lab.plate,'worn');assert.ok(original.lamp_lab.reading_id==null);
  await status('opening',original,0);
  const baseline=await action('ask-guild-question',observer,'guild-question','repeat-lineage-rule','guild-lectern',220);
  await status('repeated-rule',baseline.w,1);
  await fit('restored'); await status('restored-four',await trial(observer,'restored',4),1);
  await fit('worn'); await status('different-plates',await trial(newcomer,'worn',2),1);
  await status('same-caster-twice',await trial(newcomer,'worn',2),1);
  const matched=await trial(observer,'worn',2), [comparison]=matched.lamp_lab.comparisons;
  assert.equal(comparison.observer_id,observer);assert.equal(comparison.edge_id,edge);assert.equal(comparison.plate,'worn');
  const rows=matched.lamp_lab.trials;assert.equal(new Set(rows.map(r=>r.id)).size,4);
  assert.equal(comparison.legacy_trial_id,rows[3].id);assert.equal(comparison.first_generation_trial_id,rows[2].id);
  near(comparison.before,weight(baseline.w));near(comparison.after,weight(matched));
  assert.deepEqual(answers(matched,observer,'guild-question'),answers(baseline.w,observer,'guild-question'));
  await record('matched-arrival',matched);
  await step();const quiet=await snapshot();assert.deepEqual(quiet.lamp_lab,matched.lamp_lab);
  assert.deepEqual(answers(quiet,observer,'guild-question'),answers(baseline.w,observer,'guild-question'));
  await status('matched-not-decided',quiet,2);
  const final=await action('ask-guild-question',observer,'guild-question','check-notebook','raw-notebook',650);
  assert.ok(final.e.stimulus.presented_at>comparison.tick);assert.deepEqual(final.w.lamp_lab.comparisons,[comparison]);
  assert.deepEqual(final.w.lamp_lab.trials,rows);assert.equal(answers(final.w,newcomer,'guild-question').length,0);
  await status('checked-notebook',final.w,3);
  return {status:final.w.progress.status,tick:final.w.tick,stages,actions,readings:rows,comparison};
}
