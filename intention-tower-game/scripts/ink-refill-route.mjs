import assert from 'node:assert/strict';

const seller='magic-merchant', item='magic-product', desk='meme-workbench';
const buyers=['citizen-1','citizen-2','citizen-3'], ids=[seller,...buyers];
const c=name=>`it:concept/${name}`;
const market=w=>w.economy.markets[item];
const held=(w,id)=>w.economy.holdings[id]?.[item]??0;
const acts=(w,id)=>w.characters[id].mind_graph.action_episodes.filter(e=>['PurchaseProduct','UsedProduct'].includes(e.physical_outcome?.type)&&e.physical_outcome.item_id===item);
const stamp=(w,id)=>{
  const g=w.characters[id].mind_graph;
  const brand=Object.values(g.nodes).find(n=>n.schema_id===c('brand-identity'));
  if(!brand)return false;
  return brand.meme?.is_identity===true&&Object.values(g.edges).some(e=>e.polarity==='Excitatory'&&e.source_instance_id===brand.instance_id&&g.nodes[e.target_instance_id]?.schema_id===c('buy-magic-product')&&e.weight>0);
};
const coords=(id,place)=>({item_id:place,x:(place===desk?650:410)+({'citizen-1':-55,'citizen-2':55,'citizen-3':0}[id]),y:300,posture:place===desk?'sitting':'standing'});

// Same game clock and commands in both transports. A neutral opening is not a sale.
export async function inkRefillRoute({snapshot,execute,step,record=async()=>{}}){
  let w=await snapshot();
  const stages=[],arrivals=[],path=[],opens=[],initialCash=[8,28,30,26];
  let previous=w;
  const inspect=()=>{
    const m=market(w),ts=w.economy.transactions,asset=w.economy.assets[item];
    assert.equal(asset.unit_price,12);assert.equal(m.batch_size,2);assert.equal(m.batch_cost,4);
    assert.equal(w.items[item].quantity,asset.supply);assert.equal(held(w,seller),asset.supply);
    assert.equal(asset.supply,m.units_produced-ts.length);
    assert.equal(w.economy.accounts[seller],initialCash[0]-m.costs_incurred+12*ts.length);
    for(const [i,id] of buyers.entries()){
      const episodes=acts(w,id),buys=episodes.filter(e=>e.physical_outcome.type==='PurchaseProduct'),uses=episodes.filter(e=>e.physical_outcome.type==='UsedProduct');
      const rows=ts.filter(t=>t.buyer_id===id);
      assert.equal(buys.length,rows.length);assert.equal(held(w,id),rows.length-uses.length);assert.equal(w.economy.accounts[id],initialCash[i+1]-12*rows.length);
      for(const [j,buy] of buys.entries()){
        const t=rows[j];assert.equal(t.seller_id,seller);assert.equal(t.quantity,1);assert.equal(t.item_id,item);assert.equal(t.total_price,12);
        assert.equal(t.tick,buy.executed_at);assert.equal(buy.autonomous,true);assert.equal(buy.action_schema_id,c('buy-magic-product'));
        assert.deepEqual(buy.choice_arrival,coords(id,item));
        assert.deepEqual(buy.physical_outcome,{type:'PurchaseProduct',item_id:item,seller_id:seller,total_price:12,desire_schema_id:c(j?'brand-identity':'see-magic-ad')});
        assert.equal(buy.stimulus?.observation_schema_id,c(j?'market-opening':'see-magic-ad'));assert.equal(buy.stimulus.emitter_id,seller);
      }
      for(const use of uses){
        assert.equal(use.autonomous,true);assert.equal(use.action_schema_id,c('use-ink'));assert.deepEqual(use.choice_arrival,coords(id,desk));
        assert.deepEqual(use.physical_outcome,{type:'UsedProduct',item_id:item,purchased_at:buys[0].executed_at,quantity_before:1,quantity_after:0});
        assert.ok(buys[0].executed_at<use.executed_at);
      }
      const p=w.characters[id].position,old=previous.characters[id].position;
      assert.equal(p.y,300);assert.ok(Math.abs(p.x-old.x)<=40);
      if(p.x!==old.x)path.push({id,tick:w.tick,x:p.x});
    }
  };
  const mark=async(name)=>{
    stages.push({name,tick:w.tick,stock:held(w,seller),produced:market(w).units_produced,costs:market(w).costs_incurred,units:buyers.map(id=>held(w,id)),
      wallets:ids.map(id=>w.economy.accounts[id]),sales:w.economy.transactions.length,sealed:buyers.filter(id=>stamp(w,id)),status:w.progress.status});
    await record(name,w);
  };
  const tick=async()=>{
    previous=w;await step();w=await snapshot();assert.equal(w.tick,previous.tick+1);inspect();
    for(const id of buyers)for(const e of acts(w,id).filter(e=>e.executed_at===w.tick)){
      arrivals.push({id,tick:w.tick,action:e.action_schema_id,autonomous:e.autonomous,arrival:e.choice_arrival,physicalOutcome:e.physical_outcome,stimulus:e.stimulus});
      await record(e.physical_outcome.type==='UsedProduct'?'use-arrival':'sale-arrival',w,id);
    }
  };
  const command=async(cmd,target)=>{await execute(cmd,target);await tick();};
  const waitFor=async(cond,label)=>{
    for(let i=0;i<40&&!cond();i++)await tick();
    assert.ok(cond(),label);
  };
  const count=()=>w.economy.transactions.length;
  const opening=async()=>{
    await command('open-refill-counter');const observed=market(w).refill.last_opening;
    assert.equal(observed.tick,w.tick);assert.equal(observed.available_units,2);assert.deepEqual([...observed.observer_ids].sort(),buyers);
    for(const id of observed.observer_ids){
      const nodes=Object.values(w.characters[id].mind_graph.nodes);
      assert.ok(nodes.some(n=>n.schema_id===c('market-opening')&&n.created_at===observed.tick&&n.observation?.emitter_id===seller&&n.observation.modality==='Visual'));
      assert.ok(!nodes.some(n=>n.schema_id===c('see-magic-ad')&&n.active));
    }
    opens.push(observed);
  };
  inspect();assert.deepEqual(ids.map(id=>w.economy.accounts[id]),initialCash);assert.equal(count(),0);assert.equal(held(w,seller),0);
  await mark('empty-workshop');
  await command('craft-product');assert.equal(market(w).costs_incurred,4);assert.equal(held(w,seller),2);await mark('first-batch');
  await command('cast-magic-ad',buyers[0]);await command('cast-magic-ad',buyers[1]);
  assert.equal(count(),0);assert.equal(held(w,seller),2);assert.deepEqual(buyers.map(id=>w.economy.accounts[id]),initialCash.slice(1));
  await mark('invited-not-charged');
  await waitFor(()=>count()===2,'Two actual first purchases');assert.equal(held(w,seller),0);await mark('sold-out');
  await waitFor(()=>buyers.slice(0,2).every(id=>acts(w,id).some(e=>e.physical_outcome.type==='UsedProduct')),'Each first bottle consumed at the desk');
  assert.equal(count(),2);assert.equal(stamp(w,buyers[0]),false);assert.equal(stamp(w,buyers[1]),false);await mark('first-bottles-used');
  await command('shutter-ad');const shutter=market(w).refill.shuttered_at;assert.equal(shutter,w.tick);
  await command('craft-product');assert.equal(held(w,seller),2);assert.equal(market(w).costs_incurred,8);await mark('restocked-no-ad');
  await opening();const plain=w.tick;
  for(let i=0;i<10;i++){await tick();assert.equal(count(),2);assert.equal(held(w,seller),2);
    for(const id of buyers.slice(0,2))assert.equal(w.characters[id].position.x,coords(id,desk).x);}
  await mark('unsealed-opening-no-sales');
  await command('enhance-brand',buyers[0]);assert.equal(stamp(w,buyers[0]),true);assert.equal(stamp(w,buyers[1]),false);
  for(let i=0;i<3;i++){await tick();assert.equal(count(),2);assert.equal(w.characters[buyers[0]].position.x,coords(buyers[0],desk).x);}
  await mark('sealed-without-fresh-opening');
  await opening();const fresh=w.tick;
  assert.ok(shutter<plain&&plain<fresh);assert.equal(count(),2);await mark('new-opening');
  let walking=false;
  for(let i=0;i<40&&count()===2;i++){
    await tick();
    assert.equal(w.characters[buyers[1]].position.x,coords(buyers[1],desk).x);
    assert.equal(w.economy.accounts[buyers[1]],18);assert.equal(held(w,buyers[1]),0);assert.ok(held(w,seller)>=1);
    if(!walking&&count()===2&&w.characters[buyers[0]].position.x!==previous.characters[buyers[0]].position.x
      && Math.abs(w.characters[buyers[0]].position.x-coords(buyers[0],item).x)<=80){
      walking=true;await mark('returning-to-shelf');
    }
  }
  assert.ok(walking);assert.equal(count(),3);assert.equal(w.progress.status,'Won');
  const repeat=acts(w,buyers[0]).at(-1);assert.equal(repeat.executed_at,w.tick);assert.equal(repeat.stimulus.presented_at,fresh);
  assert.deepEqual(ids.map(id=>w.economy.accounts[id]),[36,4,18,26]);assert.deepEqual(buyers.map(id=>held(w,id)),[1,0,0]);
  assert.equal(held(w,seller),1);assert.equal(w.characters[buyers[1]].position.x,coords(buyers[1],desk).x);assert.equal(acts(w,buyers[2]).length,0);
  assert.deepEqual(w.progress.objectives.filter(o=>o.completed).map(o=>o.objective_id),['ink-first-sales','ink-first-use','ink-return']);
  await mark('refilled');return {tick:w.tick,status:w.progress.status,stages,openings:opens,transactions:w.economy.transactions,arrivals,path};
}
