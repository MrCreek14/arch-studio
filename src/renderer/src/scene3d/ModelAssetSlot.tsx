import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { AssetEntity, Model3DPreset, PresentationRenderMode } from '../../../shared/schema'
import { getActiveCanvasFonts } from '../lib/fontPresets'
import { LAYER_ACCENT_HEX, type NodeLayout3D } from './layout3d'

interface ModelAssetSlotProps {
  nodeLayout: NodeLayout3D
  asset: AssetEntity
  renderMode: PresentationRenderMode
  selected: boolean
  traceState: 'idle' | 'highlighted' | 'dimmed'
  theme: 'light' | 'dark'
  fontRevision?: number
  livePositionsRef: MutableRefObject<Map<string, THREE.Vector3>>
  customGlbUrl?: string
  base64Glb?: string
  onSelect?: (assetId: string, viewNodeId: string) => void
  onDrillDown?: (assetId: string) => void
}

function decodeBase64ToBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/^data:[^;]+;base64,/, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

function createAssetLabelTexture(
  asset: AssetEntity,
  accent: string,
  theme: 'light' | 'dark',
  fontRevision = 0
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 176
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const propMap = new Map(asset.properties.map((item) => [item.key, item.value]))
    const fields = asset.visibleKeys.slice(0, 2).map((key) => ({
      key,
      value: propMap.get(key) ?? ''
    }))

    const cardHeight = fields.length > 0 ? 156 : 96
    const topY = Math.round((canvas.height - cardHeight) / 2)
    const bg = theme === 'dark' ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)'
    const border = theme === 'dark' ? 'rgba(71, 85, 105, 0.85)' : 'rgba(203, 213, 225, 0.95)'
    const ink = theme === 'dark' ? '#f1f5f9' : '#0f172a'
    const muted = theme === 'dark' ? '#94a3b8' : '#64748b'

    ctx.fillStyle = bg
    ctx.strokeStyle = border
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(12, topY, canvas.width - 24, cardHeight, 20)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(12, topY, 12, cardHeight, [20, 0, 0, 20])
    ctx.fill()

    const { display, mono } = getActiveCanvasFonts(fontRevision)
    ctx.fillStyle = ink
    ctx.font = `600 34px ${display}`
    ctx.textBaseline = 'middle'
    const maxTitleW = canvas.width - 68
    let title = asset.name || '未命名资源'
    while (ctx.measureText(title).width > maxTitleW && title.length > 2) {
      title = `${title.slice(0, -2)}…`
    }
    ctx.fillText(title, 40, topY + 46)

    if (fields.length > 0) {
      ctx.font = `500 24px ${mono}`
      fields.forEach((field, idx) => {
        const y = topY + 96 + idx * 34
        const text = `${field.key}: ${field.value || '—'}`
        let line = text
        while (ctx.measureText(line).width > maxTitleW && line.length > 4) {
          line = `${line.slice(0, -2)}…`
        }
        ctx.fillStyle = muted
        ctx.fillText(line, 40, y)
      })
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

function ProceduralPresetMesh({
  preset,
  accent,
  footprint,
  isContainer,
  bodyColor,
  trimColor
}: {
  preset: Model3DPreset
  accent: string
  footprint: { width: number; depth: number }
  isContainer: boolean
  bodyColor: string
  trimColor: string
}): React.JSX.Element {
  if (isContainer || preset === 'container_zone') {
    const w = footprint.width
    const d = footprint.depth
    return (
      <group>
        <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.18, d]} />
          <meshPhysicalMaterial
            color={bodyColor}
            roughness={0.45}
            metalness={0.05}
            transparent
            opacity={0.78}
          />
        </mesh>
        <mesh position={[0, 0.21, -d / 2 + 0.08]}>
          <boxGeometry args={[w - 0.12, 0.04, 0.08]} />
          <meshStandardMaterial color={accent} roughness={0.38} />
        </mesh>
        <mesh position={[-w / 2 + 0.08, 0.21, 0]}>
          <boxGeometry args={[0.08, 0.04, d - 0.12]} />
          <meshStandardMaterial color={trimColor} roughness={0.5} />
        </mesh>
      </group>
    )
  }

  switch (preset) {
    case 'server_rack':
      return (
        <group>
          <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.05, 1.56, 0.92]} />
            <meshStandardMaterial color={trimColor} roughness={0.5} metalness={0.18} />
          </mesh>
          {[0.32, 0.65, 0.98, 1.3].map((slotY, idx) => (
            <group key={slotY} position={[0, slotY, 0.47]}>
              <mesh>
                <boxGeometry args={[0.88, 0.2, 0.04]} />
                <meshStandardMaterial color={bodyColor} roughness={0.4} metalness={0.1} />
              </mesh>
              <mesh position={[0.32, 0, 0.03]}>
                <boxGeometry args={[0.1, 0.05, 0.02]} />
                <meshStandardMaterial color={idx % 2 === 0 ? accent : '#10b981'} roughness={0.3} />
              </mesh>
            </group>
          ))}
        </group>
      )

    case 'physical_server':
      return (
        <group>
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.4, 1.15]} />
            <meshStandardMaterial color={bodyColor} roughness={0.42} metalness={0.16} />
          </mesh>
          <mesh position={[0, 0.44, 0]}>
            <boxGeometry args={[1.56, 0.06, 1.07]} />
            <meshStandardMaterial color={trimColor} roughness={0.5} />
          </mesh>
          <mesh position={[-0.68, 0.24, 0.59]}>
            <boxGeometry args={[0.18, 0.08, 0.03]} />
            <meshStandardMaterial color={accent} roughness={0.3} />
          </mesh>
          {[-0.25, 0, 0.25, 0.5].map((bx) => (
            <mesh key={bx} position={[bx, 0.22, 0.58]}>
              <boxGeometry args={[0.16, 0.18, 0.03]} />
              <meshStandardMaterial color={trimColor} roughness={0.6} />
            </mesh>
          ))}
        </group>
      )

    case 'firewall':
      return (
        <group>
          <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.38, 0.86, 0.42]} />
            <meshStandardMaterial color={bodyColor} roughness={0.42} metalness={0.12} />
          </mesh>
          {[-0.42, 0, 0.42].map((px) => (
            <mesh key={px} position={[px, 0.5, 0.22]}>
              <boxGeometry args={[0.26, 0.58, 0.08]} />
              <meshStandardMaterial color={accent} roughness={0.35} metalness={0.15} />
            </mesh>
          ))}
          <mesh position={[0, 0.92, 0]}>
            <boxGeometry args={[1.44, 0.08, 0.48]} />
            <meshStandardMaterial color={trimColor} roughness={0.48} />
          </mesh>
        </group>
      )

    case 'load_balancer':
      return (
        <group>
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.76, 0.82, 0.28, 6]} />
            <meshStandardMaterial color={bodyColor} roughness={0.42} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.52, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.52, 0.46, 6]} />
            <meshStandardMaterial color={accent} roughness={0.36} metalness={0.16} />
          </mesh>
          <mesh position={[0, 0.84, 0]}>
            <cylinderGeometry args={[0.26, 0.34, 0.14, 6]} />
            <meshStandardMaterial color={trimColor} roughness={0.45} />
          </mesh>
        </group>
      )

    case 'switch_router':
      return (
        <group>
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.48, 0.34, 1.0]} />
            <meshStandardMaterial color={bodyColor} roughness={0.4} metalness={0.15} />
          </mesh>
          <mesh position={[0, 0.4, 0]}>
            <boxGeometry args={[1.38, 0.05, 0.9]} />
            <meshStandardMaterial color={accent} roughness={0.35} />
          </mesh>
          {[-0.48, -0.24, 0, 0.24, 0.48].map((px) => (
            <mesh key={px} position={[px, 0.2, 0.51]}>
              <boxGeometry args={[0.12, 0.1, 0.03]} />
              <meshStandardMaterial color={trimColor} roughness={0.5} />
            </mesh>
          ))}
        </group>
      )

    case 'database':
      return (
        <group>
          {[0.18, 0.5, 0.82].map((cy) => (
            <mesh key={cy} position={[0, cy, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.64, 0.64, 0.24, 24]} />
              <meshStandardMaterial color={bodyColor} roughness={0.36} metalness={0.12} />
            </mesh>
          ))}
          {[0.34, 0.66].map((ry) => (
            <mesh key={ry} position={[0, ry, 0]}>
              <cylinderGeometry args={[0.6, 0.6, 0.08, 24]} />
              <meshStandardMaterial color={accent} roughness={0.35} />
            </mesh>
          ))}
        </group>
      )

    case 'cache_node':
      return (
        <group>
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.72, 0.78, 0.22, 8]} />
            <meshStandardMaterial color={trimColor} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.64, 0]} rotation={[0.35, 0.5, 0.2]} castShadow>
            <octahedronGeometry args={[0.48, 0]} />
            <meshPhysicalMaterial
              color={accent}
              roughness={0.22}
              metalness={0.08}
              transmission={0.25}
              transparent
              opacity={0.92}
            />
          </mesh>
        </group>
      )

    case 'message_queue':
      return (
        <group>
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.56, 0.22, 0.84]} />
            <meshStandardMaterial color={trimColor} roughness={0.5} />
          </mesh>
          {[-0.45, 0, 0.45].map((qx, idx) => (
            <mesh key={qx} position={[qx, 0.46, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.2, 0.2, 0.66, 16]} />
              <meshStandardMaterial
                color={idx === 1 ? accent : bodyColor}
                roughness={0.38}
                metalness={0.1}
              />
            </mesh>
          ))}
        </group>
      )

    case 'code_module':
      return (
        <group>
          <mesh position={[-0.22, 0.34, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.64, 0.66]} />
            <meshStandardMaterial color={bodyColor} roughness={0.4} metalness={0.08} />
          </mesh>
          <mesh position={[0.28, 0.52, -0.14]} castShadow>
            <boxGeometry args={[0.62, 0.52, 0.58]} />
            <meshStandardMaterial color={accent} roughness={0.35} metalness={0.1} />
          </mesh>
        </group>
      )

    case 'service_box':
    default:
      return (
        <group>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.36, 0.82, 0.96]} />
            <meshStandardMaterial color={bodyColor} roughness={0.38} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.89, 0]}>
            <boxGeometry args={[1.38, 0.08, 0.98]} />
            <meshStandardMaterial color={accent} roughness={0.35} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.44, 0.49]}>
            <boxGeometry args={[0.92, 0.34, 0.03]} />
            <meshStandardMaterial color={trimColor} roughness={0.5} />
          </mesh>
        </group>
      )
  }
}

function ModelAssetSlotComponent({
  nodeLayout,
  asset,
  renderMode,
  selected,
  traceState,
  theme,
  fontRevision = 0,
  livePositionsRef,
  customGlbUrl,
  base64Glb,
  onSelect,
  onDrillDown
}: ModelAssetSlotProps): React.JSX.Element {
  const groupRef = useRef<THREE.Group>(null)
  const initialY = renderMode === '3d-sandbox' ? nodeLayout.sandboxY : nodeLayout.layeredY
  const currentYRef = useRef(initialY)
  const [glbScene, setGlbScene] = useState<THREE.Object3D | null>(null)

  const accent = LAYER_ACCENT_HEX[asset.layer]
  const bodyColor = theme === 'dark' ? '#cbd5e1' : '#ffffff'
  const trimColor = theme === 'dark' ? '#475569' : '#cbd5e1'

  useEffect(() => {
    livePositionsRef.current.set(
      nodeLayout.viewNodeId,
      new THREE.Vector3(nodeLayout.x, currentYRef.current, nodeLayout.z)
    )
  }, [livePositionsRef, nodeLayout.viewNodeId, nodeLayout.x, nodeLayout.z])

  useEffect(() => {
    let active = true
    if (!base64Glb && !customGlbUrl) {
      return undefined
    }

    const loader = new GLTFLoader()
    if (base64Glb) {
      try {
        const buffer = decodeBase64ToBuffer(base64Glb)
        loader.parse(
          buffer,
          '',
          (gltf) => {
            if (active) setGlbScene(gltf.scene.clone())
          },
          () => {
            if (active) setGlbScene(null)
          }
        )
      } catch {
        queueMicrotask(() => {
          if (active) setGlbScene(null)
        })
      }
    } else if (customGlbUrl) {
      loader.load(
        customGlbUrl,
        (gltf) => {
          if (active) setGlbScene(gltf.scene.clone())
        },
        undefined,
        () => {
          if (active) setGlbScene(null)
        }
      )
    }

    return () => {
      active = false
    }
  }, [base64Glb, customGlbUrl])

  const labelTexture = useMemo(
    () => createAssetLabelTexture(asset, accent, theme, fontRevision),
    [asset, accent, fontRevision, theme]
  )

  useEffect(() => {
    return () => {
      labelTexture.dispose()
    }
  }, [labelTexture])

  const isDimmed = traceState === 'dimmed'
  const isHighlighted = selected || traceState === 'highlighted'

  useEffect(() => {
    const group = groupRef.current
    if (!group) return
    const targetOpacity = isDimmed ? 0.16 : 1
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const mat of mats) {
          if ('opacity' in mat) {
            if (!mat.userData.baseOpacity) {
              mat.userData.baseOpacity = mat.opacity
            }
            mat.transparent = targetOpacity < 1 || mat.userData.baseOpacity < 1
            mat.opacity = (mat.userData.baseOpacity as number) * targetOpacity
          }
        }
      }
    })
  }, [isDimmed])

  useFrame((_state, delta) => {
    const targetY = renderMode === '3d-sandbox' ? nodeLayout.sandboxY : nodeLayout.layeredY
    currentYRef.current = THREE.MathUtils.damp(currentYRef.current, targetY, 8, delta)

    if (groupRef.current) {
      groupRef.current.position.set(nodeLayout.x, currentYRef.current, nodeLayout.z)
    }

    const anchorOffset = nodeLayout.isContainer ? 0.18 : 0.45
    const vec = livePositionsRef.current.get(nodeLayout.viewNodeId)
    if (vec) {
      vec.set(nodeLayout.x, currentYRef.current + anchorOffset, nodeLayout.z)
    } else {
      livePositionsRef.current.set(
        nodeLayout.viewNodeId,
        new THREE.Vector3(nodeLayout.x, currentYRef.current + anchorOffset, nodeLayout.z)
      )
    }
  })

  const handleClick = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation()
    onSelect?.(asset.id, nodeLayout.viewNodeId)
  }

  const handleDoubleClick = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation()
    if (asset.childCanvasId) {
      onDrillDown?.(asset.id)
    }
  }

  const labelY = nodeLayout.isContainer ? 0.68 : asset.model3dPreset === 'server_rack' ? 2.15 : 1.55
  const ringScaleX = nodeLayout.isContainer ? nodeLayout.footprint.width / 2 + 0.18 : 1.05
  const ringScaleZ = nodeLayout.isContainer ? nodeLayout.footprint.depth / 2 + 0.18 : 0.85

  const activeGlbScene = base64Glb || customGlbUrl ? glbScene : null

  return (
    <group
      ref={groupRef}
      position={[nodeLayout.x, initialY, nodeLayout.z]}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      {activeGlbScene ? (
        <primitive object={activeGlbScene} />
      ) : (
        <ProceduralPresetMesh
          preset={asset.model3dPreset}
          accent={accent}
          footprint={nodeLayout.footprint}
          isContainer={nodeLayout.isContainer}
          bodyColor={bodyColor}
          trimColor={trimColor}
        />
      )}

      {isHighlighted && (
        <mesh
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[ringScaleX, ringScaleZ, 1]}
        >
          <ringGeometry args={[0.92, 1.04, 32]} />
          <meshBasicMaterial color="#2563eb" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
      )}

      {isHighlighted && (
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[ringScaleX * 2, 0.03, ringScaleZ * 2]} />
          <meshBasicMaterial color="#2563eb" wireframe transparent opacity={0.45} />
        </mesh>
      )}

      {asset.childCanvasId && (
        <mesh position={[0, labelY + 0.45, 0]} rotation={[0, Math.PI / 4, 0]}>
          <octahedronGeometry args={[0.14, 0]} />
          <meshStandardMaterial color="#2563eb" roughness={0.25} />
        </mesh>
      )}

      <sprite position={[0, labelY, 0]} scale={[2.75, 0.94, 1]}>
        <spriteMaterial
          map={labelTexture}
          transparent
          opacity={isDimmed ? 0.18 : 1}
          depthWrite={false}
        />
      </sprite>
    </group>
  )
}

export const ModelAssetSlot = memo(ModelAssetSlotComponent)
