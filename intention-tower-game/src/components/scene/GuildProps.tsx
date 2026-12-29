import art from '../../../public/mods/gpt-image-2-pack/sideview/props/guild-props.json';
import { presentationId } from '../../data/levels/allLevels';
import type { WorldState } from '../../types/backend';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

/** A transient instrument reading; the authoritative notebook remains persistent. */
export function GuildProps({world,visible,worldScale,artScale,cameraX,projectY}: {
  world:WorldState; visible:(id:string)=>boolean; worldScale:number; artScale:number; cameraX:number; projectY:(y:number)=>number;
}) {
  const {t}=useTranslation();
  if(presentationId(world.level_id)!=='ideology'||!world.lamp_lab||!world.scene) return null;
  const platforms=world.scene.platforms;
  const plate=world.lamp_lab.plate;
  const trial=world.lamp_lab.trials[world.lamp_lab.trials.length-1];
  const reading=trial && trial.id===world.lamp_lab.reading_id && trial.plate===plate && world.tick>=trial.tick && world.tick-trial.tick<=2 ? trial : undefined;
  return <>{(['guild-lectern','lamp-bench','raw-notebook'] as const).map(id=>{
    const item=world.items[id];
    if(!item||!visible(id)) return null;
    const floor=platforms.filter(p=>item.position.x>=p.x_min&&item.position.x<=p.x_max&&p.y>=item.position.y).sort((a,b)=>a.y-b.y)[0];
    if(!floor) return null;
    const key: keyof typeof art.props=id==='lamp-bench'?`guild-lamp-${plate}`:id==='raw-notebook'?'guild-notebook':'guild-lectern';
    const sprite=art.props[key];
    const scale=artScale/3;
    return <Fragment key={id}><img data-testid={`scene-guild-${id}`} data-plate={id==='lamp-bench'?plate:undefined}
      data-world-x={item.position.x} data-world-y={floor.y} src={sprite.image} alt="" draggable={false}
      style={{position:'absolute',left:item.position.x*worldScale+cameraX-sprite.width*scale/2,top:projectY(floor.y)-sprite.groundY*scale,width:sprite.width*scale,height:sprite.height*scale,pointerEvents:'none'}}/>
      {id==='lamp-bench' && reading && <span role="status" aria-label={t('guild.sceneReading',{marks:reading.marks})} data-testid="scene-guild-reading" data-trial-id={reading.id}
        style={{position:'absolute',left:item.position.x*worldScale+cameraX,top:projectY(floor.y)-sprite.groundY*scale-12,transform:'translateX(-50%)',display:'flex',gap:3,padding:'3px 4px',borderRadius:8,background:'#4b321dd9',pointerEvents:'none'}}>
        {Array.from({length:reading.marks},(_,i)=><span key={i} aria-hidden="true" style={{width:5,height:5,borderRadius:'50%',background:'#ffe492',boxShadow:'0 0 4px #ffc849'}}/>)}
      </span>}</Fragment>;
  })}</>;
}
