#!/usr/bin/env node
/** Losslessly extract the generated 4×3 atlas. Never key out black pixels. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { decodeRgbaPng, alphaBounds, cropRgba, encodeRgbaPng } from './lib/png-rgba.mjs';

const pack = path.resolve(import.meta.dirname, '../public/mods/gpt-image-2-pack');
// Preserve source cell positions; animals now come from their own motion sheets.
const names = ['researcher', null, 'student-female', 'student-male', 'investigator', 'agent', 'teacher', 'citizen', 'rebel', 'king', null, null];
const image = decodeRgbaPng(await fs.readFile(path.resolve(import.meta.dirname, '../../docs/art/source/gpt-image-2-pack/sprites/ensemble-source.png')));
console.log(`Source ${image.width}×${image.height} RGBA; alpha bounds`, alphaBounds(image));
for (let cell = 0; cell < names.length; cell++) {
  if (!names[cell]) continue;
  const col = cell % 4, row = Math.floor(cell / 4);
  const left = Math.round(col * image.width / 4), top = Math.round(row * image.height / 3);
  const right = Math.round((col + 1) * image.width / 4), bottom = Math.round((row + 1) * image.height / 3);
  const tile = cropRgba(image, left, top, right - left, bottom - top);
  // Ignore sub-6% alpha specks far away from the actual generated silhouette.
  // Copy all original alpha in an 8px surrounding region; never remove black costume pixels.
  const bounds = alphaBounds(tile, 16);
  if (!bounds) throw new Error(`Empty tile ${names[cell]}`);
  // Add padding outside the tile, so full-body edge pixels are never clipped.
  const width = bounds.right - bounds.left + 17, height = bounds.bottom - bounds.top + 17;
  const output = { width, height, pixels: Buffer.alloc(width * height * 4) };
  const copyLeft = Math.max(0, bounds.left - 8), copyRight = Math.min(tile.width - 1, bounds.right + 8);
  for (let y = Math.max(0, bounds.top - 8); y <= Math.min(tile.height - 1, bounds.bottom + 8); y++) tile.pixels.copy(output.pixels, ((y - bounds.top + 8) * width + copyLeft - bounds.left + 8) * 4, (y * tile.width + copyLeft) * 4, (y * tile.width + copyRight + 1) * 4);
  await fs.writeFile(path.join(pack, `sprites/${names[cell]}.png`), encodeRgbaPng(output));
  console.log(`${names[cell]} ${width}×${height}, source cell ${left},${top}..${right},${bottom}, bbox ${JSON.stringify(bounds)}`);
}
