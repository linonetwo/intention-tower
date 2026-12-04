// Derive one reviewed GPT Image 2 atlas; no image generation, color keying or drawing.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { decodeRgbaPng, encodeRgbaPng, cropRgba } from './lib/png-rgba.mjs';
import { isolated, resize } from './lib/paper-doll-parts.mjs';
import { campIdentities, applyCampIdentities, courtIdentities, applyCourtIdentities } from './lib/camp-identities.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const pack = path.join(root, 'intention-tower-game/public/mods/gpt-image-2-pack');
const family = process.argv.includes('--court') ? 'court' : 'camp';
const identities = family === 'court' ? courtIdentities : campIdentities;
const columns = Object.keys(identities).length;
const sourceFile = `docs/art/source/gpt-image-2-pack/paper-doll/${family}-v1.png`;
const bytes = await fs.readFile(path.join(root, sourceFile)), source = decodeRgbaPng(bytes);
const sizes = { head: [56,56], torso: [60,72], upperArm: [18,39], forearm: [18,39], thigh: [22,46], shin: [22,50] };
// Visually reviewed row boundaries, normalized from the 1280px inspection view.
const rows = (family === 'court' ? [0,240,515,706,912,1085,1280] : [0,242,500,692,890,1065,1280]).map(y=>Math.round(y*1254/1280));
if (source.width !== 1254 || source.height !== 1254) throw new Error('Camp source differs from reviewed 1254-square atlas');
const records = [];
for (const [col,id] of Object.values(identities).entries()) {
  for (const [row,type] of Object.keys(sizes).entries()) {
    const left = Math.round(col*source.width/columns), right = Math.round((col+1)*source.width/columns);
    const bounds = [left,rows[row],right-left,rows[row+1]-rows[row]];
    const extracted = isolated(cropRgba(source,...bounds));
    const size = sizes[type].map(n=>n*3);
    const png = encodeRgbaPng(resize(extracted.image,...size,type==='head'));
    const name = `${id}-${type}`;
    await fs.writeFile(path.join(pack,'paper-doll',`${name}.png`),png);
    records.push({id:name,type,size,sourceCell:bounds,alphaBounds:extracted.bounds,sha256:createHash('sha256').update(png).digest('hex')});
  }
}
const manifestPath = path.join(pack,'manifest.json');
const manifest = JSON.parse(await fs.readFile(manifestPath,'utf8'));
(family === 'court' ? applyCourtIdentities : applyCampIdentities)(manifest);
await fs.writeFile(manifestPath,`${JSON.stringify(manifest,null,2)}\n`);
const provenance = {version:1,generator:'proxy-imagegen',model:'gpt-image-2',promptFile:`docs/art/${family}-paper-doll-prompt.md`,source:{file:sourceFile,size:[source.width,source.height],sha256:createHash('sha256').update(bytes).digest('hex')},pixelRatio:3,runtimeSizes:sizes,processing:'Reviewed configured six-row cells; largest alpha component; antialiased premultiplied resize with 3px padding; heads retain aspect. Existing humanoid-v1 joints unchanged.',characters:identities,parts:records};
await fs.writeFile(path.join(pack,`paper-doll/${family}-provenance.json`),`${JSON.stringify(provenance,null,2)}\n`);
console.log(`Registered ${records.length} authentic ${family} parts and ${columns} historical identities.`);
