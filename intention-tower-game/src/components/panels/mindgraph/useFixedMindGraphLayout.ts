import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AssociationEdge, MindNode, NodeType } from '../../../types/backend';
import type {
  GraphEdge,
  GraphLayoutMode,
  GraphNode,
  NormalizedGraphPosition,
} from './types';

const STORAGE_VERSION = 1;

type PersistedLayout = {
  version: number;
  positions: Record<string, NormalizedGraphPosition>;
};

function fallbackCell(nodeType: NodeType): number {
  switch (nodeType) {
    case 'PriorInstinct': return 1;
    case 'Observation': return 0;
    case 'Motivation': return 4;
    case 'Action': return 5;
    case 'Meme': return 7;
  }
}

function nodeTypeIndex(nodeType: NodeType): number {
  const order: NodeType[] = ['Observation', 'PriorInstinct', 'Motivation', 'Action', 'Meme'];
  return order.indexOf(nodeType);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function validNormalizedPosition(value: unknown): value is NormalizedGraphPosition {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.x === 'number'
    && Number.isFinite(candidate.x)
    && typeof candidate.y === 'number'
    && Number.isFinite(candidate.y);
}

export function loadPersistedGraphPositions(storageKey: string): Record<string, NormalizedGraphPosition> {
  if (typeof window === 'undefined' || !storageKey) return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedLayout>;
    if (parsed.version !== STORAGE_VERSION || !parsed.positions || typeof parsed.positions !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed.positions)
        .filter(([, value]) => validNormalizedPosition(value))
        .map(([id, value]) => [id, { x: clamp(value.x, 0, 1), y: clamp(value.y, 0, 1) }]),
    );
  } catch {
    return {};
  }
}

export function normalizeGraphPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): NormalizedGraphPosition {
  return {
    x: clamp(x / Math.max(1, width), 0, 1),
    y: clamp(y / Math.max(1, height), 0, 1),
  };
}

export function computeMindGraphLayout(
  nodesInput: MindNode[],
  edgesInput: AssociationEdge[],
  width: number,
  height: number,
  schemaToCell: Map<string, number>,
  layoutMode: GraphLayoutMode,
  pinnedPositions: Record<string, NormalizedGraphPosition> = {},
): GraphNode[] {
  const safeWidth = Math.max(240, width);
  const safeHeight = Math.max(220, height);
  const network = layoutMode === 'network';
  const positions = new Map<string, { x: number; y: number }>();
  const neighbors = new Map(nodesInput.map(node => [node.instance_id, new Set<string>()]));
  for (const edge of edgesInput) {
    neighbors.get(edge.source_instance_id)?.add(edge.target_instance_id);
    neighbors.get(edge.target_instance_id)?.add(edge.source_instance_id);
  }
  const entries = nodesInput.map(node => {
    const cell = schemaToCell.get(node.schema_id) ?? fallbackCell(node.node_type);
    const layer = clamp(Math.floor(cell / 3), 0, 2);
    const pinned = pinnedPositions[node.instance_id];
    if (pinned) positions.set(node.instance_id, {
      x: clamp(pinned.x * safeWidth, 18, safeWidth - 18),
      y: clamp(pinned.y * safeHeight, 18, safeHeight - 18),
    });
    return { node, layer, lane: cell % 3 };
  });
  // Reserve pins first. Network hubs get first pick near their type anchor;
  // tower nodes share a horizontal band and are ordered by semantic lane.
  const degree = (node: MindNode) => neighbors.get(node.instance_id)!.size;
  for (const band of network ? [entries] : [2, 1, 0].map(layer => entries.filter(e => e.layer === layer))) {
    if (!band.length) continue;
    const h = network ? safeHeight : safeHeight / 3;
    const top = network ? 0 : (2 - band[0].layer) * h;
    const cols = Math.max(Math.floor(safeWidth / 128), Math.ceil(Math.sqrt(band.length * safeWidth / h)));
    const rows = Math.max(Math.floor(h / 104), Math.ceil(band.length / cols));
    const slots = Array.from({ length: rows * cols }, (_, i) => ({
      x: (i % cols + 0.5) * safeWidth / cols,
      y: top + (Math.floor(i / cols) + 0.5) * h / rows,
      blocked: false,
    }));
    for (const slot of slots) {
      slot.blocked = Array.from(positions.values()).some(p => Math.abs(p.x - slot.x) < 100 && Math.abs(p.y - slot.y) < 86);
    }
    const ordered = band.filter(e => !positions.has(e.node.instance_id)).sort((a, b) =>
      degree(b.node) - degree(a.node) || a.node.instance_id.localeCompare(b.node.instance_id));
    for (const { node, lane } of ordered) {
      const angle = nodeTypeIndex(node.node_type) * Math.PI * 2 / 5 - Math.PI / 2;
      const x = safeWidth * (network ? 0.5 + 0.28 * Math.cos(angle) : (lane + 0.5) / 3);
      const y = top + h * (network ? 0.5 + 0.28 * Math.sin(angle) : 0.5);
      const linked = network ? [...neighbors.get(node.instance_id)!].map(id => positions.get(id)) : [];
      const score = (slot: typeof slots[number]) => {
        let cost = Math.hypot(slot.x - x, slot.y - y) + (slot.blocked ? safeWidth + safeHeight : 0);
        for (const p of linked) if (p) cost += 0.65 * Math.hypot(slot.x - p.x, slot.y - p.y);
        return cost;
      };
      const best = slots.reduce((a, b) => score(a) <= score(b) ? a : b);
      slots.splice(slots.indexOf(best), 1);
      positions.set(node.instance_id, { x: best.x, y: best.y });
    }
  }
  return entries.map(({ node, layer }) => ({
    ...node, ...positions.get(node.instance_id)!, r: 21,
    cluster_id: network ? `type:${node.node_type}` : `layer:${layer}`,
  }));
}

export function useFixedMindGraphLayout(
  nodesInput: MindNode[],
  edgesInput: AssociationEdge[],
  width: number,
  height: number,
  schemaToCell: Map<string, number>,
  layoutMode: GraphLayoutMode = 'network',
  storageKey = '',
) {
  const [pinnedPositions, setPinnedPositions] = useState<Record<string, NormalizedGraphPosition>>(
    () => loadPersistedGraphPositions(storageKey),
  );

  useEffect(() => {
    setPinnedPositions(loadPersistedGraphPositions(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || !storageKey) return undefined;
    const timer = window.setTimeout(() => {
      if (Object.keys(pinnedPositions).length === 0) {
        window.localStorage.removeItem(storageKey);
      } else {
        const payload: PersistedLayout = { version: STORAGE_VERSION, positions: pinnedPositions };
        window.localStorage.setItem(storageKey, JSON.stringify(payload));
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [pinnedPositions, storageKey]);

  const topologyKey = useMemo(() => {
    const nodeIds = nodesInput.map((node) => node.instance_id).sort().join('|');
    return nodeIds;
  }, [nodesInput, edgesInput]);

  const positionedNodes = useMemo(
    () => computeMindGraphLayout(
      nodesInput,
      edgesInput,
      width,
      height,
      schemaToCell,
      layoutMode,
      pinnedPositions,
    ),
    // topologyKey deliberately prevents value-only ticks from scrambling spatial memory.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topologyKey, width, height, schemaToCell, layoutMode, pinnedPositions],
  );

  // Positions are stable, but live values and activation must never be frozen with them.
  const nodes = useMemo(() => {
    const positions = new Map(positionedNodes.map((node) => [node.instance_id, node]));
    return nodesInput.map((node) => {
      const position = positions.get(node.instance_id)!;
      return { ...node, x: position.x, y: position.y, r: position.r, cluster_id: position.cluster_id };
    });
  }, [nodesInput, positionedNodes]);

  const nodeIdSet = useMemo(() => new Set(nodes.map((node) => node.instance_id)), [nodes]);
  const edges = useMemo<GraphEdge[]>(
    () => edgesInput
      .filter((edge) => nodeIdSet.has(edge.source_instance_id) && nodeIdSet.has(edge.target_instance_id))
      .map((edge) => ({ ...edge, source: edge.source_instance_id, target: edge.target_instance_id })),
    [edgesInput, nodeIdSet],
  );

  const setNodePosition = useCallback((nodeId: string, x: number, y: number) => {
    setPinnedPositions((previous) => ({
      ...previous,
      [nodeId]: normalizeGraphPosition(x, y, width, height),
    }));
  }, [width, height]);

  const resetLayout = useCallback(() => {
    setPinnedPositions({});
    if (typeof window !== 'undefined' && storageKey) window.localStorage.removeItem(storageKey);
  }, [storageKey]);

  return {
    nodes,
    edges,
    setNodePosition,
    resetLayout,
    hasCustomLayout: Object.keys(pinnedPositions).length > 0,
  };
}
