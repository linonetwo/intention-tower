export const campIdentities = {
  'chen-sheng': 'camp-chen', 'wu-guang': 'camp-wu',
  'soldier-1': 'camp-ochre', 'soldier-2': 'camp-sage', 'soldier-3': 'camp-clay',
};
export const campParts = ['torso', 'upperArm', 'forearm', 'thigh', 'shin'];
export const courtIdentities = { king: 'court-royal', minister: 'court-minister' };
export function applyCampIdentities(manifest) { applyHistoricalIdentities(manifest, campIdentities); }
export function applyCourtIdentities(manifest) { applyHistoricalIdentities(manifest, courtIdentities); }
function applyHistoricalIdentities(manifest, identities) {
  const url = id => `/mods/gpt-image-2-pack/paper-doll/${id}.png`;
  for (const [character, id] of Object.entries(identities)) {
    manifest.paperDoll.heads[id] = url(`${id}-head`);
    manifest.paperDoll.outfits[id] = Object.fromEntries(campParts.map(part => [part, url(`${id}-${part}`)]));
    for (const alias of [character, `it:entity/${character}`]) {
      manifest.paperDoll.characters[alias] = { headId: id, outfitId: id, height: 150 };
      manifest.portraitsByCharacter[alias] = url(`${id}-head`);
    }
  }
}
