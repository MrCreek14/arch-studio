import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { PresentationRenderMode } from '../../../shared/schema'
import { getActiveCanvasFonts } from '../lib/fontPresets'
import type { LayerPlateLayout, SceneBounds3D } from './layout3d'

interface LayerPlatesProps {
  plates: LayerPlateLayout[]
  bounds: SceneBounds3D
  renderMode: PresentationRenderMode
  theme: 'light' | 'dark'
  fontRevision?: number
}

function createPlateBadgeTexture(
  label: string,
  accentColor: string,
  theme: 'light' | 'dark',
  fontRevision = 0
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 420
  canvas.height = 96
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const bg = theme === 'dark' ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.92)'
    const border = theme === 'dark' ? 'rgba(71, 85, 105, 0.7)' : 'rgba(203, 213, 225, 0.95)'
    const ink = theme === 'dark' ? '#e2e8f0' : '#0f172a'

    ctx.fillStyle = bg
    ctx.strokeStyle = border
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(8, 12, canvas.width - 16, canvas.height - 24, 18)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = accentColor
    ctx.beginPath()
    ctx.roundRect(28, 30, 14, 36, 7)
    ctx.fill()

    const { display } = getActiveCanvasFonts(fontRevision)
    ctx.fillStyle = ink
    ctx.font = `600 32px ${display}`
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 58, canvas.height / 2 + 1)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

function GlassLayerPlate({
  plate,
  isLayered,
  theme,
  fontRevision
}: {
  plate: LayerPlateLayout
  isLayered: boolean
  theme: 'light' | 'dark'
  fontRevision: number
}): React.JSX.Element {
  const groupRef = useRef<THREE.Group>(null)
  const fillMatRef = useRef<THREE.MeshPhysicalMaterial>(null)
  const edgeMatRef = useRef<THREE.LineBasicMaterial>(null)
  const accentMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const badgeMatRef = useRef<THREE.SpriteMaterial>(null)
  const opacityRef = useRef(isLayered ? 1 : 0)

  const badgeTexture = useMemo(
    () => createPlateBadgeTexture(plate.label, plate.accentColor, theme, fontRevision),
    [fontRevision, plate.accentColor, plate.label, theme]
  )

  useEffect(() => {
    return () => {
      badgeTexture.dispose()
    }
  }, [badgeTexture])

  const plateGeom = useMemo(
    () => new THREE.BoxGeometry(plate.width, 0.08, plate.depth),
    [plate.depth, plate.width]
  )
  const edgesGeom = useMemo(() => new THREE.EdgesGeometry(plateGeom), [plateGeom])

  useEffect(() => {
    return () => {
      plateGeom.dispose()
      edgesGeom.dispose()
    }
  }, [edgesGeom, plateGeom])

  useFrame((_state, delta) => {
    const target = isLayered ? 1 : 0
    opacityRef.current = THREE.MathUtils.damp(opacityRef.current, target, 8, delta)
    const t = opacityRef.current

    if (groupRef.current) {
      groupRef.current.visible = t > 0.015
    }
    if (fillMatRef.current) {
      fillMatRef.current.opacity = t * (theme === 'dark' ? 0.34 : 0.42)
    }
    if (edgeMatRef.current) {
      edgeMatRef.current.opacity = t * 0.65
    }
    if (accentMatRef.current) {
      accentMatRef.current.opacity = t * 0.9
    }
    if (badgeMatRef.current) {
      badgeMatRef.current.opacity = t
    }
  })

  const plateTint = theme === 'dark' ? '#1e293b' : '#ffffff'
  const borderTint = theme === 'dark' ? '#475569' : '#cbd5e1'

  return (
    <group ref={groupRef} position={[plate.centerX, plate.y - 0.08, plate.centerZ]}>
      <mesh geometry={plateGeom} receiveShadow>
        <meshPhysicalMaterial
          ref={fillMatRef}
          color={plateTint}
          transparent
          opacity={theme === 'dark' ? 0.34 : 0.42}
          roughness={0.35}
          metalness={0.04}
          transmission={0.12}
          depthWrite={false}
        />
      </mesh>

      <lineSegments geometry={edgesGeom}>
        <lineBasicMaterial ref={edgeMatRef} color={borderTint} transparent opacity={0.65} />
      </lineSegments>

      <mesh position={[-plate.width / 2 + 0.06, 0.05, 0]}>
        <boxGeometry args={[0.09, 0.03, plate.depth - 0.24]} />
        <meshStandardMaterial
          ref={accentMatRef}
          color={plate.accentColor}
          transparent
          opacity={0.9}
          roughness={0.4}
        />
      </mesh>

      <sprite
        position={[-plate.width / 2 + 1.8, 0.32, plate.depth / 2 - 0.45]}
        scale={[3.2, 0.73, 1]}
      >
        <spriteMaterial ref={badgeMatRef} map={badgeTexture} transparent depthWrite={false} />
      </sprite>
    </group>
  )
}

export function LayerPlates({
  plates,
  bounds,
  renderMode,
  theme,
  fontRevision = 0
}: LayerPlatesProps): React.JSX.Element {
  const isLayered = renderMode === '3d-layered'
  const sandboxGroupRef = useRef<THREE.Group>(null)
  const groundMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const sandboxOpacityRef = useRef(isLayered ? 0 : 1)

  const groundW = Math.max(bounds.spanX + 10, 26)
  const groundD = Math.max(bounds.spanZ + 10, 22)
  const gridSize = Math.ceil(Math.max(groundW, groundD) / 2) * 2

  useFrame((_state, delta) => {
    const target = isLayered ? 0.12 : 1
    sandboxOpacityRef.current = THREE.MathUtils.damp(sandboxOpacityRef.current, target, 8, delta)
    if (sandboxGroupRef.current) {
      sandboxGroupRef.current.visible = sandboxOpacityRef.current > 0.02
    }
    if (groundMatRef.current) {
      groundMatRef.current.opacity = sandboxOpacityRef.current
    }
  })

  const groundColor = theme === 'dark' ? '#111c30' : '#f8fafc'
  const gridMain = theme === 'dark' ? '#334155' : '#cbd5e1'
  const gridSub = theme === 'dark' ? '#1e293b' : '#e2e8f0'

  return (
    <group>
      {plates.map((plate) => (
        <GlassLayerPlate
          key={`${plate.layer}-${plate.y}`}
          plate={plate}
          isLayered={isLayered}
          theme={theme}
          fontRevision={fontRevision}
        />
      ))}

      <group ref={sandboxGroupRef} position={[bounds.centerX, -0.05, bounds.centerZ]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1} receiveShadow>
          <planeGeometry args={[groundW, groundD]} />
          <meshStandardMaterial
            ref={groundMatRef}
            color={groundColor}
            roughness={0.92}
            metalness={0.02}
            transparent
          />
        </mesh>
        <gridHelper args={[gridSize, gridSize, gridMain, gridSub]} position={[0, 0.015, 0]} />
      </group>
    </group>
  )
}
