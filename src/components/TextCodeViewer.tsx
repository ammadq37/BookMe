import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ParsedDocument, ReaderSettings } from '../types/document';
import { tokenizeLine, tokenClassName } from '../utils/syntaxHighlight';

interface TextCodeViewerProps {
  doc: ParsedDocument;
  settings: ReaderSettings;
  searchQuery: string;
  activeLineNumber?: number;
}

function highlightMatches(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="rounded-[2px] bg-[var(--search-hit)] px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function TextCodeViewer({
  doc,
  settings,
  searchQuery,
  activeLineNumber,
}: TextCodeViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);

  const lines = useMemo(() => {
    if (doc.format === 'json') {
      const source = settings.jsonPrettyView ? doc.jsonFormatted || doc.rawText || '' : doc.rawText || '';
      return source.split('\n');
    }
    return doc.lines || (doc.rawText || '').split('\n');
  }, [doc, settings.jsonPrettyView]);

  const rowHeight = Math.round(Math.max(18, settings.fontSize * 1.6));
  const useVirtualization = !settings.wordWrap || lines.length > 450;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportHeight(el.clientHeight || 640);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Jump to active search line or outline symbol
  useEffect(() => {
    if (!activeLineNumber || !scrollRef.current) return;
    if (useVirtualization) {
      const targetTop = Math.max(0, (activeLineNumber - 4) * rowHeight);
      scrollRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    } else {
      const row = scrollRef.current.querySelector(`[data-line="${activeLineNumber}"]`);
      row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineNumber, rowHeight, useVirtualization]);

  // CSV Table View
  if (doc.format === 'csv' && settings.csvTableView && doc.csvHeaders && doc.csvRows) {
    return (
      <div className="h-full overflow-auto fluent-scroll p-6 sm:p-8">
        <div className="mx-auto max-w-6xl overflow-hidden rounded-lg border border-black/[0.09] dark:border-white/[0.09]">
          <div className="overflow-x-auto fluent-scroll">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-black/[0.09] bg-black/[0.03] dark:border-white/[0.09] dark:bg-white/[0.04]">
                  <th className="w-12 px-3 py-2.5 text-right font-mono text-[11px] font-medium opacity-60 tabular-nums">
                    #
                  </th>
                  {doc.csvHeaders.map((header, idx) => (
                    <th key={idx} className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {doc.csvRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b border-black/[0.05] last:border-b-0 hover:bg-black/[0.02] dark:border-white/[0.05] dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-3 py-2 text-right font-mono text-[11px] opacity-50 tabular-nums">
                      {rIdx + 1}
                    </td>
                    {doc.csvHeaders!.map((_, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2 tabular-nums">
                        {highlightMatches(row[cIdx] ?? '', searchQuery)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const language = doc.format === 'code' || doc.format === 'json' ? doc.language || 'text' : 'text';
  const fontClass =
    doc.format === 'code' || doc.format === 'json' || doc.format === 'csv'
      ? 'font-mono'
      : settings.fontFamily === 'serif'
        ? 'font-serif'
        : settings.fontFamily === 'mono'
          ? 'font-mono'
          : 'font-sans';

  if (useVirtualization) {
    const overscan = 16;
    const totalHeight = lines.length * rowHeight;
    const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const endIdx = Math.min(lines.length, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan);
    const visibleLines = lines.slice(startIdx, endIdx);

    return (
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="h-full overflow-auto fluent-scroll px-4 sm:px-8 py-6"
      >
        <div
          className={`relative mx-auto max-w-6xl ${fontClass}`}
          style={{ height: `${totalHeight}px`, fontSize: `${settings.fontSize}px` }}
        >
          <div
            className="absolute left-0 right-0 top-0"
            style={{ transform: `translateY(${startIdx * rowHeight}px)` }}
          >
            {visibleLines.map((line, offset) => {
              const lineNum = startIdx + offset + 1;
              const isActive = activeLineNumber === lineNum;
              return (
                <div
                  key={lineNum}
                  data-line={lineNum}
                  style={{ height: `${rowHeight}px`, lineHeight: `${rowHeight}px` }}
                  className={`flex items-baseline gap-4 px-2 rounded-[3px] whitespace-pre ${
                    isActive ? 'bg-[var(--accent-subtle)]' : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.025]'
                  }`}
                >
                  {settings.showLineNumbers && (
                    <span className="w-11 shrink-0 select-none text-right font-mono text-[0.78em] opacity-45 tabular-nums">
                      {lineNum}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    {language !== 'text' && !searchQuery.trim()
                      ? tokenizeLine(line, language).map((tok, tIdx) => (
                          <span key={tIdx} className={tokenClassName(tok.kind)}>
                            {tok.text}
                          </span>
                        ))
                      : highlightMatches(line || ' ', searchQuery)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Wrapped mode for comfortable prose reading of plain text files
  const maxWidthClass =
    settings.readingWidth === 'narrow'
      ? 'max-w-2xl'
      : settings.readingWidth === 'wide'
        ? 'max-w-5xl'
        : 'max-w-3xl';

  return (
    <div ref={scrollRef} className="h-full overflow-auto fluent-scroll px-6 sm:px-10 py-8">
      <div
        className={`mx-auto ${maxWidthClass} ${fontClass} space-y-0.5`}
        style={{ fontSize: `${settings.fontSize}px`, lineHeight: settings.lineHeight }}
      >
        {lines.map((line, idx) => {
          const lineNum = idx + 1;
          const isActive = activeLineNumber === lineNum;
          return (
            <div
              key={lineNum}
              data-line={lineNum}
              className={`flex items-baseline gap-4 rounded-[3px] px-2 -mx-2 ${
                isActive ? 'bg-[var(--accent-subtle)]' : ''
              }`}
            >
              {settings.showLineNumbers && (
                <span className="w-10 shrink-0 select-none text-right font-mono text-[0.74em] opacity-45 tabular-nums">
                  {lineNum}
                </span>
              )}
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                {language !== 'text' && !searchQuery.trim()
                  ? tokenizeLine(line, language).map((tok, tIdx) => (
                      <span key={tIdx} className={tokenClassName(tok.kind)}>
                        {tok.text}
                      </span>
                    ))
                  : highlightMatches(line || '\u00A0', searchQuery)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
