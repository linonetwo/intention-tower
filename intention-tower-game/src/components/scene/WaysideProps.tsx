import type { WorldState } from '../../types/backend';
import art from '../../../public/mods/gpt-image-2-pack/sideview/props/wayside-props.json';
import bench from '../../../public/mods/gpt-image-2-pack/sideview/props/court-rest-bench.json';
import guild from '../../../public/mods/gpt-image-2-pack/sideview/props/guild-props.json';
import { seatedSupportScale } from './characterRig';
import { groundedItem } from './sceneGeometry';

export function WaysideProps({world,visible,worldScale,artScale,cameraX,projectY}:{world:WorldState;visible:(id:string)=>boolean;worldScale:number;artScale:number;cameraX:number;projectY:(y:number)=>number}){
  if(world.level_id!=='postmodern-vagrant'||!world.scene)return null;
  const anchor=(id:string)=>{
    const grounded=groundedItem(world,id,visible);
    if(!grounded)return;
    const {item,floor}=grounded;
    return {item,x:item.position.x*worldScale+cameraX,y:projectY(floor.y),floor:floor.y};
  };
  const shelter=anchor('rain-shelter'),meal=anchor('camp-stew'),seat=anchor('camp-seat'),paper=anchor('automated-city');
  const repaired=shelter?.item.abstract_type==='it:concept/repaired-shelter';
  const roof=art.props[repaired?'wayside-shelter-repaired':'wayside-shelter-torn'];
  const bowl=art.props[meal&&meal.item.quantity>0?'wayside-stew-full':'wayside-stew-empty'];
  const book=guild.props['guild-lectern'];
  const seatScale=seatedSupportScale(artScale,bench.groundY-bench.seatY);
  return <>
    {shelter&&<img data-testid="scene-wayside-shelter" data-state={repaired?'repaired':'torn'} data-world-x={shelter.item.position.x} data-ground-y={shelter.y} data-hem-y={shelter.y-90*artScale} src={roof.image} alt="" draggable={false} style={{position:'absolute',left:shelter.x-130*worldScale,top:shelter.y-roof.groundY/3*artScale,width:260*worldScale,height:210*artScale,pointerEvents:'none'}}/>}
    {meal&&<img data-testid="scene-wayside-stew" data-quantity={meal.item.quantity} data-world-x={meal.item.position.x} src={bowl.image} alt="" draggable={false} style={{position:'absolute',left:meal.x-21*artScale,top:meal.y-bowl.groundY/3*artScale,width:42*artScale,height:60*artScale,pointerEvents:'none'}}/>}
    {seat&&<img data-testid="scene-wayside-seat" data-world-x={seat.item.position.x} data-seat-y={seat.y-(bench.groundY-bench.seatY)*seatScale} src={bench.image} alt="" draggable={false} style={{position:'absolute',left:seat.x-bench.width*seatScale/2,top:seat.y-bench.groundY*seatScale,width:bench.width*seatScale,height:bench.height*seatScale,pointerEvents:'none'}}/>}
    {paper&&<img data-testid="scene-wayside-source" data-world-x={paper.item.position.x} src={book.image} alt="" draggable={false} style={{position:'absolute',left:paper.x-30*artScale,top:paper.y-book.groundY/3*artScale,width:60*artScale,height:95*artScale,pointerEvents:'none'}}/>}
  </>;
}
