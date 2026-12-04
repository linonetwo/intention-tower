import fs from 'node:fs/promises';
import { applyCrowdIdentities } from './lib/crowd-identities.mjs';

const pack = new URL('../public/mods/gpt-image-2-pack/', import.meta.url);
const manifest = JSON.parse(await fs.readFile(new URL('manifest.json', pack), 'utf8'));
applyCrowdIdentities(manifest);
await fs.writeFile(new URL('manifest.json', pack), `${JSON.stringify(manifest, null, 2)}\n`);
const provenanceFile = new URL('paper-doll/provenance.json', pack);
const provenance = JSON.parse(await fs.readFile(provenanceFile, 'utf8'));
provenance.characters = manifest.paperDoll.characters;
await fs.writeFile(provenanceFile, `${JSON.stringify(provenance, null, 2)}\n`);
console.log('Registered distinct riverside street reuse and ten consistent resident identities.');
