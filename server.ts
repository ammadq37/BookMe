import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const lookupCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 1000 * 60 * 30;
const MAX_CACHE_SIZE = 250;

function getCached(key: string): unknown | null {
  const entry = lookupCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    lookupCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: unknown): void {
  if (lookupCache.size >= MAX_CACHE_SIZE) {
    const firstKey = lookupCache.keys().next().value;
    if (firstKey) lookupCache.delete(firstKey);
  }
  lookupCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSafeWord(rawWord: string): string | null {
  const cleaned = rawWord.trim().toLowerCase().replace(/[^a-z\s'-]/g, '');
  if (!cleaned || cleaned.length > 64) return null;
  if (!/^[a-z][a-z\s'-]{0,63}$/.test(cleaned)) return null;
  return cleaned;
}

function validateSafeAudioUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const candidate = raw.startsWith('//') ? `https:${raw}` : raw;
  try {
    const u = new URL(candidate);
    if (u.protocol === 'https:') {
      return u.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface FreeDictEntry {
  word?: string;
  phonetic?: string;
  phonetics?: { text?: string; audio?: string }[];
  origin?: string;
  meanings?: {
    partOfSpeech?: string;
    definitions?: {
      definition?: string;
      example?: string;
      synonyms?: string[];
      antonyms?: string[];
    }[];
    synonyms?: string[];
    antonyms?: string[];
  }[];
  sourceUrls?: string[];
}

async function fetchFreeDictionaryApi(
  word: string
): Promise<{ ok: true; data: DictionaryResult } | { ok: false; notFound?: boolean; error: string }> {
  const safe = normalizeSafeWord(word);
  if (!safe) {
    return { ok: false, error: 'Enter a single English word or short phrase (letters only).' };
  }

  const endpoint = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(safe)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      return { ok: false, notFound: true, error: `No Free Dictionary entry for "${word}".` };
    }
    if (!response.ok) {
      return { ok: false, error: `Free Dictionary API returned HTTP ${response.status}.` };
    }

    const json = (await response.json()) as FreeDictEntry[];
    if (!Array.isArray(json) || json.length === 0) {
      return { ok: false, notFound: true, error: `No entry found for "${word}".` };
    }

    const entry = json[0];
    const phoneticText =
      entry.phonetic ||
      entry.phonetics?.find((p) => typeof p.text === 'string' && p.text.trim())?.text;
    const rawAudio = entry.phonetics?.find((p) => typeof p.audio === 'string' && p.audio.trim())?.audio;
    const audioUrl = validateSafeAudioUrl(rawAudio);

    const senses: DictionarySense[] = [];
    const synSet = new Set<string>();
    const antSet = new Set<string>();

    for (const meaning of entry.meanings || []) {
      const pos = meaning.partOfSpeech || 'entry';
      (meaning.synonyms || []).forEach((s) => s && synSet.add(s));
      (meaning.antonyms || []).forEach((a) => a && antSet.add(a));

      for (const def of (meaning.definitions || []).slice(0, 3)) {
        if (!def.definition) continue;
        (def.synonyms || []).forEach((s) => s && synSet.add(s));
        (def.antonyms || []).forEach((a) => a && antSet.add(a));
        if (senses.length < 6) {
          senses.push({
            partOfSpeech: pos,
            definition: def.definition.trim(),
            examples: def.example ? [def.example.trim()] : [],
          });
        }
      }
    }

    if (senses.length === 0) {
      return { ok: false, notFound: true, error: `No definitions returned for "${word}".` };
    }

    const sourceUrl =
      entry.sourceUrls?.find((u) => u.startsWith('https://')) ||
      `https://en.wiktionary.org/wiki/${encodeURIComponent(safe.replace(/\s+/g, '_'))}`;

    return {
      ok: true,
      data: {
        word: entry.word || word,
        phonetic: phoneticText || undefined,
        audioUrl,
        senses,
        synonyms: synSet.size > 0 ? Array.from(synSet).slice(0, 8) : undefined,
        antonyms: antSet.size > 0 ? Array.from(antSet).slice(0, 6) : undefined,
        etymology: entry.origin ? entry.origin.trim() : undefined,
        sourceUrl,
        sourceLabel: 'Free Dictionary API (Wiktionary)',
      },
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Free Dictionary API request timed out.'
        : 'Free Dictionary API is temporarily unavailable.';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

interface WiktionaryDefBlock {
  partOfSpeech?: string;
  definitions?: {
    definition?: string;
    examples?: string[];
  }[];
}

async function fetchWiktionaryRest(
  word: string
): Promise<{ ok: true; data: DictionaryResult } | { ok: false; error: string }> {
  const safe = normalizeSafeWord(word);
  if (!safe) {
    return { ok: false, error: 'Enter a single English word or short phrase (letters only).' };
  }

  const slug = safe.replace(/\s+/g, '_');
  const endpoint = `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(slug)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BookMe-Reader/1.0 (Open Source Dictionary Client)',
      },
    });

    if (response.status === 404) {
      return { ok: false, error: `No open-source Wiktionary entry found for "${word}".` };
    }
    if (!response.ok) {
      return { ok: false, error: `Wiktionary API returned HTTP ${response.status}.` };
    }

    const payload = (await response.json()) as Record<string, WiktionaryDefBlock[]>;
    const enEntries = Array.isArray(payload.en) ? payload.en : [];
    const senses: DictionarySense[] = [];

    for (const block of enEntries) {
      const pos = (block.partOfSpeech || 'entry').toLowerCase();
      for (const def of (block.definitions || []).slice(0, 3)) {
        const cleanDef = stripTags(def.definition || '');
        if (!cleanDef || cleanDef.length < 4) continue;
        const cleanExamples = (def.examples || [])
          .map((ex) => stripTags(ex))
          .filter((ex) => ex.length > 4)
          .slice(0, 2);
        if (senses.length < 6) {
          senses.push({
            partOfSpeech: pos,
            definition: cleanDef,
            examples: cleanExamples,
          });
        }
      }
    }

    if (senses.length === 0) {
      return { ok: false, error: `No English Wiktionary definitions found for "${word}".` };
    }

    return {
      ok: true,
      data: {
        word,
        senses,
        sourceUrl: `https://en.wiktionary.org/wiki/${encodeURIComponent(slug)}`,
        sourceLabel: 'Wiktionary REST API (CC BY-SA)',
      },
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Wiktionary API request timed out.'
        : 'Wiktionary API is temporarily unavailable.';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOpenSourceDefinition(
  word: string
): Promise<{ ok: true; data: DictionaryResult } | { ok: false; error: string }> {
  const primary = await fetchFreeDictionaryApi(word);
  if (primary.ok) return primary;

  // Fall back seamlessly to Wikimedia's open-source Wiktionary REST API
  const fallback = await fetchWiktionaryRest(word);
  if (fallback.ok) return fallback;

  return {
    ok: false,
    error: primary.notFound ? fallback.error : `${primary.error} ${fallback.error}`,
  };
}

async function fetchGeminiDefinition(
  word: string,
  contextSentence?: string
): Promise<{ ok: true; data: DictionaryResult } | { ok: false; error: string }> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      ok: false,
      error: 'Gemini lookup requires a configured API key in server environment settings.',
    };
  }

  const trimmedContext = (contextSentence || '').trim().slice(0, 400);
  const promptLines = [
    `Provide an accurate, learner-friendly dictionary entry for the English word or phrase: "${word}".`,
    'Write definitions in clear, concise natural prose that reads smoothly.',
    'Include IPA pronunciation, up to 4 main senses with part of speech and 1-2 realistic example sentences each, up to 6 concise synonyms, up to 4 antonyms if applicable, a short etymology note, and a brief usage note if useful.',
  ];
  if (trimmedContext) {
    promptLines.push(
      `The reader selected this word inside the following sentence: "${trimmedContext}". Explain specifically what the word means in this sentence inside "contextMeaning".`
    );
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are an authoritative English lexicographer providing clear, modern dictionary entries with scholarly precision. Respond strictly with the requested JSON structure.',
      input: promptLines.join('\n'),
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            word: { type: 'string' },
            phonetic: { type: 'string' },
            senses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  partOfSpeech: { type: 'string' },
                  grammarLabel: { type: 'string' },
                  definition: { type: 'string' },
                  examples: { type: 'array', items: { type: 'string' } },
                },
                required: ['partOfSpeech', 'definition', 'examples'],
              },
            },
            synonyms: { type: 'array', items: { type: 'string' } },
            antonyms: { type: 'array', items: { type: 'string' } },
            contextMeaning: { type: 'string' },
            etymology: { type: 'string' },
            usageNote: { type: 'string' },
          },
          required: ['word', 'senses'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      return { ok: false, error: 'Google Gemini returned an empty definition response.' };
    }

    const parsed = JSON.parse(rawJson) as Partial<DictionaryResult>;
    if (!Array.isArray(parsed.senses) || parsed.senses.length === 0) {
      return { ok: false, error: 'Could not extract structured senses from Google Gemini.' };
    }

    return {
      ok: true,
      data: {
        word: parsed.word || word,
        phonetic: parsed.phonetic || undefined,
        senses: parsed.senses.slice(0, 6).map((s) => ({
          partOfSpeech: String(s.partOfSpeech || 'entry'),
          grammarLabel: s.grammarLabel ? String(s.grammarLabel) : undefined,
          definition: String(s.definition || ''),
          examples: Array.isArray(s.examples) ? s.examples.map(String).slice(0, 3) : [],
        })),
        synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms.map(String).slice(0, 8) : undefined,
        antonyms: Array.isArray(parsed.antonyms) ? parsed.antonyms.map(String).slice(0, 6) : undefined,
        contextMeaning: parsed.contextMeaning ? String(parsed.contextMeaning) : undefined,
        etymology: parsed.etymology ? String(parsed.etymology) : undefined,
        usageNote: parsed.usageNote ? String(parsed.usageNote) : undefined,
        sourceLabel: 'Google Dictionary (Gemini)',
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini lookup failed.';
    if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(message)) {
      return {
        ok: false,
        error: 'Gemini API key was rejected. Check Settings > Secrets.',
      };
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(message)) {
      return {
        ok: false,
        error: 'Gemini rate limit or quota reached. Please try again shortly.',
      };
    }
    return { ok: false, error: 'Unable to fetch definition from Gemini right now.' };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/dictionary', async (req, res) => {
    const rawWord = typeof req.body?.word === 'string' ? req.body.word : '';
    const rawSource = typeof req.body?.source === 'string' ? req.body.source : 'both';
    const rawContext = typeof req.body?.context === 'string' ? req.body.context : '';

    const word = rawWord.trim().replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9'-]+$/g, '').slice(0, 64);
    if (!word) {
      res.status(400).json({ error: 'Please enter a valid word to look up.' });
      return;
    }

    const source: 'open' | 'google' | 'both' =
      rawSource === 'open' || rawSource === 'google' ? rawSource : 'both';

    const cacheKey = `${source}|${word.toLowerCase()}|${rawContext.trim().slice(0, 120)}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const [openRes, googleRes] = await Promise.all([
      source === 'open' || source === 'both' ? fetchOpenSourceDefinition(word) : Promise.resolve(null),
      source === 'google' || source === 'both' ? fetchGeminiDefinition(word, rawContext) : Promise.resolve(null),
    ]);

    const payload = {
      word,
      source,
      openSource: openRes,
      google: googleRes,
    };

    if (
      (openRes && openRes.ok) ||
      (googleRes && googleRes.ok)
    ) {
      setCached(cacheKey, payload);
    }

    res.json(payload);
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BookMe server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BookMe server:', err);
  process.exit(1);
});
