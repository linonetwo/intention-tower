#!/usr/bin/env node
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Portraits share the actor's actual head or nonhuman sprite, never a separate PNG.
export function updatePortraits(manifest) {
  const { paperDoll, spritesByCharacter } = manifest;
  const portraits = {};
  for (const [id, sprite] of Object.entries(spritesByCharacter)) {
    if (!id.startsWith('it:entity/')) continue;
    const shortId = id.slice('it:entity/'.length);
    const url = ['cat-billi', 'dog', 'gosling', 'hive-mind'].includes(shortId)
      ? sprite.src : paperDoll.heads[paperDoll.characters[id].headId];
    if (!url) throw new Error(`Missing portrait source for ${id}`);
    portraits[id] = portraits[shortId] = url;
  }
  manifest.portraitsByCharacter = portraits;
  manifest.portraits = { left: portraits['antimeme-agent'], right: portraits.bystander };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../public/mods/gpt-image-2-pack/manifest.json', import.meta.url);
  const manifest = JSON.parse(await fs.readFile(file, 'utf8'));
  updatePortraits(manifest);
  await fs.writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
}
