export type FontPresetId = 'modern' | 'plex' | 'editorial' | 'system'

export interface FontPresetMeta {
  id: FontPresetId
  label: string
  description: string
  previewFontFamily: string
}

export const DEFAULT_FONT_PRESET: FontPresetId = 'modern'
const FONT_STORAGE_KEY = 'stratum:font-preset'

const FALLBACK_SANS =
  "'Segoe UI Variable', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei UI', sans-serif"
const FALLBACK_MONO =
  "'Cascadia Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'PingFang SC', 'Microsoft YaHei UI', monospace"

export const FONT_PRESETS: FontPresetMeta[] = [
  {
    id: 'modern',
    label: '清透现代',
    description: 'MiSans + Inter · 小字清秀通透',
    previewFontFamily: `'Inter Variable', 'MiSans VF', ${FALLBACK_SANS}`
  },
  {
    id: 'plex',
    label: '精密架构',
    description: 'IBM Plex 全家桶 · 工程图纸感',
    previewFontFamily: `'IBM Plex Sans', 'IBM Plex Sans SC', ${FALLBACK_SANS}`
  },
  {
    id: 'editorial',
    label: '人文汇报',
    description: '思源宋体标题 + 现代正文',
    previewFontFamily: `'Noto Serif SC', 'Inter Variable', 'MiSans VF', serif`
  },
  {
    id: 'system',
    label: '系统原生',
    description: 'Segoe UI / 微软雅黑',
    previewFontFamily: FALLBACK_SANS
  }
]

const VALID_PRESETS = new Set<FontPresetId>(FONT_PRESETS.map((item) => item.id))
const loadedPresets = new Set<FontPresetId>(['system'])
const loadingPromises = new Map<FontPresetId, Promise<void>>()

export function readStoredFontPreset(): FontPresetId {
  try {
    const raw = window.localStorage.getItem(FONT_STORAGE_KEY)
    if (raw && VALID_PRESETS.has(raw as FontPresetId)) {
      return raw as FontPresetId
    }
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return DEFAULT_FONT_PRESET
}

export async function loadFontPresetAssets(preset: FontPresetId): Promise<void> {
  if (loadedPresets.has(preset)) return
  const inflight = loadingPromises.get(preset)
  if (inflight) {
    await inflight
    return
  }

  const task = (async () => {
    if (preset === 'modern') {
      await Promise.all([
        import('@fontsource-variable/inter'),
        import('@fontsource-variable/jetbrains-mono'),
        import('misans/lib/Normal/MiSansVF.min.css')
      ])
    } else if (preset === 'plex') {
      await Promise.all([
        import('@fontsource/ibm-plex-sans/400.css'),
        import('@fontsource/ibm-plex-sans/500.css'),
        import('@fontsource/ibm-plex-sans/600.css'),
        import('@fontsource/ibm-plex-mono/400.css'),
        import('@fontsource/ibm-plex-mono/500.css'),
        import('@fontsource/ibm-plex-mono/600.css'),
        import('../assets/ibm-plex-sans-sc.css')
      ])
    } else if (preset === 'editorial') {
      await Promise.all([
        import('@fontsource-variable/inter'),
        import('@fontsource-variable/jetbrains-mono'),
        import('misans/lib/Normal/MiSansVF.min.css'),
        import('@fontsource/noto-serif-sc/500.css'),
        import('@fontsource/noto-serif-sc/600.css')
      ])
    }
    loadedPresets.add(preset)
  })()

  loadingPromises.set(preset, task)
  try {
    await task
  } finally {
    loadingPromises.delete(preset)
  }
}

export async function applyFontPreset(preset: FontPresetId): Promise<void> {
  document.documentElement.dataset.font = preset
  try {
    window.localStorage.setItem(FONT_STORAGE_KEY, preset)
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  await loadFontPresetAssets(preset)
  if (document.fonts?.ready) {
    await document.fonts.ready
  }
}

export function getActiveCanvasFonts(_revision = 0): {
  sans: string
  display: string
  mono: string
} {
  void _revision
  const styles = window.getComputedStyle(document.documentElement)
  const sans = styles.getPropertyValue('--font-sans').trim() || FALLBACK_SANS
  const display = styles.getPropertyValue('--font-display').trim() || sans
  const mono = styles.getPropertyValue('--font-mono').trim() || FALLBACK_MONO
  return { sans, display, mono }
}
