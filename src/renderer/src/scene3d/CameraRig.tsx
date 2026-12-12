import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type ComponentRef, forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import type { Camera3DState, PresentationRenderMode } from '../../../shared/schema'
import { computeOverviewCamera, type SceneBounds3D } from './layout3d'

export interface CameraRigHandle {
  getCurrentCameraState: () => Camera3DState
  flyTo: (target: Camera3DState, durationMs?: number, onComplete?: () => void) => void
  resetView: () => void
}

interface CameraRigProps {
  bounds: SceneBounds3D
  renderMode: PresentationRenderMode
  initialCamera?: Camera3DState
  autoRotate?: boolean
  autoRotateSpeed?: number
  onUserInteract?: () => void
}

interface FlightState {
  startPos: THREE.Vector3
  startTarget: THREE.Vector3
  endPos: THREE.Vector3
  endTarget: THREE.Vector3
  elapsed: number
  duration: number
  onComplete?: () => void
}

export const CameraRig = forwardRef<CameraRigHandle, CameraRigProps>(function CameraRig(
  { bounds, renderMode, initialCamera, autoRotate = false, autoRotateSpeed = 0.75, onUserInteract },
  ref
) {
  const { camera } = useThree()
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null)
  const flightRef = useRef<FlightState | null>(null)
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    const start = initialCamera ?? computeOverviewCamera(bounds, renderMode)
    camera.position.set(...start.position)
    if (controlsRef.current) {
      controlsRef.current.target.set(...start.target)
      controlsRef.current.update()
    } else {
      camera.lookAt(...start.target)
    }
  }, [bounds, camera, initialCamera, renderMode])

  const startFlight = (target: Camera3DState, durationMs = 680, onComplete?: () => void): void => {
    const ctrlTarget = controlsRef.current?.target ?? new THREE.Vector3(0, 0, 0)
    flightRef.current = {
      startPos: camera.position.clone(),
      startTarget: ctrlTarget.clone(),
      endPos: new THREE.Vector3(...target.position),
      endTarget: new THREE.Vector3(...target.target),
      elapsed: 0,
      duration: Math.max(0.12, durationMs / 1000),
      onComplete
    }
  }

  useImperativeHandle(ref, () => ({
    getCurrentCameraState: () => {
      const target = controlsRef.current?.target ?? new THREE.Vector3(0, 0, 0)
      return {
        position: [
          Number(camera.position.x.toFixed(3)),
          Number(camera.position.y.toFixed(3)),
          Number(camera.position.z.toFixed(3))
        ],
        target: [
          Number(target.x.toFixed(3)),
          Number(target.y.toFixed(3)),
          Number(target.z.toFixed(3))
        ]
      }
    },
    flyTo: (target, durationMs = 680, onComplete) => {
      startFlight(target, durationMs, onComplete)
    },
    resetView: () => {
      startFlight(computeOverviewCamera(bounds, renderMode), 650)
    }
  }))

  useFrame((_state, delta) => {
    const flight = flightRef.current
    if (!flight) return

    flight.elapsed += delta
    const rawT = Math.min(1, flight.elapsed / flight.duration)
    const eased = 1 - Math.pow(1 - rawT, 3)

    camera.position.lerpVectors(flight.startPos, flight.endPos, eased)
    if (controlsRef.current) {
      controlsRef.current.target.lerpVectors(flight.startTarget, flight.endTarget, eased)
      controlsRef.current.update()
    } else {
      camera.lookAt(flight.endTarget)
    }

    if (rawT >= 1) {
      flightRef.current = null
      flight.onComplete?.()
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      autoRotate={autoRotate}
      autoRotateSpeed={autoRotateSpeed}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={3.5}
      maxDistance={95}
      onStart={() => {
        flightRef.current = null
        onUserInteract?.()
      }}
    />
  )
})
