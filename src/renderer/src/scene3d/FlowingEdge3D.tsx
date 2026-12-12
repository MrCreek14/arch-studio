import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import * as THREE from 'three'
import type { RelationEntity, ViewEdge } from '../../../shared/schema'
import { DRILL_MITIGATION_MS } from '../../../shared/resilience'
import { RELATION_CATEGORY_META } from '../lib/archMeta'
import { getActiveCanvasFonts } from '../lib/fontPresets'
import { type NodeLayout3D } from './layout3d'

interface FlowingEdge3DProps {
  viewEdge: ViewEdge
  relation: RelationEntity
  sourceLayout: NodeLayout3D
  targetLayout: NodeLayout3D
  livePositionsRef: MutableRefObject<Map<string, THREE.Vector3>>
  selected: boolean
  traceState: 'idle' | 'highlighted' | 'dimmed'
  theme: 'light' | 'dark'
  fontRevision?: number
  ghost?: boolean
  broken?: boolean
  drillFlow?: 'reroute' | 'warning'
  drillDimmed?: boolean
  signalDelayMs?: number
  drillStartedAt?: number
  restoredAt?: number
  onSelect?: (relationId: string, viewEdgeId: string) => void
}

const SEGMENTS = 36
const FLOW_STYLES: Record<
  NonNullable<RelationEntity['flowKind']>,
  { color: string; speed: number }
> = {
  read: { color: '#2563eb', speed: 0.54 },
  write: { color: '#7c3aed', speed: 0.68 },
  async: { color: '#d97706', speed: 0.34 },
  replication: { color: '#0d9488', speed: 0.43 },
  failover: { color: '#0d9488', speed: 0.7 },
  security: { color: '#0284c7', speed: 0.61 }
}

function createEdgeLabelTexture(
  text: string,
  color: string,
  theme: 'light' | 'dark',
  fontRevision = 0
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 84
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const bg = theme === 'dark' ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)'
    const ink = theme === 'dark' ? '#f8fafc' : '#0f172a'

    ctx.fillStyle = bg
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(12, 12, canvas.width - 24, canvas.height - 24, 30)
    ctx.fill()
    ctx.stroke()

    const { mono } = getActiveCanvasFonts(fontRevision)
    ctx.fillStyle = ink
    ctx.font = `600 28px ${mono}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let label = text
    while (ctx.measureText(label).width > canvas.width - 64 && label.length > 3) {
      label = `${label.slice(0, -2)}…`
    }
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

function FlowingEdge3DComponent({
  viewEdge,
  relation,
  sourceLayout,
  targetLayout,
  livePositionsRef,
  selected,
  traceState,
  theme,
  fontRevision = 0,
  ghost = false,
  broken = false,
  drillFlow,
  drillDimmed = false,
  signalDelayMs = 0,
  drillStartedAt = 0,
  restoredAt = 0,
  onSelect
}: FlowingEdge3DProps): React.JSX.Element {
  const [hovered, setHovered] = useState(false)
  const particle1Ref = useRef<THREE.Mesh>(null)
  const particle2Ref = useRef<THREE.Mesh>(null)
  const labelRef = useRef<THREE.Sprite>(null)
  const progressRef = useRef(0)
  const flowStyle = relation.flowKind ? FLOW_STYLES[relation.flowKind] : undefined
  const dashed = broken || relation.lineStyle !== 'solid'
  const particleMaterial = useMemo(() => new THREE.MeshBasicMaterial(), [])
  useEffect(
    () => () => {
      particleMaterial.dispose()
    },
    [particleMaterial]
  )

  const baseColor =
    relation.color ?? RELATION_CATEGORY_META[relation.category]?.defaultColor ?? '#2563eb'
  const strokeColor = selected || hovered ? '#2563eb' : baseColor

  const lineGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry()
    const positions = new Float32Array((SEGMENTS + 1) * 3)
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geom
  }, [])

  const lineRef = useRef<THREE.Line | null>(null)
  const matRef = useRef<THREE.LineBasicMaterial | THREE.LineDashedMaterial | null>(null)

  useEffect(() => {
    return () => {
      lineGeometry.dispose()
    }
  }, [lineGeometry])

  const lineObject = useMemo(() => new THREE.Line(lineGeometry), [lineGeometry])

  useEffect(() => {
    const mat = !dashed
      ? new THREE.LineBasicMaterial({
          color: strokeColor,
          transparent: true,
          opacity: 0.9
        })
      : new THREE.LineDashedMaterial({
          color: strokeColor,
          dashSize: relation.lineStyle === 'dotted' ? 0.14 : 0.36,
          gapSize: relation.lineStyle === 'dotted' ? 0.18 : 0.22,
          transparent: true,
          opacity: 0.9
        })
    matRef.current = mat
    if (lineRef.current) {
      lineRef.current.material = mat
    }
    return () => {
      mat.dispose()
    }
  }, [dashed, relation.lineStyle, strokeColor])

  const labelTexture = useMemo(() => {
    if (!relation.shortLabel) return null
    return createEdgeLabelTexture(relation.shortLabel, strokeColor, theme, fontRevision)
  }, [fontRevision, relation.shortLabel, strokeColor, theme])

  useEffect(() => {
    return () => {
      labelTexture?.dispose()
    }
  }, [labelTexture])

  const curveRef = useRef(
    new THREE.CubicBezierCurve3(
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3()
    )
  )
  const tmpPt = useMemo(() => new THREE.Vector3(), [])
  const fallbackSource = useMemo(
    () => new THREE.Vector3(sourceLayout.x, sourceLayout.layeredY + 0.45, sourceLayout.z),
    [sourceLayout]
  )
  const fallbackTarget = useMemo(
    () => new THREE.Vector3(targetLayout.x, targetLayout.layeredY + 0.45, targetLayout.z),
    [targetLayout]
  )

  const isDimmed = traceState === 'dimmed'
  const isHighlighted = selected || hovered || traceState === 'highlighted'

  useFrame((_state, delta) => {
    const now = performance.now()
    const activeFlow =
      signalDelayMs === 0 || now >= drillStartedAt + DRILL_MITIGATION_MS + signalDelayMs
        ? drillFlow
        : undefined
    const restoring = restoredAt > 0 && now - restoredAt < 950
    const color =
      activeFlow === 'reroute'
        ? '#0d9488'
        : activeFlow === 'warning'
          ? '#e11d48'
          : restoring
            ? '#2563eb'
            : strokeColor
    const hideParticles = ghost || broken || (activeFlow ? false : drillDimmed || isDimmed)
    const mat = matRef.current
    if (mat) {
      mat.color.set(color)
      mat.opacity = THREE.MathUtils.damp(
        mat.opacity,
        ghost
          ? 0.13
          : broken
            ? 0.24
            : activeFlow || restoring
              ? 1
              : drillDimmed || isDimmed
                ? 0.15
                : isHighlighted
                  ? 1
                  : 0.82,
        10,
        delta
      )
    }
    const src = livePositionsRef.current.get(sourceLayout.viewNodeId) ?? fallbackSource
    const dst = livePositionsRef.current.get(targetLayout.viewNodeId) ?? fallbackTarget

    const dy = Math.abs(dst.y - src.y)
    const distXZ = Math.hypot(dst.x - src.x, dst.z - src.z)
    const curve = curveRef.current
    curve.v0.copy(src)
    curve.v3.copy(dst)

    if (dy < 0.8) {
      const arch = Math.min(2.2, 0.55 + distXZ * 0.16)
      curve.v1.set(
        THREE.MathUtils.lerp(src.x, dst.x, 0.33),
        src.y + arch,
        THREE.MathUtils.lerp(src.z, dst.z, 0.33)
      )
      curve.v2.set(
        THREE.MathUtils.lerp(src.x, dst.x, 0.67),
        dst.y + arch,
        THREE.MathUtils.lerp(src.z, dst.z, 0.67)
      )
    } else {
      const midY = (src.y + dst.y) / 2
      curve.v1.set(src.x, midY, src.z)
      curve.v2.set(dst.x, midY, dst.z)
    }

    const posAttr = lineGeometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i <= SEGMENTS; i += 1) {
      curve.getPoint(i / SEGMENTS, tmpPt)
      posAttr.setXYZ(i, tmpPt.x, tmpPt.y, tmpPt.z)
    }
    posAttr.needsUpdate = true
    if (dashed) {
      lineObject.computeLineDistances()
    }

    if (labelRef.current) {
      curve.getPoint(0.5, tmpPt)
      labelRef.current.position.set(tmpPt.x, tmpPt.y + 0.36, tmpPt.z)
    }

    if (!hideParticles) {
      const speed =
        activeFlow === 'reroute'
          ? relation.flowKind === 'async'
            ? 0.44
            : 0.77
          : activeFlow === 'warning'
            ? 0.9
            : (flowStyle?.speed ?? (isHighlighted ? 0.65 : 0.36))
      particleMaterial.color.set(activeFlow || restoring ? color : (flowStyle?.color ?? color))
      progressRef.current = (progressRef.current + delta * speed) % 1
    }

    if (particle1Ref.current) {
      particle1Ref.current.visible = !hideParticles
      curve.getPoint(progressRef.current, tmpPt)
      particle1Ref.current.position.copy(tmpPt)
    }

    if (particle2Ref.current) {
      particle2Ref.current.visible = !hideParticles
      const t2 =
        relation.direction === 'bidirectional'
          ? 1 - progressRef.current
          : (progressRef.current + 0.5) % 1
      curve.getPoint(t2, tmpPt)
      particle2Ref.current.position.copy(tmpPt)
    }
  })

  const handleClick = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation()
    onSelect?.(relation.id, viewEdge.id)
  }

  return (
    <group>
      <primitive
        ref={lineRef}
        object={lineObject}
        onClick={handleClick}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          setHovered(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHovered(false)
          document.body.style.cursor = 'auto'
        }}
      />

      <mesh ref={particle1Ref} material={particleMaterial} onClick={handleClick}>
        <sphereGeometry args={[isHighlighted ? 0.12 : 0.085, 12, 12]} />
      </mesh>

      <mesh ref={particle2Ref} material={particleMaterial} onClick={handleClick}>
        <sphereGeometry args={[isHighlighted ? 0.1 : 0.075, 12, 12]} />
      </mesh>

      {labelTexture && !ghost && (hovered || selected || traceState === 'highlighted') && (
        <sprite ref={labelRef} scale={[2.1, 0.49, 1]} onClick={handleClick}>
          <spriteMaterial map={labelTexture} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  )
}

export const FlowingEdge3D = memo(FlowingEdge3DComponent)
