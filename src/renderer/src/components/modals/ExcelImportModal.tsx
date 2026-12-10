import { FileSpreadsheet, Upload, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ExcelSheetMapping, ExcelSheetPreview } from '../../../../shared/ipc-channels'
import type { ArchLayer } from '../../../../shared/schema'
import { ARCH_LAYERS, guessExcelMapping } from '../../lib/archMeta'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore } from '../../store/uiStore'
import { Select } from '../ui/Select'

interface SheetDraft {
  sheetName: string
  selected: boolean
  nameColumn: number
  layerColumn?: number
  summaryColumn?: number
  defaultLayer: ArchLayer
}

export function ExcelImportModal(): React.JSX.Element | null {
  const open = useUiStore((state) => state.excelModalOpen)
  const closeExcelModal = useUiStore((state) => state.closeExcelModal)
  const showToast = useUiStore((state) => state.showToast)
  const importExcel = useTemplateStore((state) => state.importExcel)

  const [filePath, setFilePath] = useState<string | null>(null)
  const [previews, setPreviews] = useState<ExcelSheetPreview[]>([])
  const [drafts, setDrafts] = useState<Record<string, SheetDraft>>({})
  const [activeSheet, setActiveSheet] = useState<string | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resetState = (): void => {
    setFilePath(null)
    setPreviews([])
    setDrafts({})
    setActiveSheet(null)
    setLoadingPreview(false)
    setImporting(false)
    setError(null)
  }

  const handleClose = (): void => {
    if (importing) return
    resetState()
    closeExcelModal()
  }

  const handleChooseFile = async (): Promise<void> => {
    setError(null)
    try {
      const chosen = await window.archAPI.files.choose('excel')
      if (!chosen) return
      setLoadingPreview(true)
      const sheets = await window.archAPI.excel.preview(chosen)
      if (sheets.length === 0) {
        setError('所选文件中未检测到包含有效表头的工作表')
        setLoadingPreview(false)
        return
      }
      const nextDrafts: Record<string, SheetDraft> = {}
      for (const sheet of sheets) {
        const guessed = guessExcelMapping(sheet.headers)
        nextDrafts[sheet.name] = {
          sheetName: sheet.name,
          selected: sheet.rowCount > 0,
          nameColumn: guessed.nameColumn,
          layerColumn: guessed.layerColumn,
          summaryColumn: guessed.summaryColumn,
          defaultLayer: 'application'
        }
      }
      setFilePath(chosen)
      setPreviews(sheets)
      setDrafts(nextDrafts)
      setActiveSheet(sheets[0]?.name ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取 Excel 文件失败')
    } finally {
      setLoadingPreview(false)
    }
  }

  const currentPreview = useMemo(
    () => previews.find((item) => item.name === activeSheet) ?? previews[0] ?? null,
    [previews, activeSheet]
  )
  const currentDraft = currentPreview ? drafts[currentPreview.name] : undefined

  const selectedCount = useMemo(
    () => Object.values(drafts).filter((item) => item.selected).length,
    [drafts]
  )

  const dynamicColumns = useMemo(() => {
    if (!currentPreview || !currentDraft) return []
    return currentPreview.headers
      .map((header, index) => ({ header, index }))
      .filter(
        ({ index }) =>
          index !== currentDraft.nameColumn &&
          index !== currentDraft.layerColumn &&
          index !== currentDraft.summaryColumn
      )
  }, [currentPreview, currentDraft])

  const updateDraft = (sheetName: string, patch: Partial<SheetDraft>): void => {
    setDrafts((prev) => ({
      ...prev,
      [sheetName]: { ...prev[sheetName], ...patch }
    }))
  }

  const handleImport = async (): Promise<void> => {
    if (!filePath || selectedCount === 0) return
    setImporting(true)
    setError(null)
    try {
      const mappings: ExcelSheetMapping[] = previews
        .map((sheet) => drafts[sheet.name])
        .filter((draft): draft is SheetDraft => Boolean(draft?.selected))
        .map((draft) => ({
          sheetName: draft.sheetName,
          nameColumn: draft.nameColumn,
          layerColumn: draft.layerColumn,
          summaryColumn: draft.summaryColumn,
          defaultLayer: draft.defaultLayer
        }))

      const result = await importExcel(filePath, mappings)
      resetState()
      closeExcelModal()
      showToast(`已导入 ${result.importedCount} 个资源模板（${result.groups.length} 个分组）`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败，请检查列映射')
      setImporting(false)
    }
  }

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="导入 Excel 模板"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet size={18} className="text-accent" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold">导入 Excel / CSV 模板</h2>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={handleClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-line bg-workspace px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {filePath ?? '请选择包含资源台账的标准平铺表格（.xlsx 或 .csv）'}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                第 1 行为列名，其余列将按原始顺序完整保留为资源属性
              </p>
            </div>
            <button
              type="button"
              disabled={loadingPreview || importing}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-xs font-medium hover:border-accent hover:text-accent disabled:opacity-60"
              onClick={() => void handleChooseFile()}
            >
              <Upload size={14} aria-hidden="true" />
              {loadingPreview ? '解析中...' : filePath ? '重新选择文件' : '选择文件'}
            </button>
          </div>

          {error && (
            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-600">
              {error}
            </p>
          )}

          {previews.length > 0 && currentPreview && currentDraft && (
            <div className="grid min-h-0 flex-1 grid-cols-[210px_1fr] gap-4">
              <div className="flex flex-col rounded-lg border border-line bg-workspace/60 p-2">
                <div className="px-2 py-1 text-xs font-medium text-muted">
                  工作表（{selectedCount}/{previews.length}）
                </div>
                <ul className="mt-1 space-y-1 overflow-auto">
                  {previews.map((sheet) => {
                    const draft = drafts[sheet.name]
                    const isCurrent = sheet.name === currentPreview.name
                    return (
                      <li key={sheet.name}>
                        <div
                          className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs ${
                            isCurrent ? 'bg-accent-soft text-accent' : 'hover:bg-panel'
                          }`}
                        >
                          <input
                            type="checkbox"
                            aria-label={`导入 ${sheet.name}`}
                            checked={Boolean(draft?.selected)}
                            onChange={(e) =>
                              updateDraft(sheet.name, { selected: e.target.checked })
                            }
                            className="size-3.5 rounded accent-blue-600"
                          />
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
                            onClick={() => setActiveSheet(sheet.name)}
                          >
                            <span className="truncate font-medium">{sheet.name}</span>
                            <span className="shrink-0 text-[11px] text-muted">
                              {sheet.rowCount} 行
                            </span>
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-muted">资源名称列（必填）</span>
                    <Select
                      ariaLabel="资源名称列"
                      value={String(currentDraft.nameColumn)}
                      onChange={(val) =>
                        updateDraft(currentPreview.name, {
                          nameColumn: Number(val)
                        })
                      }
                      options={currentPreview.headers.map((header, idx) => ({
                        value: String(idx),
                        label: header
                      }))}
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-muted">所属层级列（可选）</span>
                    <Select
                      ariaLabel="所属层级列"
                      value={
                        currentDraft.layerColumn === undefined
                          ? ''
                          : String(currentDraft.layerColumn)
                      }
                      onChange={(val) =>
                        updateDraft(currentPreview.name, {
                          layerColumn: val === '' ? undefined : Number(val)
                        })
                      }
                      options={[
                        { value: '', label: '不指定（使用默认层级）' },
                        ...currentPreview.headers.map((header, idx) => ({
                          value: String(idx),
                          label: header
                        }))
                      ]}
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-muted">默认层级</span>
                    <Select
                      ariaLabel="默认层级"
                      value={currentDraft.defaultLayer}
                      onChange={(val) =>
                        updateDraft(currentPreview.name, {
                          defaultLayer: val as ArchLayer
                        })
                      }
                      options={ARCH_LAYERS.map((meta) => ({
                        value: meta.layer,
                        label: meta.label
                      }))}
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-muted">简要作用列（可选）</span>
                    <Select
                      ariaLabel="简要作用列"
                      value={
                        currentDraft.summaryColumn === undefined
                          ? ''
                          : String(currentDraft.summaryColumn)
                      }
                      onChange={(val) =>
                        updateDraft(currentPreview.name, {
                          summaryColumn: val === '' ? undefined : Number(val)
                        })
                      }
                      options={[
                        { value: '', label: '不映射' },
                        ...currentPreview.headers.map((header, idx) => ({
                          value: String(idx),
                          label: header
                        }))
                      ]}
                    />
                  </label>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted">
                    保留的扩展属性列（{dynamicColumns.length} 列）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {dynamicColumns.length === 0 ? (
                      <span className="text-xs text-muted">无额外属性列</span>
                    ) : (
                      dynamicColumns.map(({ header, index }) => (
                        <span
                          key={`${header}-${index}`}
                          className="rounded border border-line bg-workspace px-2 py-0.5 text-xs text-ink"
                        >
                          {header}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="mb-1.5 text-xs font-medium text-muted">前 3 行数据预览</div>
                  <div className="max-h-48 overflow-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-workspace text-muted">
                        <tr>
                          {currentPreview.headers.map((header, idx) => (
                            <th
                              key={`${header}-${idx}`}
                              className="whitespace-nowrap border-b border-line px-2.5 py-1.5 font-medium"
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {currentPreview.sampleRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={currentPreview.headers.length}
                              className="px-3 py-4 text-center text-muted"
                            >
                              当前工作表暂无数据行
                            </td>
                          </tr>
                        ) : (
                          currentPreview.sampleRows.map((row, rowIdx) => (
                            <tr key={rowIdx} className="border-b border-line last:border-b-0">
                              {currentPreview.headers.map((_, colIdx) => (
                                <td
                                  key={colIdx}
                                  className="max-w-[180px] truncate whitespace-nowrap px-2.5 py-1.5 font-mono text-[11px]"
                                  title={row[colIdx] ?? ''}
                                >
                                  {row[colIdx] || '—'}
                                </td>
                              ))}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
            onClick={handleClose}
          >
            取消
          </button>
          <button
            type="button"
            disabled={!filePath || selectedCount === 0 || importing}
            className="h-8 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void handleImport()}
          >
            {importing ? '导入中...' : `一键导入（${selectedCount} 个工作表）`}
          </button>
        </footer>
      </div>
    </div>
  )
}
