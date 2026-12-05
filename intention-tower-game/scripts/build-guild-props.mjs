import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { decodeRgbaPng, encodeRgbaPng, cropRgba, alphaBounds } from './lib/png-rgba.mjs';
import { isolated, resize } from './lib/paper-doll-parts.mjs';
const root=path.resolve(import.meta.dirname,'../..');
const file='docs/art/source/gpt-image-2-pack/guild-props.png';
const sourceBytes=await fs.readFile(path.join(root,file)), source=decodeRgbaPng(sourceBytes);
const hash=b=>createHash('sha256').update(b).digest('hex');
const dir=path.join(root,'intention-tower-game/public/mods/gpt-image-2-pack/sideview/props');
const props={};
for(const [id,col,row,width,height] of [['guild-lamp-worn',0,0,150,360],['guild-lamp-restored',1,0,150,360],['guild-notebook',0,1,270,285],['guild-lectern',1,1,180,285]]) {
  const extracted=isolated(cropRgba(source,col*source.width/2,row*source.height/2,source.width/2,source.height/2));
  const image=resize(extracted.image,width,height,false),bytes=encodeRgbaPng(image);
  await fs.writeFile(path.join(dir,`${id}.png`),bytes);
  props[id]={image:`/mods/gpt-image-2-pack/sideview/props/${id}.png`,width,height,groundY:alphaBounds(image,16).bottom,sha256:hash(bytes)};
}
await fs.writeFile(path.join(dir,'guild-props.json'),JSON.stringify({generator:'proxy-imagegen',model:'gpt-image-2',source:{file,width:source.width,height:source.height,sha256:hash(sourceBytes)},processing:'Four quadrant crops; largest connected alpha silhouette; premultiplied bilinear resize with 3px padding.',props},null,2)+'\n');
console.log('Registered four transparent guild props.');
