import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Bookmark,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FolderOpen,
  ImagePlus,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  PanelLeft,
  Plus,
  ScrollText,
  Search,
  Square,
  Sun,
  Table2,
  Trash2,
  Type,
  WrapText,
  X,
} from 'lucide-react';
import { BlockRenderer } from './components/BlockRenderer';
import { DictionaryDrawer } from './components/DictionaryDrawer';
import { ImageCanvasView, ImageLightbox } from './components/ImageViewer';
import { LibraryView } from './components/LibraryView';
import { PdfViewer } from './components/PdfViewer';
import { ReaderSettingsPopover } from './components/ReaderSettingsPopover';
import { RustProjectView } from './components/RustProjectView';
import { TextCodeViewer } from './components/TextCodeViewer';
import { SAMPLE_LIBRARY_ENTRIES, loadSampleDocument } from './data/samples';
import { parseUploadedFile } from './parsers';
import {
  DEFAULT_READER_SETTINGS,
  type BookmarkItem,
  type LibraryEntry,
  type ParsedDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from './types/document';
import { estimateReadingTime, formatBytes, formatLabel } from './utils/formatters';

type AppRoute = 'library' | 'reader' | 'rust';

const SETTINGS_KEY = 'folio-reader-settings';
const BOOKMARKS_KEY = 'folio-bookmarks';
const PROGRESS_KEY = 'folio-progress';
const THEME_KEY = 'folio-theme';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getSentenceContext(node: Node | null, word: string): string {
  if (!node) return '';
  const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  const lower = word.toLowerCase();
  const hit = sentences.find((s) => s.toLowerCase().includes(lower));
  return (hit || text).trim().slice(0, 280);
}

function extractSelectionWord(e: ReactMouseEvent): { word: string; context: string } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return null;
  const raw = sel.toString().trim();
  const cleaned = raw.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, '');
  if (!cleaned || cleaned.length < 2 || cleaned.length > 48 || cleaned.includes(' ')) {
    return null;
  }
  const target = e.target as HTMLElement | null;
  if (target?.closest('button, a, input, textarea, select')) return null;
  const blockEl = target?.closest('p, li, blockquote, h1, h2, h3, h4, td, div[data-line]') || sel.anchorNode;
  return {
    word: cleaned,
    context: getSentenceContext(blockEl, cleaned),
  };
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  const [route, setRoute] = useState<AppRoute>('library');
  const [library, setLibrary] = useState<LibraryEntry[]>(SAMPLE_LIBRARY_ENTRIES);
  const [uploadedDocs, setUploadedDocs] = useState<Map<string, ParsedDocument>>(() => new Map());
  const [activeDoc, setActiveDoc] = useState<ParsedDocument | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [activePdfPage, setActivePdfPage] = useState(1);
  const [activeLineNumber, setActiveLineNumber] = useState<number | undefined>(undefined);
  const [activeBlockId, setActiveBlockId] = useState<string | undefined>(undefined);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'contents' | 'bookmarks'>('contents');
  const [focusMode, setFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => ({
    ...DEFAULT_READER_SETTINGS,
    ...loadJson<Partial<ReaderSettings>>(SETTINGS_KEY, {}),
  }));

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson<BookmarkItem[]>(BOOKMARKS_KEY, [])
  );
  const [progressMap, setProgressMap] = useState<Record<string, number>>(() =>
    loadJson<Record<string, number>>(PROGRESS_KEY, {})
  );

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCursor, setSearchCursor] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Dictionary drawer state
  const [dictOpen, setDictOpen] = useState(false);
  const [dictQuery, setDictQuery] = useState('');
  const [dictContext, setDictContext] = useState('');
  const [dictNonce, setDictNonce] = useState(0);

  // High-res image lightbox & cover assignment state
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string; caption?: string } | null>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);

  // File loading & drag-drop state
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const readerScrollRef = useRef<HTMLDivElement>(null);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist reader settings & bookmarks & progress
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(readerSettings));
    } catch {
      // ignore
    }
  }, [readerSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progressMap));
    } catch {
      // ignore
    }
  }, [progressMap]);

  // Update library progress whenever progressMap changes
  const libraryWithProgress = useMemo(
    () =>
      library.map((item) => ({
        ...item,
        progressPercent: progressMap[item.id] ?? item.progressPercent,
      })),
    [library, progressMap]
  );

  const openParsedDocument = useCallback((doc: ParsedDocument) => {
    setActiveDoc(doc);
    setActiveChapterIdx(0);
    setActivePdfPage(1);
    setActiveLineNumber(undefined);
    setActiveBlockId(undefined);
    setSearchQuery('');
    setSearchCursor(0);
    setLoadError(null);
    setRoute('reader');
    requestAnimationFrame(() => readerScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const handleOpenFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setLoadingDoc(true);
      setLoadError(null);
      try {
        const parsed = await parseUploadedFile(files[0]);
        setUploadedDocs((prev) => {
          const next = new Map(prev);
          next.set(parsed.id, parsed);
          return next;
        });
        setLibrary((prev) => {
          const entry: LibraryEntry = {
            id: parsed.id,
            title: parsed.title,
            author: parsed.author,
            fileName: parsed.fileName,
            format: parsed.format,
            fileSizeBytes: parsed.fileSizeBytes,
            wordCount: parsed.wordCount,
            pageCount: parsed.pdfPageCount,
            chapterCount: parsed.chapters?.length,
            coverUrl: parsed.coverUrl,
            description: parsed.description || `Opened from ${parsed.fileName}`,
            isSample: false,
            lastOpenedAt: Date.now(),
            progressPercent: progressMap[parsed.id] ?? 0,
          };
          return [entry, ...prev.filter((item) => item.id !== parsed.id)];
        });
        openParsedDocument(parsed);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Could not parse this file.'
        );
      } finally {
        setLoadingDoc(false);
      }
    },
    [openParsedDocument, progressMap]
  );

  const handleOpenLibraryEntry = useCallback(
    async (entry: LibraryEntry) => {
      const cached = uploadedDocs.get(entry.id);
      if (cached) {
        openParsedDocument(cached);
        return;
      }
      if (entry.isSample) {
        setLoadingDoc(true);
        setLoadError(null);
        try {
          const doc = await loadSampleDocument(entry.id);
          setUploadedDocs((prev) => {
            const next = new Map(prev);
            next.set(doc.id, doc);
            return next;
          });
          openParsedDocument(doc);
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load sample document.');
        } finally {
          setLoadingDoc(false);
        }
      }
    },
    [openParsedDocument, uploadedDocs]
  );

  const handleRemoveEntry = useCallback(
    (id: string) => {
      setUploadedDocs((prev) => {
        const next = new Map(prev);
        const doc = next.get(id);
        doc?.cleanup?.();
        next.delete(id);
        return next;
      });
      setLibrary((prev) => prev.filter((e) => e.id !== id));
      if (activeDoc?.id === id) {
        setActiveDoc(null);
        setRoute('library');
      }
    },
    [activeDoc]
  );

  // Track reading progress for active document
  useEffect(() => {
    if (!activeDoc || route !== 'reader') return;
    let pct = 0;
    if (activeDoc.format === 'epub' && activeDoc.chapters && activeDoc.chapters.length > 0) {
      pct = ((activeChapterIdx + 1) / activeDoc.chapters.length) * 100;
    } else if (activeDoc.format === 'pdf' && activeDoc.pdfPageCount) {
      pct = (activePdfPage / activeDoc.pdfPageCount) * 100;
    } else {
      pct = 100;
    }
    setProgressMap((prev) => {
      const current = prev[activeDoc.id] ?? 0;
      if (Math.abs(current - pct) < 1) return prev;
      return { ...prev, [activeDoc.id]: Math.max(current, Math.round(pct)) };
    });
  }, [activeDoc, activeChapterIdx, activePdfPage, route]);

  // Compute live search matches across active document
  const searchMatches = useMemo<SearchMatch[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!activeDoc || !q || q.length < 2) return [];
    const results: SearchMatch[] = [];

    if ((activeDoc.format === 'epub' || activeDoc.format === 'markdown') && activeDoc.chapters) {
      activeDoc.chapters.forEach((ch, chIdx) => {
        ch.blocks.forEach((block) => {
          const text =
            'plainText' in block
              ? block.plainText
              : block.type === 'code'
                ? block.code
                : block.type === 'list'
                  ? block.items.map((it) => it.plainText).join(' ')
                  : block.type === 'table'
                    ? [...block.headers, ...block.rows.flat()].join(' ')
                    : '';
          const pos = text.toLowerCase().indexOf(q);
          if (pos !== -1 && results.length < 150) {
            const start = Math.max(0, pos - 28);
            const end = Math.min(text.length, pos + q.length + 38);
            results.push({
              index: results.length,
              chapterIndex: chIdx,
              blockId: block.id,
              snippet: `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
            });
          }
        });
      });
    } else if (activeDoc.format === 'pdf' && activeDoc.pdfPageTexts) {
      activeDoc.pdfPageTexts.forEach((pt) => {
        const pos = pt.text.toLowerCase().indexOf(q);
        if (pos !== -1 && results.length < 150) {
          const start = Math.max(0, pos - 26);
          const end = Math.min(pt.text.length, pos + q.length + 34);
          results.push({
            index: results.length,
            pageNumber: pt.pageNumber,
            snippet: `${start > 0 ? '…' : ''}${pt.text.slice(start, end)}${end < pt.text.length ? '…' : ''}`,
          });
        }
      });
    } else if (activeDoc.lines) {
      const targetLines =
        activeDoc.format === 'json' && readerSettings.jsonPrettyView && activeDoc.jsonFormatted
          ? activeDoc.jsonFormatted.split('\n')
          : activeDoc.lines;
      for (let i = 0; i < targetLines.length && results.length < 150; i++) {
        if (targetLines[i].toLowerCase().includes(q)) {
          results.push({
            index: results.length,
            lineNumber: i + 1,
            snippet: targetLines[i].trim().slice(0, 72),
          });
        }
      }
    }

    return results;
  }, [activeDoc, searchQuery, readerSettings.jsonPrettyView]);

  const jumpToSearchMatch = useCallback(
    (match: SearchMatch) => {
      if (match.chapterIndex !== undefined) {
        setActiveChapterIdx(match.chapterIndex);
        setActiveBlockId(match.blockId);
        if (match.blockId) {
          setTimeout(() => {
            document.getElementById(match.blockId!)?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }, 80);
        }
      } else if (match.pageNumber !== undefined) {
        setActivePdfPage(match.pageNumber);
        setTimeout(() => {
          document.getElementById(`pdf-page-${match.pageNumber}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 80);
      } else if (match.lineNumber !== undefined) {
        setActiveLineNumber(match.lineNumber);
      }
    },
    []
  );

  const stepSearch = useCallback(
    (dir: 1 | -1) => {
      if (searchMatches.length === 0) return;
      const next = (searchCursor + dir + searchMatches.length) % searchMatches.length;
      setSearchCursor(next);
      jumpToSearchMatch(searchMatches[next]);
    },
    [jumpToSearchMatch, searchCursor, searchMatches]
  );

  // Dictionary trigger helper
  const openDictionaryForWord = useCallback((word: string, context = '') => {
    setDictQuery(word);
    setDictContext(context);
    setDictOpen(true);
    setDictNonce((n) => n + 1);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (mod && e.key.toLowerCase() === 'f' && route === 'reader') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDictOpen((prev) => !prev);
      } else if (e.key === 'F11' && route === 'reader') {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (searchOpen) setSearchOpen(false);
        else if (focusMode) setFocusMode(false);
        else if (dictOpen) setDictOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dictOpen, focusMode, route, searchOpen, settingsOpen]);

  // Global drag-and-drop handlers
  const handleDragEnter = (e: DragEvent) => {
    e.preventDefault();
    dragDepthRef.current++;
    if (e.dataTransfer.types.includes('Files')) setDragActive(true);
  };
  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    dragDepthRef.current--;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setDragActive(false);
    }
  };
  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
  };
  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    if (e.dataTransfer.files?.length > 0) {
      void handleOpenFiles(e.dataTransfer.files);
    }
  };

  // Bookmark toggle
  const currentBookmarkMatch = useMemo(() => {
    if (!activeDoc) return undefined;
    return bookmarks.find((b) => {
      if (b.docId !== activeDoc.id) return false;
      if (activeDoc.format === 'epub') return b.chapterIndex === activeChapterIdx;
      if (activeDoc.format === 'pdf') return b.pageNumber === activePdfPage;
      return true;
    });
  }, [activeChapterIdx, activeDoc, activePdfPage, bookmarks]);

  const toggleBookmark = () => {
    if (!activeDoc) return;
    if (currentBookmarkMatch) {
      setBookmarks((prev) => prev.filter((b) => b.id !== currentBookmarkMatch.id));
      return;
    }
    let label = activeDoc.title;
    let snippet = `${formatLabel(activeDoc.format)} · ${formatBytes(activeDoc.fileSizeBytes)}`;
    if (activeDoc.format === 'epub' && activeDoc.chapters?.[activeChapterIdx]) {
      const ch = activeDoc.chapters[activeChapterIdx];
      label = ch.title;
      snippet = ch.plainText.slice(0, 96);
    } else if (activeDoc.format === 'pdf') {
      label = `Page ${activePdfPage}`;
      snippet = activeDoc.pdfPageTexts?.[activePdfPage - 1]?.text.slice(0, 96) || activeDoc.title;
    }
    const newItem: BookmarkItem = {
      id: `bm-${Date.now()}`,
      docId: activeDoc.id,
      label,
      snippet,
      createdAt: Date.now(),
      chapterIndex: activeDoc.format === 'epub' ? activeChapterIdx : undefined,
      pageNumber: activeDoc.format === 'pdf' ? activePdfPage : undefined,
    };
    setBookmarks((prev) => [newItem, ...prev]);
    setSidebarTab('bookmarks');
    setSidebarOpen(true);
  };

  const handleTocClick = (item: TocItem) => {
    if (item.chapterIndex !== undefined) {
      setActiveChapterIdx(item.chapterIndex);
      setActiveBlockId(item.anchorId);
      setTimeout(() => {
        if (item.anchorId) {
          document.getElementById(item.anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    } else if (item.pageNumber !== undefined) {
      setActivePdfPage(item.pageNumber);
      setTimeout(() => {
        document.getElementById(`pdf-page-${item.pageNumber}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    } else if (item.lineNumber !== undefined) {
      setActiveLineNumber(item.lineNumber);
    }
  };

  const docBookmarks = useMemo(
    () => (activeDoc ? bookmarks.filter((b) => b.docId === activeDoc.id) : []),
    [activeDoc, bookmarks]
  );

  // Paper theme CSS class
  const paperClass = useMemo(() => {
    switch (readerSettings.paperTheme) {
      case 'light':
        return 'paper-light';
      case 'sepia':
        return 'paper-sepia';
      case 'dark':
        return 'paper-dark';
      case 'contrast':
        return 'paper-contrast';
      default:
        return darkMode ? 'paper-dark' : 'paper-light';
    }
  }, [darkMode, readerSettings.paperTheme]);

  const activeChapter = activeDoc?.chapters?.[activeChapterIdx];
  const readingWidthClass =
    readerSettings.readingWidth === 'narrow'
      ? 'max-w-2xl'
      : readerSettings.readingWidth === 'wide'
        ? 'max-w-5xl'
        : 'max-w-3xl';
  const proseFontClass =
    readerSettings.fontFamily === 'sans'
      ? 'font-sans'
      : readerSettings.fontFamily === 'mono'
        ? 'font-mono'
        : 'font-serif';

  return (
    <div
      className="mica-window relative flex h-screen w-screen flex-col overflow-hidden text-[var(--text-primary)]"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Hidden file picker */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".epub,.pdf,.md,.markdown,.png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,.svg,.tif,.tiff,.txt,.log,.csv,.tsv,.json,.rs,.ts,.tsx,.js,.jsx,.py,.toml,.yaml,.yml,.xml,.html,.css,.sql,.sh,.c,.cpp,.h,.go,.java,.cs,.ini,.cfg,.env"
        onChange={(e) => {
          if (e.target.files) void handleOpenFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Hidden custom cover image picker */}
      <input
        ref={coverInputRef}
        type="file"
        className="hidden"
        accept=".png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,.svg"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && activeDoc) {
            const url = URL.createObjectURL(file);
            setActiveDoc((prev) => (prev ? { ...prev, coverUrl: url } : prev));
            setLibrary((prev) =>
              prev.map((item) =>
                item.id === activeDoc.id ? { ...item, coverUrl: url, coverScale: false } : item
              )
            );
            setUploadedDocs((prev) => {
              const next = new Map(prev);
              const cached = next.get(activeDoc.id);
              if (cached) next.set(activeDoc.id, { ...cached, coverUrl: url });
              return next;
            });
          }
          e.target.value = '';
        }}
      />

      {/* Top Navigation Bar (clean 3-zone contract) */}
      {!focusMode && (
        <header className="flex h-13 shrink-0 items-center justify-between gap-8 border-b border-[var(--stroke-subtle)] bg-[var(--layer-surface)]/80 px-5 backdrop-blur-md">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setRoute('library')}
            className="text-[17px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            BookMe
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav aria-label="Primary" className="flex items-center gap-6 text-[13px] font-medium">
            <button
              type="button"
              onClick={() => setRoute('library')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                route === 'library'
                  ? 'text-[var(--accent)] underline decoration-[var(--accent)] decoration-2 underline-offset-[14px]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Library
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeDoc) setRoute('reader');
                else if (library[0]) void handleOpenLibraryEntry(library[0]);
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                route === 'reader'
                  ? 'text-[var(--accent)] underline decoration-[var(--accent)] decoration-2 underline-offset-[14px]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Reader
            </button>
            <button
              type="button"
              onClick={() => setRoute('rust')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                route === 'rust'
                  ? 'text-[var(--accent)] underline decoration-[var(--accent)] decoration-2 underline-offset-[14px]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Rust Project
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Open file</span>
          </button>
        </header>
      )}

      {/* Workspace utility bar (below top header, keeps top bar clean) */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--stroke-subtle)] bg-[var(--mica-alt)] px-4">
        <div className="flex items-center gap-2 min-w-0">
          {route === 'reader' && activeDoc && (
            <>
              {!focusMode && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  title={sidebarOpen ? 'Hide pane' : 'Show pane'}
                  aria-label={sidebarOpen ? 'Hide navigation pane' : 'Show navigation pane'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
              )}
              <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {activeDoc.title}
              </span>
              <span className="hidden md:inline text-xs text-[var(--text-tertiary)] whitespace-nowrap shrink-0">
                · {formatLabel(activeDoc.format)}
                {activeDoc.format === 'epub' && activeDoc.chapters
                  ? ` · ${activeChapterIdx + 1}/${activeDoc.chapters.length}`
                  : activeDoc.format === 'pdf' && activeDoc.pdfPageCount
                    ? ` · ${activePdfPage}/${activeDoc.pdfPageCount}`
                    : ` · ${estimateReadingTime(activeDoc.wordCount)}`}
              </span>
            </>
          )}
          {route === 'library' && (
            <span className="text-xs text-[var(--text-tertiary)] whitespace-nowrap tabular-nums">
              {library.length} items · Supports EPUB, PDF, Images, Markdown, CSV, JSON, Text & Code
            </span>
          )}
          {route === 'rust' && (
            <span className="text-xs text-[var(--text-tertiary)] whitespace-nowrap">
              Windows 11 Fluent Design · Cargo Workspace
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Format-specific reader controls */}
          {route === 'reader' && activeDoc?.format === 'pdf' && (
            <div className="hidden sm:flex items-center gap-1 mr-2 pr-2 border-r border-[var(--stroke-subtle)]">
              <button
                type="button"
                onClick={() =>
                  setReaderSettings((s) => ({
                    ...s,
                    pdfViewMode: s.pdfViewMode === 'continuous' ? 'single' : s.pdfViewMode === 'single' ? 'spread' : 'continuous',
                  }))
                }
                title={`PDF layout: ${readerSettings.pdfViewMode}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]"
              >
                {readerSettings.pdfViewMode === 'continuous' ? (
                  <ScrollText className="h-3.5 w-3.5" />
                ) : readerSettings.pdfViewMode === 'spread' ? (
                  <Columns2 className="h-3.5 w-3.5" />
                ) : (
                  <Square className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  setReaderSettings((s) => ({ ...s, pdfZoom: Math.max(0.6, +(s.pdfZoom - 0.15).toFixed(2)) }))
                }
                aria-label="Zoom out"
                className="inline-flex h-8 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-11 text-center font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {Math.round(readerSettings.pdfZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setReaderSettings((s) => ({ ...s, pdfZoom: Math.min(2.4, +(s.pdfZoom + 0.15).toFixed(2)) }))
                }
                aria-label="Zoom in"
                className="inline-flex h-8 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {route === 'reader' && activeDoc?.format === 'csv' && (
            <button
              type="button"
              onClick={() => setReaderSettings((s) => ({ ...s, csvTableView: !s.csvTableView }))}
              className="mr-1 inline-flex items-center gap-1.5 rounded-md px-2.5 h-8 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>{readerSettings.csvTableView ? 'Table' : 'Raw'}</span>
            </button>
          )}

          {route === 'reader' && activeDoc?.format === 'json' && (
            <button
              type="button"
              onClick={() => setReaderSettings((s) => ({ ...s, jsonPrettyView: !s.jsonPrettyView }))}
              className="mr-1 inline-flex items-center gap-1.5 rounded-md px-2.5 h-8 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <span>{readerSettings.jsonPrettyView ? 'Formatted' : 'Raw'}</span>
            </button>
          )}

          {route === 'reader' && (activeDoc?.format === 'code' || activeDoc?.format === 'text') && (
            <button
              type="button"
              onClick={() => setReaderSettings((s) => ({ ...s, wordWrap: !s.wordWrap }))}
              title="Toggle word wrap"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                readerSettings.wordWrap
                  ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)]'
              }`}
            >
              <WrapText className="h-4 w-4" />
            </button>
          )}

          {route === 'reader' && activeDoc && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  if (!searchOpen) requestAnimationFrame(() => searchInputRef.current?.focus());
                }}
                title="Find in document (Ctrl+F)"
                aria-label="Find in document"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  searchOpen
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleBookmark}
                title={currentBookmarkMatch ? 'Remove bookmark' : 'Bookmark position'}
                aria-label={currentBookmarkMatch ? 'Remove bookmark' : 'Bookmark position'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  currentBookmarkMatch
                    ? 'text-[var(--accent)] bg-[var(--accent-subtle)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bookmark className={`h-4 w-4 ${currentBookmarkMatch ? 'fill-current' : ''}`} />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  title="Typography & reading surface"
                  aria-label="Typography settings"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    settingsOpen
                      ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Type className="h-4 w-4" />
                </button>
                {settingsOpen && (
                  <ReaderSettingsPopover
                    settings={readerSettings}
                    onChange={(next) => setReaderSettings((prev) => ({ ...prev, ...next }))}
                    onClose={() => setSettingsOpen(false)}
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => setFocusMode((v) => !v)}
                title={focusMode ? 'Exit focus mode (Esc)' : 'Focus mode (F11)'}
                aria-label={focusMode ? 'Exit focus mode' : 'Focus mode'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
            </>
          )}

          {/* Dictionary toggle — accessible across all views */}
          <button
            type="button"
            onClick={() => setDictOpen((v) => !v)}
            title="Live Dictionary (Ctrl+D)"
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              dictOpen
                ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookOpenText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dictionary</span>
          </button>

          {/* Dark / Light Mode toggle */}
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Inline search bar */}
      {route === 'reader' && searchOpen && (
        <div className="flex items-center gap-2 border-b border-[var(--stroke-subtle)] bg-[var(--layer-surface)] px-4 py-2">
          <Search className="h-3.5 w-3.5 text-[var(--text-tertiary)] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                stepSearch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Search in document…"
            className="w-full max-w-sm rounded-md border border-[var(--stroke-strong)] bg-[var(--card-surface)] px-2.5 py-1 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
          />
          <span className="text-xs text-[var(--text-tertiary)] tabular-nums whitespace-nowrap">
            {searchQuery.trim().length >= 2
              ? searchMatches.length > 0
                ? `${searchCursor + 1} of ${searchMatches.length}`
                : 'No matches'
              : ''}
          </span>
          <button
            type="button"
            onClick={() => stepSearch(-1)}
            disabled={searchMatches.length === 0}
            aria-label="Previous match"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--card-hover)] disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => stepSearch(1)}
            disabled={searchMatches.length === 0}
            aria-label="Next match"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--card-hover)] disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            aria-label="Close search"
            className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error banner */}
      {loadError && (
        <div className="flex items-center justify-between gap-4 border-b border-red-500/30 bg-red-500/10 px-5 py-2.5 text-[13px] text-[var(--text-primary)]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setLoadError(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Navigation Pane (only inside Reader view when expanded) */}
        {route === 'reader' && activeDoc && sidebarOpen && !focusMode && (
          <aside className="hidden lg:flex w-[264px] shrink-0 flex-col border-r border-[var(--stroke-subtle)] bg-[var(--layer-surface)]">
            <div className="p-4 border-b border-[var(--stroke-subtle)] space-y-3">
              {/* High-res cover preview & quick actions */}
              {activeDoc.coverUrl && activeDoc.format !== 'image' && (
                <div className="group relative overflow-hidden rounded-md border border-[var(--stroke-subtle)] bg-[var(--mica-alt)]">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        src: activeDoc.coverUrl!,
                        alt: `${activeDoc.title} — Cover`,
                        caption: activeDoc.author,
                      })
                    }
                    className="block aspect-[3/4] max-h-[168px] w-full overflow-hidden"
                    title="Inspect full-resolution cover"
                  >
                    <img
                      src={activeDoc.coverUrl}
                      alt={`Cover for ${activeDoc.title}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    title="Replace cover picture"
                    aria-label="Replace cover picture"
                    className="absolute bottom-2 right-2 inline-flex h-7 items-center gap-1 rounded bg-black/65 px-2 text-[11px] font-medium text-white opacity-0 transition-opacity hover:bg-black/80 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <ImagePlus className="h-3 w-3" />
                    <span>Cover</span>
                  </button>
                </div>
              )}

              <div className="space-y-0.5">
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                  {activeDoc.title}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
                  <span className="truncate">{activeDoc.author}</span>
                  {!activeDoc.coverUrl && activeDoc.format !== 'image' && (
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="shrink-0 text-[var(--accent)] hover:underline"
                    >
                      Add cover
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 rounded-md bg-[var(--mica-base)] p-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('contents')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors ${
                    sidebarTab === 'contents'
                      ? 'bg-[var(--card-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <List className="h-3 w-3" />
                  <span>Contents</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('bookmarks')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors tabular-nums ${
                    sidebarTab === 'bookmarks'
                      ? 'bg-[var(--card-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Bookmark className="h-3 w-3" />
                  <span>Saved ({docBookmarks.length})</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto fluent-scroll p-2.5">
              {sidebarTab === 'contents' ? (
                activeDoc.toc.length > 0 ? (
                  <ul className="space-y-0.5">
                    {activeDoc.toc.map((item) => {
                      const isActive =
                        (item.chapterIndex !== undefined &&
                          activeDoc.format === 'epub' &&
                          item.chapterIndex === activeChapterIdx) ||
                        (item.pageNumber !== undefined &&
                          activeDoc.format === 'pdf' &&
                          item.pageNumber === activePdfPage);
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleTocClick(item)}
                            style={{ paddingLeft: `${10 + (item.level - 1) * 12}px` }}
                            className={`w-full rounded-md py-1.5 pr-2.5 text-left text-[12.5px] leading-snug transition-colors ${
                              isActive
                                ? 'bg-[var(--accent-subtle)] text-[var(--accent)] font-medium'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="line-clamp-2">{item.label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-2 py-6 text-center text-xs text-[var(--text-tertiary)]">
                    No headings or outline entries found in this file.
                  </p>
                )
              ) : docBookmarks.length > 0 ? (
                <ul className="space-y-1">
                  {docBookmarks.map((bm) => (
                    <li
                      key={bm.id}
                      className="group rounded-md p-2.5 hover:bg-[var(--card-hover)] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (bm.chapterIndex !== undefined) setActiveChapterIdx(bm.chapterIndex);
                            if (bm.pageNumber !== undefined) {
                              setActivePdfPage(bm.pageNumber);
                              setTimeout(() => {
                                document.getElementById(`pdf-page-${bm.pageNumber}`)?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                });
                              }, 60);
                            }
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                            {bm.label}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11.5px] text-[var(--text-tertiary)]">
                            {bm.snippet}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBookmarks((prev) => prev.filter((x) => x.id !== bm.id))}
                          aria-label="Delete bookmark"
                          className="rounded p-1 text-[var(--text-tertiary)] opacity-0 group-hover:opacity-100 hover:text-red-500 transition-opacity"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-2 py-6 text-center text-xs text-[var(--text-tertiary)]">
                  No bookmarks yet. Click the bookmark icon while reading to save your place.
                </p>
              )}
            </div>

            <div className="border-t border-[var(--stroke-subtle)] px-4 py-2.5 text-[11px] text-[var(--text-tertiary)] tabular-nums">
              {activeDoc.wordCount.toLocaleString()} words · {formatBytes(activeDoc.fileSizeBytes)}
            </div>
          </aside>
        )}

        {/* Primary Viewport */}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          {loadingDoc && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[var(--mica-base)]/80 backdrop-blur-sm">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)] mb-3" />
              <p className="text-sm text-[var(--text-secondary)]">Opening document…</p>
            </div>
          )}

          {route === 'library' && (
            <LibraryView
              entries={libraryWithProgress}
              onOpenEntry={(entry) => void handleOpenLibraryEntry(entry)}
              onRemoveEntry={handleRemoveEntry}
              onTriggerUpload={() => fileInputRef.current?.click()}
              onOpenRustProject={() => setRoute('rust')}
              onOpenDictionary={() => setDictOpen(true)}
              onPreviewCover={(entry) => {
                if (entry.coverUrl) {
                  setLightboxImage({
                    src: entry.coverUrl,
                    alt: `${entry.title} — Cover`,
                    caption: entry.author,
                  });
                }
              }}
            />
          )}

          {route === 'rust' && <RustProjectView />}

          {route === 'reader' && activeDoc && (
            <div
              className={`h-full w-full ${paperClass} transition-colors duration-200`}
              onDoubleClick={(e) => {
                if (activeDoc.format === 'image') return;
                const picked = extractSelectionWord(e);
                if (picked) {
                  openDictionaryForWord(picked.word, picked.context);
                }
              }}
            >
              {/* High-resolution standalone image viewer */}
              {activeDoc.format === 'image' && activeDoc.imageUrl && (
                <ImageCanvasView
                  src={activeDoc.imageUrl}
                  alt={activeDoc.title}
                  fileName={activeDoc.fileName}
                  fileSizeBytes={activeDoc.fileSizeBytes}
                  initialWidth={activeDoc.imageWidth}
                  initialHeight={activeDoc.imageHeight}
                  mimeType={activeDoc.imageMime}
                  onSetAsCover={() => setCoverPickerOpen(true)}
                />
              )}

              {/* EPUB & Markdown structured reader */}
              {(activeDoc.format === 'epub' || activeDoc.format === 'markdown') && activeChapter && (
                <div
                  ref={readerScrollRef}
                  data-reader-scroll
                  className="h-full overflow-y-auto fluent-scroll"
                >
                  <article
                    className={`mx-auto ${readingWidthClass} ${proseFontClass} px-6 sm:px-12 py-12`}
                    style={{
                      fontSize: `${readerSettings.fontSize}px`,
                      lineHeight: readerSettings.lineHeight,
                    }}
                  >
                    <BlockRenderer
                      blocks={activeChapter.blocks}
                      searchQuery={searchQuery}
                      activeBlockId={activeBlockId}
                      onInternalChapterLink={(chIdx) => {
                        setActiveChapterIdx(chIdx);
                        readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onImageClick={(img) => setLightboxImage(img)}
                    />

                    {/* Chapter Pagination for EPUB */}
                    {activeDoc.format === 'epub' && activeDoc.chapters && activeDoc.chapters.length > 1 && (
                      <div className="mt-14 flex items-center justify-between gap-4 border-t border-black/10 pt-6 font-sans text-sm dark:border-white/10">
                        <button
                          type="button"
                          disabled={activeChapterIdx === 0}
                          onClick={() => {
                            setActiveChapterIdx((i) => Math.max(0, i - 1));
                            readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 font-medium opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-30 transition-colors"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          <span>Previous chapter</span>
                        </button>
                        <span className="text-xs opacity-60 tabular-nums">
                          {activeChapterIdx + 1} of {activeDoc.chapters.length}
                        </span>
                        <button
                          type="button"
                          disabled={activeChapterIdx >= activeDoc.chapters.length - 1}
                          onClick={() => {
                            setActiveChapterIdx((i) =>
                              Math.min(activeDoc.chapters!.length - 1, i + 1)
                            );
                            readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 font-medium opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-30 transition-colors"
                        >
                          <span>Next chapter</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </article>
                </div>
              )}

              {/* PDF Canvas Reader */}
              {activeDoc.format === 'pdf' && activeDoc.pdfDoc && activeDoc.pdfPageCount && (
                <div className="flex h-full flex-col bg-black/[0.04] dark:bg-black/25">
                  <div
                    ref={readerScrollRef}
                    data-reader-scroll
                    className="flex-1 overflow-auto fluent-scroll"
                  >
                    <PdfViewer
                      pdfDoc={activeDoc.pdfDoc}
                      pageCount={activeDoc.pdfPageCount}
                      currentPage={activePdfPage}
                      viewMode={readerSettings.pdfViewMode}
                      zoom={readerSettings.pdfZoom}
                      highlightedPage={searchMatches[searchCursor]?.pageNumber}
                      onPageChange={setActivePdfPage}
                      onWordSelect={openDictionaryForWord}
                    />
                  </div>
                  <div className="flex h-10 shrink-0 items-center justify-center gap-4 border-t border-[var(--stroke-subtle)] bg-[var(--layer-surface)] px-4 text-xs text-[var(--text-secondary)]">
                    <button
                      type="button"
                      disabled={activePdfPage <= 1}
                      onClick={() => {
                        const target = Math.max(1, activePdfPage - 1);
                        setActivePdfPage(target);
                        document.getElementById(`pdf-page-${target}`)?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--card-hover)] disabled:opacity-35"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="tabular-nums">
                      Page {activePdfPage} of {activeDoc.pdfPageCount}
                    </span>
                    <button
                      type="button"
                      disabled={activePdfPage >= activeDoc.pdfPageCount}
                      onClick={() => {
                        const target = Math.min(activeDoc.pdfPageCount!, activePdfPage + 1);
                        setActivePdfPage(target);
                        document.getElementById(`pdf-page-${target}`)?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--card-hover)] disabled:opacity-35"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Plain text, Code, JSON, and CSV Viewer */}
              {(activeDoc.format === 'text' ||
                activeDoc.format === 'code' ||
                activeDoc.format === 'json' ||
                activeDoc.format === 'csv') && (
                <TextCodeViewer
                  doc={activeDoc}
                  settings={readerSettings}
                  searchQuery={searchQuery}
                  activeLineNumber={activeLineNumber}
                />
              )}
            </div>
          )}
        </main>

        {/* Live Open-Source (Wiktionary) + Google Gemini Dictionary Drawer */}
        <DictionaryDrawer
          open={dictOpen}
          onClose={() => setDictOpen(false)}
          initialQuery={dictQuery}
          initialContext={dictContext}
          queryNonce={dictNonce}
        />
      </div>

      {/* Full-Resolution Image Lightbox */}
      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />

      {/* Assign Current High-Res Picture as Book Cover Dialog */}
      {coverPickerOpen && activeDoc?.imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assign cover to library item"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--stroke-strong)] bg-[var(--card-surface)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--stroke-subtle)] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Use picture as book cover
              </h2>
              <button
                type="button"
                onClick={() => setCoverPickerOpen(false)}
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[320px] divide-y divide-[var(--stroke-subtle)] overflow-y-auto fluent-scroll">
              {library
                .filter((item) => item.format !== 'image')
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const nextCover = activeDoc.imageUrl!;
                      setLibrary((prev) =>
                        prev.map((l) =>
                          l.id === item.id ? { ...l, coverUrl: nextCover, coverScale: false } : l
                        )
                      );
                      setUploadedDocs((prev) => {
                        const next = new Map(prev);
                        const doc = next.get(item.id);
                        if (doc) next.set(item.id, { ...doc, coverUrl: nextCover });
                        return next;
                      });
                      setCoverPickerOpen(false);
                      setRoute('library');
                    }}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-[var(--card-hover)] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                        {item.title}
                      </div>
                      <div className="truncate text-xs text-[var(--text-tertiary)]">
                        {item.author} · {formatLabel(item.format)}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-[var(--accent)]">Apply</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Drag & drop overlay */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[var(--mica-base)]/80 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-[var(--accent)] bg-[var(--card-surface)] px-12 py-10 text-center shadow-2xl">
            <FolderOpen className="mx-auto h-9 w-9 text-[var(--accent)] mb-3" />
            <p className="text-lg font-semibold text-[var(--text-primary)]">
              Drop file to open in BookMe
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              EPUB, PDF, Markdown, High-Res Images, CSV, JSON, plain text, or source code
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
