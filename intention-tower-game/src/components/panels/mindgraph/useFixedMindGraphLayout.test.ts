import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { AssociationEdge, MindNode, NodeType } from '../../../types/backend';
import {
  computeMindGraphLayout,
  loadPersistedGraphPositions,
  normalizeGraphPosition,
  useFixedMindGraphLayout,
} from './useFixedMindGraphLayout';

function node(id: string, nodeType: NodeType, strength = 0.5): MindNode {
  return {
    instance_id: id,
    schema_id: `it:test/${id}`,
    label: id,
    node_type: nodeType,
    value: 0.6,
    value_velocity: 0,
    strength,
    active: true,
    attended: false,
    suppression: 0,
    created_at: 0,
    ttl: null,
    hidden_by_default: false,
    thresholds: [],
    costs: [],
    observation: null,
    prior_instinct: null,
    motivation: null,
    action: null,
    meme: null,
    prev_value: 0.6,
    reality_layer: 0,
    is_virtual: false,
  };
}

function edge(id: string, source: string, target: string, weight: number): AssociationEdge {
  return {
    edge_id: id,
    source_instance_id: source,
    target_instance_id: target,
    polarity: 'Excitatory',
    weight,
    learnable: true,
    decay_rate_per_tick: 0,
    learn_type: 'Hebbian',
    evidence: { co_occurrence_count: 2, last_co_occurred_at: 4, window_sec: 2 },
  };
}

const nodes = [
  node('observation', 'Observation'),
  node('instinct', 'PriorInstinct', 0.8),
  node('motivation', 'Motivation'),
  node('action', 'Action'),
  node('meme', 'Meme'),
];
const edges = [
  edge('observe-to-motivate', 'observation', 'motivation', 0.9),
  edge('instinct-to-motivate', 'instinct', 'motivation', 0.7),
  edge('motivate-to-act', 'motivation', 'action', 0.95),
  edge('meme-to-motivate', 'meme', 'motivation', 0.55),
];
const schemaToCell = new Map([
  ['it:test/instinct', 1],
  ['it:test/observation', 3],
  ['it:test/motivation', 4],
  ['it:test/action', 5],
  ['it:test/meme', 7],
]);

describe('headless mind graph layout', () => {
  beforeEach(() => localStorage.clear());

  it('updates live activation without moving nodes when relationships change', () => {
    const stimuli = [node('sight', 'Observation'), node('sound', 'Observation'),
      { ...node('second-sound', 'Observation'), schema_id: 'it:test/sound' }];
    const original = [...nodes, ...stimuli];
    const { result, rerender } = renderHook(({ liveNodes, liveEdges }) => useFixedMindGraphLayout(
      liveNodes, liveEdges, 900, 620, schemaToCell,
    ), { initialProps: { liveNodes: original, liveEdges: edges } });
    const coordinates = () => Object.fromEntries(result.current.nodes.map(n => [n.instance_id, [n.x, n.y]]));
    const positions = coordinates();
    rerender({ liveNodes: [...original].reverse().map((item, index) => ({ ...item, created_at: index, value: 0.1, active: false })),
      liveEdges: [...edges.map(e => ({ ...e, weight: 1 - e.weight })), edge('new-learning-relation', 'sound', 'action', 0.2)] });
    expect(coordinates()).toEqual(positions);
    expect(result.current.nodes.every((item) => item.value === 0.1 && !item.active)).toBe(true);
    expect(result.current.edges).toHaveLength(edges.length + 1);
    expect(result.current.edges[result.current.edges.length - 1]?.edge_id).toBe('new-learning-relation');
  });

  it('is deterministic and keeps every node inside the React SVG canvas', () => {
    const first = computeMindGraphLayout(nodes, 900, 620, schemaToCell).nodes;
    const second = computeMindGraphLayout([...nodes].reverse(), 900, 620, schemaToCell).nodes;

    expect(second).toEqual(first);
    expect(first).toHaveLength(nodes.length);
    first.forEach((positioned) => {
      expect(positioned.x).toBeGreaterThan(positioned.r);
      expect(positioned.x).toBeLessThan(900 - positioned.r);
      expect(positioned.y).toBeGreaterThan(positioned.r);
      expect(positioned.y).toBeLessThan(620 - positioned.r);
      expect(positioned.cluster_id).toMatch(/^layer:[012]$/);
    });
  });

  it('reserves readable rows in a small pane and orders semantic layers vertically', () => {
    const dense = Array.from({ length: 9 }, (_, i) => node(`signal-${i}`, 'Observation'));
    const layout = computeMindGraphLayout([...nodes, ...dense], 350, 180, schemaToCell);
    expect(layout.canvasHeight).toBeGreaterThan(180);
    for (const a of layout.nodes) for (const b of layout.nodes) {
      if (a.cluster_id > b.cluster_id) expect(a.y).toBeLessThan(b.y);
      if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(96);
    }
  });

  it('places innate actions above observations in the same physical layer', () => {
    const reflex = { ...node('response', 'Action'), action: { innate: true, goap: false, proficiency_level: 0, selected: false } };
    const layout = computeMindGraphLayout([node('stimulus', 'Observation'), reflex], 350, 180, schemaToCell);
    expect(layout.nodes.map(n => n.cluster_id)).toEqual(['layer:0', 'layer:0']);
    expect(layout.nodes[0].instance_id).toBe('response');
    expect(layout.nodes[1].y - layout.nodes[0].y).toBeGreaterThan(90);
    const short = computeMindGraphLayout([reflex, node('need', 'PriorInstinct'),
      node('sight', 'Observation'), node('sound', 'Observation')], 324, 95, schemaToCell);
    expect(short.canvasHeight).toBe(95);
    expect(new Set(short.nodes.map(n => n.y)).size).toBe(1);
    for (const n of short.nodes) {
      expect(n.y - n.r).toBeGreaterThan(22);
      expect(n.y + n.r + 22).toBeLessThan(95);
      expect(Math.min(n.x, 324 - n.x)).toBeGreaterThan(36);
    }
  });

  it('pins user-edited positions while retaining semantic membership', () => {
    const positioned = computeMindGraphLayout(
      nodes,
      1000,
      600,
      schemaToCell,
      { action: { x: 0.78, y: 0.32 } },
    ).nodes;
    const action = positioned.find((candidate) => candidate.instance_id === 'action');
    const instinct = positioned.find((candidate) => candidate.instance_id === 'instinct');
    const meme = positioned.find((candidate) => candidate.instance_id === 'meme');

    expect(action).toMatchObject({ x: 780, y: 192, cluster_id: 'layer:1' });
    expect(instinct?.cluster_id).toBe('layer:0');
    expect(meme?.cluster_id).toBe('layer:2');
  });

  it('normalizes, validates, and clamps persisted React-owned layouts', () => {
    expect(normalizeGraphPosition(800, -10, 1000, 500)).toEqual({ x: 0.8, y: 0 });
    localStorage.setItem('layout', JSON.stringify({
      version: 1,
      positions: {
        valid: { x: 1.4, y: -0.2 },
        invalid: { x: 'far', y: 0.5 },
      },
    }));

    expect(loadPersistedGraphPositions('layout')).toEqual({ valid: { x: 1, y: 0 } });
    localStorage.setItem('layout', '{bad json');
    expect(loadPersistedGraphPositions('layout')).toEqual({});
  });
});
