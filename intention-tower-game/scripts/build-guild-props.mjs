import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { decodeRgbaPng, encodeRgbaPng, cropRgba, alphaBounds } from './lib/png-rgba.mjs';
import { isolated, resize } from './lib/paper-doll-parts.mjs';
const root=path.resolve(import.meta.dirname,'../..');
const ink=process.argv.includes('--ink');
const wayside=process.argv.includes('--wayside');
const family=wayside?'wayside':ink?'ink-shop':'guild';
const file=`docs/art/source/gpt-image-2-pack/${family}-props.png`;
const sourceBytes=await fs.readFile(path.join(root,file)), source=decodeRgbaPng(sourceBytes);
const hash=b=>createHash('sha256').update(b).digest('hex');
const dir=path.join(root,'intention-tower-game/public/mods/gpt-image-2-pack/sideview/props');
const props={};
const cells=wayside ? [['wayside-shelter-torn',0,0,780,630],['wayside-shelter-repaired',1,0,780,630],['wayside-stew-full',0,1,126,180],['wayside-stew-empty',1,1,126,180]] : ink ? [['ink-mixing',0,0,120,180],['ink-shelf',1,0,210,360],['ink-bottle',2,0,72,102],['ink-desk',0,1,540,210],['ink-sign-on',1,1,180,252],['ink-sign-off',2,1,180,252]] : [['guild-lamp-worn',0,0,150,360],['guild-lamp-restored',1,0,150,360],['guild-notebook',0,1,270,285],['guild-lectern',1,1,180,285]];
for(const [id,col,row,width,height] of cells) {
  const columns=ink?3:2;
  const extracted=isolated(cropRgba(source,col*source.width/columns,row*source.height/2,source.width/columns,source.height/2));
  const image=resize(extracted.image,width,height,false),bytes=encodeRgbaPng(image);
  await fs.writeFile(path.join(dir,`${id}.png`),bytes);
  props[id]={image:`/mods/gpt-image-2-pack/sideview/props/${id}.png`,width,height,groundY:alphaBounds(image,16).bottom,sha256:hash(bytes)};
}
await fs.writeFile(path.join(dir,`${family}-props.json`),JSON.stringify({generator:'proxy-imagegen',model:'gpt-image-2',source:{file,width:source.width,height:source.height,sha256:hash(sourceBytes)},processing:'Grid crops; largest connected alpha silhouette; premultiplied bilinear resize with 3px padding.',props},null,2)+'\n');
if(ink){
  const pack=path.resolve(dir,'../..'),roomSource='docs/art/source/gpt-image-2-pack/ink-shop-room.png';
  const bytes=await fs.readFile(path.join(root,roomSource));
  const room={file:'rooms/consumerism-magic.png',size:[bytes.readUInt32BE(16),bytes.readUInt32BE(20)],groundY:718,levels:['consumerism-magic'],camera:'orthographic-side-elevation',source:roomSource,sha256:hash(bytes)};
  await fs.writeFile(path.join(pack,'sideview',room.file),bytes);
  const sideFile=path.join(pack,'sideview/manifest.json'),side=JSON.parse(await fs.readFile(sideFile));side.backgrounds[room.file]=room;
  await fs.writeFile(sideFile,JSON.stringify(side,null,2)+'\n');
  const manifestFile=path.join(pack,'manifest.json'),manifest=JSON.parse(await fs.readFile(manifestFile));
  manifest.backgroundsMetadata['consumerism-magic']={width:room.size[0],height:room.size[1],floorY:room.groundY};
  await fs.writeFile(manifestFile,JSON.stringify(manifest,null,2)+'\n');
}
console.log(`Registered ${cells.length} transparent ${family} props.`);
if(wayside){
  const pack=path.resolve(dir,'../..'),mf=path.join(pack,'manifest.json'),sf=path.join(pack,'sideview/manifest.json');
  const manifest=JSON.parse(await fs.readFile(mf)),side=JSON.parse(await fs.readFile(sf));
  for(const [id,groundY] of [['city',793],['wilderness',830],['camp',805]]){
    const source=`docs/art/source/gpt-image-2-pack/wayside-${id}.png`,bytes=await fs.readFile(path.join(root,source));
    const key=`postmodern-${id}`,file=`rooms/${key}.png`,width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
    await fs.writeFile(path.join(pack,'sideview',file),bytes);
    side.backgrounds[file]={file,size:[width,height],groundY,levels:[key],camera:'orthographic-side-elevation',source,sha256:hash(bytes)};
    manifest.backgrounds[key]=`/mods/gpt-image-2-pack/sideview/${file}`;
    manifest.backgroundsMetadata[key]={width,height,floorY:groundY};
  }
  await fs.writeFile(mf,JSON.stringify(manifest,null,2)+'\n');await fs.writeFile(sf,JSON.stringify(side,null,2)+'\n');
}
