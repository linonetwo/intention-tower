import assert from 'node:assert/strict';

const traveler='protagonist',friend='friend',host='vagrant-leader',helper='vagrant-1';
const C=id=>`it:concept/${id}`, near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`);
const graph=w=>w.characters[traveler].mind_graph;
const val=(w,key)=>Object.values(graph(w).nodes).find(n=>n.schema_id===C(key)).value;
const weight=w=>graph(w).edges[w.wayside.config.meaning_edge_id].weight;
const bowl=w=>w.items['camp-stew'].quantity;
const episodes=(w,id)=>w.characters[id].mind_graph.action_episodes;

// One journey, two genuinely different answers to the same offer/invitation.
export async function waysideRoute({snapshot,step,execute,travel,record=async()=>{}}){
  let w=await snapshot();
  const initial=w,stages=[],actions=[],walks=[];
  const tick=async()=>{const before=w.tick;await step();w=await snapshot();assert.equal(w.tick,before+1);};
  const mark=async(stage,actor=traveler)=>{
    const s={stage,tick:w.tick,room:w.character_rooms[traveler],x:w.characters[traveler].position.x,
      bowl:bowl(w),hunger:val(w,'hunger'),participation:val(w,'participation-sense'),meaningEdge:weight(w),
      objectives:w.progress.objectives.filter(o=>o.completed).map(o=>o.objective_id)};
    if(!w.wayside.repair){
      near(s.participation,val(initial,'participation-sense'));near(weight(w),weight(initial));
      assert.notEqual(w.items['rain-shelter'].abstract_type,C('repaired-shelter'));assert.equal(w.progress.status,'InProgress');
    }
    stages.push(s);await record(stage,w,actor);
  };
  const issue=async(cmd,from,to)=>{await execute(cmd,from,to);await tick();return w.tick;};
  const motor=async(cmd,from,id,cue,expected,item,x,posture)=>{
    const prior=episodes(w,id).length,oldQuantity=bowl(w);
    const at=await issue(cmd,from,id);
    for(let i=0;i<42&&!episodes(w,id).slice(prior).some(e=>e.action_schema_id===C(expected));i++){
      assert.equal(bowl(w),oldQuantity);assert.equal(w.wayside.repair,undefined);
      assert.ok(!episodes(w,id).slice(prior).some(e=>e.stimulus?.presented_at===at),`Unexpected response to ${cmd}`);
      await tick();
    }
    const all=episodes(w,id).slice(prior).filter(e=>e.action_schema_id===C(expected));
    assert.equal(all.length,1,`${id} reached ${expected}`);const [e]=all;
    assert.equal(e.executed_at,w.tick);assert.equal(e.stimulus?.emitter_id,from);assert.equal(e.stimulus.observation_schema_id,C(cue));assert.equal(e.stimulus.presented_at,at);
    assert.deepEqual(e.choice_arrival,{item_id:item,x,y:300,posture});assert.deepEqual(w.characters[id].position,{x,y:300});
    actions.push({actor:id,action:e.action_schema_id,tick:e.executed_at,stimulus:e.stimulus,choiceInputs:e.choice_inputs??[],arrival:e.choice_arrival,outcome:e.physical_outcome});
    return e;
  };
  const cross=async(room,x)=>{
    const before=w;const path=await travel(room,x);w=await snapshot();
    assert.equal(w.tick,before.tick,'Walking a paused scene does not fabricate a tick');
    assert.equal(w.character_rooms[traveler],room);assert.deepEqual(w.characters[traveler].position,{x,y:300});
    assert.ok(path.length>=Math.ceil((x-before.characters[traveler].position.x)/40));
    let prev=before.characters[traveler].position.x;
    for(const p of path){assert.equal(p.y,300);assert.ok(p.x>prev&&p.x-prev<=40,`Continuous ground walk ${prev} → ${p.x}`);prev=p.x;}
    near(prev,x);near(val(w,'hunger'),val(before,'hunger'));
    walks.push({from:before.character_rooms[traveler],to:room,startX:before.characters[traveler].position.x,endX:x,steps:path.length,maxDelta:Math.max(...path.map((p,i)=>p.x-(i?path[i-1].x:before.characters[traveler].position.x)))});
  };
  assert.equal(w.character_rooms[traveler],'city');assert.equal(bowl(w),1);
  assert.ok(!w.wayside.source&&!w.wayside.exposure&&!w.wayside.example&&!w.wayside.repair);
  await mark('city-start');
  const read=await motor('trace-poster-source',friend,traveler,'poster-source','read-poster-source','automated-city',410,'standing');
  assert.equal(read.physical_outcome.type,'Choice');const source=w.wayside.source;
  assert.equal(source.tick,w.tick);near(source.before,val(initial,'city-poster-claim'));near(source.after,val(w,'city-poster-claim'));
  assert.ok(source.after<source.before);await mark('source-read');
  await cross('wilderness',1200);assert.ok(!w.wayside.exposure,'Arriving alone is not exposure time');
  for(let i=0;i<12;i++){const before=val(w,'hunger');await tick();near(val(w,'hunger'),Math.min(.65,before+.05));}
  const exposure=w.wayside.exposure;assert.ok(exposure.before<exposure.after);near(exposure.after,val(w,'hunger'));near(exposure.after,.65);
  assert.ok(exposure.first_tick>source.tick&&exposure.last_tick<w.tick,'Outdoor hunger is bounded even when waiting');
  await mark('open-trail');
  await cross('camp',1815);await issue('catch-your-breath',traveler);
  const saved=await motor('offer-camp-stew',host,traveler,'see-camp-stew','save-bowl-for-later','camp-stew',1815,'standing');
  const declined=saved.physical_outcome;assert.equal(declined.type,'OfferedItem');assert.equal(declined.decision,'Decline');
  assert.equal(declined.quantity_before,1);assert.equal(declined.quantity_after,1);near(declined.need_before,declined.need_after);
  assert.equal(bowl(w),1);near(val(w,'hunger'),exposure.after);await mark('declined-stew');
  for(let i=0;i<26;i++){await tick();assert.equal(bowl(w),1);near(val(w,'hunger'),exposure.after);}
  const ate=await motor('offer-camp-stew',host,traveler,'see-camp-stew','eat-camp-stew','camp-stew',1815,'standing');
  const meal=ate.physical_outcome;assert.equal(meal.type,'OfferedItem');assert.equal(meal.decision,'Consume');assert.equal(meal.item_id,'camp-stew');
  assert.equal(meal.quantity_before,1);assert.equal(meal.quantity_after,0);assert.ok(meal.need_after<meal.need_before);near(meal.need_after,val(w,'hunger'));
  assert.ok(ate.stimulus.presented_at>saved.executed_at);await mark('consumed-stew');
  const rest=await motor('invite-at-shelter',host,traveler,'camp-invitation','rest-at-camp','camp-seat',1965,'sitting');
  assert.equal(rest.physical_outcome.type,'Choice');assert.equal(w.wayside.example,undefined);await mark('rest-before-example');
  const demo=await motor('offer-spare-patch',host,helper,'prepare-patch','fit-first-patch','rain-shelter',2135,'standing');
  assert.equal(demo.physical_outcome.type,'Choice');const example=w.wayside.example;
  assert.equal(example.tick,w.tick);assert.equal(example.helper_id,helper);assert.ok(example.observer_ids.includes(traveler));assert.ok(!example.observer_ids.includes(friend));
  const saw=Object.values(graph(w).nodes).find(n=>n.schema_id===C('shared-help')&&n.observation?.emitter_id===helper);
  assert.equal(saw?.observation.modality,'Visual');assert.equal(saw.created_at,example.tick);
  const until=episodes(w,traveler).length;await mark('witnessed-not-repaired',helper);
  await tick();assert.equal(episodes(w,traveler).length,until);assert.equal(w.wayside.repair,undefined);
  const done=await motor('invite-at-shelter',host,traveler,'camp-invitation','repair-rain-shelter','rain-shelter',2225,'standing');
  assert.equal(done.physical_outcome.type,'Choice');assert.ok(done.stimulus.presented_at>demo.executed_at);
  assert.ok(done.choice_inputs.some(i=>i.observation_schema_id===C('shared-help')&&i.emitter_id===helper&&i.presented_at===example.tick));
  const repair=w.wayside.repair;assert.equal(repair.actor_id,traveler);assert.equal(repair.tick,done.executed_at);assert.equal(repair.invited_at,done.stimulus.presented_at);assert.equal(repair.example_at,example.tick);
  near(repair.participation_before,val(initial,'participation-sense'));near(repair.participation_after,val(w,'participation-sense'));near(repair.meaning_edge_before,weight(initial));near(repair.meaning_edge_after,weight(w));
  assert.ok(repair.participation_after>repair.participation_before&&repair.meaning_edge_after>repair.meaning_edge_before);
  assert.equal(w.items['rain-shelter'].abstract_type,C('repaired-shelter'));assert.equal(w.progress.status,'Won');await mark('patched-shelter');
  return {status:w.progress.status,tick:w.tick,stages,walks,actions,source,exposure,example,repair};
}
