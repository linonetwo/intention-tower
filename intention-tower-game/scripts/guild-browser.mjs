import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { guildLampRoute } from './guild-lamp-route.mjs';
import { guildIdentities } from './lib/crowd-identities.mjs';

export async function guildBrowser({call,evaluate,waitScene,closeNotebook,clickCommand,advance,shot,settle,language}) {
  const cn=language==='zh-CN', controls=[], views=[];
  const {props}=JSON.parse(await readFile(new URL('../public/mods/gpt-image-2-pack/sideview/props/guild-props.json',import.meta.url),'utf8'));
  const names=cn?{ideologue:'验灯导师',believer:'阿岑',skeptic:'阿芮'}:{ideologue:'Guild tutor',believer:'Cen',skeptic:'Rui'};
  const plates=cn?{restored:'修复符片',worn:'磨损符片'}:{restored:'restored plate',worn:'worn plate'};
  const click=id=>call('click',{selector:`[data-testid="${id}"]`});
  const reach=async id=>{
    const result=await evaluate(`(async()=>{const start=performance.now(),find=()=>document.querySelector('[data-testid="${id}"]');
      while(!find()){if(performance.now()-start>5000)throw Error('Missing player control ${id}');await new Promise(requestAnimationFrame)}
      const e=find();e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {id:e.dataset.testid,viewport:innerWidth,width:r.width,height:r.height,hit:!e.disabled&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),inside:r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}})()`);
    assert.ok(result.hit&&result.inside,`${id}: enabled and accessible to a real pointer`);
    if(result.viewport===390)assert.ok(result.width>=44&&result.height>=44,`${id}: minimum 44px touch area`);
    controls.push(result);
  };
  const bundle=await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`);
  await click('level-card-ideology');await waitScene();await click('experiment-menu-open');
  if (await evaluate(`document.querySelector('[data-testid="auto-step-command"]').className.includes('contained')`)) await click('auto-step-command');
  await closeNotebook();
  // Inspect dressed, actually moving rigs; do not issue moves or choices on an apprentice's behalf.
  await evaluate(`(()=>{window.guildMotions={};const sample=()=>{for(const id of ['believer','skeptic']){
    const e=document.querySelector('[data-testid="scene-character-'+id+'"]'),clip=e.dataset.motionClip;
    if(!['walk','speak','read','interact'].includes(clip))continue;
    const k=id+':'+e.dataset.motionSequence+':'+clip,frames=window.guildMotions[k]??={id,clip,tick:window.__INTENTION_TEST__.state().tick,x:[],arms:[]};
    const x=Number(e.dataset.renderX),arm=e.querySelector('[data-rig-joint="left-arm-lower"]').style.transform;
    if(frames.x.length<4&&!frames.x.includes(x))frames.x.push(x);if(frames.arms.length<6&&!frames.arms.includes(arm))frames.arms.push(arm)}
    if(!window.guildDone)requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`);
  const readLedger=async(stage,w,closing)=>{
    const selector=closing?'guild-outcome':'guild-book';
    if(!closing){await reach('guild-open-book');await click('guild-open-book');}
    await settle(stage);
    const ledger=await evaluate(`(()=>{const root=document.querySelector('[data-testid="${selector}"]'),query=id=>[...root.querySelectorAll('[data-testid="'+id+'"]')].map(e=>e.innerText);
      return {stage:${JSON.stringify(stage)},width:innerWidth,text:root.innerText,rows:query('guild-row'),comparisons:query('guild-comparison'),answers:query('guild-answer'),heading:document.querySelector('#level-outcome-title p')?.textContent,
      overflow:document.documentElement.scrollWidth>innerWidth+1||root.scrollWidth>root.clientWidth+1,extra:document.querySelectorAll('[data-testid="outcome-body-receipt"]').length}})()`);
    const {trials,comparisons}=w.lamp_lab;
    assert.equal(ledger.overflow,false);assert.equal(ledger.extra,0);assert.equal(ledger.rows.length,trials.length);
    trials.forEach((r,i)=>{
      const text=ledger.rows[i],who=names[r.caster_id],p=plates[r.plate];
      assert.ok(text.includes(cn?`第 ${r.id} 条 · ${who} · ${p} · ${r.marks} 格`:`#${r.id} · ${who} · ${p} · ${r.marks} marks`));
      assert.ok(text.includes(cn?`第 ${r.tick} 刻`:`T${r.tick}`));
      for(const id of r.observer_ids)assert.ok(text.includes(names[id]));
    });
    assert.equal(ledger.comparisons.length,comparisons.length);
    for(const [i,c] of comparisons.entries()){
      const text=ledger.comparisons[i];assert.ok(text.includes(names[c.observer_id])&&text.includes(plates[c.plate])&&text.includes('0.90 → 0.35'));
      assert.ok(text.includes(cn?`第 ${c.legacy_trial_id}、${c.first_generation_trial_id} 条`:`#${c.legacy_trial_id} and #${c.first_generation_trial_id}`));
    }
    assert.equal(ledger.answers.length,closing?2:1);
    assert.match(ledger.answers[0],cn?/讲台.*复述/:/lectern.*repeated/);
    if(closing){
      assert.equal(ledger.heading,cn?'这一次，阿岑去翻手记':'This time, Cen checked the notebook');
      assert.match(ledger.answers[1],cn?/手记.*原始读数/:/check the original readings/);
    }
    views.push(ledger);
    await shot(closing?'narrow-final-notebook':stage==='same-caster-twice'?'narrow-controls-not-a-match':'narrow-witnessed-match');
    if(!closing){await reach('guild-close-book');await click('guild-close-book');
      await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){if(!document.querySelector('[data-testid="guild-book"]'))ok(true);else if(performance.now()-at>4000)fail(Error('Notebook did not close'));else requestAnimationFrame(p)}p()})`);}
  };
  const journey=await guildLampRoute({snapshot:()=>call('snapshot'),step:async()=>{await reach('step-tick');await advance(1);},
    execute:async(command,target)=>{
      if(target){
        await reach(`guild-target-${target}`);await click(`guild-target-${target}`);
        assert.deepEqual(await evaluate(`(()=>{const d=window.__itSceneDebug();return[d.actorId,d.targetId]})()`),['ideologue',target]);
      }
      await reach(`command-${command}`);await clickCommand(command);
    },
    record:async(stage,w)=>{
      await settle(stage);
      const active={ 'repeated-rule':['believer','speak'], 'restored-four':['believer','interact'], 'different-plates':['skeptic','interact'],
        'same-caster-twice':['skeptic','interact'], 'matched-arrival':['believer','interact'], 'checked-notebook':['believer','read'] }[stage];
      if(active)await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){if(Object.values(window.guildMotions).some(g=>g.id==='${active[0]}'&&g.tick===${w.tick}&&g.clip==='${active[1]}'&&g.arms.length>=2))ok(true);else if(performance.now()-at>4000)fail(Error('No rendered ${active[0]} ${active[1]} at T${w.tick}'));else requestAnimationFrame(p)}p()})`);
      const scene=await evaluate(`(()=>{const floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top,bg=document.querySelector('[data-testid="scene-background"]'),
        light=document.querySelector('[data-testid="scene-guild-reading"]'),lr=light?.getBoundingClientRect();
        return {stage:${JSON.stringify(stage)},width:innerWidth,height:innerHeight,floor,background:{url:new URL(bg.currentSrc).pathname,w:bg.naturalWidth,h:bg.naturalHeight},hud:document.querySelector('[data-testid="guild-note"]')?.innerText,
          reading:light?{id:Number(light.dataset.trialId),lit:[...light.children].filter(dot=>{const r=dot.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(dot).visibility==='visible'}).length,
            label:light.getAttribute('aria-label'),cx:lr.x+lr.width/2,bottom:lr.bottom}:null,
          props:Object.fromEntries(['guild-lectern','lamp-bench','raw-notebook'].map(id=>{const e=document.querySelector('[data-testid="scene-guild-'+id+'"]'),r=e.getBoundingClientRect();
            return[id,{x:Number(e.dataset.worldX),y:Number(e.dataset.worldY),plate:e.dataset.plate,url:new URL(e.currentSrc).pathname,width:e.naturalWidth,height:e.naturalHeight,top:r.top,center:r.x+r.width/2,renderHeight:r.height}]})),
          actors:Object.fromEntries(['ideologue','believer','skeptic'].map(id=>{const e=document.querySelector('[data-testid="scene-character-'+id+'"]'),rig=e.querySelector('[data-rig]'),head=rig.querySelector('[data-rig-part="head"]').getBoundingClientRect();
            return[id,{head:rig.dataset.head,outfit:rig.dataset.outfit,x:Number(e.dataset.worldX),renderX:Number(e.dataset.renderX),feet:e.getBoundingClientRect().bottom,clip:e.dataset.motionClip,headVisible:e.contains(document.elementFromPoint(head.x+head.width/2,head.y+head.height/2)),parts:[...rig.querySelectorAll('[data-rig-part]')].filter(p=>p.complete&&p.naturalWidth>0).length}]})),overflow:document.documentElement.scrollWidth>innerWidth+1}})()`);
      assert.equal(scene.overflow,false);assert.ok(scene.background.w>0&&scene.background.h>0);
      for(const [id,a] of Object.entries(scene.actors)){
        assert.deepEqual([a.head,a.outfit],guildIdentities[id]);assert.ok(Math.abs(a.feet-scene.floor)<1);assert.equal(a.parts,10);assert.equal(a.x,w.characters[id].position.x);
      }
      for(const [id,p] of Object.entries(scene.props)){
        const art=props[id==='lamp-bench'?`guild-lamp-${w.lamp_lab.plate}`:id==='raw-notebook'?'guild-notebook':'guild-lectern'];
        assert.equal(p.x,w.items[id].position.x);assert.equal(p.y,300);
        if(id==='lamp-bench')assert.equal(p.plate,w.lamp_lab.plate);
        assert.deepEqual([p.url,p.width,p.height],[art.image,art.width,art.height]);
        assert.ok(Math.abs(p.top+p.renderHeight*art.groundY/art.height-scene.floor)<1,`${id} stays on floor`);
      }
      if(['restored-four','different-plates','same-caster-twice','matched-arrival','matched-not-decided'].includes(stage)){
        const row=w.lamp_lab.trials.at(-1),lamp=scene.props['lamp-bench'],shown=scene.reading;
        assert.deepEqual([shown?.id,shown?.lit],[row.id,row.marks],'Only the measured row lights the lamp');
        assert.ok(shown.label.includes(String(row.marks)) && Math.abs(shown.cx-lamp.center)<1 && Math.abs(shown.bottom-lamp.top)<4);
      }else assert.equal(scene.reading,null,`${stage}: no invented or stale reading on the lamp`);
      if(active&&stage!=='checked-notebook')assert.ok(scene.actors[active[0]].headVisible,`${stage}: pupil visible before opening notebook`);
      views.push(scene);
      if(stage==='repeated-rule')await shot('desktop-at-lectern');
      if(stage==='restored-four'){
        await shot('desktop-restored-four');
        await call('set_viewport',{width:390,height:844});await settle('narrow-guild');
      }
      if(['same-caster-twice','matched-not-decided','checked-notebook'].includes(stage))await readLedger(stage,w,stage==='checked-notebook');
      if(stage==='approaching-notebook')await shot('narrow-going-to-notebook');
    }});
  const motions=await evaluate(`(()=>{window.guildDone=true;return Object.values(window.guildMotions)})()`);
  for(const id of ['believer','skeptic'])assert.ok(motions.some(f=>f.id===id&&f.clip==='walk'&&f.x.length>=2));
  const actions=journey.actions.map(a=>{
    const clip={'it:concept/repeat-lineage-rule':'speak','it:concept/test-lamp':'interact','it:concept/check-notebook':'read'}[a.action];
    const f=motions.find(f=>f.id===a.actor&&f.tick===a.tick&&f.clip===clip&&f.arms.length>=2);
    assert.ok(f,`${a.actor} must perform ${clip} at T${a.tick}`);
    return{actor:a.actor,tick:a.tick,action:a.action,arrival:a.arrival,clip,armSamples:f.arms.length};
  });
  const uniqueControls=[...new Map(controls.map(row=>[`${row.viewport}:${row.id}`,row])).values()];
  const ledger=views.filter(v=>v.rows).map(({stage,width,rows,comparisons,answers,heading})=>({stage,width,rows,comparisons,answers,heading}));
  const scene=views.filter(v=>v.actors).map(({stage,width,actors,props,reading})=>({stage,width,positions:Object.fromEntries(Object.entries(actors).map(([id,a])=>[id,a.x])),
    plate:props['lamp-bench'].plate,lit:reading?{trialId:reading.id,marks:reading.lit}:null}));
  const opening=views[0];
  return {bundle,status:journey.status,tick:journey.tick,controls:uniqueControls,art:{background:opening.background,identities:guildIdentities,
    tenPartsLoadedPerRig:true,feetAndPropsOnFloor:true},scene,ledger,actions};
}
