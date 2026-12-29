import type { CSSProperties } from 'react';
import { presentationId } from '../../data/levels/allLevels';
import type { WorldState } from '../../types/backend';
import art from '../../../public/mods/gpt-image-2-pack/sideview/props/ink-shop-props.json';
import bench from '../../../public/mods/gpt-image-2-pack/sideview/props/court-rest-bench.json';
import { evaluateCharacterPose, HUMANOID_RIG } from './characterRig';

export function writingSeats(world: WorldState) {
  const desk = world.items['meme-workbench'];
  if (!desk || presentationId(world.level_id) !== 'consumerism-magic') return [];
  return Object.values(world.characters).flatMap(c => Object.values(c.mind_graph.nodes)
    .filter(n => n.action?.at_item?.item_id === 'meme-workbench' && n.action.at_item.posture === 'sitting')
    .map(n => ({ id: c.id, x: desk.position.x + (n.action!.at_item!.offset_x ?? 0) })));
}

/** Physical stock and a live advertisement, never painted inventory or inferred purchases. */
export function InkShopProps({world,visible,worldScale,artScale,cameraX,projectY}:{world:WorldState;visible:(id:string)=>boolean;worldScale:number;artScale:number;cameraX:number;projectY:(y:number)=>number}) {
  if(presentationId(world.level_id)!=='consumerism-magic'||!world.scene) return null;
  const market=world.economy.markets?.['magic-product'],asset=world.economy.assets['magic-product'];
  if(!market?.refill||!asset) return null;
  const refill=market.refill;
  const lit=world.tick<(refill.ad_lit_until??0);
  const anchor=(id:string)=>{
    const item=world.items[id];if(!item||!visible(id))return;
    const floor=world.scene!.platforms.filter(p=>item.position.x>=p.x_min&&item.position.x<=p.x_max&&p.y>=item.position.y).sort((a,b)=>a.y-b.y)[0];
    if(floor)return {x:item.position.x,y:floor.y};
  };
  const stock=anchor('magic-product'),workshop=anchor('magic-workshop'),desk=anchor('meme-workbench'),sign=anchor(refill.sign_id);
  const image=(key:keyof typeof art.props,testId:string,x:number,y:number,width?:number,height?:number,zIndex?:number,clipPath?:string)=>{
    const p=art.props[key],w=width??p.width/3*artScale,h=height??p.height/3*artScale;
    return <img key={testId} data-testid={testId} src={p.image} alt="" draggable={false} style={{position:'absolute',left:x-w/2,top:y-p.groundY/p.height*h,width:w,height:h,pointerEvents:'none',zIndex,clipPath} as CSSProperties}/>;
  };
  const px=(x:number)=>x*worldScale+cameraX;
  const seats=writingSeats(world);
  const benchScale=(HUMANOID_RIG.foot.y-evaluateCharacterPose('sitting',0,true).hip.y-8)*150/HUMANOID_RIG.standingHeight*artScale/(bench.groundY-bench.seatY);
  return <>
    {workshop&&<span data-testid="scene-ink-workshop">{image('ink-desk','scene-ink-mixing-table',px(workshop.x),projectY(workshop.y),88*artScale,58*artScale)}{image('ink-mixing','scene-ink-mixing-bowl',px(workshop.x),projectY(workshop.y)-51*artScale,30*artScale,45*artScale)}</span>}
    {sign&&<span data-testid="scene-ink-billboard" data-lit={lit}>{image(lit?'ink-sign-on':'ink-sign-off','scene-ink-sign-image',px(sign.x),projectY(sign.y)-55*artScale)}</span>}
    {stock&&<span data-testid="scene-ink-stock" data-stock={asset.supply} data-world-x={stock.x}>
      {image('ink-shelf','scene-ink-empty-shelf',px(stock.x),projectY(stock.y))}
      {Array.from({length:asset.supply},(_,i)=>image('ink-bottle',`scene-ink-bottle-${i}`,px(stock.x)+(i-(asset.supply-1)/2)*25*artScale,projectY(stock.y)-52*artScale))}
    </span>}
    {desk&&<>
      {seats.map(s=><img key={s.id} data-testid={`scene-ink-seat-${s.id}`} data-world-x={s.x} data-seat-y={projectY(desk.y)-(bench.groundY-bench.seatY)*benchScale} src={bench.image} alt="" draggable={false} style={{position:'absolute',left:px(s.x)-22*artScale,top:projectY(desk.y)-bench.groundY*benchScale,width:44*artScale,height:bench.height*benchScale,pointerEvents:'none'}}/>)}
      {/* Pages behind wrists; the same image's apron/legs stay in front of seated knees. */}
      {image('ink-desk','scene-ink-writing-desk',px(desk.x),projectY(desk.y),110*worldScale+70*artScale,65*artScale,299,'inset(0 0 76% 0)')}
      {image('ink-desk','scene-ink-desk-apron',px(desk.x),projectY(desk.y),110*worldScale+70*artScale,65*artScale,302,'inset(24% 0 0 0)')}
    </>}
  </>;
}
