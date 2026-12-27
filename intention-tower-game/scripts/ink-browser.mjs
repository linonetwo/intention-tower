import assert from 'node:assert/strict';
import { rigPartCount } from './lib/rig.mjs';
import { inkRefillRoute } from './ink-refill-route.mjs';
import { checkedControls } from './lib/checked-controls.mjs';
import { paintedSeatContact } from './lib/painted-seat-contact.mjs';

const customers=['citizen-1','citizen-2','citizen-3'],maker='magic-merchant',item='magic-product';
export async function inkBrowser({call,evaluate,waitScene,closeNotebook,clickCommand,advance,shot,settle,language}){
  const cn=language==='zh-CN',names=cn?['阿岚','阿锦','阿禾']:['Lan','Jin','He'];
  const {reach,click,controls}=checkedControls(call,evaluate),stages=[],ledger=[],clips=[],seats=[];
  const bundle=await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`);
  await click('level-card-consumerism-magic');await waitScene();await click('experiment-menu-open');
  if(await evaluate(`document.querySelector('[data-testid="auto-step-command"]').className.includes('contained')`))await click('auto-step-command');
  await closeNotebook();
  await evaluate(`(()=>{window.inkClips={};function sample(){
    for(const id of ['citizen-1','citizen-2']){
      const e=document.querySelector('[data-testid="scene-character-'+id+'"]');if(!e)continue;
      const clip=e.dataset.motionClip;if(!['walk','interact','write'].includes(clip))continue;
      const k=id+':'+e.dataset.motionSequence+':'+clip,f=window.inkClips[k]??={id,clip,tick:window.__INTENTION_TEST__.state().tick,arms:[],x:[]};
      const arm=e.querySelector('[data-rig-joint="left-arm-lower"]').style.transform,x=Number(e.dataset.renderX);
      if(f.arms.length<5&&!f.arms.includes(arm))f.arms.push(arm);
      if(f.x.length<5&&!f.x.includes(x))f.x.push(x)}
    if(!window.inkDone)requestAnimationFrame(sample)}requestAnimationFrame(sample)})()`);
  async function readBook(stage,w,closing=false){
    if(!closing){await reach('ink-open-book');await click('ink-open-book');}
    await settle(stage);
    const page=await evaluate(`(()=>{const root=document.querySelector('[data-testid="${closing?'ink-outcome':'ink-book'}"]'),get=(r,id)=>[...r.querySelectorAll('[data-testid="'+id+'"]')].map(e=>e.innerText);
      return {text:root.innerText,opening:get(root,'ink-opening')[0],customers:Object.fromEntries(${JSON.stringify(customers)}.map(id=>{const card=root.querySelector('[data-testid="ink-customer-'+id+'"]');
        return[id,{text:card.innerText,sales:get(card,'ink-sale'),uses:get(card,'ink-use')}]})),heading:document.querySelector('#level-outcome-title p')?.textContent,
        overflow:document.documentElement.scrollWidth>innerWidth+1||root.scrollWidth>root.clientWidth+1}})()`);
    assert.equal(page.overflow,false);const market=w.economy.markets[item],sales=w.economy.transactions;
    assert.ok(page.text.includes(cn?`架上 ${w.economy.assets[item].supply} 瓶`:`${w.economy.assets[item].supply} bottles`));
    for(const [i,id]of customers.entries()){
      const display=page.customers[id],rows=sales.filter(t=>t.buyer_id===id),uses=w.characters[id].mind_graph.action_episodes.filter(e=>e.physical_outcome?.type==='UsedProduct');
      assert.ok(display.text.includes(names[i]));assert.equal(display.sales.length,rows.length);assert.equal(display.uses.length,uses.length);
      assert.equal(display.text.includes(cn?'持有星印':'Star seal'),stage==='refilled'&&i===0);
      const cash=w.economy.accounts[id],held=w.economy.holdings[id]?.[item]??0;
      assert.ok(display.text.includes(cn?`现有 ${cash} 币，手中 ${held} 瓶`:`Now: ${cash} coins · ${held} bottles`));
      rows.forEach((r,j)=>{assert.ok(display.sales[j].includes(cn?`第 ${r.tick} 刻`:`T${r.tick}`));assert.ok(display.sales[j].includes(j?(cn?'星印':'seal'):(cn?'招牌':'sign')));});
      uses.forEach((e,j)=>assert.ok(display.uses[j].includes(cn?`用第 ${e.physical_outcome.purchased_at} 刻买的墨写字`:`bottle bought at T${e.physical_outcome.purchased_at}`)));
    }
    assert.ok(page.opening.includes(cn?`架上 ${market.refill.last_opening.available_units} 瓶`:`${market.refill.last_opening.available_units} bottles`));
    for(const id of market.refill.last_opening.observer_ids)assert.ok(page.opening.includes(names[customers.indexOf(id)]));
    if(closing)assert.equal(page.heading,cn?'有人回到墨架前':'A return visit to the ink shelf');
    ledger.push({stage,tick:w.tick,text:page.text});
    await shot(closing?'narrow-refill-receipt':'narrow-unsealed-comparison');
    if(!closing){
      await reach('ink-close-book');await click('ink-close-book');
      await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){if(!document.querySelector('[data-testid="ink-book"]'))ok(true);else if(performance.now()-at>4000)fail(Error('Book did not close'));else requestAnimationFrame(p)}p()})`);
    }
  }
  const journey=await inkRefillRoute({snapshot:()=>call('snapshot'),step:async()=>{await reach('step-tick');await advance(1);},
    execute:async(command,target)=>{
      if(target){await reach(`ink-target-${target}`);await click(`ink-target-${target}`);
        assert.deepEqual(await evaluate(`(()=>{const d=window.__itSceneDebug();return[d.actorId,d.targetId]})()`),[maker,target]);}
      await reach(`command-${command}`);await clickCommand(command);
    },
    record:async(stage,w,who)=>{
      if(who){
        const clip=stage==='use-arrival'?'write':'interact';
        const frame=await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){const f=Object.values(window.inkClips).find(g=>g.id==='${who}'&&g.tick===${w.tick}&&g.clip==='${clip}'&&g.arms.length>=2);
          if(f)ok({tick:f.tick,id:f.id,clip:f.clip,armSamples:f.arms.length});else if(performance.now()-at>5000)fail(Error('No ${who} ${clip} at T${w.tick}'));else requestAnimationFrame(p)}p()})`);
        clips.push(frame);
        if(stage==='use-arrival'){
          const contact=await evaluate(`(async()=>{const start=performance.now(),probe=${paintedSeatContact.toString()},rig=document.querySelector('[data-testid="scene-character-${who}"]');
            let best,samples=0;do{const p=probe('scene-ink-seat-${who}','${who}','scene-ink-writing-desk');samples++;if(!best||p.pixelsNearPaper>best.pixelsNearPaper||p.pixelsNearPaper===best.pixelsNearPaper&&p.visibleForearmPixels>best.visibleForearmPixels)best=p;
              if(samples>=3&&best.visibleForearmPixels>30&&best.pixelsNearPaper>=3)break;await new Promise(requestAnimationFrame)}while(performance.now()-start<1200&&rig.dataset.motionClip==='write');return {...best,samples}})()`);
          assert.ok(contact.withinTwoPixels>=6&&Math.abs(contact.medianGap)<=3,`${who} painted seat contact: ${JSON.stringify(contact)}`);
          assert.ok(contact.visibleForearmPixels>30,`${who} visible forearm pixels in front of desk: ${contact.visibleForearmPixels}`);
          assert.ok(contact.pixelsNearPaper>=3,`${who} forearm visibly reaches the writing surface: ${JSON.stringify(contact)}`);
          seats.push({id:who,...contact});
          if(who==='citizen-2')await shot('narrow-writing');
        }
        return;
      }
      await settle(stage);
      const scene=await evaluate(`(async()=>{const floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top,bg=document.querySelector('[data-testid="scene-background"]'),propImgs=[...document.querySelectorAll('img[data-testid^="scene-ink-"]')];await Promise.all(propImgs.map(e=>e.decode()));
        return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,background:new URL(bg.currentSrc).pathname,floor,
          shelfX:Number(document.querySelector('[data-testid="scene-ink-stock"]').dataset.worldX),lit:document.querySelector('[data-testid="scene-ink-billboard"]').dataset.lit==='true',
          props:propImgs.map(e=>({id:e.dataset.testid,url:new URL(e.currentSrc).pathname,native:[e.naturalWidth,e.naturalHeight],x:e.dataset.worldX})),
          actors:Object.fromEntries(${JSON.stringify([maker,...customers])}.map(id=>{const e=document.querySelector('[data-testid="scene-character-'+id+'"]'),r=e.querySelector('[data-rig]');
            return[id,{head:r.dataset.head,outfit:r.dataset.outfit,parts:[...r.querySelectorAll('[data-rig-part]')].filter(p=>p.complete&&p.naturalWidth>0).length,x:Number(e.dataset.worldX),feet:e.getBoundingClientRect().bottom,posture:e.dataset.posture}]}))}})()`);
      assert.equal(scene.overflow,false);
      for(const [id,a] of Object.entries(scene.actors)){assert.equal(a.x,w.characters[id].position.x);assert.equal(a.parts,rigPartCount);assert.ok(Math.abs(a.feet-scene.floor)<1);}
      assert.equal(new Set(Object.values(scene.actors).map(a=>`${a.head}:${a.outfit}`)).size,4,'Four named people have distinct appearances');
      assert.match(scene.background,/\/consumerism-magic\.png$/);assert.equal(scene.shelfX,w.items[item].position.x);
      const art=Object.fromEntries(scene.props.map(p=>[p.id.replace('scene-ink-',''),p]));
      for(const [id,file]of Object.entries({'mixing-bowl':'ink-mixing','mixing-table':'ink-desk','empty-shelf':'ink-shelf','writing-desk':'ink-desk','sign-image':scene.lit?'ink-sign-on':'ink-sign-off'}))assert.ok(art[id]?.url.endsWith(`/${file}.png`),`${stage}: ${id} art`);
      const bottles=scene.props.filter(p=>p.id.startsWith('scene-ink-bottle-'));assert.equal(bottles.length,w.economy.assets[item].supply);assert.ok(bottles.every(b=>b.url.endsWith('/ink-bottle.png')));
      for(const [i,id]of customers.entries())assert.equal(Number(art[`seat-${id}`].x),[595,705,650][i]);
      if(['empty-workshop','first-batch'].includes(stage)||w.economy.markets[item].refill.shuttered_at!=null)assert.equal(scene.lit,false);
      if(stage==='invited-not-charged')assert.equal(scene.lit,true);
      assert.equal(scene.lit,w.tick<(w.economy.markets[item].refill.ad_lit_until??0));
      stages.push({stage,tick:w.tick,width:scene.width,background:scene.background,stock:bottles.length,lit:scene.lit,actors:scene.actors,props:scene.props});
      if(stage==='invited-not-charged')await shot('desktop-first-batch');
      if(stage==='sold-out'){await call('set_viewport',{width:390,height:844});await settle('narrow');}
      if(stage==='unsealed-opening-no-sales')await readBook(stage,w);
      if(stage==='returning-to-shelf')await shot('narrow-walk-to-refill');
      if(stage==='refilled')await readBook(stage,w,true);
    }});
  const moving=await evaluate(`(()=>{window.inkDone=true;return Object.values(window.inkClips).filter(f=>f.clip==='walk'&&f.x.length>=2).map(f=>f.id)})()`);
  assert.deepEqual([...new Set(moving)].sort(),customers.slice(0,2));assert.equal(clips.length,5);
  return {bundle,status:journey.status,tick:journey.tick,controls:[...controls.values()],clips,ledger,seats,
    stageArt:stages[0],stages:stages.map(s=>({stage:s.stage,tick:s.tick,width:s.width,stock:s.stock,lit:s.lit,x:Object.values(s.actors).map(a=>a.x)}))};
}
