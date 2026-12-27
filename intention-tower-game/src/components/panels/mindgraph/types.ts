import type { AssociationEdge, MindNode } from '../../../types/backend';

export type GraphNode = MindNode & {
  x: number;
  y: number;
  r: number;
  cluster_id: string;
  isUnknown?: boolean;
};

export type GraphEdge = AssociationEdge & {
  source: string;
  target: string;
};

export type NodeChange = 'up' | 'down' | 'spawn' | 'attention';

export type NormalizedGraphPosition = {
  x: number;
  y: number;
};
