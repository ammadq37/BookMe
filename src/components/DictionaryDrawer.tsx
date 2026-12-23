import { useEffect, useRef, useState } from 'react';
import {
  BookOpenText,
  ExternalLink,
  Loader2,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { safeExternalHref } from '../utils/formatters';

export type DictionarySourceMode = 'both' | 'open' | 'google';

interface DictionarySense {
  partOfSpeech: string;
  definition: string;
  examples: string[];
  grammarLabel?: string;
}

interface DictionaryResult {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  senses: DictionarySense[];
  synonyms?: string[];
  antonyms?: string[];
  contextMeaning?: string;
  etymology?: string;
  usageNote?: string;
  sourceUrl?: string;
  sourceLabel: string;
}

type ProviderPayload =
  | { ok: true; data: DictionaryResult }
  | { ok: false; error: string }
  | null;

interface DictionaryApiResponse {
  word: string;
  source: DictionarySourceMode;
  openSource: ProviderPayload;
  google: ProviderPayload;
  error?: string;
}

interface DictionaryDrawerProps {
  open: boolean;
  onClose: () => void;
  initialQuery: string;
  initialContext: string;
  queryNonce: number;
}

const HISTORY_KEY = 'folio-dictionary-history';

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((w) => typeof w === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: string[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

export function DictionaryDrawer({
  open,
  onClose,
  initialQuery,
  initialContext,
  queryNonce,
}: DictionaryDrawerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [contextSentence, setContextSentence] = useState(initialContext);
  const [sourceMode, setSourceMode] = useState<DictionarySourceMode>(() => {
    try {
      const saved = localStorage.getItem('bookme-dict-source');
      if (saved === 'open' || saved === 'google' || saved === 'both') return saved;
    } catch {
      // ignore
    }
    return 'both';
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<DictionaryApiResponse | null>(null);
  const [history, setHistory] = useState<string[]>(() => loadHistory());
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const runLookup = async (
    targetWord: string,
    mode: DictionarySourceMode = sourceMode,
    ctx = contextSentence
  ) => {
    const cleaned = targetWord.trim();
    if (!cleaned) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/dictionary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          word: cleaned,
          source: mode,
          context: ctx,
        }),
      });
      const data = (await res.json()) as DictionaryApiResponse;
      if (!res.ok) {
        setError(data.error || 'Dictionary lookup failed.');
        setResponse(null);
      } else {
        setResponse(data);
        setHistory((prev) => {
          const next = [cleaned, ...prev.filter((w) => w.toLowerCase() !== cleaned.toLowerCase())].slice(0, 10);
          saveHistory(next);
          return next;
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError('Unable to reach the dictionary service. Check your connection and try again.');
      setResponse(null);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery);
      setContextSentence(initialContext);
      void runLookup(initialQuery, sourceMode, initialContext);
    } else {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryNonce, open]);

  const handleSourceChange = (mode: DictionarySourceMode) => {
    setSourceMode(mode);
    try {
      localStorage.setItem('bookme-dict-source', mode);
    } catch {
      // ignore
    }
    if (query.trim()) {
      void runLookup(query, mode, contextSentence);
    }
  };

  const playAudio = (url: string) => {
    const safe = safeExternalHref(url);
    if (!safe) return;
    const audio = new Audio(safe);
    void audio.play().catch(() => {
      // ignore autoplay block
    });
  };

  if (!open) return null;

  const renderSection = (fallbackLabel: string, payload: ProviderPayload) => {
    if (!payload) return null;
    if (!payload.ok) {
      return (
        <section className="space-y-2 border-t border-[var(--stroke-subtle)] pt-4 first:border-t-0 first:pt-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">{fallbackLabel}</h3>
            <span className="text-xs text-[var(--text-tertiary)]">Unavailable</span>
          </div>
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
            {payload.error}
          </p>
        </section>
      );
    }

    const entry = payload.data;
    const safeSource = entry.sourceUrl ? safeExternalHref(entry.sourceUrl) : null;

    return (
      <section className="space-y-3 border-t border-[var(--stroke-subtle)] pt-4 first:border-t-0 first:pt-0">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)] tracking-tight">
              {entry.word}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-tertiary)]">
              <span>{entry.sourceLabel || fallbackLabel}</span>
              {entry.phonetic && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                    {entry.phonetic}
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {entry.audioUrl && (
              <button
                type="button"
                onClick={() => playAudio(entry.audioUrl!)}
                aria-label="Play pronunciation"
                title="Play pronunciation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            )}
            {safeSource && (
              <a
                href={safeSource}
                target="_blank"
                rel="noopener noreferrer"
                title="Open source entry on Wiktionary"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        {entry.contextMeaning && (
          <div className="rounded-md bg-[var(--accent-subtle)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--text-primary)]">
            <span className="block text-[11px] font-semibold text-[var(--accent)] mb-1">
              In this sentence
            </span>
            {entry.contextMeaning}
          </div>
        )}

        <ol className="space-y-3">
          {entry.senses.map((sense, idx) => (
            <li key={`${fallbackLabel}-${idx}`} className="space-y-1">
              <div className="flex items-baseline gap-2 text-xs text-[var(--text-tertiary)]">
                <span className="font-mono tabular-nums">{idx + 1}.</span>
                <span className="font-medium italic text-[var(--text-secondary)]">
                  {sense.partOfSpeech}
                </span>
                {sense.grammarLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{sense.grammarLabel}</span>
                  </>
                )}
              </div>
              <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)] pl-5">
                {sense.definition}
              </p>
              {sense.examples.length > 0 && (
                <div className="pl-5 space-y-1 pt-0.5">
                  {sense.examples.map((ex, eIdx) => (
                    <p
                      key={eIdx}
                      className="text-[12.5px] italic leading-relaxed text-[var(--text-secondary)]"
                    >
                      “{ex}”
                    </p>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>

        {entry.synonyms && entry.synonyms.length > 0 && (
          <div className="pt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Synonyms: </span>
            {entry.synonyms.map((syn, idx) => (
              <span key={syn}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery(syn);
                    setContextSentence('');
                    void runLookup(syn, sourceMode, '');
                  }}
                  className="text-[var(--accent)] hover:underline"
                >
                  {syn}
                </button>
                {idx < entry.synonyms!.length - 1 ? ', ' : ''}
              </span>
            ))}
          </div>
        )}

        {entry.antonyms && entry.antonyms.length > 0 && (
          <div className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Antonyms: </span>
            {entry.antonyms.map((ant, idx) => (
              <span key={ant}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery(ant);
                    setContextSentence('');
                    void runLookup(ant, sourceMode, '');
                  }}
                  className="text-[var(--accent)] hover:underline"
                >
                  {ant}
                </button>
                {idx < entry.antonyms!.length - 1 ? ', ' : ''}
              </span>
            ))}
          </div>
        )}

        {(entry.etymology || entry.usageNote) && (
          <div className="space-y-1.5 border-t border-[var(--stroke-subtle)] pt-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            {entry.etymology && (
              <p>
                <span className="font-medium text-[var(--text-primary)]">Origin: </span>
                {entry.etymology}
              </p>
            )}
            {entry.usageNote && (
              <p>
                <span className="font-medium text-[var(--text-primary)]">Usage note: </span>
                {entry.usageNote}
              </p>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <aside
      aria-label="Dictionary"
      className="flex h-full w-full sm:w-[360px] shrink-0 flex-col border-l border-[var(--stroke-subtle)] bg-[var(--layer-surface)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--stroke-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpenText className="h-4 w-4 text-[var(--accent)] shrink-0" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap">
            Dictionary
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dictionary"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search & Source controls */}
      <div className="p-4 space-y-3 border-b border-[var(--stroke-subtle)]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setContextSentence('');
            void runLookup(query, sourceMode, '');
          }}
          className="relative flex items-center"
        >
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Look up any word…"
            className="w-full rounded-md border border-[var(--stroke-strong)] bg-[var(--card-surface)] py-2 pl-9 pr-16 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="absolute right-1.5 rounded px-2.5 py-1 text-xs font-medium bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            Lookup
          </button>
        </form>

        <div className="flex items-center gap-1 rounded-md bg-[var(--mica-base)] p-1">
          {(
            [
              { id: 'both', label: 'Both' },
              { id: 'open', label: 'Open Source' },
              { id: 'google', label: 'Google' },
            ] as { id: DictionarySourceMode; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSourceChange(item.id)}
              className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                sourceMode === item.id
                  ? 'bg-[var(--card-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {contextSentence && (
          <div className="flex items-start justify-between gap-2 text-xs text-[var(--text-tertiary)]">
            <p className="line-clamp-2 italic">“{contextSentence}”</p>
            <button
              type="button"
              onClick={() => {
                setContextSentence('');
                if (query.trim()) void runLookup(query, sourceMode, '');
              }}
              className="shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Results body */}
      <div className="flex-1 overflow-y-auto fluent-scroll p-4 space-y-5">
        {loading && (
          <div className="flex flex-col items-center justify-center py-12 text-center text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)] mb-2.5" />
            <p className="text-[13px]">
              Searching{' '}
              {sourceMode === 'both'
                ? 'Open Dictionary and Google'
                : sourceMode === 'open'
                  ? 'Wiktionary & Free Dictionary'
                  : 'Google Dictionary'}
              …
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-md border border-red-500/25 bg-red-500/10 p-3 text-[13px] text-[var(--text-primary)]">
            {error}
          </div>
        )}

        {!loading && !error && response && (
          <div className="space-y-5">
            {renderSection('Open Dictionary (Wiktionary)', response.openSource)}
            {renderSection('Google Dictionary (Gemini)', response.google)}
          </div>
        )}

        {!loading && !error && !response && (
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Type a word above, or double-click any word inside a book or document to fetch live definitions from free open-source dictionaries (Free Dictionary API & Wiktionary) and Google Gemini.
            </p>

            <div>
              <h3 className="text-xs font-semibold text-[var(--text-tertiary)] mb-2">
                {history.length > 0 ? 'Recent lookups' : 'Try a word'}
              </h3>
              <div className="flex flex-wrap gap-x-3 gap-y-2 text-[13px]">
                {(history.length > 0
                  ? history
                  : ['spindrift', 'austere', 'bight', 'luminance', 'ergonomics']
                ).map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => {
                      setQuery(word);
                      setContextSentence('');
                      void runLookup(word, sourceMode, '');
                    }}
                    className="text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
