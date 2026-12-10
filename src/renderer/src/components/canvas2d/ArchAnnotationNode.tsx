import { NodeResizer, type Node, type NodeProps } from '@xyflow/react'
import { Shield, StickyNote, Trash2 } from 'lucide-react'
import { memo } from 'react'
import type { CanvasAnnotation } from '../../../../shared/schema'
import { ANNOTATION_COLOR_PRESETS } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'

export type ArchAnnotationData = {
  annotationId: string
}

export type ArchZoneFlowNode = Node<ArchAnnotationData, 'archZone'>
export type ArchNoteFlowNode = Node<ArchAnnotationData, 'archNote'>

function useAnnotationById(annotationId: string): CanvasAnnotation | undefined {
  return useProjectStore((state) =>
    state.project.canvases[state.activeCanvasId]?.annotations?.find(
      (item) => item.id === annotationId
    )
  )
}

function ArchZoneNodeComponent({
  data,
  selected
}: NodeProps<ArchZoneFlowNode>): React.JSX.Element | null {
  const annotation = useAnnotationById(data.annotationId)
  const updateAnnotation = useProjectStore((state) => state.updateAnnotation)
  const deleteAnnotation = useProjectStore((state) => state.deleteAnnotation)

  if (!annotation) return null

  const color = annotation.color ?? '#2563eb'

  return (
    <div
      style={{
        borderColor: selected ? color : `${color}80`,
        backgroundColor: `${color}0d`
      }}
      className="relative h-full w-full rounded-2xl border-2 border-dashed transition-colors"
    >
      <NodeResizer
        minWidth={220}
        minHeight={140}
        isVisible={selected}
        lineClassName="!border-accent"
        handleClassName="!size-2.5 !rounded-xs !border-white !bg-accent"
        onResize={(_event, params) => {
          updateAnnotation(
            annotation.id,
            {
              position: { x: Math.round(params.x), y: Math.round(params.y) },
              size: { width: Math.round(params.width), height: Math.round(params.height) }
            },
            { recordHistory: false }
          )
        }}
        onResizeEnd={(_event, params) => {
          updateAnnotation(annotation.id, {
            position: { x: Math.round(params.x), y: Math.round(params.y) },
            size: { width: Math.round(params.width), height: Math.round(params.height) }
          })
        }}
      />

      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            style={{ backgroundColor: `${color}22`, color }}
            className="grid size-5 shrink-0 place-items-center rounded"
          >
            <Shield size={12} aria-hidden="true" />
          </span>
          <input
            type="text"
            value={annotation.title}
            onChange={(e) => updateAnnotation(annotation.id, { title: e.target.value })}
            className="nodrag min-w-0 bg-transparent text-xs font-semibold text-ink outline-none focus:underline"
            placeholder="逻辑分区名称（如 VPC / DMZ）"
          />
        </div>

        {selected && (
          <div className="nodrag flex shrink-0 items-center gap-1 rounded-full border border-line bg-panel px-1.5 py-0.5 shadow-xs">
            {ANNOTATION_COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                title={preset.label}
                style={{ backgroundColor: preset.value }}
                className={`size-3 rounded-full transition-transform ${
                  color === preset.value ? 'scale-125 ring-1 ring-ink ring-offset-1' : 'opacity-75'
                }`}
                onClick={(e) => {
                  e.stopPropagation()
                  updateAnnotation(annotation.id, { color: preset.value })
                }}
              />
            ))}
            <button
              type="button"
              title="删除分区框"
              className="ml-0.5 rounded p-0.5 text-muted hover:text-rose-600"
              onClick={(e) => {
                e.stopPropagation()
                deleteAnnotation(annotation.id)
              }}
            >
              <Trash2 size={11} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function ArchNoteNodeComponent({
  data,
  selected
}: NodeProps<ArchNoteFlowNode>): React.JSX.Element | null {
  const annotation = useAnnotationById(data.annotationId)
  const updateAnnotation = useProjectStore((state) => state.updateAnnotation)
  const deleteAnnotation = useProjectStore((state) => state.deleteAnnotation)

  if (!annotation) return null

  const color = annotation.color ?? '#d97706'

  return (
    <div
      style={{
        borderColor: selected ? color : `${color}66`,
        backgroundColor: `${color}12`
      }}
      className="relative flex h-full w-full flex-col rounded-xl border bg-panel/95 shadow-sm backdrop-blur-xs"
    >
      <NodeResizer
        minWidth={160}
        minHeight={96}
        isVisible={selected}
        lineClassName="!border-accent"
        handleClassName="!size-2.5 !rounded-xs !border-white !bg-accent"
        onResize={(_event, params) => {
          updateAnnotation(
            annotation.id,
            {
              position: { x: Math.round(params.x), y: Math.round(params.y) },
              size: { width: Math.round(params.width), height: Math.round(params.height) }
            },
            { recordHistory: false }
          )
        }}
        onResizeEnd={(_event, params) => {
          updateAnnotation(annotation.id, {
            position: { x: Math.round(params.x), y: Math.round(params.y) },
            size: { width: Math.round(params.width), height: Math.round(params.height) }
          })
        }}
      />

      <div className="flex items-center justify-between gap-1.5 border-b border-line/60 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <StickyNote size={12} style={{ color }} className="shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={annotation.title}
            onChange={(e) => updateAnnotation(annotation.id, { title: e.target.value })}
            className="nodrag min-w-0 bg-transparent text-[11px] font-semibold text-ink outline-none"
            placeholder="便签标题"
          />
        </div>

        {selected && (
          <div className="nodrag flex shrink-0 items-center gap-1">
            {ANNOTATION_COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                title={preset.label}
                style={{ backgroundColor: preset.value }}
                className={`size-2.5 rounded-full ${
                  color === preset.value ? 'ring-1 ring-ink ring-offset-1' : 'opacity-70'
                }`}
                onClick={(e) => {
                  e.stopPropagation()
                  updateAnnotation(annotation.id, { color: preset.value })
                }}
              />
            ))}
            <button
              type="button"
              title="删除便签"
              className="rounded p-0.5 text-muted hover:text-rose-600"
              onClick={(e) => {
                e.stopPropagation()
                deleteAnnotation(annotation.id)
              }}
            >
              <Trash2 size={11} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <textarea
        value={annotation.content ?? ''}
        onChange={(e) => updateAnnotation(annotation.id, { content: e.target.value })}
        placeholder="填写架构注释、评审备注或容灾说明..."
        className="nodrag min-h-0 flex-1 resize-none bg-transparent p-2.5 text-[11px] leading-4 text-ink outline-none"
      />
    </div>
  )
}

export const ArchZoneNode = memo(ArchZoneNodeComponent)
export const ArchNoteNode = memo(ArchNoteNodeComponent)
