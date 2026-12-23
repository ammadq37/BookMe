import { useState } from 'react';
import {
  BookOpen,
  Code2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Trash2,
} from 'lucide-react';
import type { DocumentFormat, LibraryEntry } from '../types/document';
import { estimateReadingTime, formatBytes, formatLabel } from '../utils/formatters';

interface LibraryViewProps {
  entries: LibraryEntry[];
  onOpenEntry: (entry: LibraryEntry) => void;
  onRemoveEntry: (id: string) => void;
  onTriggerUpload: () => void;
  onOpenRustProject: () => void;
  onOpenDictionary: () => void;
  onPreviewCover: (entry: LibraryEntry) => void;
}

function FormatIcon({ format, className }: { format: DocumentFormat; className?: string }) {
  switch (format) {
    case 'epub':
      return <BookOpen className={className} />;
    case 'pdf':
      return <FileText className={className} />;
    case 'csv':
      return <FileSpreadsheet className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'code':
    case 'json':
      return <Code2 className={className} />;
    default:
      return <FileText className={className} />;
  }
}

export function LibraryView({
  entries,
  onOpenEntry,
  onRemoveEntry,
  onTriggerUpload,
  onOpenRustProject,
  onOpenDictionary,
  onPreviewCover,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<'all' | 'books' | 'text' | 'images'>('all');

  const filteredEntries = entries.filter((entry) => {
    if (filter === 'books') return entry.format === 'epub' || entry.format === 'pdf' || entry.format === 'markdown';
    if (filter === 'images') return entry.format === 'image' || Boolean(entry.coverUrl);
    if (filter === 'text') return entry.format === 'code' || entry.format === 'text' || entry.format === 'csv' || entry.format === 'json';
    return true;
  });

  const featured = filteredEntries.filter((e) => Boolean(e.coverUrl));
  const compact = filteredEntries.filter((e) => !e.coverUrl);

  return (
    <div className="h-full overflow-y-auto fluent-scroll">
      <div className="mx-auto max-w-6xl px-6 sm:px-10 py-10 space-y-10">
        {/* Clean Fluent Welcome Hero */}
        <section className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--stroke-subtle)] pb-8">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
              Your BookMe library
            </h1>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Drop any EPUB, PDF, Markdown, high-resolution image, CSV, JSON, plain text, or source code file anywhere in this window. Double-click any word while reading to fetch live meanings from free open-source dictionaries (Wiktionary) and Google.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-[13px] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Open file</span>
            </button>
            <button
              type="button"
              onClick={onOpenRustProject}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--stroke-strong)] bg-[var(--card-surface)] px-4 py-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--card-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <Code2 className="h-4 w-4 text-[var(--text-secondary)]" />
              <span>Rust source</span>
            </button>
          </div>
        </section>

        {/* Filter bar */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 rounded-md bg-[var(--layer-surface)] p-1 border border-[var(--stroke-subtle)]">
              {(
                [
                  { id: 'all', label: 'All files' },
                  { id: 'books', label: 'Books & Guides' },
                  { id: 'images', label: 'Images & Covers' },
                  { id: 'text', label: 'Code & Data' },
                ] as { id: 'all' | 'books' | 'text' | 'images'; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[var(--card-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenDictionary}
              className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              Open live dictionary
            </button>
          </div>

          {/* Featured Cover Grid */}
          {featured.length > 0 && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((entry) => (
                <article
                  key={entry.id}
                  onClick={() => onOpenEntry(entry)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenEntry(entry);
                    }
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-lg border border-[var(--stroke-subtle)] bg-[var(--card-surface)] transition-colors hover:border-[var(--stroke-strong)] hover:bg-[var(--card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  <div className="relative aspect-[3/4] max-h-[260px] w-full overflow-hidden bg-[var(--mica-alt)]">
                    <img
                      src={entry.coverUrl}
                      alt={`Cover for ${entry.title}`}
                      referrerPolicy="no-referrer"
                      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                        entry.coverScale ? 'scale-[1.09] group-hover:scale-[1.12]' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPreviewCover(entry);
                      }}
                      title="Inspect full-resolution cover"
                      aria-label={`Inspect cover for ${entry.title}`}
                      className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-black/55 text-white opacity-0 transition-opacity hover:bg-black/75 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-1 flex-col p-5 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-tertiary)] tabular-nums">
                      <span>{formatLabel(entry.format)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {entry.pageCount
                          ? `${entry.pageCount} pages`
                          : entry.chapterCount
                            ? `${entry.chapterCount} chapters`
                            : estimateReadingTime(entry.wordCount)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(entry.fileSizeBytes)}</span>
                    </div>
                    <h2 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)] leading-snug">
                      {entry.title}
                    </h2>
                    <p className="text-[13px] text-[var(--text-secondary)]">{entry.author}</p>
                    <p className="pt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)] line-clamp-2">
                      {entry.description}
                    </p>
                    {entry.progressPercent > 0 && (
                      <div className="pt-3 mt-auto">
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)] mb-1 tabular-nums">
                          <span>Progress</span>
                          <span>{Math.round(entry.progressPercent)}%</span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--mica-base)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.min(100, entry.progressPercent)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Compact File Rows (code, text, csv, user uploads without covers) */}
          {compact.length > 0 && (
            <div className="space-y-3 pt-2">
              <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
                Source files, datasets & local documents
              </h2>
              <div className="divide-y divide-[var(--stroke-subtle)] rounded-lg border border-[var(--stroke-subtle)] bg-[var(--card-surface)]">
                {compact.map((entry) => (
                  <div
                    key={entry.id}
                    className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--card-hover)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenEntry(entry)}
                      className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                    >
                      <FormatIcon
                        format={entry.format}
                        className="h-4 w-4 shrink-0 text-[var(--text-secondary)] group-hover:text-[var(--accent)] transition-colors"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                          {entry.title}
                        </div>
                        <div className="truncate text-xs text-[var(--text-tertiary)]">
                          {entry.author} · {entry.fileName}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-4 shrink-0 text-xs text-[var(--text-tertiary)] tabular-nums">
                      <span className="hidden sm:inline">{formatLabel(entry.format)}</span>
                      <span>{formatBytes(entry.fileSizeBytes)}</span>
                      {!entry.isSample && (
                        <button
                          type="button"
                          onClick={() => onRemoveEntry(entry.id)}
                          aria-label={`Remove ${entry.title}`}
                          className="rounded p-1.5 text-[var(--text-tertiary)] hover:bg-black/5 hover:text-red-500 dark:hover:bg-white/10 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredEntries.length === 0 && (
            <div className="rounded-lg border border-dashed border-[var(--stroke-strong)] py-14 text-center space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                No documents match this filter yet.
              </p>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="text-sm font-medium text-[var(--accent)] hover:underline"
              >
                Open a file from your computer
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
