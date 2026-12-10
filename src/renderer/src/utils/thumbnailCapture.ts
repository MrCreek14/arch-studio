import { toJpeg } from 'html-to-image'
import type { PresentationRenderMode } from '../../../shared/schema'

const THUMB_WIDTH = 640
const THUMB_HEIGHT = 400
const THUMB_BG = '#F8FAFC'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = src
  })
}

function renderSourceToThumbnail(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): string | null {
  if (sourceWidth <= 0 || sourceHeight <= 0) return null

  const canvas = document.createElement('canvas')
  canvas.width = THUMB_WIDTH
  canvas.height = THUMB_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = THUMB_BG
  ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT)

  // 使用等比完整缩略排布，保证架构视图边缘节点不被粗暴裁剪
  const scale = Math.min(THUMB_WIDTH / sourceWidth, THUMB_HEIGHT / sourceHeight)
  const drawW = sourceWidth * scale
  const drawH = sourceHeight * scale
  const offsetX = (THUMB_WIDTH - drawW) / 2
  const offsetY = (THUMB_HEIGHT - drawH) / 2

  ctx.drawImage(source, offsetX, offsetY, drawW, drawH)

  let dataUrl = canvas.toDataURL('image/jpeg', 0.72)
  if (dataUrl.length > 55000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.58)
  }
  return dataUrl
}

export async function captureCanvasThumbnail(options: {
  isRootCanvas: boolean
  hasRootNodes: boolean
  renderMode: PresentationRenderMode
}): Promise<string | null | undefined> {
  if (!options.isRootCanvas) {
    return undefined
  }
  if (!options.hasRootNodes) {
    return null
  }

  try {
    if (options.renderMode === '2d') {
      const viewportEl = document.getElementById('arch-canvas-viewport')
      if (!viewportEl || viewportEl.clientWidth < 40 || viewportEl.clientHeight < 40) {
        return undefined
      }

      const rawJpeg = await toJpeg(viewportEl, {
        quality: 0.72,
        pixelRatio: 1,
        backgroundColor: THUMB_BG,
        filter: (domNode) => {
          if (!(domNode instanceof HTMLElement)) return true
          if (domNode.dataset.exportIgnore === 'true') return false
          if (domNode.classList.contains('react-flow__controls')) return false
          return true
        }
      })

      const img = await loadImage(rawJpeg)
      const scaled = renderSourceToThumbnail(
        img,
        img.naturalWidth || viewportEl.clientWidth,
        img.naturalHeight || viewportEl.clientHeight
      )
      return scaled ?? undefined
    }

    const webglCanvas = document.querySelector<HTMLCanvasElement>(
      '[data-arch-webgl-host="true"] canvas'
    )
    if (!webglCanvas || webglCanvas.width < 40 || webglCanvas.height < 40) {
      return undefined
    }
    return renderSourceToThumbnail(webglCanvas, webglCanvas.width, webglCanvas.height) ?? undefined
  } catch {
    return undefined
  }
}
