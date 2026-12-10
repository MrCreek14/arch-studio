import type { AssetEntity, DirectorStep, RelationEntity } from '../../../shared/schema'
import { ARCH_LAYER_META, RELATION_CATEGORY_META } from '../lib/archMeta'
import { LAYER_ACCENT_HEX } from '../scene3d/layout3d'

export interface VideoRecordOptions {
  resolution: '1080p' | '720p'
  format: 'mp4' | 'webm'
  showSubtitles: boolean
  showDetailCard: boolean
}

export interface VideoFrameOverlayState {
  projectName: string
  breadcrumbs: string[]
  stepIndex: number
  totalSteps: number
  step: DirectorStep
  focusedAsset?: AssetEntity
  focusedRelation?: RelationEntity
  theme: 'light' | 'dark'
}

export interface ScriptVideoRecorderHandle {
  start: () => void
  stop: () => Promise<Blob>
  cancel: () => void
}

function pickSupportedMimeType(): string {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime
    }
  }
  return ''
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim())
  const lines: string[] = []
  let current = ''

  for (const ch of chars) {
    const candidate = current + ch
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current)
      current = ch
      if (lines.length >= maxLines) {
        break
      }
    } else {
      current = candidate
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current)
  } else if (lines.length === maxLines && current) {
    const last = lines[maxLines - 1]
    lines[maxLines - 1] = `${last.slice(0, Math.max(1, last.length - 1))}…`
  }

  return lines
}

function drawTopBreadcrumbWatermark(
  ctx: CanvasRenderingContext2D,
  state: VideoFrameOverlayState,
  scale: number
): void {
  const isDark = state.theme === 'dark'
  const paddingX = 16 * scale
  const margin = 24 * scale
  const height = 38 * scale

  const crumbText =
    state.breadcrumbs.length > 0
      ? `${state.projectName} › ${state.breadcrumbs.join(' › ')}`
      : state.projectName
  const badgeText = `${state.stepIndex + 1}/${state.totalSteps} · ${state.step.title}`

  ctx.save()
  ctx.font = `600 ${Math.round(13 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  const badgeWidth = ctx.measureText(badgeText).width + 20 * scale
  ctx.font = `500 ${Math.round(13 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  const crumbMax = 440 * scale
  const crumbLines = wrapTextLines(ctx, crumbText, crumbMax, 1)
  const crumbWidth = Math.min(crumbMax, ctx.measureText(crumbLines[0] ?? '').width)

  const totalWidth = paddingX * 2 + crumbWidth + 14 * scale + badgeWidth

  drawRoundedRect(ctx, margin, margin, totalWidth, height, height / 2)
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.82)' : 'rgba(255, 255, 255, 0.88)'
  ctx.fill()
  ctx.lineWidth = Math.max(1, scale)
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(203, 213, 225, 0.9)'
  ctx.stroke()

  ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a'
  ctx.textBaseline = 'middle'
  ctx.font = `500 ${Math.round(13 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  ctx.fillText(crumbLines[0] ?? '', margin + paddingX, margin + height / 2)

  const badgeX = margin + paddingX + crumbWidth + 12 * scale
  const badgeH = 24 * scale
  const badgeY = margin + (height - badgeH) / 2
  drawRoundedRect(ctx, badgeX, badgeY, badgeWidth, badgeH, badgeH / 2)
  ctx.fillStyle = 'rgba(37, 99, 235, 0.14)'
  ctx.fill()

  ctx.fillStyle = isDark ? '#93c5fd' : '#1d4ed8'
  ctx.font = `600 ${Math.round(12 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  ctx.fillText(badgeText, badgeX + 10 * scale, margin + height / 2)
  ctx.restore()
}

function drawDetailCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  state: VideoFrameOverlayState,
  scale: number
): void {
  const asset = state.focusedAsset
  const rel = state.focusedRelation
  if (!asset && !rel) return

  const isDark = state.theme === 'dark'
  const cardW = 340 * scale
  const margin = 24 * scale
  const x = width - cardW - margin
  const y = margin
  const pad = 16 * scale

  const title = asset
    ? asset.name
    : `${rel?.shortLabel || RELATION_CATEGORY_META[rel!.category].label}`
  const subtitle = asset
    ? ARCH_LAYER_META[asset.layer].label
    : RELATION_CATEGORY_META[rel!.category].label
  const dotColor = asset
    ? LAYER_ACCENT_HEX[asset.layer]
    : (rel?.color ?? RELATION_CATEGORY_META[rel!.category].defaultColor)
  const summary = asset?.summary ?? ''

  const allProps = asset ? asset.properties : (rel?.properties ?? [])
  const highlightKeys = new Set(state.step.highlightPropertyKeys ?? [])
  const prioritized = [
    ...allProps.filter((p) => highlightKeys.has(p.key)),
    ...allProps.filter((p) => !highlightKeys.has(p.key))
  ].slice(0, 4)

  ctx.save()
  ctx.font = `400 ${Math.round(12 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  const summaryLines = summary ? wrapTextLines(ctx, summary, cardW - pad * 2, 2) : []

  const headerH = 54 * scale
  const summaryH = summaryLines.length > 0 ? summaryLines.length * 18 * scale + 10 * scale : 0
  const propsH = prioritized.length > 0 ? prioritized.length * 28 * scale + 14 * scale : 0
  const cardH = Math.max(92 * scale, headerH + summaryH + propsH + pad * 0.8)

  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)'
  ctx.shadowBlur = 20 * scale
  ctx.shadowOffsetY = 6 * scale
  drawRoundedRect(ctx, x, y, cardW, cardH, 14 * scale)
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)'
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.lineWidth = Math.max(1, scale)
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(203, 213, 225, 0.95)'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(x + pad + 5 * scale, y + pad + 10 * scale, 5 * scale, 0, Math.PI * 2)
  ctx.fillStyle = dotColor
  ctx.fill()

  ctx.textBaseline = 'top'
  ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a'
  ctx.font = `600 ${Math.round(14 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  const titleLines = wrapTextLines(ctx, title, cardW - pad * 2 - 18 * scale, 1)
  ctx.fillText(titleLines[0] ?? '', x + pad + 16 * scale, y + pad + 2 * scale)

  ctx.fillStyle = isDark ? '#94a3b8' : '#64748b'
  ctx.font = `500 ${Math.round(11 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
  ctx.fillText(subtitle, x + pad + 16 * scale, y + pad + 22 * scale)

  let cursorY = y + headerH
  if (summaryLines.length > 0) {
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155'
    ctx.font = `400 ${Math.round(12 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
    for (const line of summaryLines) {
      ctx.fillText(line, x + pad, cursorY)
      cursorY += 18 * scale
    }
    cursorY += 8 * scale
  }

  for (const prop of prioritized) {
    const isHighlighted = highlightKeys.has(prop.key)
    const rowY = cursorY
    const rowH = 24 * scale
    if (isHighlighted) {
      drawRoundedRect(ctx, x + pad - 4 * scale, rowY, cardW - pad * 2 + 8 * scale, rowH, 6 * scale)
      ctx.fillStyle = isDark ? 'rgba(37, 99, 235, 0.26)' : 'rgba(37, 99, 235, 0.1)'
      ctx.fill()
    }

    ctx.textBaseline = 'middle'
    ctx.fillStyle = isHighlighted
      ? isDark
        ? '#93c5fd'
        : '#2563eb'
      : isDark
        ? '#94a3b8'
        : '#64748b'
    ctx.font = `${isHighlighted ? '600' : '500'} ${Math.round(11.5 * scale)}px "Microsoft YaHei", "PingFang SC", sans-serif`
    ctx.fillText(wrapTextLines(ctx, prop.key, 110 * scale, 1)[0] ?? '', x + pad, rowY + rowH / 2)

    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a'
    ctx.font = `500 ${Math.round(11.5 * scale)}px Consolas, "Microsoft YaHei", monospace`
    const valStr = wrapTextLines(ctx, prop.value || '—', 165 * scale, 1)[0] ?? '—'
    const valW = ctx.measureText(valStr).width
    ctx.fillText(valStr, x + cardW - pad - valW, rowY + rowH / 2)

    cursorY += 28 * scale
  }

  ctx.restore()
}

function drawNarrationBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: VideoFrameOverlayState,
  scale: number
): void {
  const narration = state.step.narration.trim()
  if (!narration) return

  const maxBoxW = Math.min(width * 0.78, 960 * scale)
  const padX = 24 * scale
  const padY = 14 * scale
  const fontSize = Math.round(18 * scale)
  const lineHeight = 26 * scale

  ctx.save()
  ctx.font = `500 ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`
  const lines = wrapTextLines(ctx, narration, maxBoxW - padX * 2, 3)

  let longest = 0
  for (const line of lines) {
    longest = Math.max(longest, ctx.measureText(line).width)
  }

  const boxW = Math.min(maxBoxW, longest + padX * 2)
  const boxH = lines.length * lineHeight + padY * 2
  const boxX = (width - boxW) / 2
  const boxY = height - boxH - 32 * scale

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16 * scale)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'
  ctx.fill()
  ctx.lineWidth = Math.max(1, scale)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.textBaseline = 'top'
  lines.forEach((line, idx) => {
    const lineW = ctx.measureText(line).width
    ctx.fillText(line, (width - lineW) / 2, boxY + padY + idx * lineHeight)
  })
  ctx.restore()
}

export function createScriptVideoRecorder(
  options: VideoRecordOptions,
  getSourceCanvas: () => HTMLCanvasElement | null,
  getOverlayState: () => VideoFrameOverlayState | null
): ScriptVideoRecorderHandle {
  const width = options.resolution === '1080p' ? 1920 : 1280
  const height = options.resolution === '1080p' ? 1080 : 720
  const scale = width / 1280

  const compositor = document.createElement('canvas')
  compositor.width = width
  compositor.height = height
  const ctx = compositor.getContext('2d')
  if (!ctx) {
    throw new Error('无法创建 2D 离屏合成画布，当前环境不支持录屏')
  }

  // 缓存上一帧有效画面，避免跨画布/切模式瞬间产生黑帧
  const lastFrameCanvas = document.createElement('canvas')
  lastFrameCanvas.width = width
  lastFrameCanvas.height = height
  const lastFrameCtx = lastFrameCanvas.getContext('2d')
  let hasLastFrame = false

  const mimeType = pickSupportedMimeType()
  const stream = compositor.captureStream(0)
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: options.resolution === '1080p' ? 7_500_000 : 4_500_000
  })

  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data)
    }
  }

  let timerId: number | null = null
  let stopped = false

  const renderCompositorFrame = (): void => {
    if (stopped) return
    const overlay = getOverlayState()
    const isDark = overlay?.theme === 'dark'

    ctx.fillStyle = isDark ? '#0f172a' : '#f1f5f9'
    ctx.fillRect(0, 0, width, height)

    const sourceCanvas = getSourceCanvas()
    if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      const srcRatio = sourceCanvas.width / sourceCanvas.height
      const dstRatio = width / height
      let drawW = width
      let drawH = height
      let drawX = 0
      let drawY = 0
      if (srcRatio > dstRatio) {
        drawH = width / srcRatio
        drawY = (height - drawH) / 2
      } else {
        drawW = height * srcRatio
        drawX = (width - drawW) / 2
      }
      try {
        ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH)
        if (lastFrameCtx) {
          lastFrameCtx.fillStyle = isDark ? '#0f172a' : '#f1f5f9'
          lastFrameCtx.fillRect(0, 0, width, height)
          lastFrameCtx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH)
          hasLastFrame = true
        }
      } catch {
        if (hasLastFrame) {
          ctx.drawImage(lastFrameCanvas, 0, 0, width, height)
        }
      }
    } else if (hasLastFrame) {
      ctx.drawImage(lastFrameCanvas, 0, 0, width, height)
    }

    if (overlay) {
      drawTopBreadcrumbWatermark(ctx, overlay, scale)
      if (options.showDetailCard) {
        drawDetailCard(ctx, width, overlay, scale)
      }
      if (options.showSubtitles) {
        drawNarrationBar(ctx, width, height, overlay, scale)
      }
    }
    track.requestFrame()
  }

  const cleanupMedia = (): void => {
    stopped = true
    if (timerId !== null) {
      window.clearInterval(timerId)
      timerId = null
    }
    for (const track of stream.getTracks()) {
      track.stop()
    }
  }

  return {
    start: () => {
      recorder.start(250)
      renderCompositorFrame()
      timerId = window.setInterval(renderCompositorFrame, 1000 / 30)
    },
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupMedia()
          resolve(new Blob(chunks, { type: mimeType || 'video/webm' }))
          return
        }
        recorder.onstop = () => {
          cleanupMedia()
          resolve(new Blob(chunks, { type: mimeType || 'video/webm' }))
        }
        recorder.onerror = () => {
          cleanupMedia()
          reject(new Error('视频录制过程中发生异常'))
        }
        recorder.stop()
      }),
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.onstop = null
          recorder.stop()
        }
      } catch {
        // 忽略重复停止异常
      } finally {
        cleanupMedia()
      }
    }
  }
}
