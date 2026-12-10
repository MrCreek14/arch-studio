import { useMemo, useState } from 'react'
import { findGlossaryMatches, type GlossaryEntry } from '../../lib/glossary'

interface GlossaryTextProps {
  text: string
  extraGlossary?: Record<string, string>
  className?: string
}

export function GlossaryText({
  text,
  extraGlossary,
  className = ''
}: GlossaryTextProps): React.JSX.Element {
  const [activeEntry, setActiveEntry] = useState<GlossaryEntry | null>(null)
  const matches = useMemo(() => findGlossaryMatches(text, extraGlossary), [extraGlossary, text])

  if (matches.length === 0) {
    return <span className={className}>{text}</span>
  }

  return (
    <span className={`relative inline ${className}`}>
      <span>{text}</span>
      <span className="mt-1.5 flex flex-wrap gap-1">
        {matches.slice(0, 4).map((entry) => (
          <span
            key={entry.term}
            className="relative inline-block"
            onMouseEnter={() => setActiveEntry(entry)}
            onMouseLeave={() => setActiveEntry((cur) => (cur?.term === entry.term ? null : cur))}
          >
            <button
              type="button"
              onClick={() => setActiveEntry((cur) => (cur?.term === entry.term ? null : entry))}
              className="rounded border border-dashed border-accent/45 bg-accent-soft/55 px-1.5 py-0.2 text-[10px] font-medium text-accent hover:bg-accent-soft"
            >
              ? {entry.term}
            </button>
            {activeEntry?.term === entry.term && (
              <span
                role="tooltip"
                className="absolute bottom-full left-0 z-40 mb-1.5 w-60 rounded-lg border border-line bg-panel p-2.5 text-left text-[11px] leading-4 text-ink shadow-xl"
              >
                <strong className="block font-semibold text-accent">{entry.term}</strong>
                <span className="mt-1 block text-muted">{entry.plainMeaning}</span>
              </span>
            )}
          </span>
        ))}
      </span>
    </span>
  )
}
