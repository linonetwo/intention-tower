import assert from 'node:assert/strict';
import { checkedControls } from './lib/checked-controls.mjs';
import { paintedSeatContact } from './lib/painted-seat-contact.mjs';
import { waysideRoute } from './wayside-route.mjs';

// Use actual opaque pixels of the distal third of both forearms, not the sprite rectangles.
function wristAtHem(who){
  const el=document.querySelector(`[data-testid="scene-character-${who}"]`),roof=document.querySelector('[data-testid="scene-wayside-shelter"]');
  const viewport=document.querySelector('[data-testid="scene-viewport"]').getBoundingClientRect(),rr=roof.getBoundingClientRect();
  const mask=(images,distal)=>{
    const canvas=document.createElement('canvas');canvas.width=innerWidth;canvas.height=innerHeight;const ctx=canvas.getContext('2d');
    for(const p of images){let m=new DOMMatrix();for(let a=p;a;a=a.parentElement){const t=getComputedStyle(a).transform;if(t!=='none')m=new DOMMatrix(t).multiply(m);}
      const r=p.getBoundingClientRect(),w=parseFloat(getComputedStyle(p).width),h=parseFloat(getComputedStyle(p).height);
      ctx.save();ctx.setTransform(m.a,m.b,m.c,m.d,r.x+r.width/2,r.y+r.height/2);if(distal){ctx.beginPath();ctx.rect(-w/2,h/6,w,h/3);ctx.clip();}
      ctx.drawImage(p,-w/2,-h/2,w,h);ctx.restore();}
    return ctx.getImageData(0,0,innerWidth,innerHeight).data;
  };
  const wrists=mask(el.querySelectorAll('[data-rig-part$="-arm-lower"]'),true),cloth=mask([roof],false),hem=viewport.top+Number(roof.dataset.hemY);
  let touched=0,nearest=Infinity,point;
  for(let y=Math.max(0,Math.floor(hem-26));y<Math.min(innerHeight,hem+26);y++)for(let x=Math.max(0,Math.ceil(rr.left));x<Math.min(innerWidth,rr.right);x++){
    const i=(y*innerWidth+x)*4+3;if(wrists[i]<128||cloth[i]<128)continue;
    const hit=document.elementFromPoint(x,y);if(!el.contains(hit))continue;
    const d=Math.abs(y-hem);if(d<nearest){nearest=d;point=[x,y];}if(d<=12)touched++;
  }
  return {touched,nearest:Number.isFinite(nearest)?nearest:null,point,hem,clip:el.dataset.motionClip};
}

export async function waysideBrowser({call,evaluate,waitScene,closeNotebook,clickCommand,advance,shot,captureFrame,settle,language}){
  const {click,reach,controls}=checkedControls(call,evaluate),cn=language==='zh-CN',scenes=[],motion=[],contacts=[];
  const bundle=await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`),patron='protagonist';
  await click('level-card-postmodern-vagrant');await waitScene();await click('experiment-menu-open');
  if(await evaluate(`document.querySelector('[data-testid="auto-step-command"]').className.includes('contained')`))await click('auto-step-command');
  await closeNotebook();
  const pick=async(from,to)=>{
    const role=from==='friend'?'friend':from===patron?'traveler':to===patron?'host-traveler':'host-helper';
    await reach(`wayside-${role}`);await click(`wayside-${role}`);
    assert.deepEqual(await evaluate(`(()=>{const d=window.__itSceneDebug();return [d.actorId,d.targetId]})()`),[from,to??null]);
  };
  await evaluate(`(()=>{window.trailFrames={};window.trailWalk=[];let prior;function sample(){
    const w=window.__INTENTION_TEST__.state(),p=w.characters.protagonist.position;
    if(p.x!==prior){window.trailWalk.push({...p,room:w.character_rooms.protagonist});prior=p.x}
    for(const id of ['protagonist','vagrant-1']){const el=document.querySelector('[data-testid="scene-character-'+id+'"]');if(!el)continue;const clip=el.dataset.motionClip;
      if(!['read','recoil','eat','patch','walk'].includes(clip))continue;const k=id+':'+el.dataset.motionSequence+':'+clip;
      const f=window.trailFrames[k]??={id,clip,tick:w.tick,x:[],arms:[]},arm=el.querySelector('[data-rig-joint="left-arm-lower"]').style.transform,rx=Number(el.dataset.renderX);
      if(f.arms.length<5&&!f.arms.includes(arm))f.arms.push(arm);if(f.x.length<4&&!f.x.includes(rx))f.x.push(rx);}
    if(!window.trailDone)requestAnimationFrame(sample)}requestAnimationFrame(sample)})()`);
  const journey=await waysideRoute({snapshot:()=>call('snapshot'),step:async()=>{await reach('step-tick');await advance(1);},
    execute:async(cmd,from,to)=>{await pick(from,to);await reach(`command-${cmd}`);await clickCommand(cmd);},
    travel:async(room,x)=>{
      await pick(patron);await reach(`wayside-walk-${room}`);
      const start=await evaluate('window.trailWalk.length');await click(`wayside-walk-${room}`);
      if(room==='camp'){
        // Capture the actual continuous strip at the second seam (still walking, clock paused).
        await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){const x=window.__INTENTION_TEST__.state().characters.protagonist.position.x;if(x>=1560)ok(true);else if(performance.now()-at>12000)fail(Error('Did not approach camp'));else requestAnimationFrame(p)}p()})`);
        await shot('desktop-trail-to-camp');
      }
      return evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){const a=window.trailWalk.slice(${start});if(a.at(-1)?.x===${x})ok(a);else if(performance.now()-at>15000)fail(Error('Did not reach ${room} by walking'));else requestAnimationFrame(p)}p()})`);
    },
    record:async(stage,w,actor)=>{
      const wanted={'source-read':'read','declined-stew':'recoil','consumed-stew':'eat','witnessed-not-repaired':'patch','patched-shelter':'patch'}[stage];
      if(wanted){
        const f=await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){const f=Object.values(window.trailFrames).find(f=>f.id==='${actor}'&&f.tick===${w.tick}&&f.clip==='${wanted}'&&f.arms.length>=2);if(f)ok({id:f.id,clip:f.clip,tick:f.tick,armFrames:f.arms.length});else if(performance.now()-at>5000)fail(Error('Missing ${actor} ${wanted} at T${w.tick}'));else requestAnimationFrame(p)}p()})`);
        motion.push(f);
      }
      if(wanted==='patch'){
        const q=await evaluate(`(async()=>{const at=performance.now(),el=document.querySelector('[data-testid="scene-character-${actor}"]'),probe=${wristAtHem.toString()};let best;do{const p=probe('${actor}');if(!best||p.touched>best.touched)best=p;if(p.touched>=3)break;await new Promise(requestAnimationFrame)}while(performance.now()-at<1400&&el.dataset.motionClip==='patch');return best})()`);
        assert.ok(q.touched>=3,`${actor}: wrist visible on painted hem: ${JSON.stringify(q)}`);contacts.push({actor,tick:w.tick,...q});
        // Fonts/art are already decoded. Capture this real animated frame immediately;
        // reopening or settling a menu here would race the natural end-of-action dialog.
        await captureFrame(stage==='patched-shelter'?'narrow-actual-repair':'narrow-helper-example');
        if(stage==='patched-shelter')assert.equal(await evaluate(`!!document.querySelector('[data-testid="wayside-outcome"]')`),false,'Physical repair was visible before the closing dialog');
      }
      await settle(stage);
      const data=await evaluate(`(async()=>{const props=[...document.querySelectorAll('img[data-testid^="scene-wayside-"]')],backs=[...document.querySelectorAll('img[data-room-id]')];
        await Promise.all([...props,...backs].map(e=>e.decode()));
        const floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top;
        return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,rooms:Object.fromEntries(backs.map(b=>[b.dataset.roomId,new URL(b.currentSrc).pathname])),
        props:Object.fromEntries(props.map(p=>[p.dataset.testid.slice(14),{x:Number(p.dataset.worldX),url:new URL(p.currentSrc).pathname}])),
        cast:Object.fromEntries(['protagonist','friend','vagrant-leader','vagrant-1','vagrant-2'].map(id=>{const e=document.querySelector('[data-testid="scene-character-'+id+'"]'),s=e.querySelector('[data-rig]');return[id,{x:Number(e.dataset.worldX),feet:e.getBoundingClientRect().bottom-floor,head:s.dataset.head,outfit:s.dataset.outfit,parts:[...s.querySelectorAll('[data-rig-part]')].filter(i=>i.complete&&i.naturalWidth>0).length}]}))}})()`);
      assert.equal(data.overflow,false);assert.equal(new Set(Object.values(data.rooms)).size,3);
      for(const r of ['city','wilderness','camp'])assert.ok(data.rooms[r].endsWith(`/postmodern-${r}.png`));
      for(const [id,a] of Object.entries(data.cast)){assert.equal(a.parts,10);assert.equal(a.x,w.characters[id].position.x);assert.ok(Math.abs(a.feet)<1);}
      assert.equal(new Set(Object.values(data.cast).map(a=>`${a.head}:${a.outfit}`)).size,5);
      const p=data.props;assert.equal(p.source.x,410);assert.equal(p.seat.x,1965);assert.equal(p.stew.x,1815);assert.equal(p.shelter.x,2225);
      assert.ok(p.stew.url.endsWith(`wayside-stew-${w.items['camp-stew'].quantity?'full':'empty'}.png`));assert.ok(p.shelter.url.endsWith(`wayside-shelter-${w.wayside.repair?'repaired':'torn'}.png`));
      const summary={stage,tick:w.tick,width:data.width,...(stage==='city-start'?{rooms:data.rooms,cast:data.cast}:{}),bowl:w.items['camp-stew'].quantity,roof:w.wayside.repair?'repaired':'torn'};
      if(stage==='source-read')await shot('desktop-source');
      if(stage==='declined-stew'){
        await call('set_viewport',{width:390,height:844});await settle('narrow-camp');await shot('narrow-bowl-kept');
      }
      if(stage==='rest-before-example'){
        await evaluate(`new Promise(ok=>{const at=performance.now();function p(){const a=document.querySelector('[data-testid="scene-character-protagonist"]');if(a.dataset.motionClip==='idle'&&a.dataset.posture==='sitting'||performance.now()-at>1500)ok(true);else requestAnimationFrame(p)}p()})`);
        const seat=await evaluate(`(${paintedSeatContact.toString()})('scene-wayside-seat','protagonist')`);
        assert.ok(seat.withinTwoPixels>=6&&Math.abs(seat.medianGap)<=3,`Nian sits on the bench ${JSON.stringify(seat)}`);summary.seat=seat;await shot('narrow-rest');
      }
      if(stage==='patched-shelter'){
        await evaluate(`new Promise((ok,fail)=>{const at=performance.now();function p(){if(document.querySelector('[data-testid="wayside-outcome"]'))ok(true);else if(performance.now()-at>6000)fail(Error('No closing receipt'));else requestAnimationFrame(p)}p()})`);
        const lines=await evaluate(`(()=>{const root=document.querySelector('[data-testid="wayside-outcome"]');return{heading:document.querySelector('#level-outcome-title p')?.textContent,text:root.innerText,rows:[...root.querySelectorAll('[data-testid]')].map(p=>p.dataset.testid),wide:root.scrollWidth>root.clientWidth+1}})()`);
        assert.equal(lines.wide,false);assert.equal(lines.heading,cn?'檐下，多了一块补片':'A patch beneath the eaves');assert.deepEqual(lines.rows,['wayside-source','wayside-exposure','wayside-meal','wayside-meal','wayside-rest','wayside-example','wayside-repair']);
        for(const v of ['0.65','0.25','0.00','0.40','0.10','0.55'])assert.ok(lines.text.includes(v));summary.ledger=lines.text;await shot('narrow-journey-receipt');
      }
      scenes.push(summary);
    }});
  await evaluate('window.trailDone=true');
  return {bundle,tick:journey.tick,status:journey.status,walks:journey.walks,controls:[...controls.values()],motion,contacts,scenes};
}
