import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { decodeRgbaPng, encodeRgbaPng, alphaBounds } from './lib/png-rgba.mjs';
import { isolated, resize } from './lib/paper-doll-parts.mjs';

const root = path.resolve(import.meta.dirname,'../..');
const sourceFile = 'docs/art/source/gpt-image-2-pack/court-rest-bench.png';
const sourceBytes = await fs.readFile(path.join(root,sourceFile));
const source = decodeRgbaPng(sourceBytes);
const extracted = isolated(source);
// Compress the very long authored bench into a single-person rest bench.
const image = resize(extracted.image,288,132,false), bytes=encodeRgbaPng(image);
const bounds = alphaBounds(image,16);
const dir = path.join(root,'intention-tower-game/public/mods/gpt-image-2-pack/sideview/props');
await fs.mkdir(dir,{recursive:true});
await fs.writeFile(path.join(dir,'court-rest-bench.png'),bytes);
const record = {image:'/mods/gpt-image-2-pack/sideview/props/court-rest-bench.png',width:288,height:132,seatY:4,groundY:bounds.bottom,generator:'proxy-imagegen',model:'gpt-image-2',promptFile:'docs/art/court-bench-prompt.md',source:{file:sourceFile,width:source.width,height:source.height,sha256:createHash('sha256').update(sourceBytes).digest('hex')},processing:'Largest connected alpha silhouette; tight crop; premultiplied bilinear fit to compact single-person proportions; 3px transparent padding. No color keying or painted geometry.',sourceBounds:extracted.bounds,sha256:createHash('sha256').update(bytes).digest('hex')};
await fs.writeFile(path.join(dir,'court-rest-bench.json'),JSON.stringify(record,null,2)+'\n');
console.log(JSON.stringify({width:record.width,height:record.height,seatY:record.seatY,groundY:record.groundY,sha256:record.sha256}));
