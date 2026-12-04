import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { courtRecessRoute } from './court-recess-route.mjs';
import { courtIdentities } from './lib/camp-identities.mjs';

// Read the decoded art at its live DOM projection. Transparent padding in a
// rotated thigh sprite and in the bench must not count as contact.
function paintedSeatContact() {
  const bench=document.querySelector('[data-testid="scene-court-rest-bench"]'), b=bench.getBoundingClientRect();
  const actor=document.querySelector('[data-testid="scene-character-minister"]');
  const hip=actor.querySelector('[data-rig-joint="hip"]').getBoundingClientRect();
  const raster=images=>{
    const canvas=document.createElement('canvas'); canvas.width=innerWidth; canvas.height=innerHeight;
    const c=canvas.getContext('2d');
    for (const img of images) {
      let linear=new DOMMatrix();
      for (let el=img;el;el=el.parentElement) {
        const t=getComputedStyle(el).transform;
        if (t!=='none') linear=new DOMMatrix(t).multiply(linear);
      }
      const r=img.getBoundingClientRect(), w=parseFloat(getComputedStyle(img).width), h=parseFloat(getComputedStyle(img).height);
      c.setTransform(linear.a,linear.b,linear.c,linear.d,r.x+r.width/2,r.y+r.height/2);
      c.drawImage(img,-w/2,-h/2,w,h);
    }
    return c.getImageData(0,0,canvas.width,canvas.height).data;
  };
  const thighs=raster(actor.querySelectorAll('[data-rig-part$="-leg-upper"]')), seat=raster([bench]), gaps=[];
  for (let x=Math.ceil(Math.max(0,hip.x-b.width*.16));x<=Math.floor(Math.min(innerWidth-1,hip.x+b.width*.16));x++) {
    let legBottom=-1, seatTop=-1;
    for (let y=Math.max(0,Math.floor(hip.y-b.height));y<Math.min(innerHeight,b.bottom);y++) {
      const i=4*(y*innerWidth+x)+3;
      if (thighs[i]>=128) legBottom=y;
      if (seatTop<0 && seat[i]>=128) seatTop=y;
    }
    if (legBottom>=0 && seatTop>=0) gaps.push(seatTop-legBottom-1);
  }
  gaps.sort((a,b)=>a-b);
  return {columns:gaps.length,withinTwoPixels:gaps.filter(g=>Math.abs(g)<=2).length,medianGap:gaps[Math.floor(gaps.length/2)]};
}

export async function courtBrowser({ call, evaluate, waitScene, closeNotebook, clickCommand, advance, shot, settle, language }) {
  const cn = language === 'zh-CN', click = testId => call('click', { selector:`[data-testid="${testId}"]` });
  const benchMeta = JSON.parse(await readFile(new URL('../public/mods/gpt-image-2-pack/sideview/props/court-rest-bench.json', import.meta.url),'utf8'));
  const report = { bundle: await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`), branches:[] };
  for (const [branch, width, height] of [['stay-then-release',1440,900], ['early-release',390,844]]) {
    await call('set_viewport', { width, height }); await call('open_main_menu');
    await click('level-card-face-saving'); await waitScene(); await click('experiment-menu-open');
    if (await evaluate(`document.querySelector('[data-testid="auto-step-command"]').className.includes('contained')`)) await click('auto-step-command');
    await closeNotebook();
    const controls = [], views = [];
    if (width === 1440) {
      await click('scene-character-minister');
      assert.equal(await evaluate(`window.__itSceneDebug().actorId`),'minister');
      assert.equal(await evaluate(`!!document.querySelector('[data-testid="command-ask-court-recess"]')`),false);
      await click('scene-character-king'); await click('scene-select-target'); await click('scene-character-minister');
    }
    const reach = async testId => {
      const target = await evaluate(`(()=>{const e=document.querySelector('[data-testid="${testId}"]');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();
        return {id:e.dataset.testid,width:r.width,height:r.height,hit:!e.disabled&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),visible:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight+1}})()`);
      assert.ok(target.hit && target.visible, `${testId}: reachable and unobscured`);
      if (width === 390) assert.ok(target.width >=44 && target.height >=44);
      controls.push(target);
    };
    // Observe the rendered actor while normal buttons drive the simulation.
    // The closing dialog may already cover a final gesture by the time an RPC returns.
    await evaluate(`(()=>{window.courtFrames={};window.courtWalk={};const sample=()=>{
      const e=document.querySelector('[data-testid="scene-character-minister"]'),clip=e.dataset.motionClip;
      if(['walk','sit-down','stand-up'].includes(clip)){const seq=e.dataset.motionSequence,k=seq+':'+clip,r=window.courtWalk[k]??={clip,tick:window.__INTENTION_TEST__.state().tick,x:[]};
        const x=Number(e.dataset.renderX);if(!r.x.includes(x)&&r.x.length<4)r.x.push(x)}
      if(['shade-rest','hand-to-heart'].includes(clip)){const rig=e.querySelector('[data-rig]'),seq=e.dataset.motionSequence;
        const frames=window.courtFrames[seq]??={clip,tick:window.__INTENTION_TEST__.state().tick,angles:[]};
        const a=rig.querySelector('[data-rig-joint="left-arm-lower"]').style.transform;
        if(frames.angles.length<10&&!frames.angles.includes(a))frames.angles.push(a)}
      if(!window.courtFramesDone)requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`);
    const journey = await courtRecessRoute({ branch, snapshot:() => call('snapshot'),
      execute: async command => {
        assert.deepEqual(await evaluate(`(()=>{const d=window.__itSceneDebug();return [d.actorId,d.targetId]})()`), ['king','minister']);
        await reach(`command-${command}`); await clickCommand(command);
      },
      step: async () => { await reach('step-tick'); await advance(1); },
      record: async (stage, world) => {
        const terminal = stage === 'last-shade';
        if (['first-shade','stayed','last-shade'].includes(stage)) {
          const clip = stage === 'stayed' ? 'hand-to-heart' : 'shade-rest';
          // Let the player finish the authoritative stride and posture transition
          // before observing the arrival gesture or issuing the next speech.
          await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function poll(){
            if(Object.values(window.courtFrames).some(g=>g.tick===${world.tick}&&g.clip==='${clip}'&&g.angles.length>=3))ok(true);
            else if(performance.now()-at>4500)fail(Error('No ${clip} after physical arrival at T${world.tick}'));else requestAnimationFrame(poll)}poll()})`);
        }
        await settle(stage);
        const view = await evaluate(`(()=>{const root=document.querySelector('[data-testid="${terminal?'court-outcome':'court-note'}"]'),
          floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top,bg=document.querySelector('[data-testid="scene-background"]'),
          bench=document.querySelector('[data-testid="scene-court-rest-bench"]'),b=bench.getBoundingClientRect();
          return {stage:${JSON.stringify(stage)},width:innerWidth,height:innerHeight,tick:window.__INTENTION_TEST__.state().tick,text:root.innerText,
            heading:document.querySelector('#level-outcome-title p')?.textContent,duplicateRows:document.querySelectorAll('[data-testid="outcome-body-receipt"]').length,
            meter:root.querySelector('meter').value,rows:[...root.querySelectorAll('[data-testid="court-choice-receipt"]')].map(r=>({text:r.innerText,cost:r.querySelector('[data-testid="court-cost"]')?.innerText,rect:r.getBoundingClientRect().toJSON()})),
            overflow:document.documentElement.scrollWidth>innerWidth+1,floor,background:{src:new URL(bg.currentSrc).pathname,width:bg.naturalWidth,height:bg.naturalHeight},
            bench:{src:new URL(bench.currentSrc).pathname,w:bench.naturalWidth,h:bench.naturalHeight,x:Number(bench.dataset.worldX),left:b.left,right:b.right,
              paintedSeat:b.top+${benchMeta.seatY}*b.height/${benchMeta.height},paintedGround:b.top+${benchMeta.groundY}*b.height/${benchMeta.height}},
            actors:Object.fromEntries(['minister','king'].map(id=>{const e=document.querySelector('[data-testid="scene-character-'+id+'"]'),rig=e.querySelector('[data-rig]'),head=rig.querySelector('[data-rig-part="head"]').getBoundingClientRect(),cx=head.x+head.width/2,cy=head.y+head.height/2;
              const hip=rig.querySelector('[data-rig-joint="hip"]').getBoundingClientRect();
              return [id,{head:rig.dataset.head,outfit:rig.dataset.outfit,feet:e.getBoundingClientRect().bottom,worldY:Number(e.dataset.worldY),worldX:Number(e.dataset.worldX),renderX:Number(e.dataset.renderX),posture:e.dataset.posture,
                hipX:hip.x,
                visibleHead:e.contains(document.elementFromPoint(cx,cy)),parts:[...rig.querySelectorAll('[data-rig-part]')].filter(p=>p.complete&&p.naturalWidth>0&&p.naturalHeight>0).length}]}))}})()`);
        assert.equal(view.tick,world.tick); assert.equal(view.overflow,false); assert.equal(view.duplicateRows,0);
        assert.match(view.background.src,/face-saving\.png$/); assert.ok(view.background.width>0 && view.background.height>0);
        assert.equal(view.bench.src,benchMeta.image); assert.deepEqual([view.bench.w,view.bench.h],[benchMeta.width,benchMeta.height]);
        assert.equal(view.bench.x,world.items['shaded-walk'].position.x); assert.ok(Math.abs(view.bench.paintedGround-view.floor)<1);
        for (const [who,actor] of Object.entries(view.actors)) {
          assert.equal(actor.head,courtIdentities[who]); assert.equal(actor.outfit,courtIdentities[who]);
          assert.equal(actor.parts,10); assert.equal(actor.worldY,300); assert.ok(Math.abs(actor.feet-view.floor)<1);
        }
        if (!terminal) assert.ok(view.actors.minister.visibleHead, `${stage} ${width}: actual minister's face is within the player's view`);
        if (['first-shade','stayed','last-shade'].includes(stage)) {
          assert.equal(view.actors.minister.posture, stage==='stayed'?'standing':'sitting');
          assert.equal(view.actors.minister.renderX,world.characters.minister.position.x);
          if (stage!=='stayed') {
            const m=view.actors.minister;
            assert.ok(m.hipX>view.bench.left && m.hipX<view.bench.right);
            const contact=await evaluate(`(${paintedSeatContact.toString()})()`);
            view.bench.contact=contact;
            assert.ok(contact.withinTwoPixels>=6 && Math.abs(contact.medianGap)<=3, `Opaque garment/bench separation in CSS pixels: ${JSON.stringify(contact)}`);
          }
        }
        const graph = world.characters.minister.mind_graph;
        assert.equal(view.meter,Object.values(graph.nodes).find(n=>n.schema_id==='it:concept/stamina').value);
        assert.ok(view.text.includes(view.meter.toFixed(2)));
        const all = graph.action_episodes.filter(e=>e.physical_outcome?.type==='Choice');
        const expected = terminal ? all : all.slice(-1);
        assert.equal(view.rows.length, expected.length);
        expected.forEach((episode,i) => {
          const row = view.rows[i], stayed = episode.action_schema_id === 'it:concept/keep-ceremony';
          assert.ok(row.text.includes(cn?`第 ${episode.executed_at} 刻`:`T${episode.executed_at}`));
          assert.match(row.text,stayed ? (cn?/走到礼位，站定续礼/:/took his place at the ceremony and stood/) : (cn?/到了廊下，坐定歇息/:/reached the shaded walk and sat down/));
          if (stayed) assert.match(row.cost,/1\.00 → 0\.80.*−0\.20/); else assert.equal(row.cost,undefined);
          if (terminal) assert.ok(row.rect.left>=0&&row.rect.right<=width&&row.rect.top>=0&&row.rect.bottom<=height);
        });
        if (terminal) {
          assert.equal(view.heading,cn?'不必再留，可以歇息了':'Free to rest');
          if (branch==='early-release') assert.match(view.text,cn?/没有额外留仪/:/no extra interval/);
        } else assert.equal(view.heading,undefined);
        // Keep distinct evidence: one initial rest and one charged pose; narrow
        // shows the decision *before* release and its independent, uncharged ending.
        if (branch==='stay-then-release' && ['first-shade','walking-to-ceremony','stayed','last-shade'].includes(stage)) await shot(`desktop-${stage}`);
        if (branch==='early-release' && ['released','last-shade'].includes(stage)) await shot(`narrow-${stage}`);
        views.push(view);
      },
    });
    const gestures = await evaluate(`(()=>{window.courtFramesDone=true;return Object.values(window.courtFrames)})()`);
    assert.deepEqual(gestures.map(g=>g.clip),journey.answers.map(a=>a.action==='keep-ceremony'?'hand-to-heart':'shade-rest'));
    for (const g of gestures) assert.ok(g.angles.length>=2,`${g.clip}: real forearm movement`);
    const travel = await evaluate(`Object.values(window.courtWalk)`);
    assert.ok(travel.some(t=>t.clip==='walk'&&t.x.length>1)); assert.ok(travel.some(t=>t.clip==='sit-down'));
    if (branch==='stay-then-release') assert.ok(travel.some(t=>t.clip==='stand-up'&&t.x.some(x=>x===335)));
    else assert.ok(!travel.some(t=>t.clip==='stand-up'), 'Already seated safe path has no spurious rise');
    report.branches.push({ branch,status:journey.status,controls,views,gestures,travel });
  }
  return report;
}
