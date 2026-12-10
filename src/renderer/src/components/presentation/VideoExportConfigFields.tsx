import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Select } from '../ui/Select'

interface VideoExportConfigFieldsProps {
  resolution: '1080p' | '720p'
  format: 'mp4' | 'webm'
  showSubtitles: boolean
  showDetailCard: boolean
  compact?: boolean
  onChangeResolution: (value: '1080p' | '720p') => void
  onChangeFormat: (value: 'mp4' | 'webm') => void
  onChangeShowSubtitles: (value: boolean) => void
  onChangeShowDetailCard: (value: boolean) => void
}

export function VideoExportConfigFields({
  resolution,
  format,
  showSubtitles,
  showDetailCard,
  compact = false,
  onChangeResolution,
  onChangeFormat,
  onChangeShowSubtitles,
  onChangeShowDetailCard
}: VideoExportConfigFieldsProps): React.JSX.Element {
  const [advancedOpen, setAdvancedOpen] = useState(false)

  return (
    <div className="space-y-2.5 text-xs">
      <div className={compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}>
        <label className="flex flex-col gap-1">
          <span className="font-medium text-muted">输出分辨率</span>
          <Select
            ariaLabel="输出分辨率"
            value={resolution}
            onChange={(val) => onChangeResolution(val as '1080p' | '720p')}
            options={[
              { value: '1080p', label: '1920 × 1080 (高清 MP4)' },
              { value: '720p', label: '1280 × 720 (轻量 MP4)' }
            ]}
          />
        </label>

        <div className="flex flex-col justify-end">
          <div className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[11px] text-muted">
            默认封装：<strong className="font-medium text-ink">H.264 MP4</strong>（微信/PPT 通用）
          </div>
        </div>
      </div>

      <div className={compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}>
        <label className="flex cursor-pointer items-center justify-between rounded-md border border-line bg-panel px-3 py-2">
          <span>合成底部演讲字幕条</span>
          <input
            type="checkbox"
            checked={showSubtitles}
            onChange={(e) => onChangeShowSubtitles(e.target.checked)}
            className="size-3.5 accent-blue-600"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between rounded-md border border-line bg-panel px-3 py-2">
          <span>合成右上角属性摘要卡</span>
          <input
            type="checkbox"
            checked={showDetailCard}
            onChange={(e) => onChangeShowDetailCard(e.target.checked)}
            className="size-3.5 accent-blue-600"
          />
        </label>
      </div>

      <div>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          {advancedOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          高级封装格式选项（默认直出 MP4）
        </button>

        {advancedOpen && (
          <div className="mt-1.5 rounded-md border border-line bg-panel p-2.5">
            <label className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">视频封装格式</span>
              <Select
                ariaLabel="封装格式"
                size="sm"
                value={format}
                onChange={(val) => onChangeFormat(val as 'mp4' | 'webm')}
                options={[
                  { value: 'mp4', label: 'MP4（推荐 · 微信/PPT 通用）' },
                  { value: 'webm', label: 'WebM（免转码快速）' }
                ]}
                className={compact ? 'min-w-0 max-w-[200px] flex-1' : 'w-52'}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  )
}
