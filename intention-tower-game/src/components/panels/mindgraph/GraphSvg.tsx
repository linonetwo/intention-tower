import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nodeTypeLabel } from '../../../i18n';
import type { NodeType } from '../../../types/backend';
import { graphNodeLabel, NODE_TYPE_COLORS, relationLabel, VIRTUAL_NODE } from './constants';
import type { GraphEdge, GraphNode, NodeChange } from './types';

type Props = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  highlightedEdgeIds: Set<string>;
  learningPhases?: Map<string, 'created' | 'reinforced' | 'extinguished'>;
  compact?: boolean;
  canvasHeight?: number;
  onPlotHeight?: (height: number) => void;
  nodeChanges?: Map<string, NodeChange>;
  hiddenNodeIds?: Set<string>;
  matchedNodeIds?: Set<string> | null;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string) => void;
  onDeselect: () => void;
  onMoveNode?: (nodeId: string, x: number, y: number) => void;
  onResetLayout?: () => void;
  canResetLayout?: boolean;
  filterButton?: React.ReactNode;
  badges?: React.ReactNode;
};

type Viewport = { tx: number; ty: number; scale: number };
type Point = { x: number; y: number };

const EMPTY_SET = new Set<string>();

function shortLabel(label: string, available: number) {
  let text = '', size = 0;
  for (const letter of label) {
    size += letter.charCodeAt(0) > 255 ? 1 : /[MW@]/.test(letter) ? .95 : .58;
    if (size > available) return text.slice(0, -1).trimEnd() + '…';
    text += letter;
  }
  return text;
}

function edgeMotionConfig(edge: GraphEdge) {
  const isIncrease = edge.polarity === 'Excitatory';
  const strength = Math.max(0.05, Math.min(1, Math.abs(edge.weight)));
  return {
    color: isIncrease ? '#157454' : '#ba3d3b',
    duration: `${(1.7 - strength * 1.25).toFixed(2)}s`,
    width: 1.4 + strength * 1.4,
    opacity: 0.52 + strength * 0.38,
  };
}

function nodeGlyph(nodeType: NodeType) {
  switch (nodeType) {
    case 'Observation': return '◎';
    case 'PriorInstinct': return '◈';
    case 'Motivation': return '▲';
    case 'Action': return '▶';
    case 'Meme': return 'μ';
  }
}

function curveForEdge(source: GraphNode, target: GraphNode, parallel: number) {
  if (source.instance_id === target.instance_id) {
    const radius = source.r;
    return {
      path: `M ${source.x - radius * 0.7} ${source.y - radius * 0.7} C ${source.x - radius * 2.8} ${source.y - radius * 3.6}, ${source.x + radius * 2.8} ${source.y - radius * 3.6}, ${source.x + radius * 0.7} ${source.y - radius * 0.7 - 5}`,
      label: { x: source.x, y: source.y - radius * 2.8 },
    };
  }
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  if (source.r === 13 && Math.abs(dy) < 2 && Math.abs(dx) > 110) {
    const sign = Math.sign(dx);
    const middle = (source.x + target.x) / 2;
    const top = Math.max(5, source.y - 52 - parallel * 8);
    return {
      path: `M ${source.x + sign * 11} ${source.y - 15} Q ${middle} ${top} ${target.x - sign * 15} ${target.y - 16}`,
      label: { x: middle, y: (source.y - 15 + top) / 2 },
    };
  }
  const length = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / length;
  const uy = dy / length;
  const start = { x: source.x + ux * (source.r + 2), y: source.y + uy * (source.r + 2) };
  // An upward link enters from below the caption. Keep its arrowhead
  // outside the text halo rather than painting it behind the name.
  const gap = uy < -.65 ? Math.max(target.r + 8, Math.min((target.r + 27) / -uy, length - source.r - 20)) : target.r + 8;
  const end = { x: target.x - ux * gap, y: target.y - uy * gap };
  // Bend to the local right: reciprocal arrows take opposite sides.
  const bend = Math.min(58, length * .18) + parallel * 26;
  const control = {
    x: (start.x + end.x) / 2 - uy * bend,
    y: (start.y + end.y) / 2 + ux * bend,
  };
  const label = {
    x: (start.x + 2 * control.x + end.x) / 4,
    y: (start.y + 2 * control.y + end.y) / 4,
  };
  return { path: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`, label };
}

function renderedGeometry(svg: SVGSVGElement, width: number, height: number) {
  const rect = svg.getBoundingClientRect();
  const renderedScale = Math.min(rect.width / width, rect.height / height);
  return {
    rect,
    renderedScale,
    offsetX: (rect.width - width * renderedScale) / 2,
    offsetY: (rect.height - height * renderedScale) / 2,
  };
}

export function GraphSvg({
  nodes,
  edges,
  width: layoutWidth,
  height: layoutHeight,
  canvasHeight = layoutHeight,
  onPlotHeight,
  compact = false,
  selectedNodeId,
  selectedEdgeId,
  highlightedEdgeIds,
  learningPhases = new Map(),
  nodeChanges = new Map(),
  hiddenNodeIds = EMPTY_SET,
  matchedNodeIds = null,
  onSelectNode,
  onSelectEdge,
  onDeselect,
  onMoveNode,
  onResetLayout,
  canResetLayout = false,
  filterButton,
  badges,
}: Props) {
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [{ width, height }, resize] = useState({ width: layoutWidth, height: layoutHeight });
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      if (width && height) {
        resize({ width, height });
        onPlotHeight?.(height);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [onPlotHeight]);
  const prefix = useId().replace(/:/g, '');
  const pinchRef = useRef<{ startDistance: number; startScale: number } | null>(null);
  const panRef = useRef<{ startClientX: number; startClientY: number; startTx: number; startTy: number } | null>(null);
  const touchPanRef = useRef<{ startClientX: number; startClientY: number; startTx: number; startTy: number } | null>(null);
  const nodeDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    last: Point;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef<string | null>(null);
  const [livePositions, setLivePositions] = useState<Record<string, Point>>({});
  const [focusedEdgeId, setFocusedEdgeId] = useState<string | null>(null);
  const [hoveredNodeId, hoverNode] = useState<string | null>(null);
  const [hoveredEdgeId, hoverEdge] = useState<string | null>(null);

  useEffect(() => {
    setLivePositions((previous) => {
      let changed = false;
      const next = { ...previous };
      nodes.forEach((node) => {
        const live = next[node.instance_id];
        if (live && Math.hypot(live.x - node.x, live.y - node.y) < 0.75) {
          delete next[node.instance_id];
          changed = true;
        }
      });
      return changed ? next : previous;
    });
  }, [nodes]);

  const renderedNodes = useMemo(
    () => nodes.map((node) => ({ ...node, ...(livePositions[node.instance_id] ?? {}) })),
    [nodes, livePositions],
  );
  const visibleNodes = useMemo(
    () => renderedNodes.filter(node => !hiddenNodeIds.has(node.instance_id)),
    [renderedNodes, hiddenNodeIds],
  );
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.instance_id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => edges.filter((edge) => visibleNodeIds.has(edge.source_instance_id) && visibleNodeIds.has(edge.target_instance_id)),
    [edges, visibleNodeIds],
  );
  const nodeMap = useMemo(() => new Map(visibleNodes.map((node) => [node.instance_id, node])), [visibleNodes]);
  const activeEdge = hoveredEdgeId ?? (hoveredNodeId ? null : focusedEdgeId ?? (selectedNodeId ? null : selectedEdgeId));
  const activeNode = activeEdge ? null : hoveredNodeId ?? selectedNodeId;
  const focusNodeIds = new Set<string>();
  const related = new Set<string>();
  if (activeNode && nodeMap.has(activeNode)) focusNodeIds.add(activeNode);
  const parallel = new Map<string, number>();
  const lanes = new Map<string, number>();
  for (const edge of visibleEdges) {
    const key = JSON.stringify([edge.source_instance_id, edge.target_instance_id]);
    const lane = lanes.get(key) ?? 0;
    parallel.set(edge.edge_id, lane);
    lanes.set(key, lane + 1);
    if (edge.edge_id === activeEdge || edge.source_instance_id === activeNode || edge.target_instance_id === activeNode) {
      related.add(edge.edge_id);
      focusNodeIds.add(edge.source_instance_id);
      focusNodeIds.add(edge.target_instance_id);
    }
  }
  const sharedLabels = new Set<string>();
  const firstType = new Map<string, NodeType>();
  for (const node of visibleNodes) {
    if (node.isUnknown) continue;
    const label = graphNodeLabel(node);
    if (firstType.has(label) && firstType.get(label) !== node.node_type) sharedLabels.add(label);
    else firstType.set(label, node.node_type);
  }

  const singleRow = visibleNodes[0]?.r === 13;
  const clusterVisuals = useMemo(() => {
    const groups = new Map<string, GraphNode[]>();
    visibleNodes.forEach((node) => {
      if (!node.cluster_id.startsWith('layer:')) return;
      const group = groups.get(node.cluster_id) ?? [];
      group.push(node);
      groups.set(node.cluster_id, group);
    });
    return [...groups.entries()].map(([id, members]) => {
      const layer = Number(id.slice(6));
      const label = t(['graph.cluster.physical', 'graph.cluster.social', 'graph.cluster.cultural'][layer]);
      const y = Math.min(...members.map(n => n.y - n.r)) - 23;
      const x = Math.min(...visibleNodes.map(n => n.x - (n.r <= 16 ? 48 : 67)));
      return { id, x, y, label, layer };
    });
  }, [visibleNodes, t]);

  const fitView = useMemo<Viewport>(() => {
    if (visibleNodes.length === 0) return { tx: 0, ty: 0, scale: 1 };
    if (visibleNodes[0].r === 13) return { tx: 0, ty: 0, scale: width / layoutWidth };
    const minX = Math.min(...visibleNodes.map(node => node.x - (node.r <= 16 ? 52 : 71)));
    const maxX = Math.max(...visibleNodes.map(node => node.x + (node.r <= 16 ? 52 : 71)));
    const minY = Math.min(...visibleNodes.map(node => node.y - node.r - 36));
    const maxY = Math.max(...visibleNodes.map(node => node.y + node.r + 26));
    const contentWidth = Math.max(1, maxX - minX);
    const contentHeight = Math.max(1, maxY - minY);
    const scale = Math.min(1.35, width / contentWidth, height / contentHeight);
    return {
      scale,
      tx: width / 2 - ((minX + maxX) / 2) * scale,
      ty: height / 2 - ((minY + maxY) / 2) * scale,
    };
  }, [visibleNodes, width, height, layoutWidth]);
  const [viewport, setViewport] = useState<Viewport>(fitView);
  const topologyKey = useMemo(
    () => `${width}:${height}:${layoutWidth}:${canvasHeight}:${visibleNodes.map(n => n.instance_id).sort().join('|')}`,
    [visibleNodes, width, height, layoutWidth, canvasHeight],
  );
  const previousTopologyKey = useRef('');
  useLayoutEffect(() => {
    if (previousTopologyKey.current !== topologyKey) {
      previousTopologyKey.current = topologyKey;
      const scale = compact && visibleNodes.length <= 4 ? fitView.scale : Math.max(compact ? .76 : .84, fitView.scale);
      const pair = visibleEdges.find(e => e.edge_id === selectedEdgeId)
        ?? visibleEdges.find(e => highlightedEdgeIds.has(e.edge_id));
      const observed = visibleNodes.find(n => n.node_type === 'Observation' && nodeChanges.has(n.instance_id));
      const center = (height / 2 - fitView.ty) / fitView.scale;
      const target = visibleNodes.find(n => n.instance_id === selectedNodeId)?.y
        ?? (pair ? (nodeMap.get(pair.source_instance_id)!.y + nodeMap.get(pair.target_instance_id)!.y) / 2
          : observed?.y ?? center);
      const spare = Math.max(0, (height / fitView.scale - height / scale) / 2);
      setViewport(scale === fitView.scale ? fitView : {
        scale, tx: width / 2 + (fitView.tx - width / 2) * scale / fitView.scale,
        ty: height / 2 - Math.max(center - spare, Math.min(target, center + spare)) * scale,
      });
    }
  }, [topologyKey, fitView, height, width, compact, visibleNodes, visibleEdges, nodeMap, selectedNodeId, selectedEdgeId, highlightedEdgeIds, nodeChanges]);

  const clampScale = (scale: number) => Math.max(0.18, Math.min(4.5, scale));
  const zoom = (factor: number) => setViewport(current => {
    const scale = clampScale(current.scale * factor);
    return {
      scale,
      tx: width / 2 + (current.tx - width / 2) * scale / current.scale,
      ty: height / 2 + (current.ty - height / 2) * scale / current.scale,
    };
  });
  const graphPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: width / 2, y: height / 2 };
    const geometry = renderedGeometry(svg, width, height);
    const canvasX = (clientX - geometry.rect.left - geometry.offsetX) / geometry.renderedScale;
    const canvasY = (clientY - geometry.rect.top - geometry.offsetY) / geometry.renderedScale;
    return {
      x: Math.max(18, Math.min(layoutWidth - 18, (canvasX - viewport.tx) / viewport.scale)),
      y: Math.max(18, Math.min(canvasHeight - 18, (canvasY - viewport.ty) / viewport.scale)),
    };
  }, [height, viewport, width, layoutWidth, canvasHeight]);

  const handleWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    const svg = svgRef.current;
    if (!svg) return;
    const geometry = renderedGeometry(svg, width, height);
    const cursorX = (event.clientX - geometry.rect.left - geometry.offsetX) / geometry.renderedScale;
    const cursorY = (event.clientY - geometry.rect.top - geometry.offsetY) / geometry.renderedScale;
    const factor = event.deltaY > 0 ? 0.9 : 1.11;
    setViewport((current) => {
      const scale = clampScale(current.scale * factor);
      const ratio = scale / current.scale;
      return {
        scale,
        tx: cursorX - (cursorX - current.tx) * ratio,
        ty: cursorY - (cursorY - current.ty) * ratio,
      };
    });
  }, [height, width]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const updateDraggedNode = (clientX: number, clientY: number) => {
    const drag = nodeDragRef.current;
    if (!drag) return false;
    const next = graphPoint(clientX, clientY);
    drag.last = next;
    drag.moved ||= Math.hypot(clientX - drag.startClientX, clientY - drag.startClientY) > 3;
    setLivePositions((positions) => ({ ...positions, [drag.id]: next }));
    return true;
  };

  const finishNodeDrag = () => {
    const drag = nodeDragRef.current;
    if (!drag) return;
    if (drag.moved) {
      suppressClickRef.current = drag.id;
      onMoveNode?.(drag.id, drag.last.x, drag.last.y);
    }
    nodeDragRef.current = null;
    setLivePositions({});
  };

  const handleMouseMove: React.MouseEventHandler<SVGSVGElement> = (event) => {
    if (updateDraggedNode(event.clientX, event.clientY)) return;
    const pan = panRef.current;
    if (!pan || !svgRef.current) return;
    const { renderedScale } = renderedGeometry(svgRef.current, width, height);
    setViewport((current) => ({
      ...current,
      tx: pan.startTx + (event.clientX - pan.startClientX) / renderedScale,
      ty: pan.startTy + (event.clientY - pan.startClientY) / renderedScale,
    }));
  };

  const finishMouseInteraction = () => {
    finishNodeDrag();
    panRef.current = null;
  };

  const touchDistance = (touches: React.TouchList) => touches.length < 2
    ? 0
    : Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

  const handleTouchStart: React.TouchEventHandler<SVGSVGElement> = (event) => {
    if (event.touches.length === 2) {
      nodeDragRef.current = null;
      setLivePositions({});
      pinchRef.current = { startDistance: touchDistance(event.touches), startScale: viewport.scale };
      touchPanRef.current = null;
    } else if (event.touches.length === 1 && !nodeDragRef.current) {
      const touch = event.touches[0];
      touchPanRef.current = {
        startClientX: touch.clientX,
        startClientY: touch.clientY,
        startTx: viewport.tx,
        startTy: viewport.ty,
      };
    }
  };

  const handleTouchMove: React.TouchEventHandler<SVGSVGElement> = (event) => {
    if (event.touches.length === 1 && nodeDragRef.current) {
      event.preventDefault();
      updateDraggedNode(event.touches[0].clientX, event.touches[0].clientY);
      return;
    }
    if (event.touches.length === 2 && pinchRef.current) {
      event.preventDefault();
      const ratio = touchDistance(event.touches) / Math.max(1, pinchRef.current.startDistance);
      setViewport((current) => ({ ...current, scale: clampScale(pinchRef.current!.startScale * ratio) }));
      return;
    }
    const pan = touchPanRef.current;
    if (event.touches.length === 1 && pan && svgRef.current) {
      event.preventDefault();
      const { renderedScale } = renderedGeometry(svgRef.current, width, height);
      setViewport((current) => ({
        ...current,
        tx: pan.startTx + (event.touches[0].clientX - pan.startClientX) / renderedScale,
        ty: pan.startTy + (event.touches[0].clientY - pan.startClientY) / renderedScale,
      }));
    }
  };

  const handleTouchEnd: React.TouchEventHandler<SVGSVGElement> = (event) => {
    if (event.touches.length < 2) pinchRef.current = null;
    if (event.touches.length === 0) {
      finishNodeDrag();
      touchPanRef.current = null;
    }
  };

  const transform = `translate(${viewport.tx}, ${viewport.ty}) scale(${viewport.scale})`;
  const hasFocus = focusNodeIds.size > 0;

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', bgcolor: '#fffaf0', overflow: 'hidden' }}>
      <svg
        ref={svgRef}
        width='100%'
        height='100%'
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio='xMidYMid meet'
        onMouseDown={(event) => {
          if (event.button !== 0 || nodeDragRef.current) return;
          panRef.current = {
            startClientX: event.clientX,
            startClientY: event.clientY,
            startTx: viewport.tx,
            startTy: viewport.ty,
          };
        }}
        onMouseMove={handleMouseMove}
        onMouseUp={finishMouseInteraction}
        onMouseLeave={() => { finishMouseInteraction(); hoverNode(null); hoverEdge(null); }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={onDeselect}
        style={{
          display: 'block', flex: 1, minHeight: 0,
          background: 'radial-gradient(circle at 48% 44%, #fffaf0 0%, #f7efdc 54%, #ebddc0 100%)',
          cursor: panRef.current ? 'grabbing' : 'grab',
          touchAction: 'none',
        }}
        aria-label={t('graph.canvas.aria')}
      >
        <style>{`
          .edge-flow { animation: graph-dash-flow linear infinite; }
          @keyframes graph-dash-flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -24; } }
          .graph-node, .graph-edge { transition: opacity 120ms; }
          .graph-node:focus-visible > .node-focus { stroke: white; stroke-width: 3.5px; }
          .graph-edge:focus-visible > .edge-visible { stroke-width: 5px; }
          @media (prefers-reduced-motion: reduce) { .edge-flow { animation: none; } .graph-node, .graph-edge { transition: none; } }
        `}</style>
        <defs>
          <linearGradient id={`${prefix}-shine`} x2="0" y2="1">
            <stop stopColor="white" stopOpacity=".52" />
            <stop offset=".55" stopColor="white" stopOpacity="0" />
            <stop offset="1" stopColor="#503219" stopOpacity=".12" />
          </linearGradient>
          <marker id={`${prefix}-arrow-excite`} viewBox='0 0 10 10' refX='9' refY='5' markerUnits="userSpaceOnUse" markerWidth='11' markerHeight='11' orient='auto'>
            <path d='M 0 0 L 10 5 L 0 10 z' fill='#157454' />
          </marker>
          <marker id={`${prefix}-arrow-inhibit`} viewBox='0 0 10 10' refX='9' refY='5' markerUnits="userSpaceOnUse" markerWidth='11' markerHeight='11' orient='auto'>
            <path d='M 0 0 L 10 5 L 0 10 z' fill='#ba3d3b' />
          </marker>
        </defs>

        <g transform={transform}>
          {!singleRow && clusterVisuals.map((cluster) => (
            <g key={cluster.id} data-cluster={cluster.id} pointerEvents="none" transform={`translate(0 ${cluster.y})`}>
              <rect x={cluster.x} y={-10} width={96} height={20} rx={10} fill={['#e1ecd6', '#f7dfce', '#dce9f6'][cluster.layer]} />
              <text x={cluster.x + 48} y={5} textAnchor="middle" fill="#4e483d" fontSize={14} fontWeight={700}>{cluster.label}</text>
            </g>
          ))}

          {visibleEdges.map((edge) => {
            const source = nodeMap.get(edge.source_instance_id);
            const target = nodeMap.get(edge.target_instance_id);
            if (!source || !target) return null;
            const motion = edgeMotionConfig(edge);
            const phase = learningPhases.get(edge.edge_id);
            const geometry = curveForEdge(source, target, parallel.get(edge.edge_id) ?? 0);
            const selected = selectedEdgeId === edge.edge_id;
            const highlighted = highlightedEdgeIds.has(edge.edge_id);
            const adjacent = related.has(edge.edge_id);
            const focusDimmed = hasFocus && !adjacent;
            const searchDimmed = matchedNodeIds !== null
              && !matchedNodeIds.has(source.instance_id)
              && !matchedNodeIds.has(target.instance_id);
            const dimmed = focusDimmed || (!adjacent && searchDimmed);
            const showLabel = edge.edge_id === activeEdge;
            const relation = relationLabel(edge, target);
            const phaseLabel = edge.learnable && phase ? t(`graph.learning.${phase}`) : relation;
            const sign = edge.polarity === 'Excitatory' ? '+' : '−';
            const name = (n: GraphNode) => n.isUnknown ? t('graph.unknown') : graphNodeLabel(n);
            const edgeName = `${t('graph.edge.aria', { source: name(source), target: name(target), weight: sign + Math.abs(edge.weight).toFixed(2) })} · ${t(`graph.relation.${edge.polarity}`)} · ${relation}`;
            const label = selected ? `${sign}${Math.abs(edge.weight).toFixed(2)} · ${phaseLabel}` : phaseLabel;
            const relationLabelWidth = Math.max(48, [...label].reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? 14 : 7), 16));
            return (
              <g
                key={edge.edge_id}
                className='graph-edge'
                data-current={highlighted}
                data-phase={phase}
                data-adjacent={adjacent}
                data-polarity={edge.polarity}
                aria-pressed={selected}
                role='button'
                tabIndex={0}
                aria-label={edgeName}
                onFocus={() => setFocusedEdgeId(edge.edge_id)}
                onMouseEnter={() => hoverEdge(edge.edge_id)}
                onMouseLeave={() => hoverEdge(null)}
                onBlur={() => setFocusedEdgeId(null)}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onSelectEdge(edge.edge_id); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectEdge(edge.edge_id);
                  }
                }}
                style={{ cursor: 'pointer', outline: 'none' }}
                opacity={dimmed ? 0.14 : 1}
              >
                <title>{edgeName}</title>
                <path d={geometry.path} fill='none' stroke='transparent' strokeWidth={14} />
                <path
                  className="edge-visible"
                  d={geometry.path}
                  fill='none'
                  stroke={motion.color}
                  strokeOpacity={adjacent || highlighted ? 1 : motion.opacity}
                  strokeWidth={motion.width + (adjacent || highlighted ? 2 : 0)}
                  strokeDasharray={edge.learnable && Math.abs(edge.weight) < 0.2 ? '4 5' : undefined}
                  markerEnd={`url(#${prefix}-${edge.polarity === 'Excitatory' ? 'arrow-excite' : 'arrow-inhibit'})`}
                />
                {(adjacent || highlighted) && !dimmed && <path className="edge-flow" d={geometry.path}
                  stroke="#fffae5" strokeWidth={1.8} strokeDasharray="6 18" fill="none"
                  style={{ animationDuration: motion.duration }} pointerEvents="none" />}
                {!showLabel && (adjacent || highlighted) && !dimmed && <g pointerEvents="none" transform={`translate(${geometry.label.x} ${geometry.label.y})`}>
                  <circle r={9} fill={highlighted ? '#ffe49a' : '#fffaf0'} stroke={motion.color} strokeWidth={1.5} />
                  <text textAnchor="middle" y={5} fill={motion.color} fontWeight={850} fontSize={16}>{sign}</text>
                </g>}
                {showLabel && !dimmed && (
                  <g pointerEvents='none'>
                    <rect
                      x={geometry.label.x - relationLabelWidth / 2}
                      y={geometry.label.y - 10}
                      width={relationLabelWidth}
                      height={20}
                      rx={8.5}
                      fill='rgba(255,248,232,0.94)'
                    />
                    <text x={geometry.label.x} y={geometry.label.y + 4} textAnchor='middle' fontSize={14} fill='#594733'>
                      {label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {visibleNodes.map((node) => {
            const selected = selectedNodeId === node.instance_id;
            const adjacent = focusNodeIds.has(node.instance_id);
            const change = nodeChanges.get(node.instance_id);
            const color = NODE_TYPE_COLORS[node.node_type];
            const unknown = !!node.isUnknown;
            const virtual = !unknown && node.is_virtual;
            const fullLabel = unknown ? t('graph.unknown') : graphNodeLabel(node);
            const accessibleName = unknown ? t('graph.node.unknownAria') : t('graph.node.aria', { label: fullLabel, type: nodeTypeLabel(node.node_type), value: node.value.toFixed(2) });
            const focusDimmed = hasFocus && !focusNodeIds.has(node.instance_id);
            const searchDimmed = matchedNodeIds !== null && !matchedNodeIds.has(node.instance_id);
            const dimmed = focusDimmed || (!adjacent && searchDimmed);
            const small = viewport.scale < .86;
            const label = shortLabel(fullLabel, node.r === 13 ? Math.min(8, (layoutWidth / nodes.length - 6) / 12)
              : node.r <= 16 ? (small ? 5 : 6) : 8);
            const changed = change && !unknown;
            const ring = change === 'down' ? '#ad3736' : node.node_type === 'Observation' ? '#056b9b' : '#23735a';
            const circumference = 2 * Math.PI * (node.r + 4);
            return (
              <g
                key={node.instance_id}
                className='graph-node'
                data-change={changed ? change : undefined}
                data-adjacent={adjacent}
                data-layer={node.cluster_id}
                aria-pressed={selected}
                opacity={dimmed ? .28 : 1}
                transform={`translate(${node.x}, ${node.y})`}
                role='button'
                tabIndex={0}
                aria-label={`${accessibleName}${virtual ? ` · ${t('inspector.virtual')}` : ''}${changed ? ` · ${t('graph.current')}` : ''}`}
                onMouseEnter={() => hoverNode(node.instance_id)}
                onMouseLeave={() => hoverNode(null)}
                onFocus={() => hoverNode(node.instance_id)}
                onBlur={() => hoverNode(null)}
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  suppressClickRef.current = null;
                  nodeDragRef.current = {
                    id: node.instance_id,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    last: { x: node.x, y: node.y },
                    moved: false,
                  };
                }}
                onTouchStart={(event) => {
                  if (event.touches.length !== 1) return;
                  event.stopPropagation();
                  const touch = event.touches[0];
                  nodeDragRef.current = {
                    id: node.instance_id,
                    startClientX: touch.clientX,
                    startClientY: touch.clientY,
                    last: { x: node.x, y: node.y },
                    moved: false,
                  };
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  if (suppressClickRef.current === node.instance_id) {
                    suppressClickRef.current = null;
                    return;
                  }
                  onSelectNode(node.instance_id);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectNode(node.instance_id);
                  }
                }}
                style={{ cursor: onMoveNode ? 'grab' : 'pointer', outline: 'none' }}
              >
                <title>{virtual ? `${accessibleName} · ${t('inspector.virtual')}` : accessibleName}</title>
                <circle className='node-focus' r={node.r + 6} fill={changed ? '#ffe496' : '#fffaf0'}
                  stroke={selected ? '#89492c' : changed ? ring : adjacent ? '#786343' : color}
                  strokeOpacity={selected || adjacent || changed ? 1 : .4} strokeWidth={selected || changed ? 2.8 : 1.3} />
                <circle
                  r={node.r + 4}
                  fill='none'
                  stroke={unknown ? '#78909c' : changed ? ring : '#665743'}
                  strokeWidth={2.2}
                  strokeOpacity={node.active ? 0.9 : 0.3}
                  strokeDasharray={circumference}
                  strokeDashoffset={unknown ? 0 : circumference * (1 - Math.max(0.03, Math.min(1, node.value)))}
                  transform='rotate(-90)'
                />
                <circle
                  r={node.r}
                  fill={unknown ? '#d9cbb2' : virtual ? VIRTUAL_NODE.fill : color}
                  fillOpacity={unknown ? 0.8 : node.active ? (node.attended ? 1 : .85) : 0.48}
                  stroke={node.suppression > 0 ? '#ffb74d' : 'rgba(149,112,64,0.18)'}
                  strokeWidth={node.suppression > 0 ? 2.2 : 0.8}
                />
                <circle r={node.r} fill={`url(#${prefix}-shine)`} pointerEvents="none" />
                {virtual && <circle r={node.r - 2.5} fill='none' stroke={VIRTUAL_NODE.ink} strokeWidth={1.5} strokeDasharray='3 2' opacity={dimmed ? 0.2 : 1} aria-hidden='true' pointerEvents='none' />}
                <text x={0} y={5} textAnchor='middle' fill='#443627' fontSize={16} fontWeight={700} pointerEvents='none'>
                  {unknown ? '?' : nodeGlyph(node.node_type)}
                </text>
                {changed && <g transform={`translate(${node.r} ${-node.r + 1})`} pointerEvents="none">
                  <circle r={9} fill={ring} stroke="#fffaf0" strokeWidth={1.5} />
                  <text y={5} textAnchor="middle" fontWeight={800} fontSize={14} fill="#fff">
                    {{ spawn: '+', up: '↑', down: '↓', attention: '•' }[change]}
                  </text>
                </g>}
                <g transform={`translate(0, ${node.r + 15})`} pointerEvents='none'>
                  <text x={0} y={5} textAnchor='middle' fill='#493622' fontSize={node.r === 13 ? 12 : node.r <= 16 ? (small ? 16 : 14) : 15}
                    fontWeight={selected || changed ? 800 : 600} stroke='#fff8e8' strokeWidth={4} paintOrder='stroke'>{label}</text>
                  {!unknown && sharedLabels.has(fullLabel) && node.r > 16 && (
                    <text x={0} y={21} textAnchor='middle' fill='#725736' fontSize={13} stroke='#fff8e8' strokeWidth={4} paintOrder='stroke'>{nodeTypeLabel(node.node_type)}</text>
                  )}
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      <Box role="group" aria-label={t('graph.tools')} sx={{
        display: 'flex', alignItems: 'center', overflowX: 'auto', flexShrink: 0, borderTop: '1px solid #dbc8a9',
        color: '#58456a', fontSize: 13, whiteSpace: 'nowrap', gap: compact ? 0 : .75,
        userSelect: 'none', '& button': { width: 44, height: 44 }, '& > *': { flexShrink: 0 },
        '& > span': { mr: 1 },
      }}>
        {filterButton}
        <Tooltip title={t('graph.zoomOut')}><IconButton size='small' aria-label={t('graph.zoomOut')} onClick={() => zoom(1 / 1.2)}><ZoomOutIcon /></IconButton></Tooltip>
        {(!compact || width >= 400) && <Box sx={{ fontSize: 14, color: '#514839', minWidth: 46, textAlign: 'center' }}>{Math.round(viewport.scale * 100)}%</Box>}
        <Tooltip title={t('graph.zoomIn')}><IconButton size='small' aria-label={t('graph.zoomIn')} onClick={() => zoom(1.2)}><ZoomInIcon /></IconButton></Tooltip>
        <Tooltip title={t('graph.fit')}><IconButton size='small' aria-label={t('graph.fit')} onClick={() => setViewport(fitView)}><CenterFocusStrongIcon fontSize='small' /></IconButton></Tooltip>
        {onResetLayout && (!compact || canResetLayout) && (
          <Tooltip title={t('graph.layout.reset')}><span><IconButton size='small' aria-label={t('graph.layout.reset')} disabled={!canResetLayout} onClick={onResetLayout}><RestartAltIcon fontSize='small' /></IconButton></span></Tooltip>
        )}
        {singleRow && <Box sx={{ px: .8, py: .5, borderRadius: 4, bgcolor: '#eee3cc', fontWeight: 700 }}>
          {clusterVisuals[0].label}
        </Box>}
        {badges}
      </Box>
    </Box>
  );
}
