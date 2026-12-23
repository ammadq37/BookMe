import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ParsedDocument, PdfPageText, TocItem } from '../types/document';
import { countWords, makeDocId, stripExtension } from '../utils/formatters';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RawOutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: RawOutlineNode[];
}

async function resolveOutlineItems(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  nodes: RawOutlineNode[],
  level: number,
  counter: { value: number }
): Promise<TocItem[]> {
  const result: TocItem[] = [];
  for (const node of nodes) {
    let pageNumber: number | undefined;
    try {
      if (node.dest) {
        const destArray =
          typeof node.dest === 'string'
            ? await pdfDoc.getDestination(node.dest)
            : node.dest;
        if (Array.isArray(destArray) && destArray[0]) {
          const idx = await pdfDoc.getPageIndex(destArray[0] as Parameters<typeof pdfDoc.getPageIndex>[0]);
          pageNumber = idx + 1;
        }
      }
    } catch {
      pageNumber = undefined;
    }

    const children =
      node.items && node.items.length > 0
        ? await resolveOutlineItems(pdfDoc, node.items, level + 1, counter)
        : undefined;

    result.push({
      id: `pdf-toc-${counter.value++}`,
      label: node.title || 'Section',
      level,
      pageNumber,
      children,
    });
  }
  return result;
}

export async function parsePdfBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: {
    id?: string;
    titleOverride?: string;
    authorOverride?: string;
    coverOverride?: string;
    isSample?: boolean;
  }
): Promise<ParsedDocument> {
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdfDoc = await loadingTask.promise;

  let title = options?.titleOverride || stripExtension(fileName);
  let author = options?.authorOverride || 'PDF Document';

  try {
    const meta = await pdfDoc.getMetadata();
    const info = meta.info as Record<string, unknown> | undefined;
    if (!options?.titleOverride && typeof info?.Title === 'string' && info.Title.trim()) {
      title = info.Title.trim();
    }
    if (!options?.authorOverride && typeof info?.Author === 'string' && info.Author.trim()) {
      author = info.Author.trim();
    }
  } catch {
    // Metadata optional
  }

  // Extract outline if present
  let toc: TocItem[] = [];
  try {
    const rawOutline = await pdfDoc.getOutline();
    if (Array.isArray(rawOutline) && rawOutline.length > 0) {
      toc = await resolveOutlineItems(pdfDoc, rawOutline as RawOutlineNode[], 1, { value: 0 });
    }
  } catch {
    toc = [];
  }

  if (toc.length === 0) {
    const cap = Math.min(pdfDoc.numPages, 60);
    for (let p = 1; p <= cap; p++) {
      toc.push({
        id: `pdf-page-${p}`,
        label: `Page ${p}`,
        level: 1,
        pageNumber: p,
      });
    }
  }

  // Extract text per page (up to 150 pages immediately for responsive full-text search)
  const pdfPageTexts: PdfPageText[] = [];
  let totalWords = 0;
  const searchLimit = Math.min(pdfDoc.numPages, 150);

  for (let p = 1; p <= searchLimit; p++) {
    try {
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pdfPageTexts.push({ pageNumber: p, text });
      totalWords += countWords(text);
    } catch {
      pdfPageTexts.push({ pageNumber: p, text: '' });
    }
  }

  return {
    id: options?.id || makeDocId('pdf', fileName, buffer.byteLength),
    fileName,
    title,
    author,
    format: 'pdf',
    coverUrl: options?.coverOverride,
    fileSizeBytes: buffer.byteLength,
    wordCount: totalWords,
    toc,
    pdfDoc,
    pdfPageCount: pdfDoc.numPages,
    pdfPageTexts,
    cleanup: () => {
      void loadingTask.destroy();
    },
    isSample: options?.isSample,
    openedAt: Date.now(),
  };
}
