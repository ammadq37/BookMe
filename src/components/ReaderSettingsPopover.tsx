import type {
  FontFamilyChoice,
  PaperTheme,
  ReaderSettings,
  ReadingWidth,
} from '../types/document';

interface ReaderSettingsPopoverProps {
  settings: ReaderSettings;
  onChange: (next: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

export function ReaderSettingsPopover({
  settings,
  onChange,
  onClose,
}: ReaderSettingsPopoverProps) {
  return (
    <>
      <div
        className="fixed inset-0 z-30"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Reading preferences"
        className="absolute right-0 top-full z-40 mt-2 w-[300px] rounded-lg border border-[var(--stroke-strong)] bg-[var(--card-surface)] p-4 shadow-xl space-y-4"
      >
        {/* Paper Theme */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Reading surface</div>
          <div className="grid grid-cols-5 gap-1.5">
            {(
              [
                { id: 'match', label: 'App', swatch: 'bg-gradient-to-br from-[#ffffff] to-[#1e1f22]' },
                { id: 'light', label: 'White', swatch: 'bg-white' },
                { id: 'sepia', label: 'Sepia', swatch: 'bg-[#f6efe0]' },
                { id: 'dark', label: 'Dark', swatch: 'bg-[#1e1f22]' },
                { id: 'contrast', label: 'Black', swatch: 'bg-[#0e0f11]' },
              ] as { id: PaperTheme; label: string; swatch: string }[]
            ).map((theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() => onChange({ paperTheme: theme.id })}
                className={`flex flex-col items-center gap-1 rounded-md p-1.5 text-[11px] transition-colors ${
                  settings.paperTheme === theme.id
                    ? 'ring-2 ring-[var(--accent)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)]'
                }`}
              >
                <span
                  className={`h-6 w-full rounded border border-black/15 dark:border-white/20 ${theme.swatch}`}
                />
                <span>{theme.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Font family */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Typeface</div>
          <div className="flex items-center gap-1 rounded-md bg-[var(--mica-base)] p-1">
            {(
              [
                { id: 'serif', label: 'Serif', cls: 'font-serif' },
                { id: 'sans', label: 'Sans', cls: 'font-sans' },
                { id: 'mono', label: 'Mono', cls: 'font-mono' },
              ] as { id: FontFamilyChoice; label: string; cls: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onChange({ fontFamily: f.id })}
                className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${f.cls} ${
                  settings.fontFamily === f.id
                    ? 'bg-[var(--card-surface)] text-[var(--text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Font size */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Text size</span>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {settings.fontSize}px
            </span>
          </div>
          <input
            type="range"
            min={13}
            max={26}
            step={1}
            value={settings.fontSize}
            onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        {/* Line height */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Line spacing</span>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {settings.lineHeight.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={1.3}
            max={2.05}
            step={0.05}
            value={settings.lineHeight}
            onChange={(e) => onChange({ lineHeight: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        {/* Column width */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Column width</div>
          <div className="flex items-center gap-1 rounded-md bg-[var(--mica-base)] p-1">
            {(
              [
                { id: 'narrow', label: 'Narrow' },
                { id: 'comfortable', label: 'Comfort' },
                { id: 'wide', label: 'Wide' },
              ] as { id: ReadingWidth; label: string }[]
            ).map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onChange({ readingWidth: w.id })}
                className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  settings.readingWidth === w.id
                    ? 'bg-[var(--card-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
