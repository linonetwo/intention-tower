#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { crowdIdentities, guildIdentities } from './lib/crowd-identities.mjs';
import { campIdentities, courtIdentities } from './lib/camp-identities.mjs';
import { decodeRgbaPng, alphaBounds } from './lib/png-rgba.mjs';

const projectRoot = path.resolve(import.meta.dirname, '..');
const packRoot = path.join(projectRoot, 'public/mods/gpt-image-2-pack');
const manifestPath = path.join(packRoot, 'manifest.json');
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const errors = [];

const assert = (condition, message) => {
  if (!condition) errors.push(message);
};

// Production only needs the derived files. Check archived inputs when present
// in a source checkout, without making docs/art part of the runtime pack.
async function verifyArchive(file, hash) {
  assert(file && /^[a-f0-9]{64}$/.test(hash), `missing source provenance: ${file}`);
  try {
    const bytes = await fs.readFile(path.resolve(projectRoot, '..', file));
    assert(createHash('sha256').update(bytes).digest('hex') === hash, `source hash differs: ${file}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    process.stderr.write(`Optional source archive not present: ${file}\n`);
  }
}

// These scene props are selected directly by the UI, outside the JSON catalogs.
for (const name of ['lab-table', 'lab-cage', 'lab-meat', 'lab-fast-metronome', 'lab-slow-metronome', 'honey-bun', 'illusion-alarm']) {
  const bytes = await fs.readFile(path.join(packRoot, 'sideview/props', `${name}.png`));
  assert(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0, `invalid scene prop: ${name}`);
}

for(const family of ['guild','ink-shop']){
const guild = JSON.parse(await fs.readFile(path.join(packRoot,`sideview/props/${family}-props.json`),'utf8'));
assert(guild.model==='gpt-image-2' && guild.generator==='proxy-imagegen','guild props must retain generation provenance');
await verifyArchive(guild.source.file, guild.source.sha256);
for(const [id,prop] of Object.entries(guild.props)) {
  const bytes=await fs.readFile(path.join(projectRoot,'public',prop.image)),image=decodeRgbaPng(bytes);
  assert(createHash('sha256').update(bytes).digest('hex')===prop.sha256 && image.width===prop.width && image.height===prop.height && alphaBounds(image,16).bottom===prop.groundY,`${id} decoded geometry/hash differs`);
}
}

const bench = JSON.parse(await fs.readFile(path.join(packRoot,'sideview/props/court-rest-bench.json'),'utf8'));
const benchBytes = await fs.readFile(path.join(projectRoot,'public',bench.image));
await verifyArchive(bench.source.file, bench.source.sha256);
assert(bench.model === 'gpt-image-2' && bench.generator === 'proxy-imagegen', 'court bench must retain authentic generation provenance');
assert(createHash('sha256').update(benchBytes).digest('hex') === bench.sha256, 'court bench derived hash differs');
const benchImage=decodeRgbaPng(benchBytes), benchBounds=alphaBounds(benchImage,16);
assert(benchImage.width === bench.width && benchImage.height === bench.height && benchBounds.bottom === bench.groundY && bench.seatY < bench.groundY, 'court bench decoded geometry differs from reviewed seat and feet');

// Chinese UI must render without fonts installed on the host OS or a network CDN.
try {
  const font = await fs.readFile(path.join(projectRoot, 'public/fonts/NotoSansSC-VF.ttf'));
  assert(font.length > 1_000_000, `bundled CJK font is suspiciously small (${font.length} bytes)`);
  assert(font.subarray(0, 4).toString('hex') === '00010000', 'bundled Noto Sans SC is not a TrueType font');
  const tables = new Set();
  const tableCount = font.readUInt16BE(4);
  assert(12 + tableCount * 16 <= font.length, 'bundled font has an invalid SFNT directory');
  for (let index = 0; index < tableCount && 12 + (index + 1) * 16 <= font.length; index++) {
    const offset = 12 + index * 16;
    tables.add(font.subarray(offset, offset + 4).toString('ascii'));
    const tableOffset = font.readUInt32BE(offset + 8);
    const tableLength = font.readUInt32BE(offset + 12);
    assert(tableOffset + tableLength <= font.length, `bundled font table is truncated: ${font.subarray(offset, offset + 4).toString('ascii')}`);
  }
  for (const table of ['cmap', 'name', 'fvar', 'glyf']) assert(tables.has(table), `bundled variable CJK font lacks ${table}`);
  const license = await fs.readFile(path.join(projectRoot, 'public/fonts/OFL.txt'), 'utf8');
  assert(/SIL OPEN FONT LICENSE/i.test(license) && /Version 1\.1/i.test(license), 'bundled font lacks the SIL Open Font License 1.1');
  const css = await fs.readFile(path.join(projectRoot, 'src/fonts.css'), 'utf8');
  assert(css.includes('@font-face') && css.includes("font-family: 'Intention CJK'") && css.includes('/fonts/NotoSansSC-VF.ttf') && /font-weight:\s*100 900/.test(css), 'bundled CJK font is not registered as the Intention CJK variable UI face');
  const app = await fs.readFile(path.join(projectRoot, 'src/App.tsx'), 'utf8');
  assert(app.includes('Intention CJK'), 'MUI theme does not use the bundled CJK font alias');
  const entry = await fs.readFile(path.join(projectRoot, 'src/main.tsx'), 'utf8');
  assert(entry.includes("import './fonts.css'"), 'bundled CJK stylesheet is not loaded by the application entry');
  const config = JSON.parse(await fs.readFile(path.join(projectRoot, 'src-tauri/tauri.conf.json'), 'utf8'));
  assert(/font-src\s+[^;]*'self'/.test(config.app?.security?.csp ?? ''), 'desktop CSP does not allow self-hosted fonts');
} catch (error) {
  errors.push(`bundled CJK font cannot be verified: ${error.message}`);
}

assert(manifest.id === 'gpt-image-2-pack', `unexpected manifest id: ${manifest.id}`);
assert(manifest.model === 'gpt-image-2', `unexpected image model: ${manifest.model}`);
assert(String(manifest.provider).includes('GPT Image 2'), `unexpected provider: ${manifest.provider}`);

const levelEntries = await fs.readdir(path.join(projectRoot, 'assets/levels'), { withFileTypes: true });
const levelIds = [];
for (const entry of levelEntries) {
  if (!entry.isDirectory()) continue;
  try {
    await fs.access(path.join(projectRoot, 'assets/levels', entry.name, 'level.jsonld'));
    levelIds.push(entry.name);
  } catch {
    // Ignore helper directories that are not playable levels.
  }
}
levelIds.sort();

const packUrl = `/mods/${manifest.id}/`;
const backgroundItems = new Map(manifest.items.map(item => [item.levelId, item]));
assert(levelIds.length === 21, `expected 21 playable levels, found ${levelIds.length}`);
assert(manifest.items.length === levelIds.length, 'expected one background record per level');

const hashes = new Map();
for (const [key, url] of Object.entries(manifest.backgrounds)) {
  const geometry = manifest.backgroundsMetadata[key];
  assert(Number.isFinite(geometry?.floorY) && geometry.floorY > 0 && geometry.floorY < geometry.height, `invalid room floor anchor: ${key}`);
  assert(/^\/mods\/gpt-image-2-pack\/sideview\/(?:[\w-]+\/)*[\w-]+\.(png|webp)$/.test(url), `invalid room URL: ${url}`);
  try {
    const bytes = await fs.readFile(path.join(projectRoot, 'public', url));
    assert(bytes.length > 100_000, `background is suspiciously small: ${url}`);
    const webp = url.endsWith('.webp');
    if (webp) {
      assert(bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 16) === 'WEBPVP8X'
        && bytes.readUInt32LE(4) + 8 === bytes.length, `invalid extended WebP: ${url}`);
    } else {
      assert(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', `invalid PNG: ${url}`);
    }
    const width = webp ? bytes.readUIntLE(24, 3) + 1 : bytes.readUInt32BE(16);
    const height = webp ? bytes.readUIntLE(27, 3) + 1 : bytes.readUInt32BE(20);
    assert(width === geometry?.width && height === geometry?.height, `background dimensions differ for ${key}: ${url}`);
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert(!hashes.has(hash) || hashes.get(hash) === url, `duplicate backgrounds: ${hashes.get(hash)} and ${url}`);
    hashes.set(hash, url);
  } catch (error) {
    errors.push(`background ${key} cannot be read: ${url} (${error.message})`);
  }
}

for (const levelId of levelIds) {
  const item = backgroundItems.get(levelId);
  assert(item?.type === 'background' && item.prompt && item.sourcePrompt, `missing background prompts for ${levelId}`);
  assert(item && packUrl + item.output === manifest.backgrounds[levelId], `background output differs from runtime URL: ${levelId}`);
  const levelDir = path.join(projectRoot, 'assets/levels', levelId);
  if (!(await fs.readdir(levelDir)).includes('scene.json')) continue;
  const scene = JSON.parse(await fs.readFile(path.join(levelDir, 'scene.json'), 'utf8'));
  for (const room of scene.rooms ?? []) {
    if (!room.background_key) continue;
    assert(manifest.backgrounds[room.background_key], `unmapped room: ${levelId}/${room.id}`);
  }
}

const canonicalSpriteIds = new Set(Object.keys(manifest.spritesByCharacter).filter(id => id.startsWith('it:entity/')));
assert(canonicalSpriteIds.size === 60, 'expected 60 canonical full-body sprite mappings');
assert(Object.keys(manifest.spritesByCharacter).length === canonicalSpriteIds.size * 2 + Object.keys(manifest.spriteAliases).length, 'unexpected sprite alias');
const portraits = manifest.portraitsByCharacter;
assert(Object.keys(portraits).length === canonicalSpriteIds.size * 2, 'expected canonical and short portrait keys only');
assert(manifest.portraits.left === portraits['antimeme-agent'] && manifest.portraits.right === portraits.bystander, 'default portraits differ from their actors');
const nonhumanSprites = {
  dog: 'sideview/animals/dog-idle.png',
  'cat-billi': 'sideview/animals/cat-idle.png',
  gosling: 'sideview/animals/gosling-idle.png',
  'hive-mind': 'sprites/hive.png',
};
for (const [id, file] of Object.entries(nonhumanSprites)) {
  assert(manifest.spritesByCharacter[`it:entity/${id}`]?.src === packUrl + file, `incorrect nonhuman sprite: ${id}`);
}
const spriteUrls = new Set();
for (const id of canonicalSpriteIds) {
  const sprite = manifest.spritesByCharacter[id];
  const shortId = id.slice('it:entity/'.length);
  assert(sprite && typeof sprite.src === 'string', `missing full-body sprite mapping for ${id}`);
  assert(JSON.stringify(manifest.spritesByCharacter[shortId]) === JSON.stringify(sprite), `short sprite alias does not match for ${id}`);
  if (!sprite || typeof sprite.src !== 'string') continue;
  for (const key of [id, shortId]) {
    const doll = manifest.paperDoll;
    const expected = nonhumanSprites[shortId] ? sprite.src : doll.heads[doll.characters[key]?.headId];
    assert(expected && portraits[key] === expected && portraits[key] === portraits[id], `portrait differs from runtime art: ${key}`);
  }
  assert(/^\/mods\/gpt-image-2-pack\/(sprites\/[\w-]+|sideview\/(animals\/)?[\w-]+-idle)\.png$/.test(sprite.src), `invalid full-body sprite: ${id}`);
  assert(!/\/sprites\/(ensemble-source|cat|dog|gosling)\.png$/.test(sprite.src), `non-runtime sprite: ${id}`);
  assert(Number.isFinite(sprite.height) && sprite.height >= (shortId === 'gosling' ? 32 : 40) && sprite.height <= 240, `invalid sprite display height: ${id}`);
  assert(sprite.groundAnchor >= .9 && sprite.groundAnchor <= 1, `invalid sprite foot anchor: ${id}`);
  assert(['left', 'right'].includes(sprite.facing), `invalid sprite facing: ${id}`);
  spriteUrls.add(sprite.src);
  if (sprite.src.endsWith('-idle.png')) {
    const prefix = sprite.src.slice(0, -'idle.png'.length);
    assert(sprite.walkFrames?.length === 4 && [1, 2, 3, 4].every(i => sprite.walkFrames[i - 1] === `${prefix}walk-${i}.png`), `invalid walk frames: ${id}`);
    assert(sprite.sittingSrc === `${prefix}sit.png`, `invalid sitting frame: ${id}`);
    for (const frame of [...(sprite.walkFrames ?? []), sprite.sittingSrc]) spriteUrls.add(frame);
  } else {
    assert(!sprite.walkFrames && !sprite.sittingSrc, `unexpected animation on static sprite: ${id}`);
  }
}
// Additional level actors reuse an explicit existing formal sprite, never
// inflate the canonical asset count or bypass the full-body contract.
for (const [alias, source] of Object.entries(manifest.spriteAliases ?? {})) {
  const canonicalSource = source.startsWith('it:entity/') ? source : `it:entity/${source}`;
  assert(canonicalSpriteIds.has(canonicalSource), `sprite alias references an unknown canonical character: ${alias} -> ${source}`);
  assert(!alias.startsWith('it:entity/'), `sprite reuse alias must not inflate canonical mappings: ${alias}`);
  const sourceSprite = manifest.spritesByCharacter?.[canonicalSource];
  const aliasSprite = manifest.spritesByCharacter?.[alias];
  assert(sourceSprite && JSON.stringify(aliasSprite) === JSON.stringify(sourceSprite), `sprite alias does not match its known full-body source: ${alias}`);
  assert(sourceSprite?.src && spriteUrls.has(sourceSprite.src), `sprite alias source is not a validated production sprite: ${alias}`);
}
for (const url of spriteUrls) {
  try {
    const image = decodeRgbaPng(await fs.readFile(path.join(packRoot, url.replace(/^\/mods\/gpt-image-2-pack\//, ''))));
    assert(image.width >= 80 && image.height >= 80 && image.width <= 1600 && image.height <= 1600, `invalid sprite PNG dimensions ${image.width}×${image.height}: ${url}`);
    let transparent = 0, visible = 0;
    for (let offset = 3; offset < image.pixels.length; offset += 4) {
      if (image.pixels[offset] === 0) transparent++;
      if (image.pixels[offset] >= 128) visible++;
    }
    assert(transparent > image.width * image.height * .1, `sprite lacks a genuinely transparent background: ${url}`);
    assert(visible > image.width * image.height * .1, `sprite lacks substantial visible character pixels: ${url}`);
    const bounds = alphaBounds(image, 16);
    assert(bounds && bounds.left > 0 && bounds.top > 0 && bounds.right < image.width - 1 && bounds.bottom < image.height - 1, `sprite silhouette touches crop edge: ${url}`);
  } catch (error) { errors.push(`sprite cannot be verified: ${url} (${error.message})`); }
}

// Articulated humans must resolve to independently generated transparent parts,
// never a whole-body idle PNG masquerading as one of the skeleton textures.
try {
  const doll = manifest.paperDoll;
  assert(manifest.backgrounds.crowd_riverside === manifest.backgrounds['postmodern-vagrant'] && manifest.backgrounds.crowd_riverside !== manifest.backgrounds.crowd, 'riverside must use distinct official outdoor street art');
  assert(JSON.stringify(manifest.backgroundsMetadata.crowd_riverside) === JSON.stringify(manifest.backgroundsMetadata['postmodern-vagrant']), 'riverside reused floor geometry differs');
  assert(new Set(Object.values(crowdIdentities).map(pair => pair.join('/'))).size === 10, 'residents must have ten distinct head/outfit combinations');
  for (const [id, [head, outfit]] of Object.entries({...crowdIdentities,...guildIdentities})) for (const alias of [id, `it:entity/${id}`]) {
    assert(doll.characters[alias]?.headId === head && doll.characters[alias]?.outfitId === outfit, `resident identity differs: ${alias}`);
    assert(manifest.portraitsByCharacter[alias] === doll.heads[head], `resident portrait must match actual head: ${alias}`);
    const sprite = manifest.spritesByCharacter[alias];
    assert(sprite?.src && sprite.groundAnchor === .97, `resident lacks grounded fallback: ${alias}`);
    if (sprite?.src) await fs.access(path.join(projectRoot, 'public', sprite.src));
  }
  assert(doll?.version === 1, 'missing version-one articulated paper-doll pack');
  const provenance = JSON.parse(await fs.readFile(path.join(packRoot, 'paper-doll/provenance.json'), 'utf8'));
  const historicalParts = [];
  for (const [family, identities] of [['camp', campIdentities], ['court', courtIdentities]]) {
    const atlas = JSON.parse(await fs.readFile(path.join(packRoot, `paper-doll/${family}-provenance.json`), 'utf8'));
    await verifyArchive(atlas.source.file, atlas.source.sha256);
    assert(atlas.model === 'gpt-image-2' && atlas.generator === 'proxy-imagegen' && atlas.parts.length === Object.keys(identities).length * 6, `${family} requires six genuine generated parts per identity`);
    historicalParts.push(...atlas.parts);
    for (const [character, id] of Object.entries(identities)) for (const alias of [character, `it:entity/${character}`]) {
      assert(doll.characters[alias]?.headId === id && doll.characters[alias]?.outfitId === id, `historical identity missing: ${alias}`);
      assert(manifest.portraitsByCharacter[alias] === doll.heads[id], `historical portrait differs from actual head: ${alias}`);
    }
  }
  assert(provenance.model === 'gpt-image-2' && provenance.generator === 'proxy-imagegen', 'paper-doll source has incorrect generator provenance');
  await verifyArchive(provenance.source.file, provenance.source.sha256);
  assert(provenance.parts?.length === 20, 'paper-doll atlas must derive exactly twenty distinct source parts');
  const expectedSizes = { head: [56, 56], torso: [60, 72], upperArm: [18, 39], forearm: [18, 39], thigh: [22, 46], shin: [22, 50] };
  assert(provenance.pixelRatio === 3, 'paper-doll textures must use 3x canonical resolution');
  assert(JSON.stringify(provenance.runtimeSizes) === JSON.stringify(expectedSizes), 'paper-doll runtime geometry must remain canonical');
  const partUrls = new Map();
  for (const [id, url] of Object.entries(doll?.heads ?? {})) partUrls.set(url, 'head');
  for (const outfit of Object.values(doll?.outfits ?? {})) for (const part of ['torso', 'upperArm', 'forearm', 'thigh', 'shin']) {
    assert(typeof outfit[part] === 'string', `paper-doll outfit lacks ${part}`);
    if (typeof outfit[part] === 'string') partUrls.set(outfit[part], part);
  }
  assert(partUrls.size === 62, `expected 20 original plus 42 historical articulated PNG parts, found ${partUrls.size}`);
  const partHashes = new Set();
  for (const [url, type] of partUrls) {
    assert(/^\/mods\/gpt-image-2-pack\/paper-doll\/[\w-]+\.png$/.test(url), `paper-doll part is not a dedicated production part: ${url}`);
    const bytes = await fs.readFile(path.join(packRoot, url.replace(/^\/mods\/gpt-image-2-pack\//, '')));
    const image = decodeRgbaPng(bytes), [width, height] = expectedSizes[type].map(dimension => dimension * 3);
    assert(image.width === width && image.height === height, `paper-doll ${type} texture dimensions differ from 3x skeleton geometry: ${url}`);
    let clear = 0, solid = 0, partial = 0;
    for (let i = 3; i < image.pixels.length; i += 4) {
      clear += image.pixels[i] === 0;
      solid += image.pixels[i] >= 128;
      partial += image.pixels[i] > 0 && image.pixels[i] < 255;
    }
    assert(clear >= width * 2 + height * 2 - 4 && solid > width * height * .15 && partial > 0, `paper-doll part lacks a substantial antialiased transparent silhouette: ${url}`);
    const bounds = alphaBounds(image, 16);
    assert(bounds && bounds.left >= 3 && bounds.top >= 3 && bounds.right < width - 3 && bounds.bottom < height - 3, `paper-doll part lacks three-texture-pixel transparent padding: ${url}`);
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert(!partHashes.has(hash), `paper-doll part duplicates another full texture: ${url}`); partHashes.add(hash);
    const record = [...provenance.parts, ...historicalParts].find(part => url.endsWith(`/${part.id}.png`));
    assert(record?.sha256 === hash && record?.type === type, `paper-doll part differs from deterministic source derivation: ${url}`);
    assert(record?.size?.[0] === width && record?.size?.[1] === height, `paper-doll provenance lacks actual texture dimensions: ${url}`);
  }
  for (const [id, sprite] of Object.entries(manifest.spritesByCharacter ?? {})) {
    const nonhuman = Object.hasOwn(nonhumanSprites, id.replace(/^it:entity\//, ''));
    const character = doll?.characters?.[id];
    if (nonhuman) { assert(!character, `animal/nonhuman must not use a human paper-doll skeleton: ${id}`); continue; }
    assert(character?.height === 150 && sprite.height === 150, `human does not use canonical 150-unit geometry: ${id}`);
    assert(typeof doll?.heads?.[character?.headId] === 'string', `human has no valid articulated head: ${id}`);
    assert(!!doll?.outfits?.[character?.outfitId], `human has no valid articulated outfit: ${id}`);
  }
  assert(doll?.characters?.outsider?.headId === 'student-girl' && doll?.characters?.outsider?.outfitId === 'teal', 'outsider must retain the female teal articulated identity');
  for (const id of ['it:entity/real-friend', 'real-friend']) {
    const friend = doll?.characters?.[id];
    assert(friend?.headId === 'student-girl' && friend?.outfitId === 'teal' && friend?.height === 150 && doll.heads[friend.headId] && doll.outfits[friend.outfitId], `real friend must use the distinct production student rig: ${id}`);
  }
  for (const room of ['pavlov_lab', 'pavlov_pantry']) assert(typeof manifest.backgrounds?.[room] === 'string' && Number.isFinite(manifest.backgroundsMetadata?.[room]?.floorY), `Pavlov room lacks an explicit production background and floor: ${room}`);
  const pantryRecord = JSON.parse(await fs.readFile(path.join(packRoot, 'sideview/pavlov-pantry-provenance.json'), 'utf8'));
  const pantryBytes = await fs.readFile(path.join(packRoot, 'sideview', pantryRecord.file));
  assert(pantryBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'pantry source is not PNG');
  const pantryImage = { width: pantryBytes.readUInt32BE(16), height: pantryBytes.readUInt32BE(20) };
  assert(pantryRecord.model === 'gpt-image-2' && pantryRecord.generator === 'proxy-imagegen', 'pantry art provenance differs from requested generator');
  assert(createHash('sha256').update(pantryBytes).digest('hex') === pantryRecord.sha256, 'pantry source hash differs');
  assert(manifest.backgrounds.pavlov_pantry === `/mods/gpt-image-2-pack/sideview/${pantryRecord.file}`, 'pantry still uses temporary room art');
  assert(pantryImage.width === pantryRecord.width && pantryImage.height === pantryRecord.height && manifest.backgroundsMetadata.pavlov_pantry.floorY === pantryRecord.floorY, 'pantry floor and source dimensions disagree');
} catch (error) { errors.push(`paper-doll production assets cannot be verified: ${error.message}`); }

// Antimeme location changes must resolve to genuinely different reviewed room
// artwork, not repeated aliases or a successful API response without a file.
try {
  const root = path.join(packRoot, 'sideview/room-memory');
  const provenance = JSON.parse(await fs.readFile(path.join(root, 'provenance.json'), 'utf8'));
  assert(provenance.generator === 'proxy-imagegen' && provenance.model === 'gpt-image-2', 'room-memory artwork uses an unexpected image generator');
  await verifyArchive(provenance.promptFile, provenance.promptFileSha256);
  const roomHashes = new Set(), roomUrls = new Set();
  for (const id of ['antimeme_archive', 'antimeme_maproom', 'antimeme_conservatory']) {
    const room = provenance.rooms?.[id];
    assert(room && typeof room.prompt === 'string' && room.visualReview?.includes('Reviewed actual'), `room-memory ${id} lacks prompt or actual-image review`);
    if (!room) continue;
    assert(/^[a-z]+\.png$/.test(room.file), `room-memory ${id} has an invalid source path`);
    const bytes = await fs.readFile(path.join(root, room.file));
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert(hash === room.sha256 && !roomHashes.has(hash), `room-memory ${id} source hash differs or repeats another location`);
    roomHashes.add(hash);
    assert(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', `room-memory ${id} is not PNG`);
    assert(bytes.readUInt32BE(16) === 1536 && bytes.readUInt32BE(20) === 1024 && room.width === 1536 && room.height === 1024, `room-memory ${id} must be 1536x1024`);
    assert(Number.isFinite(room.floorY) && room.floorY > 600 && room.floorY < 900, `room-memory ${id} lacks a reviewed platform anchor`);
    const url = `/mods/gpt-image-2-pack/sideview/room-memory/${room.file}`;
    assert(manifest.backgrounds?.[id] === url && !roomUrls.has(url), `room-memory ${id} is missing or reuses another room URL`);
    roomUrls.add(url);
    const geometry = manifest.backgroundsMetadata?.[id];
    assert(geometry?.width === room.width && geometry?.height === room.height && geometry?.floorY === room.floorY, `room-memory ${id} geometry differs from reviewed provenance`);
  }
  const reception = provenance.reused?.antimeme_reception;
  assert(reception?.sourceKey === 'antimeme-division', 'room-memory reception lacks explicit existing-art reuse provenance');
  const bytes = await fs.readFile(path.join(root, reception.file));
  assert(createHash('sha256').update(bytes).digest('hex') === reception.sha256, 'room-memory reception reused source hash differs');
  assert(manifest.backgrounds?.antimeme_reception === manifest.backgrounds?.[reception.sourceKey], 'room-memory reception does not use its declared existing background');
  assert(JSON.stringify(manifest.backgroundsMetadata?.antimeme_reception) === JSON.stringify(manifest.backgroundsMetadata?.[reception.sourceKey]), 'room-memory reception floor differs from reused art');
} catch (error) { errors.push(`room-memory production assets cannot be verified: ${error.message}`); }

// Layered cyber rooms retain four distinct generated sources and two explicit
// existing-art aliases, with geometry tied to the reviewed native PNGs.
try {
  const root = path.join(packRoot, 'sideview/cyber-layers');
  const provenance = JSON.parse(await fs.readFile(path.join(root, 'provenance.json'), 'utf8'));
  assert(provenance.generator === 'proxy-imagegen' && provenance.model === 'gpt-image-2', 'cyber art generator provenance differs');
  await verifyArchive(provenance.promptFile, provenance.promptFileSha256);
  const distinct = new Set();
  const expectedFloors = { cyber_reality_workshop: 692, cyber_outer_exchange: 766, cyber_inner_arrival: 719, cyber_inner_archive: 848 };
  assert(Object.keys(provenance.rooms ?? {}).length === 4, 'cyber art must have exactly four new rooms');
  for (const [key, floorY] of Object.entries(expectedFloors)) {
    const room = provenance.rooms?.[key];
    assert(room?.prompt?.length > 100 && room.visualReview?.includes('Reviewed actual'), `cyber ${key} lacks exact prompt or visual review`);
    if (!room) continue;
    assert(/^[a-z-]+\.png$/.test(room.file), `cyber ${key} invalid source path`);
    const bytes = await fs.readFile(path.join(root, room.file));
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert(hash === room.sha256 && !distinct.has(hash), `cyber ${key} hash differs or duplicates a room`);
    distinct.add(hash);
    assert(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && bytes.readUInt32BE(16) === 1536 && bytes.readUInt32BE(20) === 1024, `cyber ${key} must be native 1536x1024 PNG`);
    assert(room.width === 1536 && room.height === 1024 && room.floorY === floorY, `cyber ${key} reviewed geometry differs`);
    assert(manifest.backgrounds?.[key] === `/mods/gpt-image-2-pack/sideview/cyber-layers/${room.file}`, `cyber ${key} is not mapped to dedicated art`);
    const meta = manifest.backgroundsMetadata?.[key];
    assert(meta?.width === room.width && meta?.height === room.height && meta?.floorY === floorY, `cyber ${key} manifest geometry differs`);
  }
  for (const [key, sourceKey, floorY] of [['cyber_reality_garden', 'antimeme_conservatory', 697], ['cyber_outer_arrival', 'cyber-dream', 726]]) {
    const reuse = provenance.reused?.[key];
    assert(reuse?.sourceKey === sourceKey && reuse.floorY === floorY, `cyber ${key} lacks explicit reuse provenance`);
    if (!reuse) continue;
    const bytes = await fs.readFile(path.join(root, reuse.file));
    assert(createHash('sha256').update(bytes).digest('hex') === reuse.sha256, `cyber ${key} reused source hash differs`);
    assert(manifest.backgrounds?.[key] === manifest.backgrounds?.[sourceKey], `cyber ${key} does not reuse declared art`);
    assert(JSON.stringify(manifest.backgroundsMetadata?.[key]) === JSON.stringify(manifest.backgroundsMetadata?.[sourceKey]), `cyber ${key} reused geometry differs`);
  }
} catch (error) { errors.push(`cyber production assets cannot be verified: ${error.message}`); }

// Side-view room geometry and animation anchors are part of the rendered asset
// contract, not inferred from a successful image-generation response.
try {
  const sideview = JSON.parse(await fs.readFile(path.join(packRoot, 'sideview/manifest.json'), 'utf8'));
  assert(sideview.model === 'gpt-image-2' && sideview.generator === 'proxy-imagegen', 'side-view asset provenance does not identify the requested generator');
  assert(sideview.urlRoot === `${packUrl}sideview/`, 'invalid side-view URL root');
  const chair = sideview.props.chair;
  const chairImage = decodeRgbaPng(await fs.readFile(path.join(packRoot, 'sideview', chair.file)));
  assert(chairImage.width === chair.size[0] && chairImage.height === chair.size[1], 'chair dimensions differ');
  for (const [id, sprite] of Object.entries(manifest.spritesByCharacter)) {
    if (sprite.chairSrc || (sprite.sittingSrc && manifest.paperDoll.characters[id])) {
      assert(sprite.chairSrc === sideview.urlRoot + chair.file, `invalid chair mapping: ${id}`);
    }
  }
  for (const room of Object.values(sideview.backgrounds)) {
    if(room.source) {
      await verifyArchive(room.source, room.sha256);
      const bytes=await fs.readFile(path.join(packRoot,'sideview',room.file));
      assert(createHash('sha256').update(bytes).digest('hex') === room.sha256, `${room.file} generated image hash differs`);
    }
    for (const level of room.levels) {
      assert(manifest.backgrounds?.[level] === `${sideview.urlRoot}${room.file}`, `side-view room is not used by ${level}`);
      const meta = manifest.backgroundsMetadata?.[level];
      assert(meta?.width === room.size[0] && meta?.height === room.size[1] && meta?.floorY === room.groundY, `side-view room floor mapping differs for ${level}`);
    }
  }
  const frames = new Set();
  for (const [id, character] of Object.entries(sideview.characters)) {
    assert(!('atlas' in character), `unexpected combined atlas reference: ${id}`);
    assert(character.frames.length === 6 && character.animations.walk.length === 4, `invalid six-pose animation: ${id}`);
    for (const frame of character.frames) {
      const url = sideview.urlRoot + frame.file;
      assert(spriteUrls.has(url) && !frames.has(url), `unmapped or duplicate animation frame: ${frame.file}`);
      frames.add(url);
      const image = decodeRgbaPng(await fs.readFile(path.join(packRoot, 'sideview', frame.file)));
      assert(image.width === character.cellSize[0] && image.height === character.cellSize[1], `animation cell dimensions differ: ${frame.file}`);
      const bounds = alphaBounds(image, 16);
      assert(bounds && Math.abs(bounds.bottom - frame.anchor[1]) <= 2, `animation feet do not align with ground anchor: ${frame.file}`);
    }
  }
  for (const url of spriteUrls) {
    if (url.startsWith(sideview.urlRoot)) assert(frames.has(url), `missing animation frame metadata: ${url}`);
  }
} catch (error) {
  errors.push(`side-view production assets cannot be verified: ${error.message}`);
}

if (errors.length > 0) {
  process.stderr.write(`Production asset verification failed:\n- ${errors.join('\n- ')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Production assets verified: bundled variable Noto Sans SC with OFL license, ${levelIds.length} levels / ${hashes.size} unique backgrounds, ${canonicalSpriteIds.size} characters with matching portraits / ${spriteUrls.size} transparent full-body sprites.\n`);
}
