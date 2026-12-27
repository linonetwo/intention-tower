#!/usr/bin/env node
// Deterministic derivation of generated artwork. No color keying or painted substitutes.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isolated, resize } from './lib/paper-doll-parts.mjs';
import { applyCrowdIdentities } from './lib/crowd-identities.mjs';
import { applyCampIdentities, applyCourtIdentities } from './lib/camp-identities.mjs';
import { updatePortraits } from './generate-gpt-image-2-portraits.mjs';
import { decodeRgbaPng, encodeRgbaPng, cropRgba, alphaBounds } from './lib/png-rgba.mjs';

const pack = path.resolve(import.meta.dirname, '../public/mods/gpt-image-2-pack');
const directory = path.join(pack, 'paper-doll');
const sourceFile = 'docs/art/source/gpt-image-2-pack/paper-doll/source-v1.png';
const sourceBytes = await fs.readFile(path.resolve(import.meta.dirname, '../..', sourceFile));
const source = decodeRgbaPng(sourceBytes);
const sizes = { head: [56, 56], torso: [60, 72], upperArm: [18, 39], forearm: [18, 39], thigh: [22, 46], shin: [22, 50] };
const pixelRatio = 3;
const cells = [
  ['student-boy', 'head'], ['student-girl', 'head'], ['teacher', 'head'], ['scientist', 'head'],
  ['student-torso', 'torso'], ['student-upperArm', 'upperArm'], ['student-forearm', 'forearm'], ['navy-thigh', 'thigh'],
  ['navy-shin', 'shin'], ['teacher-torso', 'torso'], ['teacher-upperArm', 'upperArm'], ['teacher-forearm', 'forearm'],
  ['brown-thigh', 'thigh'], ['brown-shin', 'shin'], ['scientist-torso', 'torso'], ['scientist-upperArm', 'upperArm'],
  ['scientist-forearm', 'forearm'], ['teal-torso', 'torso'], ['teal-upperArm', 'upperArm'], ['teal-forearm', 'forearm'],
];


const records = [];
for (let i = 0; i < cells.length; i++) {
  const [id, type] = cells[i], col = i % 4, row = Math.floor(i / 4);
  const left = Math.round(col * source.width / 4), top = Math.round(row * source.height / 5);
  const cell = cropRgba(source, left, top, Math.round((col + 1) * source.width / 4) - left, Math.round((row + 1) * source.height / 5) - top);
  const extracted = isolated(cell), size = sizes[type].map(dimension => dimension * pixelRatio);
  const bytes = encodeRgbaPng(resize(extracted.image, ...size, type === 'head'));
  await fs.writeFile(path.join(directory, `${id}.png`), bytes);
  records.push({ id, type, cell: [col, row], sourceBounds: extracted.bounds, componentPixels: extracted.componentPixels, size, sha256: createHash('sha256').update(bytes).digest('hex') });
}
const manifestPath = path.join(pack, 'manifest.json');
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const url = id => `/mods/gpt-image-2-pack/paper-doll/${id}.png`;
const heads = Object.fromEntries(['student-boy', 'student-girl', 'teacher', 'scientist'].map(id => [id, url(id)]));
const outfits = Object.fromEntries(['student', 'teacher', 'scientist', 'teal'].map(id => [id, Object.fromEntries(['torso', 'upperArm', 'forearm', 'thigh', 'shin'].map(part => [part, url(['thigh', 'shin'].includes(part) ? `${['teacher', 'scientist'].includes(id) ? 'brown' : 'navy'}-${part}` : `${id}-${part}`)]))]));
const characters = {};
for (const [id, sprite] of Object.entries(manifest.spritesByCharacter)) {
  if (/\/animals\/|\/sprites\/hive\.png$/.test(sprite.src)) continue;
  const src = sprite.src;
  let headId = 'student-boy', outfitId = 'student';
  if (/researcher/.test(src)) { headId = 'scientist'; outfitId = 'scientist'; }
  else if (/student-female/.test(src) || id === 'outsider') { headId = 'student-girl'; outfitId = 'teal'; }
  else if (/teacher|king/.test(src)) { headId = 'teacher'; outfitId = 'teacher'; }
  else if (/citizen/.test(src)) { headId = 'teacher'; outfitId = 'teal'; }
  else if (/rebel/.test(src)) outfitId = 'teacher';
  else if (/agent|investigator/.test(src)) outfitId = 'teal';
  characters[id] = { headId, outfitId, height: 150 };
}
for (const id of ['it:entity/real-friend', 'real-friend']) characters[id] = { headId: 'student-girl', outfitId: 'teal', height: 150 };
for (const id of ['it:entity/player-agent', 'player-agent']) characters[id] = { headId: 'student-girl', outfitId: 'student', height: 150 };
for (const id of ['it:entity/enemy-target', 'enemy-target']) characters[id] = { headId: 'teacher', outfitId: 'teal', height: 150 };
manifest.paperDoll = { version: 1, heads, outfits, characters };
applyCrowdIdentities(manifest);
applyCampIdentities(manifest);
applyCourtIdentities(manifest);
updatePortraits(manifest);
manifest.backgrounds.pavlov_lab = manifest.backgrounds.pavlov;
manifest.backgroundsMetadata.pavlov_lab = { ...manifest.backgroundsMetadata.pavlov };
if (!manifest.backgrounds.pavlov_pantry) {
  manifest.backgrounds.pavlov_pantry = manifest.backgrounds.pavlov;
  manifest.backgroundsMetadata.pavlov_pantry = { ...manifest.backgroundsMetadata.pavlov, temporaryReuse: true, note: 'Existing research-room art reused until dedicated pantry artwork is generated.' };
}
await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
await fs.writeFile(path.join(directory, 'provenance.json'), `${JSON.stringify({ version: 1, generator: 'proxy-imagegen', model: 'gpt-image-2', generated: '2026-10-23', promptFile: 'docs/art/paper-doll-v1-prompt.md', source: { file: sourceFile, size: [source.width, source.height], sha256: createHash('sha256').update(sourceBytes).digest('hex') }, processing: 'Per-cell largest 8-connected alpha>=16 component; nearby low-alpha edge retained; tight crop; premultiplied-alpha bilinear resize, transparent 3px padding (one canonical unit). Heads retain aspect and bottom-centered neck.', pixelRatio, runtimeSizes: sizes, parts: records, characters }, null, 2)}\n`);
console.log(`Derived ${records.length} authentic paper-doll PNG parts and ${Object.keys(characters).length} human mappings.`);
