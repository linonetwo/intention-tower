export interface LevelMeta {
  id: string;
  name: string;
  description: string;
  category: string;
  objectives: string[];
}

const chapters = {
  tutorial: ['pavlov', 'smart-cat', 'gosling'],
  instinct: ['trigger-addiction'],
  belonging: ['the-wave', 'crowd'],
  motivation: ['collapse'],
  reality: ['cyber-dream', 'internet-addict'],
  status: ['face-saving'],
  meme: ['meme-magic', 'antimeme-division', 'consumerism-magic'],
  belief: ['ideology', 'chen-sheng-uprising', 'water-is-poison'],
  finale: ['destroy-hive-mind', 'cthulhu', 'hive-self', 'illusion-trap', 'postmodern-vagrant'],
};

const levels = import.meta.glob<string>('../../../assets/levels/*/level.jsonld', {
  eager: true, query: '?raw', import: 'default',
});
const catalog = new Map(Object.entries(chapters).flatMap(([chapter, ids]) =>
  ids.map(id => [id, chapter] as const)));
for (const path of Object.keys(levels).sort()) {
  const id = path.split('/').slice(-2)[0];
  if (!catalog.has(id)) catalog.set(id, 'studio');
}

export const allLevels: LevelMeta[] = [...catalog].map(([id, category]) => {
  const level = JSON.parse(levels[`../../../assets/levels/${id}/level.jsonld`]);
  return { id, category, name: level.label, description: level.comment, objectives: level.objectives };
});
