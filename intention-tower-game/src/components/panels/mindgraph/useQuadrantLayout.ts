import rawLayout from '../../../../assets/quadrants/default-layout.jsonld?raw';

// Tauri ships the level files separately from the web root. Read the authored
// taxonomy synchronously so the first frame already has the final order.
type Layer = { quadrants: { conceptSchemas: string[] }[] };
const layout: { layers: Layer[] } = JSON.parse(rawLayout);
export const schemaToCell = new Map<string, number>();
layout.layers.forEach(({ quadrants }, layer) => {
  quadrants.forEach(({ conceptSchemas }, lane) => {
    for (const schema of conceptSchemas) schemaToCell.set(schema, layer * 3 + lane);
  });
});
