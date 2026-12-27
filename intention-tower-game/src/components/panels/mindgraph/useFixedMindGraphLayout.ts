import { useMemo, useState } from 'react';
import type { AssociationEdge, MindNode, NodeType } from '../../../types/backend';
import type { GraphEdge, GraphNode, NormalizedGraphPosition } from './types';

type Pins = Record<string, NormalizedGraphPosition>;
const defaultCell: Record<NodeType, number> = { Observation: 0, PriorInstinct: 1, Motivation: 4, Action: 5, Meme: 7 };
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function normalizeGraphPosition(x: number, y: number, width: number, height: number) {
  return { x: clamp(x / width, 0, 1), y: clamp(y / height, 0, 1) };
}

export function loadPersistedGraphPositions(key: string): Pins {
  if (!key) return {};
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as { version: number; positions: Pins } | null;
    if (data?.version !== 1) return {};
    return Object.fromEntries(Object.entries(data.positions)
      .filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .map(([id, p]) => [id, normalizeGraphPosition(p.x, p.y, 1, 1)]));
  } catch { return {}; }
}

// Reserve readable slots before fitting the viewport. Neither firing order,
// weights nor newly learned relationships participate in placement.
export function computeMindGraphLayout(
  nodes: MindNode[], width: number, height: number, cells: Map<string, number>, pins: Pins = {},
) {
  const narrow = width < 580;
  const cellWidth = narrow ? 96 : 134;
  const rowHeight = narrow ? 72 : 100;
  const columns = Math.max(1, Math.floor((width - 8) / cellWidth));
  const bands: { node: MindNode; cell: number }[][] = [[], [], []];
  for (const node of nodes) {
    const cell = node.node_type === 'Action' && node.action?.innate ? 2
      : cells.get(node.schema_id) ?? defaultCell[node.node_type];
    bands[Math.floor(cell / 3)].push({ node, cell });
  }
  const positioned: GraphNode[] = [];
  const strip = height < 145 && nodes.length <= 4 && bands.filter(band => band.length).length === 1;
  let top = 0;
  for (const layer of [2, 1, 0]) {
    const band = bands[layer];
    if (!band.length) continue;
    band.sort((a, b) => a.cell - b.cell || compareId(a.node.schema_id, b.node.schema_id)
      || compareId(a.node.instance_id, b.node.instance_id));
    if (strip) {
      const pitch = width / band.length;
      band.forEach(({ node }, index) => positioned.push({
        ...node, cluster_id: `layer:${layer}`, r: 13, x: (index + .5) * pitch,
        y: Math.min(height - 36, Math.max(46, height * .53)),
      }));
      top = height;
      break;
    }
    top += 21;
    const rows: typeof band[] = [];
    for (const actions of [true, false]) {
      const group = band.filter(({ node }) => (node.node_type === 'Action') === actions);
      for (let i = 0; i < group.length; i += columns) rows.push(group.slice(i, i + columns));
    }
    for (const [index, row] of rows.entries()) {
      if (index > 0) top += narrow ? 31 : 34;
      const pitch = Math.min(width / row.length, cellWidth * 1.45);
      row.forEach(({ node }, j) => positioned.push({
        ...node, cluster_id: `layer:${layer}`, r: narrow ? 16 : 22,
        x: width / 2 + (j - (row.length - 1) / 2) * pitch,
        y: top + rowHeight / 2 - 8,
      }));
      top += rowHeight;
    }
  }
  const canvasHeight = Math.max(top, height);
  const offset = (canvasHeight - top) / 2;
  for (const node of positioned) {
    const pin = pins[node.instance_id];
    node.x = pin ? clamp(pin.x * width, cellWidth / 2, width - cellWidth / 2) : node.x;
    node.y = pin ? clamp(pin.y * canvasHeight, node.r + 28, canvasHeight - node.r - 26) : node.y + offset;
  }
  return { nodes: positioned, canvasHeight };
}

export function useFixedMindGraphLayout(
  input: MindNode[], links: AssociationEdge[], width: number, height: number,
  cells: Map<string, number>, storageKey = '',
) {
  // Workbench is keyed by level and character. Persist on drop, not on a timer
  // that could be cancelled by immediately opening the full-screen pane.
  const [pins, setPins] = useState(() => loadPersistedGraphPositions(storageKey));
  const { nodes, canvasHeight } = useMemo(() => computeMindGraphLayout(input, width, height, cells, pins),
    [input, width, height, cells, pins]);
  const edges = useMemo<GraphEdge[]>(() => {
    const ids = new Set(nodes.map(n => n.instance_id));
    return links.filter(e => ids.has(e.source_instance_id) && ids.has(e.target_instance_id))
      .map(e => ({ ...e, source: e.source_instance_id, target: e.target_instance_id }));
  }, [nodes, links]);

  function save(next: Pins) {
    setPins(next);
    if (!storageKey) return;
    try {
      if (Object.keys(next).length) localStorage.setItem(storageKey, JSON.stringify({ version: 1, positions: next }));
      else localStorage.removeItem(storageKey);
    } catch { /* Private windows can still pin for the current session. */ }
  }
  function setNodePosition(id: string, x: number, y: number) {
    save({ ...pins, [id]: normalizeGraphPosition(x, y, width, canvasHeight) });
  }
  return { nodes, edges, canvasHeight, setNodePosition, resetLayout: () => save({}), hasCustomLayout: Object.keys(pins).length > 0 };
}
