import type { PDFDocumentProxy } from 'pdfjs-dist';

export type DocumentFormat =
  | 'epub'
  | 'pdf'
  | 'markdown'
  | 'code'
  | 'json'
  | 'csv'
  | 'image'
  | 'text';

export interface TocItem {
  id: string;
  label: string;
  level: number;
  chapterIndex?: number;
  anchorId?: string;
  pageNumber?: number;
  lineNumber?: number;
  children?: TocItem[];
}

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: InlineNode[]; chapterIndex?: number }
  | { type: 'br' };

export type ContentBlock =
  | { type: 'heading'; id: string; level: number; children: InlineNode[]; plainText: string }
  | { type: 'paragraph'; id: string; children: InlineNode[]; plainText: string }
  | { type: 'blockquote'; id: string; blocks: ContentBlock[]; plainText: string }
  | { type: 'list'; id: string; ordered: boolean; items: { checked?: boolean; children: InlineNode[]; plainText: string }[] }
  | { type: 'code'; id: string; language: string; code: string }
  | { type: 'table'; id: string; headers: string[]; rows: string[][] }
  | { type: 'image'; id: string; src: string; alt: string; caption?: string }
  | { type: 'hr'; id: string };

export interface ChapterContent {
  id: string;
  title: string;
  href: string;
  blocks: ContentBlock[];
  wordCount: number;
  plainText: string;
}

export interface PdfPageText {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  id: string;
  fileName: string;
  title: string;
  author: string;
  format: DocumentFormat;
  language?: string;
  publisher?: string;
  description?: string;
  coverUrl?: string;
  fileSizeBytes: number;
  wordCount: number;
  toc: TocItem[];
  // EPUB & Markdown structured content
  chapters?: ChapterContent[];
  // PDF handle & extracted text for search
  pdfDoc?: PDFDocumentProxy;
  pdfPageCount?: number;
  pdfPageTexts?: PdfPageText[];
  // Plain text / code / JSON / CSV
  rawText?: string;
  lines?: string[];
  csvHeaders?: string[];
  csvRows?: string[][];
  jsonFormatted?: string;
  jsonValid?: boolean;
  // High-res image documents
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageMime?: string;
  // Lifecycle cleanup for blob URLs / PDF handles
  cleanup?: () => void;
  isSample?: boolean;
  openedAt: number;
}

export interface LibraryEntry {
  id: string;
  title: string;
  author: string;
  fileName: string;
  format: DocumentFormat;
  fileSizeBytes: number;
  wordCount: number;
  pageCount?: number;
  chapterCount?: number;
  coverUrl?: string;
  coverScale?: boolean;
  description: string;
  isSample?: boolean;
  lastOpenedAt?: number;
  progressPercent: number;
}

export interface BookmarkItem {
  id: string;
  docId: string;
  label: string;
  snippet: string;
  createdAt: number;
  chapterIndex?: number;
  pageNumber?: number;
  lineNumber?: number;
}

export type PaperTheme = 'match' | 'light' | 'sepia' | 'dark' | 'contrast';
export type FontFamilyChoice = 'serif' | 'sans' | 'mono';
export type ReadingWidth = 'narrow' | 'comfortable' | 'wide';
export type PdfViewMode = 'single' | 'spread' | 'continuous';

export interface ReaderSettings {
  fontFamily: FontFamilyChoice;
  fontSize: number;
  lineHeight: number;
  readingWidth: ReadingWidth;
  paperTheme: PaperTheme;
  showLineNumbers: boolean;
  wordWrap: boolean;
  pdfViewMode: PdfViewMode;
  pdfZoom: number;
  csvTableView: boolean;
  jsonPrettyView: boolean;
}

export interface SearchMatch {
  index: number;
  chapterIndex?: number;
  pageNumber?: number;
  lineNumber?: number;
  blockId?: string;
  snippet: string;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.7,
  readingWidth: 'comfortable',
  paperTheme: 'match',
  showLineNumbers: true,
  wordWrap: true,
  pdfViewMode: 'continuous',
  pdfZoom: 1.15,
  csvTableView: true,
  jsonPrettyView: true,
};
