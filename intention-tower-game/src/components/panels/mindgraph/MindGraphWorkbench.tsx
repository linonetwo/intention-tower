import TuneIcon from '@mui/icons-material/Tune';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nodeTypeLabel, translateLabel } from '../../../i18n';
import type { NodeType, WorldCharacter, WorldEvent } from '../../../types/backend';
import { graphNodeLabel, NODE_TYPE_COLORS } from './constants';
import { GraphSvg } from './GraphSvg';
import { graphChanges, LearningTrace } from './LearningTrace';
import { NodeInspector } from './NodeInspector';
import { useFixedMindGraphLayout } from './useFixedMindGraphLayout';
import { schemaToCell } from './useQuadrantLayout';

const ALL_TYPES: NodeType[] = ['Observation', 'PriorInstinct', 'Motivation', 'Action', 'Meme'];
const NO_EVENTS: WorldEvent[] = [];
type Props = {
  character: WorldCharacter;
  levelId: string;
  recentEvents: WorldEvent[];
  currentEvents?: WorldEvent[];
  graphWidth: number;
  graphHeight: number;
  mobile?: boolean;
  compact?: boolean;
};

export function MindGraphWorkbench(props: Props) {
  return <Workbench key={`${props.levelId}:${props.character.id}`} {...props} />;
}

function Workbench({ character, levelId, recentEvents, currentEvents = NO_EVENTS,
  graphWidth, graphHeight, mobile = false, compact = false }: Props) {
  const { t, i18n } = useTranslation();
  const graph = character.mind_graph;
  const now = useMemo(() => graphChanges(currentEvents, character.id), [currentEvents, character.id]);
  const history = useMemo(() => recentEvents.flatMap(event =>
    'LearningUpdated' in event && event.LearningUpdated.character_id === character.id ? [event.LearningUpdated] : []
  ), [recentEvents, character.id]);
  const [selected, select] = useState<{ node?: string; edge?: string }>({});
  const [hiddenTypes, setHiddenTypes] = useState<Set<NodeType>>(new Set());
  const [activeOnly, setActiveOnly] = useState(false);
  const [showResources, setShowResources] = useState(false);
  const [query, setQuery] = useState('');
  const [showTools, setShowTools] = useState(false);
  const [plotHeight, setPlotHeight] = useState(0);
  const discovered = useMemo(() => {
    const ids = new Set(now.nodes.keys());
    for (const event of recentEvents) {
      const node = 'NodeSpawned' in event ? event.NodeSpawned : 'NodeActivated' in event ? event.NodeActivated
        : 'NodeDeactivated' in event ? event.NodeDeactivated : 'NodeValueChanged' in event ? event.NodeValueChanged : null;
      if (node?.character_id === character.id) ids.add(node.instance_id);
    }
    return ids;
  }, [character.id, recentEvents, now]);
  const links = useMemo(() => Object.values(graph.edges), [graph.edges]);
  const { resources, concepts } = useMemo(() => {
    const linked = new Set(links.flatMap(edge => [edge.source_instance_id, edge.target_instance_id]));
    const all = Object.values(graph.nodes).map(node => ({
      ...node, isUnknown: node.hidden_by_default && !node.active && !discovered.has(node.instance_id),
    }));
    const resources = all.filter(n => n.node_type === 'PriorInstinct' && !linked.has(n.instance_id));
    const concepts = all.filter(n => (showResources || !resources.includes(n))
      && (n.active || n.strength > 0 || linked.has(n.instance_id) || now.nodes.has(n.instance_id) || n.isUnknown));
    return { resources, concepts };
  }, [graph.nodes, links, discovered, showResources, now]);

  const { nodes, edges, canvasHeight, setNodePosition, resetLayout, hasCustomLayout } = useFixedMindGraphLayout(
    concepts, links, graphWidth, compact && plotHeight > 0 && plotHeight < 145 ? plotHeight : graphHeight,
    schemaToCell, `it:mindgraph-layout:v2:${levelId}:${character.id}`,
  );
  const hidden = new Set(nodes.filter(n => hiddenTypes.has(n.node_type) || (activeOnly && !n.active)).map(n => n.instance_id));
  const visibleEdges = edges.filter(e => !hidden.has(e.source) && !hidden.has(e.target));
  const selectedNode = nodes.find(n => n.instance_id === selected.node && !hidden.has(n.instance_id)) ?? null;
  const selectedEdge = visibleEdges.find(e => e.edge_id === selected.edge) ?? null;
  const search = query.trim().toLocaleLowerCase(i18n.language);
  const matches = search ? new Set(nodes.filter(n => !n.isUnknown && !hidden.has(n.instance_id)
    && [graphNodeLabel(n), n.schema_id, n.instance_id, nodeTypeLabel(n.node_type)]
      .some(value => value.toLocaleLowerCase(i18n.language).includes(search))).map(n => n.instance_id)) : null;

  function choose(next: typeof selected) {
    setShowTools(false);
    select(next);
  }
  const selectNode = (node: string) => choose({ node });
  const selectEdge = (edge: string) => choose({ edge });
  const clear = () => choose({});
  const stacked = mobile || compact || graphWidth < 460;
  const inspecting = Boolean(selectedNode || selectedEdge);
  const trace = now.learning.length ? now.learning : history;
  const dopamine = resources.find(n => n.schema_id === 'it:concept/dopamine' && !n.isUnknown);
  const badges = resources.length > 0 && <>
    <Chip clickable data-testid="graph-toggle-resources" size="small" aria-pressed={showResources}
      label={t(showResources ? 'graph.resources.hide' : 'graph.resources.show')}
      onClick={() => setShowResources(!showResources)} sx={{ color: '#593b62', bgcolor: '#efe3f0' }} />
    {resources.filter(n => !n.isUnknown && (!compact || n !== dopamine)).map(n => <span key={n.instance_id}>{graphNodeLabel(n)} {n.value.toFixed(2)}</span>)}
  </>;
  const filters = showTools && (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: .75, px: 1, flexWrap: 'wrap', overflowY: 'auto', maxHeight: '36%', flexShrink: 0,
      whiteSpace: 'nowrap', minHeight: 50, '& > *': { flexShrink: 0 }, '& .MuiChip-clickable': { height: 40 } }}>
      {compact && badges}
      <TextField value={query} onChange={e => setQuery(e.target.value)} placeholder={t('graph.search.placeholder')}
        size="small" inputProps={{ 'aria-label': t('graph.search.aria') }} sx={{ width: 172 }} />
      {matches && <Typography sx={{ fontSize: 14 }}>{t('graph.search.results', { count: matches.size })}</Typography>}
      <Chip clickable aria-pressed={activeOnly} color={activeOnly ? 'success' : 'default'}
        label={t('graph.filter.activeOnly')} onClick={() => setActiveOnly(!activeOnly)} />
      {ALL_TYPES.map(type => {
        const off = hiddenTypes.has(type);
        return <Chip key={type} clickable aria-pressed={!off} label={nodeTypeLabel(type)}
          title={t(off ? 'graph.filter.show' : 'graph.filter.hide', { type: nodeTypeLabel(type) })}
          sx={{ textDecoration: off ? 'line-through' : 'none', bgcolor: off ? '#eee5d4' : NODE_TYPE_COLORS[type] }}
          onClick={() => {
            const next = new Set(hiddenTypes);
            if (off) next.delete(type); else next.add(type);
            setHiddenTypes(next);
          }} />;
      })}
      <Typography sx={{ fontSize: 14, whiteSpace: 'normal', maxWidth: '100%' }}>{t('graph.pan.hint')}</Typography>
    </Box>
  );
  return <Box data-testid="mind-graph-workbench" data-compact={compact} sx={{
    height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: '#fff8e8', color: '#594733',
  }}>
    {!compact && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, pr: 7,
      minHeight: 52, whiteSpace: 'nowrap', overflowX: 'auto', flexShrink: 0, fontSize: 14 }}>
      <strong>{t('graph.title', { name: translateLabel(character.label) })}</strong>
      <span style={{ color: '#196e52' }}>＋ {t('graph.relation.Excitatory')}</span>
      <span style={{ color: '#a23333' }}>− {t('graph.relation.Inhibitory')}</span>
      {badges}
    </Box>}
    {filters}
    <Box sx={{ display: 'flex', flexDirection: stacked ? 'column' : 'row', flex: 1, minHeight: 0 }}>
      <GraphSvg nodes={nodes} edges={visibleEdges} width={graphWidth} height={graphHeight}
        canvasHeight={canvasHeight} compact={compact} onPlotHeight={compact ? setPlotHeight : undefined}
        selectedNodeId={selectedNode?.instance_id ?? null} selectedEdgeId={selectedEdge?.edge_id ?? null}
        highlightedEdgeIds={now.edges} learningPhases={now.phases} nodeChanges={now.nodes}
        hiddenNodeIds={hidden} matchedNodeIds={matches}
        onSelectNode={selectNode} onSelectEdge={selectEdge} onDeselect={clear}
        onMoveNode={setNodePosition} onResetLayout={resetLayout} canResetLayout={hasCustomLayout}
        filterButton={<Tooltip title={t('graph.tools')}><IconButton aria-label={t('graph.tools')} aria-expanded={showTools}
          color={showTools || search || activeOnly || hiddenTypes.size ? 'primary' : 'default'}
          onClick={() => { select({}); setShowTools(!showTools); }}><TuneIcon /></IconButton></Tooltip>}
        badges={compact && dopamine && <strong style={{ marginLeft: 'auto', paddingRight: 10, fontVariantNumeric: 'tabular-nums' }}>
          {graphNodeLabel(dopamine)} {dopamine.value.toFixed(2)}
        </strong>}
      />
      {inspecting && <NodeInspector variant={stacked ? 'drawer' : 'side'}
        selectedNode={selectedNode} selectedEdge={selectedEdge} nodes={nodes} edges={visibleEdges}
        learningUpdates={history} onSelectNode={selectNode} onSelectEdge={selectEdge} onClose={clear} />}
    </Box>
    {(now.learning.length > 0 || !stacked || (!inspecting && !showTools)) &&
      <LearningTrace compact={compact} current={!!now.learning.length} updates={trace.slice(0, 1)} nodes={nodes} />}
  </Box>;
}
