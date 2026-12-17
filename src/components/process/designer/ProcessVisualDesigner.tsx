import {ApartmentOutlined, LayoutOutlined, PlusOutlined, WarningOutlined} from '@ant-design/icons'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {Alert, Button, Popover, Select, Space, Tag, Typography} from 'antd'
import {useCallback, useMemo, useState} from 'react'
import type {DraftContentVO, DraftModelSourceVO} from '../../../api/processDrafts'
import {useTianjiNotify} from '../../GlobalNotify'
import {
  computeAutoLayout,
  createDefaultNodeModel,
  defaultSimpleCondition,
  inspectTopologyIssues,
  parseDraftToVisualDocument,
  serializeVisualDocumentToDraftContent,
  validateEdgeConnection,
  type DesignerEdgeModel,
  type DesignerNodeModel,
  type VisualNodeKind,
  type VisualProcessDocument,
} from './bpmnCodec'
import {NODE_KIND_LABELS, ProcessInspectorPanel} from './ProcessInspectorPanel'

type FlowCardData = {
  id: string
  name: string
  kind: VisualNodeKind
  subtitle?: string
}

function FlowCardNode({data, selected}: NodeProps<Node<FlowCardData>>) {
  const meta = NODE_KIND_LABELS[data.kind]
  return (
    <div className={`visual-flow-node${selected ? ' is-selected' : ''}`}>
      {data.kind !== 'START' && (
        <Handle
          type="target"
          position={Position.Left}
          style={{width: 10, height: 10, background: '#64748b'}}
        />
      )}
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6}}>
        <span className="visual-flow-node__kind">{meta.label}</span>
        <Tag color={meta.color} style={{margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 5}}>
          {data.kind}
        </Tag>
      </div>
      <div className="visual-flow-node__title" title={data.name}>{data.name}</div>
      <div className="visual-flow-node__id">{data.id}{data.subtitle ? ` · ${data.subtitle}` : ''}</div>
      {data.kind !== 'END' && (
        <Handle
          type="source"
          position={Position.Right}
          style={{width: 10, height: 10, background: '#1677ff'}}
        />
      )}
    </div>
  )
}

const NODE_TYPES = {tianjiCard: FlowCardNode}

const PALETTE_GROUPS: ReadonlyArray<{
  groupLabel: string
  items: ReadonlyArray<{kind: VisualNodeKind; label: string; defaultPrefix: string}>
}> = [
  {
    groupLabel: '任务与智能体',
    items: [
      {kind: 'HUMAN', label: '人工审批任务', defaultPrefix: 'human_task'},
      {kind: 'SERVICE', label: '服务调用任务', defaultPrefix: 'service_task'},
      {kind: 'AGENT', label: 'Agent 智能任务', defaultPrefix: 'agent_task'},
      {kind: 'RULE', label: 'DMN 规则决策', defaultPrefix: 'rule_task'},
    ],
  },
  {
    groupLabel: '网关与路由控制',
    items: [
      {kind: 'XOR_GATEWAY', label: '排他网关 (XOR)', defaultPrefix: 'xor_gw'},
      {kind: 'AND_SPLIT', label: '并行分支 (Split)', defaultPrefix: 'and_split'},
      {kind: 'AND_JOIN', label: '并行汇合 (Join)', defaultPrefix: 'and_join'},
    ],
  },
  {
    groupLabel: '事件与子流程编排',
    items: [
      {kind: 'TIMER', label: '定时等待事件', defaultPrefix: 'timer_wait'},
      {kind: 'EVENT_WAIT', label: '消息等待事件', defaultPrefix: 'event_wait'},
      {kind: 'SUBPROCESS', label: '调用子流程', defaultPrefix: 'call_sub'},
      {kind: 'LOOP', label: '循环子流程', defaultPrefix: 'loop_scope'},
      {kind: 'MULTI_INSTANCE', label: '多实例子流程', defaultPrefix: 'mi_scope'},
    ],
  },
]

function nodeSubtitle(node: DesignerNodeModel): string | undefined {
  if (node.kind === 'TIMER') return node.timerDuration ?? 'PT30S'
  if (node.kind === 'SERVICE') return node.binding?.service?.capabilityKey
  if (node.kind === 'AGENT') return node.binding?.agent?.defaultTemplate.key
  if (node.kind === 'RULE') return node.binding?.rule?.definitionKey
  if (node.kind === 'HUMAN') return node.binding?.human?.candidateBindingRef
  if (node.kind === 'SUBPROCESS') return node.calledElement
  return undefined
}

export function canParseDraftVisually(content: DraftContentVO, fallbackKey: string, fallbackTitle: string): boolean {
  try {
    if (content.models === null) return true
    const bpmnIdx = content.models.findIndex(m => m.type === 'BPMN')
    if (bpmnIdx < 0) return false
    parseDraftToVisualDocument(content, bpmnIdx, fallbackKey, fallbackTitle)
    return true
  } catch {
    return false
  }
}

export function ProcessVisualDesigner({
  definitionKey,
  title,
  content,
  editable,
  tenant,
  onChangeContent,
  onSwitchToSource,
}: {
  definitionKey: string
  title: string
  content: DraftContentVO
  editable: boolean
  tenant?: string
  onChangeContent: (next: DraftContentVO) => void
  onSwitchToSource: () => void
}) {
  const bpmnModels = useMemo(
    () => (content.models ?? [])
      .map((model, index) => ({model, index}))
      .filter(entry => entry.model.type === 'BPMN'),
    [content.models],
  )
  const [activeBpmnSlot, setActiveBpmnSlot] = useState(0)
  const effectiveBpmnIndex = bpmnModels[activeBpmnSlot]?.index ?? bpmnModels[0]?.index ?? 0

  const [selectedNodeId, setSelectedNodeId] = useState<string>()
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>()
  const [quickSource, setQuickSource] = useState<string>()
  const [quickTarget, setQuickTarget] = useState<string>()
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false)
  const [notify, notifyHolder] = useTianjiNotify()

  const parsed = useMemo(() => {
    try {
      return {
        doc: parseDraftToVisualDocument(content, effectiveBpmnIndex, definitionKey, title),
        error: undefined,
      }
    } catch (failure) {
      return {
        doc: undefined,
        error: failure instanceof Error ? failure.message : '流程模型源码无法解析为可视化图。',
      }
    }
  }, [content, definitionKey, effectiveBpmnIndex, title])

  const commitDocument = useCallback((nextDoc: VisualProcessDocument) => {
    onChangeContent(serializeVisualDocumentToDraftContent(nextDoc, content, effectiveBpmnIndex))
  }, [content, effectiveBpmnIndex, onChangeContent])

  const flowNodes: Node<FlowCardData>[] = useMemo(() => {
    if (!parsed.doc) return []
    return parsed.doc.nodes.map(node => ({
      id: node.id,
      type: 'tianjiCard',
      position: {x: node.position.x, y: node.position.y},
      selected: node.id === selectedNodeId,
      data: {
        id: node.id,
        name: node.name,
        kind: node.kind,
        subtitle: nodeSubtitle(node),
      },
    }))
  }, [parsed.doc, selectedNodeId])

  const flowEdges: Edge[] = useMemo(() => {
    if (!parsed.doc) return []
    return parsed.doc.edges.map(edge => {
      const srcNode = parsed.doc!.nodes.find(n => n.id === edge.source)
      const isDefault = srcNode?.kind === 'XOR_GATEWAY' && srcNode.defaultEdgeId === edge.id
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        selected: edge.id === selectedEdgeId,
        label: edge.name || (isDefault ? '默认' : edge.condition ? '条件' : undefined),
        markerEnd: {type: MarkerType.ArrowClosed, width: 16, height: 16},
        style: {
          strokeWidth: edge.id === selectedEdgeId ? 2.5 : 1.6,
          stroke: edge.id === selectedEdgeId ? '#1677ff' : isDefault ? '#fa8c16' : '#64748b',
          strokeDasharray: isDefault ? '5 3' : undefined,
        },
      }
    })
  }, [parsed.doc, selectedEdgeId])

  if (parsed.error || !parsed.doc) {
    return (
      <Alert
        type="warning"
        showIcon
        message="当前草稿包含未闭合或自定义的 XML/JSON 片段，无法直接渲染图形画布"
        description={(
          <Space orientation="vertical" size="small">
            <span>{parsed.error}</span>
            <Button size="small" onClick={onSwitchToSource}>切换到源码视图检查</Button>
          </Space>
        )}
      />
    )
  }

  const doc = parsed.doc
  const allModels: readonly DraftModelSourceVO[] = content.models ?? []

  const handleNodesChange = (changes: NodeChange<Node<FlowCardData>>[]) => {
    if (!editable) return
    let moved = false
    const nextPos = new Map<string, {x: number; y: number}>()
    for (const change of changes) {
      if (change.type === 'position' && change.position) {
        moved = true
        nextPos.set(change.id, change.position)
      }
    }
    if (!moved) return
    commitDocument({
      ...doc,
      nodes: doc.nodes.map(n => (nextPos.has(n.id) ? {...n, position: nextPos.get(n.id)!} : n)),
    })
  }

  const connectNodes = (source: string, target: string) => {
    if (!editable || !source || !target) return
    const violation = validateEdgeConnection(doc, source, target)
    if (violation) {
      notify.warning({
        title: '连线规则提示',
        description: violation,
      })
      return
    }
    let idx = doc.edges.length + 1
    let edgeId = `flow_${source}_${target}`
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,120}$/.test(edgeId) || doc.edges.some(e => e.id === edgeId)) {
      while (doc.edges.some(e => e.id === `flow_${idx}`)) idx += 1
      edgeId = `flow_${idx}`
    }
    const sourceNode = doc.nodes.find(n => n.id === source)
    const existingOut = doc.edges.filter(e => e.source === source)
    const isNewXorBranch = sourceNode?.kind === 'XOR_GATEWAY' && existingOut.length >= 1

    const newEdge: DesignerEdgeModel = {
      id: edgeId,
      name: '',
      source,
      target,
      ...(isNewXorBranch ? {condition: defaultSimpleCondition()} : {}),
    }

    const updatedNodes = isNewXorBranch && !sourceNode.defaultEdgeId
      ? doc.nodes.map(n => (n.id === source ? {...n, defaultEdgeId: existingOut[0].id} : n))
      : doc.nodes

    commitDocument({
      ...doc,
      nodes: updatedNodes,
      edges: [...doc.edges, newEdge],
    })
    setSelectedNodeId(undefined)
    setSelectedEdgeId(edgeId)
  }

  const handleConnect = (connection: Connection) => {
    if (connection.source && connection.target) {
      connectNodes(connection.source, connection.target)
    }
  }

  const addNodeFromPalette = (kind: VisualNodeKind, label: string, prefix: string) => {
    if (!editable) return
    let seq = 1
    while (doc.nodes.some(n => n.id === `${prefix}_${seq}`)) seq += 1
    const newId = `${prefix}_${seq}`

    // Smart insertion: if there is a direct start -> end edge and only 2 nodes, splice the first task right between start and end!
    const endNode = doc.nodes.find(n => n.kind === 'END')
    const anchorX = selectedNodeId
      ? (doc.nodes.find(n => n.id === selectedNodeId)?.position.x ?? 220) + 220
      : Math.max(240, (endNode?.position.x ?? 360))
    const anchorY = selectedNodeId
      ? (doc.nodes.find(n => n.id === selectedNodeId)?.position.y ?? 160)
      : 160 + ((doc.nodes.length - 2) % 3) * 90

    const created = createDefaultNodeModel(kind, newId, `${label} ${seq}`, {x: anchorX, y: anchorY})

    let nextEdges = [...doc.edges]
    let nextNodes = [...doc.nodes, created]
    if (doc.nodes.length === 2 && doc.edges.length === 1 && doc.edges[0].source === 'start' && doc.edges[0].target === 'end') {
      nextNodes = doc.nodes
        .map(n => (n.id === 'end' ? {...n, position: {x: 600, y: 160}} : n))
        .concat([{...created, position: {x: 320, y: 160}}])
      nextEdges = [
        {id: `flow_start_${newId}`, name: '', source: 'start', target: newId},
        {id: `flow_${newId}_end`, name: '', source: newId, target: 'end'},
      ]
    }

    commitDocument({
      ...doc,
      nodes: nextNodes,
      edges: nextEdges,
    })
    setSelectedEdgeId(undefined)
    setSelectedNodeId(newId)
  }

  const handleAutoLayout = () => {
    if (!editable) return
    const coords = computeAutoLayout(
      doc.nodes.map(n => n.id),
      doc.edges,
    )
    commitDocument({
      ...doc,
      nodes: doc.nodes.map(n => (coords.has(n.id) ? {...n, position: coords.get(n.id)!} : n)),
    })
  }

  const handleDeleteNode = (nodeId: string) => {
    if (!editable) return
    commitDocument({
      ...doc,
      nodes: doc.nodes.filter(n => n.id !== nodeId),
      edges: doc.edges.filter(e => e.source !== nodeId && e.target !== nodeId),
    })
    if (selectedNodeId === nodeId) setSelectedNodeId(undefined)
  }

  const handleRenameNode = (oldId: string, rawNextId: string) => {
    const nextId = rawNextId.trim()
    if (!editable || !nextId || nextId === oldId) return
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,120}$/.test(nextId) || doc.nodes.some(n => n.id === nextId)) return
    commitDocument({
      ...doc,
      nodes: doc.nodes.map(n => (n.id === oldId
        ? {
          ...n,
          id: nextId,
          ...(n.binding ? {binding: {...n.binding, nodeId: nextId}} : {}),
        }
        : n)),
      edges: doc.edges.map(e => ({
        ...e,
        source: e.source === oldId ? nextId : e.source,
        target: e.target === oldId ? nextId : e.target,
      })),
    })
    setSelectedNodeId(nextId)
  }

  const handleDeleteEdge = (edgeId: string) => {
    if (!editable) return
    commitDocument({
      ...doc,
      edges: doc.edges.filter(e => e.id !== edgeId),
    })
    if (selectedEdgeId === edgeId) setSelectedEdgeId(undefined)
  }

  const topologyIssues = inspectTopologyIssues(doc)

  return (
    <div className="tj-visual-designer-root">
      {notifyHolder}
      <div className="tj-visual-designer-toolbar">
        <Space wrap size={6}>
          {bpmnModels.length > 1 && (
            <>
              <Typography.Text type="secondary" style={{fontSize: 12}}>切换 BPMN 模型：</Typography.Text>
              <Select
                size="small"
                style={{width: 200}}
                value={activeBpmnSlot}
                options={bpmnModels.map((entry, slot) => ({
                  value: slot,
                  label: entry.model.definitionKey || `BPMN 模型 ${slot + 1}`,
                }))}
                onChange={(slot: number) => {
                  setActiveBpmnSlot(slot)
                  setSelectedNodeId(undefined)
                  setSelectedEdgeId(undefined)
                }}
              />
            </>
          )}
          <Button
            size="small"
            icon={<ApartmentOutlined />}
            disabled={!editable}
            onClick={handleAutoLayout}
          >
            自动排版对齐
          </Button>
          <Button
            size="small"
            onClick={() => {
              setSelectedNodeId(undefined)
              setSelectedEdgeId(undefined)
              setInspectorCollapsed(false)
            }}
          >
            全局输入/输出与事件设置
          </Button>
          {topologyIssues.length > 0 && (
            <Popover
              title="画布连线结构待调整"
              trigger={['hover', 'click']}
              content={(
                <ul style={{margin: 0, paddingInlineStart: 16, maxWidth: 380, fontSize: 12}}>
                  {topologyIssues.map((msg, i) => <li key={i} style={{marginBottom: 4}}>{msg}</li>)}
                </ul>
              )}
            >
              <Tag color="warning" icon={<WarningOutlined />} style={{margin: 0, cursor: 'pointer'}}>
                {topologyIssues.length} 项连线提示
              </Tag>
            </Popover>
          )}
        </Space>

        <Space wrap size={6}>
          {editable && (
            <>
              <Typography.Text type="secondary" style={{fontSize: 12}}>快捷连线：</Typography.Text>
              <Select
                size="small"
                aria-label="连线起点节点"
                placeholder="起点节点"
                style={{width: 136}}
                value={quickSource}
                options={doc.nodes.filter(n => n.kind !== 'END').map(n => ({value: n.id, label: `${n.name} (${n.id})`}))}
                onChange={(val: string) => setQuickSource(val)}
              />
              <span>→</span>
              <Select
                size="small"
                aria-label="连线终点节点"
                placeholder="终点节点"
                style={{width: 136}}
                value={quickTarget}
                options={doc.nodes.filter(n => n.kind !== 'START').map(n => ({value: n.id, label: `${n.name} (${n.id})`}))}
                onChange={(val: string) => setQuickTarget(val)}
              />
              <Button
                size="small"
                disabled={!quickSource || !quickTarget || quickSource === quickTarget}
                onClick={() => {
                  if (quickSource && quickTarget) connectNodes(quickSource, quickTarget)
                }}
              >
                添加连线
              </Button>
            </>
          )}
          <Button
            size="small"
            icon={<LayoutOutlined />}
            onClick={() => setInspectorCollapsed(prev => !prev)}
          >
            {inspectorCollapsed ? '展开属性栏' : '收起属性栏'}
          </Button>
        </Space>
      </div>

      <div
        className={`visual-designer-shell${inspectorCollapsed ? ' visual-designer-shell--no-inspector' : ''}`}
        aria-label="图形化流程编排画布"
      >
        <div className="visual-designer-palette" aria-label="流程节点组件库">
          <div style={{padding: '8px 12px', borderBottom: '1px solid #eef2f7'}}>
            <Typography.Text strong>组件库</Typography.Text>
            <Typography.Text type="secondary" style={{display: 'block', fontSize: 11}}>
              点击节点添加，拖拽右侧蓝点连线
            </Typography.Text>
          </div>
          <div className="visual-designer-palette__body">
            {PALETTE_GROUPS.map(group => (
              <div key={group.groupLabel} style={{marginBottom: 10}}>
                <Typography.Text type="secondary" style={{fontSize: 11, display: 'block', marginBottom: 5}}>
                  {group.groupLabel}
                </Typography.Text>
                {group.items.map(item => (
                  <Button
                    key={item.kind}
                    size="small"
                    icon={<PlusOutlined />}
                    disabled={!editable}
                    className="visual-designer-palette__btn"
                    onClick={() => addNodeFromPalette(item.kind, item.label, item.defaultPrefix)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="visual-designer-canvas">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            nodesDraggable={editable}
            nodesConnectable={editable}
            elementsSelectable
            fitView
            onNodesChange={handleNodesChange}
            onConnect={handleConnect}
            onNodeClick={(_event, node) => {
              setSelectedEdgeId(undefined)
              setSelectedNodeId(node.id)
              setInspectorCollapsed(false)
            }}
            onEdgeClick={(_event, edge) => {
              setSelectedNodeId(undefined)
              setSelectedEdgeId(edge.id)
              setInspectorCollapsed(false)
            }}
            onPaneClick={() => {
              setSelectedNodeId(undefined)
              setSelectedEdgeId(undefined)
            }}
          >
            <Background gap={18} size={1} color="#e2e8f0" />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable style={{height: 84, width: 124}} />
          </ReactFlow>
        </div>

        {!inspectorCollapsed && (
          <ProcessInspectorPanel
            document={doc}
            allModels={allModels}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            editable={editable}
            tenant={tenant}
            onChangeDocument={commitDocument}
            onDeleteNode={handleDeleteNode}
            onRenameNode={handleRenameNode}
            onDeleteEdge={handleDeleteEdge}
          />
        )}
      </div>
    </div>
  )
}
