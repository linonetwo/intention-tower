import AccountTreeIcon from '@mui/icons-material/AccountTree';
import SearchIcon from '@mui/icons-material/Search';
import ViewStreamIcon from '@mui/icons-material/ViewStream';
import TuneIcon from '@mui/icons-material/Tune';
import { Box, Chip, IconButton, InputAdornment, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nodeTypeLabel, translateLabel } from '../../../i18n';
import type { NodeType, WorldCharacter, WorldEvent } from '../../../types/backend';
import { NODE_TYPE_COLORS } from './constants';
import { GraphSvg } from './GraphSvg';
import { LearningTrace, type LearningUpdate } from './LearningTrace';
import { NodeInspector } from './NodeInspector';
import type { GraphLayoutMode } from './types';
import { useFixedMindGraphLayout } from './useFixedMindGraphLayout';
import { useQuadrantLayout } from './useQuadrantLayout';

const ALL_TYPES: NodeType[] = ['Observation', 'PriorInstinct', 'Motivation', 'Action', 'Meme'];
const MODE_STORAGE_KEY = 'it:mindgraph:layout-mode:v1';

type Props = {
  character: WorldCharacter;
  levelId: string;
  recentEvents: WorldEvent[];
  graphWidth: number;
  graphHeight: number;
  mobile?: boolean;
  compact?: boolean;
};

function readLayoutMode(): GraphLayoutMode {
  if (typeof window === 'undefined') return 'network';
  return window.localStorage.getItem(MODE_STORAGE_KEY) === 'tower' ? 'tower' : 'network';
}

export function MindGraphWorkbench({
  character,
  levelId,
  recentEvents,
  graphWidth,
  graphHeight,
  mobile = false,
  compact = false,
}: Props) {
  const { t } = useTranslation();
  const graph = character.mind_graph;
  const learningUpdates = useMemo(() => recentEvents.flatMap((event) => (
    'LearningUpdated' in event && event.LearningUpdated.character_id === character.id
      ? [event.LearningUpdated as LearningUpdate] : []
  )), [character.id, recentEvents]);
  const learningPhases = useMemo(() => {
    const phases = new Map<string, LearningUpdate['phase']>();
    learningUpdates.forEach((update) => {
      if (!phases.has(update.edge_id)) phases.set(update.edge_id, update.phase);
    });
    return phases;
  }, [learningUpdates]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hiddenTypes, setHiddenTypes] = useState<Set<NodeType>>(new Set());
  const [activeOnly, setActiveOnly] = useState(false);
  const [showResources, setShowResources] = useState(false);
  const [query, setQuery] = useState('');
  const [showTools, setShowTools] = useState(false);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>(readLayoutMode);

  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem(MODE_STORAGE_KEY, layoutMode);
  }, [layoutMode]);

  useEffect(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setQuery('');
  }, [character.id]);

  const sortedNodes = useMemo(() => Object.values(graph.nodes).sort((first, second) => {
    const firstResource = first.prior_instinct?.is_resource ? 0 : 1;
    const secondResource = second.prior_instinct?.is_resource ? 0 : 1;
    if (firstResource !== secondResource) return firstResource - secondResource;
    const typeOrder: Record<NodeType, number> = { PriorInstinct: 0, Observation: 1, Motivation: 2, Action: 3, Meme: 4 };
    return typeOrder[first.node_type] - typeOrder[second.node_type] || second.value - first.value;
  }), [graph.nodes]);
  const sortedEdges = useMemo(() => Object.values(graph.edges).sort((first, second) => second.weight - first.weight), [graph.edges]);
  const compactInstinctIds = useMemo(() => {
    const linked = new Set(sortedEdges.flatMap((edge) => [edge.source_instance_id, edge.target_instance_id]));
    return new Set(sortedNodes.filter((node) => node.node_type === 'PriorInstinct' && !linked.has(node.instance_id)).map((node) => node.instance_id));
  }, [sortedNodes, sortedEdges]);

  const discoveredNodeIds = useMemo(() => {
    const discovered = new Set<string>();
    sortedNodes.forEach((node) => {
      if (!node.hidden_by_default || node.active) discovered.add(node.instance_id);
    });
    recentEvents.forEach((event) => {
      if ('NodeSpawned' in event && event.NodeSpawned.character_id === character.id) discovered.add(event.NodeSpawned.instance_id);
      if ('NodeActivated' in event && event.NodeActivated.character_id === character.id) discovered.add(event.NodeActivated.instance_id);
      if ('NodeValueChanged' in event && event.NodeValueChanged.character_id === character.id) discovered.add(event.NodeValueChanged.instance_id);
      if ('NodeDeactivated' in event && event.NodeDeactivated.character_id === character.id) discovered.add(event.NodeDeactivated.instance_id);
    });
    return discovered;
  }, [character.id, recentEvents, sortedNodes]);

  const { schemaToCell } = useQuadrantLayout();
  const layoutStorageKey = `it:mindgraph-layout:v1:${levelId}:${character.id}:${layoutMode}`;
  const {
    nodes,
    edges,
    setNodePosition,
    resetLayout,
    hasCustomLayout,
  } = useFixedMindGraphLayout(
    sortedNodes,
    sortedEdges,
    graphWidth,
    graphHeight,
    schemaToCell,
    layoutMode,
    layoutStorageKey,
  );

  const fogNodes = useMemo(() => nodes.map((node) => ({
    ...node,
    isUnknown: node.hidden_by_default && !discoveredNodeIds.has(node.instance_id),
  })), [discoveredNodeIds, nodes]);

  const hiddenNodeIds = useMemo(() => new Set(
    fogNodes
      .filter((node) => hiddenTypes.has(node.node_type) || (activeOnly && !node.active) || (!showResources && compactInstinctIds.has(node.instance_id)))
      .map((node) => node.instance_id),
  ), [activeOnly, fogNodes, hiddenTypes, showResources, compactInstinctIds]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchedNodeIds = useMemo(() => {
    if (!normalizedQuery) return null;
    return new Set(
      fogNodes
        .filter((node) => !node.isUnknown)
        .filter((node) => [
          translateLabel(node.label),
          node.schema_id,
          node.instance_id,
          nodeTypeLabel(node.node_type),
        ].some((field) => field.toLocaleLowerCase().includes(normalizedQuery)))
        .map((node) => node.instance_id),
    );
  }, [fogNodes, normalizedQuery]);

  const selectedNode = selectedNodeId ? fogNodes.find((node) => node.instance_id === selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId ? edges.find((edge) => edge.edge_id === selectedEdgeId) ?? null : null;

  const relationEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedNodeId) {
      edges.forEach((edge) => {
        if (edge.source_instance_id === selectedNodeId || edge.target_instance_id === selectedNodeId) ids.add(edge.edge_id);
      });
    }
    if (selectedEdgeId) ids.add(selectedEdgeId);
    return ids;
  }, [edges, selectedEdgeId, selectedNodeId]);

  const focusNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedNodeId) ids.add(selectedNodeId);
    edges.forEach((edge) => {
      if (selectedNodeId && (edge.source_instance_id === selectedNodeId || edge.target_instance_id === selectedNodeId)) {
        ids.add(edge.source_instance_id);
        ids.add(edge.target_instance_id);
      }
      if (selectedEdgeId === edge.edge_id) {
        ids.add(edge.source_instance_id);
        ids.add(edge.target_instance_id);
      }
    });
    return ids;
  }, [edges, selectedEdgeId, selectedNodeId]);

  const highlightedEdgeIds = useMemo(() => {
    const ids = new Set(relationEdgeIds);
    recentEvents.slice(0, 80).forEach((event) => {
      if ('EdgeWeightChanged' in event && event.EdgeWeightChanged.character_id === character.id && event.EdgeWeightChanged.new_weight > event.EdgeWeightChanged.old_weight) {
        ids.add(event.EdgeWeightChanged.edge_id);
      }
      if ('EdgeCreated' in event && event.EdgeCreated.character_id === character.id) ids.add(event.EdgeCreated.edge_id);
      if ('LearningUpdated' in event && event.LearningUpdated.character_id === character.id) ids.add(event.LearningUpdated.edge_id);
    });
    return ids;
  }, [character.id, recentEvents, relationEdgeIds]);

  useEffect(() => {
    if (selectedNodeId && hiddenNodeIds.has(selectedNodeId)) setSelectedNodeId(null);
    if (selectedEdgeId) {
      const edge = edges.find((candidate) => candidate.edge_id === selectedEdgeId);
      if (!edge || hiddenNodeIds.has(edge.source_instance_id) || hiddenNodeIds.has(edge.target_instance_id)) setSelectedEdgeId(null);
    }
  }, [edges, hiddenNodeIds, selectedEdgeId, selectedNodeId]);

  const toggleType = useCallback((type: NodeType) => {
    setHiddenTypes((previous) => {
      const next = new Set(previous);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  }, []);

  const selectNode = useCallback((id: string) => {
    setShowTools(false);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  }, []);
  const selectEdge = useCallback((id: string) => {
    setShowTools(false);
    setSelectedEdgeId(id);
    setSelectedNodeId(null);
  }, []);
  const clearSelection = useCallback(() => {
    setShowTools(false);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  }, []);

  const filters = showTools && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, p: 1.25, flexWrap: 'wrap', '& .MuiChip-clickable': { minHeight: 44, fontSize: 14 } }}>
          <TextField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('graph.search.placeholder')}
            size='small'
            inputProps={{ 'aria-label': t('graph.search.aria') }}
            InputProps={{ startAdornment: <InputAdornment position='start'><SearchIcon sx={{ fontSize: 15, color: '#718696' }} /></InputAdornment> }}
            fullWidth
            sx={{ '& .MuiInputBase-root': { minHeight: 44, fontSize: 16 } }}
          />
          <Chip
            clickable
            aria-pressed={activeOnly}
            color={activeOnly ? 'success' : 'default'}
            label={t('graph.filter.activeOnly')}
            onClick={() => setActiveOnly((value) => !value)}
          />
          {ALL_TYPES.map((type) => {
            const hidden = hiddenTypes.has(type);
            return (
              <Tooltip key={type} title={hidden ? t('graph.filter.show', { type: nodeTypeLabel(type) }) : t('graph.filter.hide', { type: nodeTypeLabel(type) })}>
                <Chip
                  clickable
                  onClick={() => toggleType(type)}
                  label={nodeTypeLabel(type)}
                  size='small'
                  aria-pressed={!hidden}
                  sx={{ textDecoration: hidden ? 'line-through' : 'none', bgcolor: hidden ? '#eee5d4' : NODE_TYPE_COLORS[type], color: '#443627' }}
                />
              </Tooltip>
            );
          })}
          {matchedNodeIds !== null && (
            <Typography sx={{ fontSize: 14, color: matchedNodeIds.size > 0 ? '#356578' : '#9a453a' }}>
              {t('graph.search.results', { count: matchedNodeIds.size })}
            </Typography>
          )}
          <Typography sx={{ fontSize: 14 }}>{t('graph.pan.hint')}</Typography>
        </Box>
  );
  return (
    <Box data-testid='mind-graph-workbench' sx={{ height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: '#fff8e8' }}>
      <Box sx={{ px: 1.25, py: 0.75, color: '#594733', maxHeight: '38%', overflowY: 'auto' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: compact ? 0.5 : 1, flexWrap: 'wrap', pr: 5 }}>
          <Typography noWrap sx={{ fontSize: 16, fontWeight: 750 }}>
            {t('graph.title', { name: translateLabel(character.label) })}
          </Typography>
          <ToggleButtonGroup exclusive size='small' value={layoutMode}
            onChange={(_, next: GraphLayoutMode | null) => next && setLayoutMode(next)}
            aria-label={t('graph.layout.aria')}
            sx={{ bgcolor: '#f2e8d5', '& .MuiToggleButton-root': { minHeight: 44, border: 0, fontSize: 14, gap: 0.6, color: '#594733', '&.Mui-selected': { bgcolor: '#dbe7d2', color: '#314e35' } } }}>
            <ToggleButton value='network'><AccountTreeIcon fontSize="small" />{t('graph.layout.network')}</ToggleButton>
            <ToggleButton value='tower'><ViewStreamIcon fontSize="small" />{t('graph.layout.tower')}</ToggleButton>
          </ToggleButtonGroup>
          <Typography sx={{ fontSize: 14 }}>{t(`graph.layout.${layoutMode}Hint`)}</Typography>
        </Box>
        {compactInstinctIds.size > 0 && (
          <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center', flexWrap: 'wrap' }}>
            {fogNodes.filter((node) => compactInstinctIds.has(node.instance_id) && !node.isUnknown).map((node) => (
              <Chip key={node.instance_id} title={nodeTypeLabel(node.node_type)} label={`${translateLabel(node.label)} ${node.value.toFixed(2)}`} size='small'
                sx={{ fontSize: 14, color: '#674977', bgcolor: 'transparent', fontVariantNumeric: 'tabular-nums', '& .MuiChip-label': { px: .35 } }} />
            ))}
            <Chip clickable data-testid='graph-toggle-resources' size='small' onClick={() => setShowResources((value) => !value)}
              label={t(showResources ? 'graph.resources.hide' : 'graph.resources.show')} sx={{ minHeight: 44, fontSize: 14 }} />
          </Box>
        )}
      </Box>
      <LearningTrace updates={learningUpdates.slice(0, 3)} nodes={fogNodes} />

      <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <GraphSvg
          filterButton={<Tooltip title={t('graph.tools')}><IconButton aria-label={t('graph.tools')} aria-expanded={showTools}
            color={showTools || normalizedQuery || activeOnly || hiddenTypes.size ? 'primary' : 'default'}
            onClick={() => setShowTools(value => !value)}><TuneIcon /></IconButton></Tooltip>}
          filters={filters}
          nodes={fogNodes}
          edges={edges}
          width={graphWidth}
          height={graphHeight}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          highlightedEdgeIds={highlightedEdgeIds}
          learningPhases={learningPhases}
          hiddenNodeIds={hiddenNodeIds}
          focusNodeIds={focusNodeIds}
          matchedNodeIds={matchedNodeIds}
          onSelectNode={selectNode}
          onSelectEdge={selectEdge}
          onDeselect={clearSelection}
          onMoveNode={setNodePosition}
          onResetLayout={resetLayout}
          canResetLayout={hasCustomLayout}
        />
        {(selectedNode || selectedEdge) && !mobile && (
          <NodeInspector
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            nodes={fogNodes}
            edges={edges}
            learningUpdates={learningUpdates}
            onSelectNode={selectNode}
            onSelectEdge={selectEdge}
            onClose={clearSelection}
          />
        )}
        {(selectedNode || selectedEdge) && mobile && (
          <Box sx={{ position: 'absolute', zIndex: 3, left: 0, right: 0, bottom: 0, height: 'min(100%, 52dvh, 390px)' }}>
            <NodeInspector
              variant='drawer'
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              nodes={fogNodes}
              edges={edges}
              learningUpdates={learningUpdates}
              onSelectNode={selectNode}
              onSelectEdge={selectEdge}
              onClose={clearSelection}
            />
          </Box>
        )}
      </Box>
    </Box>
  );
}
