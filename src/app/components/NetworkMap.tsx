import { useEffect, useMemo, useState } from 'react';
import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import type { Connection, Edge, Node, NodeChangeset, NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import type { NodeType, Position as XY } from '../../engine';
import { Icon, NODE_ICON } from '../icons';

/** What the map needs to draw one node. Built from the GM's or the player's data. */
export interface MapItem {
  id: string;
  type: NodeType;
  name: string;
  tier: number;
  parentId: string | null;
  position: XY;
  dc?: number;
  /** Open in play, or "starts unlocked" in the editor. */
  open: boolean;
  /** GM views only: players can't see this node yet. */
  hiddenFromPlayers?: boolean;
  /** Player view: can be hacked now. */
  hackable?: boolean;
  /** Last event flash: success or failure. */
  flash?: 'success' | 'failure';
  /** Icon key; defaults to the type's icon. */
  icon?: string;
  /** Short status tags shown under the name (e.g. "HOSTILE 3/5", "ERASED"). */
  tags?: string[];
  /** Colour cue, always paired with a tag or line style. */
  tone?: 'danger' | 'warn' | 'dead' | 'countermeasure';
}

type FlowNode = Node<{ item: MapItem }, 'net'>;

function NetNodeView({ data, selected }: NodeProps<FlowNode>) {
  const { item } = data;
  const cls = [
    'net-node',
    `net-node--${item.type}`,
    item.open ? 'is-open' : 'is-locked',
    item.hiddenFromPlayers ? 'is-hidden' : '',
    item.hackable ? 'is-hackable' : '',
    item.flash ? `flash-${item.flash}` : '',
    item.tone ? `tone-${item.tone}` : '',
    selected ? 'is-selected' : '',
  ].join(' ');
  return (
    <div className={cls}>
      {item.type !== 'entry' && <Handle type="target" position={Position.Top} />}
      <Icon name={item.icon ?? NODE_ICON[item.type]} className="net-node__icon" />
      <div className="net-node__name">{item.name}</div>
      {item.tags && item.tags.length > 0 && (
        <div className="net-node__tags">
          {item.tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="net-node__meta">
        <span>T{item.tier}</span>
        {item.dc !== undefined && <span>DC {item.dc}</span>}
        <Icon
          name={item.open ? 'state/unlocked' : 'state/locked'}
          title={item.open ? 'Unlocked' : 'Locked'}
          className="net-node__state"
        />
        {item.hiddenFromPlayers && <Icon name="state/hidden-from-players" title="Hidden from players" className="net-node__state" />}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { net: NetNodeView };

export interface NetworkMapProps {
  items: MapItem[];
  selectedId: string | null;
  onSelect(id: string | null): void;
  editable?: boolean;
  onMove?(id: string, pos: XY): void;
  /** Editor: dragging from parent to child sets the child's parent. */
  onLink?(childId: string, parentId: string): void;
  onDelete?(id: string): void;
  snap?: boolean;
}

function toFlow(items: MapItem[], selectedId: string | null, editable: boolean): FlowNode[] {
  return items.map((item) => ({
    id: item.id,
    type: 'net',
    position: { ...item.position },
    data: { item },
    selected: item.id === selectedId,
    draggable: editable,
    deletable: editable && item.type !== 'entry',
  }));
}

function MapInner({ items, selectedId, onSelect, editable = false, onMove, onLink, onDelete, snap }: NetworkMapProps) {
  const [nodes, setNodes] = useState<FlowNode[]>(() => toFlow(items, selectedId, editable));
  useEffect(() => {
    setNodes(toFlow(items, selectedId, editable));
  }, [items, selectedId, editable]);

  const edges: Edge[] = useMemo(() => {
    const ids = new Set(items.map((i) => i.id));
    return items
      .filter((i) => i.parentId && ids.has(i.parentId))
      .map((i) => ({
        id: `${i.parentId}->${i.id}`,
        source: i.parentId!,
        target: i.id,
        type: 'step',
        className: i.open ? 'edge-open' : 'edge-locked',
        selectable: false,
        deletable: false,
      }));
  }, [items]);

  return (
    <ReactFlow<FlowNode, Edge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={(changes: NodeChangeset<FlowNode>) => setNodes((ns) => changes.applyTo(ns))}
      onNodeClick={(_, n) => onSelect(n.id)}
      onPaneClick={() => onSelect(null)}
      onNodeDragStop={(_, n) => onMove?.(n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) })}
      onConnect={(c: Connection) => c.source && c.target && onLink?.(c.target, c.source)}
      onNodesDelete={(ns) => ns.forEach((n) => onDelete?.(n.id))}
      nodesDraggable={editable}
      nodesConnectable={editable}
      deleteKeyCode={editable ? ['Delete', 'Backspace'] : null}
      snapToGrid={snap}
      snapGrid={[20, 20]}
      fitView
      fitViewOptions={{ padding: 0.3, maxZoom: 1.2 }}
      minZoom={0.2}
      proOptions={{ hideAttribution: false }}
    >
      <Background variant={BackgroundVariant.Lines} gap={[160, 80]} lineWidth={1} color="#1d1712" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export function NetworkMap(props: NetworkMapProps) {
  return (
    <div className={`map${props.editable ? "" : " map--readonly"}`}>
      <ReactFlowProvider>
        <MapInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}
