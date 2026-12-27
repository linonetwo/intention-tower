import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphEdge, GraphNode } from './types';
import { GraphSvg } from './GraphSvg';
import teenMind from '../../../../assets/levels/internet-addict/teen-mind.jsonld?raw';
import dogMind from '../../../../assets/levels/pavlov/dog-mind.jsonld?raw';

function graphNode(id: string, label: string, x: number, y: number): GraphNode {
  return {
    instance_id: id,
    schema_id: `it:test/${id}`,
    label,
    node_type: id === 'bell' ? 'Observation' : 'Motivation',
    value: 0.6,
    value_velocity: 0,
    strength: 0.7,
    active: true,
    attended: true,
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
    x,
    y,
    r: 16,
    cluster_id: id === 'bell' ? 'type:Observation' : 'type:Motivation',
  };
}

const nodes = [graphNode('bell', 'Bell', 180, 190), graphNode('hunger', 'Hunger', 420, 190)];
const edges: GraphEdge[] = [{
  edge_id: 'bell-to-hunger',
  source_instance_id: 'bell',
  target_instance_id: 'hunger',
  source: 'bell',
  target: 'hunger',
  polarity: 'Excitatory',
  weight: 0.8,
  learnable: true,
  decay_rate_per_tick: 0,
  learn_type: 'Hebbian',
  evidence: { co_occurrence_count: 1, last_co_occurred_at: 2, window_sec: 1 },
}];

afterEach(cleanup);

describe('React-owned graph SVG', () => {
  it('emphasizes only incident arrows on hover and separates reciprocal polarities', () => {
    const reverse: GraphEdge = { ...edges[0], edge_id: 'reverse', source_instance_id: 'hunger',
      target_instance_id: 'bell', polarity: 'Inhibitory' };
    const { container } = render(<GraphSvg nodes={[...nodes, graphNode('other', 'Other', 300, 80)]}
      edges={[...edges, reverse, { ...edges[0], edge_id: 'other-edge', source_instance_id: 'other' }]}
      width={600} height={400} selectedNodeId={null} selectedEdgeId={null}
      highlightedEdgeIds={new Set()} onSelectNode={vi.fn()} onSelectEdge={vi.fn()} onDeselect={vi.fn()} />);
    const bell = screen.getByRole('button', { name: /^Bell，/ });
    fireEvent.mouseEnter(bell);
    const arrows = container.querySelectorAll('.graph-edge[data-adjacent=true] .edge-visible');
    expect(arrows.length).toBe(2);
    expect(arrows[0].getAttribute('stroke')).not.toBe(arrows[1].getAttribute('stroke'));
    expect(arrows[0].getAttribute('marker-end')).not.toBe(arrows[1].getAttribute('marker-end'));
    expect(container.querySelectorAll('.edge-flow').length).toBe(2);
    fireEvent.mouseLeave(bell);
    expect(container.querySelector('.edge-flow')).toBeNull();
  });
  it('does not expose raw generated schema IDs as node names', () => {
    render(<GraphSvg nodes={[{ ...nodes[0], label: 'it:emergent/raw-test', node_type: 'Meme' }, { ...nodes[1], label: 'Real-World Learning Opportunity' }]} edges={[]} width={600} height={400}
      selectedNodeId={null} selectedEdgeId={null} highlightedEdgeIds={new Set()} onSelectNode={vi.fn()} onSelectEdge={vi.fn()} onDeselect={vi.fn()} />);
    expect(screen.getByText('新形成的模因')).toBeTruthy();
    expect(screen.queryByText(/it:emergent/)).toBeNull();
    const longName = screen.getByRole('button', { name: /^Real-World Learning Opportunity/ });
    expect(longName.querySelector('title')?.textContent).toContain('Real-World Learning Opportunity');
    expect(longName.textContent).toMatch(/…$/);
  });
  it('reveals the authored relation on focus without labelling every fixed classical edge a reflex', () => {
    for (const [raw, id, relation] of [
      [teenMind, 'game-rank-to-play-game', '固定联结'], [teenMind, 'real-opportunity-to-study', '固定联结'], [dogMind, 'food-to-salivate', '先天反射'],
    ]) {
      const fixture = JSON.parse(raw) as {
        nodes: { instanceId: string; nodeType: GraphNode['node_type']; 'it:action'?: { innate: boolean } }[];
        edges: { edgeId: string; sourceInstanceId: string; targetInstanceId: string; learnable: boolean; learnType: string }[];
      };
      const authored = fixture.edges.find(e => e.edgeId === id)!;
      const mapped = [authored.sourceInstanceId, authored.targetInstanceId].map((key, index) => {
        // Opportunity is an observation materialized by the command at runtime.
        const n: typeof fixture.nodes[number] | undefined = fixture.nodes.find(candidate => candidate.instanceId === key) ??
          (index === 0 && key.startsWith('obs_') ? { instanceId: key, nodeType: 'Observation' } : undefined);
        if (!n) throw new Error(`Missing authored node ${key}`);
        return { ...graphNode(key, key, 180 + 200 * index, 190), node_type: n.nodeType, action: n['it:action'] ? { innate: n['it:action'].innate, goap: false, proficiency_level: 0, selected: false } : null };
      });
      const edge = { ...edges[0], source_instance_id: mapped[0].instance_id, target_instance_id: mapped[1].instance_id, edge_id: id, learnable: authored.learnable, learn_type: authored.learnType };
      const { unmount } = render(<GraphSvg nodes={mapped} edges={[edge]} width={600} height={400}
        selectedNodeId={null} selectedEdgeId={null} highlightedEdgeIds={new Set()} onSelectNode={vi.fn()} onSelectEdge={vi.fn()} onDeselect={vi.fn()} />);
      const control = screen.getByRole('button', { name: new RegExp(`${relation}$`) });
      expect(control.querySelector('text')).toBeNull();
      fireEvent.focus(control);
      expect(control.querySelector('text')?.textContent).toBe(relation);
      unmount();
    }
  });
  it('exposes keyboard-accessible nodes and relationships without D3 DOM ownership', () => {
    const onSelectNode = vi.fn();
    const onSelectEdge = vi.fn();
    render(
      <GraphSvg
        nodes={nodes}
        edges={edges}
        width={600}
        height={400}
        selectedNodeId={null}
        selectedEdgeId={null}
        highlightedEdgeIds={new Set()}
        onSelectNode={onSelectNode}
        onSelectEdge={onSelectEdge}
        onDeselect={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Bell，/ }));
    expect(onSelectNode).toHaveBeenCalledWith('bell');
    fireEvent.keyDown(screen.getByRole('button', { name: /^从 Bell 到 Hunger/ }), { key: 'Enter' });
    expect(onSelectEdge).toHaveBeenCalledWith('bell-to-hunger');
    expect(screen.getByLabelText('放大图谱')).toBeTruthy();
    expect(screen.getByLabelText('缩小图谱')).toBeTruthy();
  });

  it('lets React pointer handlers persist an edited node position', () => {
    const onMoveNode = vi.fn();
    const { container } = render(
      <GraphSvg
        nodes={nodes}
        edges={edges}
        width={600}
        height={400}
        selectedNodeId={null}
        selectedEdgeId={null}
        highlightedEdgeIds={new Set()}
        onSelectNode={vi.fn()}
        onSelectEdge={vi.fn()}
        onDeselect={vi.fn()}
        onMoveNode={onMoveNode}
      />,
    );
    const svg = container.querySelector('svg')!;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 400,
      width: 600, height: 400, toJSON: () => ({}),
    });

    fireEvent.mouseDown(screen.getByRole('button', { name: /^Bell，/ }), { button: 0, clientX: 180, clientY: 190 });
    fireEvent.mouseMove(svg, { clientX: 230, clientY: 210 });
    fireEvent.mouseUp(svg);

    expect(onMoveNode).toHaveBeenCalledOnce();
    expect(onMoveNode.mock.calls[0][0]).toBe('bell');
    expect(onMoveNode.mock.calls[0][1]).toBeGreaterThan(180);
  });
});
