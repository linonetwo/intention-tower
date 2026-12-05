// Existing GPT Image 2 parts only. Shared by registration and both atlas rebuilds.
export const guildIdentities = {
  protagonist: ['student-boy', 'student'],
  friend: ['student-girl', 'teal'],
  'vagrant-leader': ['student-girl', 'teacher'],
  'vagrant-1': ['scientist', 'teal'],
  'vagrant-2': ['teacher', 'scientist'],
  'magic-merchant': ['scientist', 'teal'],
  ideologue: ['scientist', 'teacher'],
  believer: ['student-boy', 'teal'],
  skeptic: ['student-girl', 'scientist'],
};
export const crowdIdentities = {
  'citizen-1': ['student-boy', 'student'],
  'citizen-2': ['student-girl', 'teal'],
  'citizen-3': ['teacher', 'teacher'],
  'citizen-4': ['scientist', 'scientist'],
  'citizen-5': ['student-boy', 'teal'],
  'riverside-1': ['student-girl', 'student'],
  'riverside-2': ['teacher', 'teal'],
  'riverside-3': ['scientist', 'teacher'],
  'riverside-4': ['student-boy', 'teacher'],
  'riverside-5': ['student-girl', 'scientist'],
};

export function applyCrowdIdentities(manifest) {
  manifest.backgrounds.crowd_riverside = manifest.backgrounds['postmodern-vagrant'];
  manifest.backgroundsMetadata.crowd_riverside = { ...manifest.backgroundsMetadata['postmodern-vagrant'] };
  const fallback = { 'student-boy': 'student-male', 'student-girl': 'student-female', teacher: 'teacher', scientist: 'researcher' };
  for (const [id, [headId, outfitId]] of Object.entries({...crowdIdentities,...guildIdentities})) {
    for (const alias of [id, `it:entity/${id}`]) {
      manifest.paperDoll.characters[alias] = { headId, outfitId, height: 150 };
      manifest.portraitsByCharacter[alias] = manifest.paperDoll.heads[headId];
      manifest.spritesByCharacter[alias] = { src: `/mods/gpt-image-2-pack/sprites/${fallback[headId]}.png`, height: 150, facing: 'right', groundAnchor: .97 };
    }
  }
}
