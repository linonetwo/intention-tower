import type { MindGraph, WorldState } from '../types/backend';

const fast = 'it:concept/hear-metronome';
const response = 'it:concept/salivate';

export function fastAssociation(graph: MindGraph) {
  const link = Object.values(graph.edges).find(edge =>
    edge.learn_type === 'Classical' && edge.learnable &&
    graph.nodes[edge.source_instance_id].schema_id === fast &&
    graph.nodes[edge.target_instance_id].schema_id === response);
  const training = Object.values(graph.conditioning_stats ?? {}).find(trial =>
    trial.source_schema_id === fast && trial.target_schema_id === response);
  return { weight: link?.weight ?? 0, paired: training?.paired_trials ?? 0 };
}

export function labDog(world: WorldState, id: string) {
  const graph = world.characters[id].mind_graph;
  const nodes = Object.values(graph.nodes);
  return {
    ...fastAssociation(graph),
    salivating: nodes.some(n => n.node_type === 'Action' && n.schema_id === response && n.active),
    heard: nodes.some(n => n.schema_id === fast && n.active),
  };
}
