import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PdfViewMode } from '../types/document';

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  isHighlighted?: boolean;
  onWordSelect?: (word: string, context: string) => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  zoom,
  isHighlighted,
  onWordSelect,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageText, setPageText] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function draw() {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        setDimensions({ width: Math.floor(viewport.width), height: Math.floor(viewport.height) });

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;

        // Also cache plain text for dictionary lookup helper
        if (!cancelled && onWordSelect) {
          const tc = await page.getTextContent();
          const txt = tc.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (!cancelled) setPageText(txt);
        }
        setError(null);
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          setError('Failed to render this page.');
        }
      }
    }

    void draw();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, zoom, onWordSelect]);

  return (
    <div
      id={`pdf-page-${pageNumber}`}
      data-page={pageNumber}
      className={`relative mx-auto overflow-hidden rounded-md border bg-white shadow-md transition-shadow ${
        isHighlighted
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40'
          : 'border-black/10 dark:border-white/10'
      }`}
      style={
        dimensions
          ? { width: `${dimensions.width}px`, minHeight: `${dimensions.height}px` }
          : { width: `${Math.round(612 * zoom)}px`, minHeight: `${Math.round(792 * zoom)}px` }
      }
    >
      {error ? (
        <div className="flex h-full min-h-[240px] items-center justify-center p-6 text-sm text-neutral-600">
          {error}
        </div>
      ) : (
        <canvas ref={canvasRef} className="block" />
      )}

      {/* Subtle page footer label */}
      <div className="flex items-center justify-between border-t border-black/5 bg-neutral-50 px-3 py-1 text-[11px] text-neutral-500 tabular-nums">
        <span>Page {pageNumber}</span>
        {pageText && onWordSelect && (
          <button
            type="button"
            onClick={() => {
              const firstLong = pageText
                .split(/[^a-zA-Z'-]+/)
                .find((w) => w.length >= 6);
              if (firstLong) {
                onWordSelect(firstLong, pageText.slice(0, 240));
              }
            }}
            className="text-[#0067C0] hover:underline"
          >
            Inspect words
          </button>
        )}
      </div>
    </div>
  );
}

interface PdfViewerProps {
  pdfDoc: PDFDocumentProxy;
  pageCount: number;
  currentPage: number;
  viewMode: PdfViewMode;
  zoom: number;
  highlightedPage?: number;
  onPageChange: (page: number) => void;
  onWordSelect?: (word: string, context: string) => void;
}

export function PdfViewer({
  pdfDoc,
  pageCount,
  currentPage,
  viewMode,
  zoom,
  highlightedPage,
  onPageChange,
  onWordSelect,
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Track visible page during continuous scroll
  useEffect(() => {
    if (viewMode !== 'continuous') return;
    const root = containerRef.current?.closest('[data-reader-scroll]');
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) {
          const num = Number((visible[0].target as HTMLElement).dataset.page);
          if (num && num !== currentPage) {
            onPageChange(num);
          }
        }
      },
      { root, threshold: [0.35, 0.6] }
    );

    const nodes = containerRef.current?.querySelectorAll('[data-page]');
    nodes?.forEach((n) => observer.observe(n));

    return () => observer.disconnect();
  }, [viewMode, pageCount, zoom, currentPage, onPageChange]);

  const pagesToShow: number[] = [];
  if (viewMode === 'single') {
    pagesToShow.push(currentPage);
  } else if (viewMode === 'spread') {
    const left = currentPage % 2 === 0 ? Math.max(1, currentPage - 1) : currentPage;
    pagesToShow.push(left);
    if (left + 1 <= pageCount) pagesToShow.push(left + 1);
  } else {
    for (let p = 1; p <= pageCount; p++) pagesToShow.push(p);
  }

  return (
    <div
      ref={containerRef}
      className={`mx-auto py-8 px-4 sm:px-8 ${
        viewMode === 'spread'
          ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start justify-center'
          : 'flex flex-col items-center gap-7'
      }`}
    >
      {pagesToShow.map((pageNum) => (
        <PdfPageCanvas
          key={`${pageNum}-${zoom}`}
          pdfDoc={pdfDoc}
          pageNumber={pageNum}
          zoom={zoom}
          isHighlighted={highlightedPage === pageNum}
          onWordSelect={onWordSelect}
        />
      ))}
    </div>
  );
}
