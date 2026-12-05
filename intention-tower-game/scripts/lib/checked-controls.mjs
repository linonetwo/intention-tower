import assert from 'node:assert/strict';

// A real player's pointer must hit the enabled control; don't force clicks past a HUD or modal.
export function checkedControls(call,evaluate){
  const controls=new Map();
  const click=id=>call('click',{selector:`[data-testid="${id}"]`});
  async function reach(id){
    const d=await evaluate(`(async()=>{const start=performance.now(),find=()=>document.querySelector('[data-testid="${id}"]');
      while(!find()){if(performance.now()-start>5000)throw Error('Missing player control ${id}');await new Promise(requestAnimationFrame)}
      const e=find();e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();
      return {id:e.dataset.testid,viewport:innerWidth,width:r.width,height:r.height,hit:!e.disabled&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
        inside:r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}})()`);
    assert.ok(d.hit&&d.inside,`${id}: unobstructed real button`);
    if(d.viewport===390)assert.ok(d.width>=44&&d.height>=44,`${id}: minimum 44px touch area`);
    controls.set(`${d.viewport}:${id}`,d);
  }
  return {reach,click,controls};
}
