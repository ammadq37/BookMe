import JSZip from 'jszip';
import type {
  ChapterContent,
  ContentBlock,
  InlineNode,
  ParsedDocument,
  TocItem,
} from '../types/document';
import { countWords, makeDocId, stripExtension } from '../utils/formatters';

function resolveZipPath(baseFile: string, relativePath: string): string {
  const cleanRel = relativePath.split('#')[0];
  if (!cleanRel) return baseFile;
  if (cleanRel.startsWith('/')) return cleanRel.slice(1);
  const parts = baseFile.split('/').slice(0, -1);
  for (const seg of cleanRel.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function getZipFileCaseInsensitive(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const decoded = decodeURIComponent(targetPath);
  const decodedHit = zip.file(decoded);
  if (decodedHit) return decodedHit;
  const lower = decoded.toLowerCase();
  for (const name of Object.keys(zip.files)) {
    if (name.toLowerCase() === lower) {
      return zip.files[name];
    }
  }
  return null;
}

function firstText(parent: Element | Document, selector: string): string {
  const el = parent.querySelector(selector);
  return el?.textContent?.trim() || '';
}

function getInlineNodes(
  node: Node,
  chapterHref: string,
  chapterIndexMap: Map<string, number>
): InlineNode[] {
  const result: InlineNode[] = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = child.textContent || '';
      if (txt) result.push({ type: 'text', text: txt.replace(/\s+/g, ' ') });
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'svg') return;

    if (tag === 'br') {
      result.push({ type: 'br' });
    } else if (tag === 'strong' || tag === 'b') {
      result.push({ type: 'strong', children: getInlineNodes(el, chapterHref, chapterIndexMap) });
    } else if (tag === 'em' || tag === 'i') {
      result.push({ type: 'em', children: getInlineNodes(el, chapterHref, chapterIndexMap) });
    } else if (tag === 'del' || tag === 's' || tag === 'strike') {
      result.push({ type: 'del', children: getInlineNodes(el, chapterHref, chapterIndexMap) });
    } else if (tag === 'code' || tag === 'kbd' || tag === 'samp') {
      result.push({ type: 'code', text: el.textContent || '' });
    } else if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      const resolved = href.startsWith('#') ? chapterHref : resolveZipPath(chapterHref, href);
      const targetChapter = chapterIndexMap.get(resolved.toLowerCase());
      result.push({
        type: 'link',
        href,
        chapterIndex: targetChapter,
        children: getInlineNodes(el, chapterHref, chapterIndexMap),
      });
    } else {
      result.push(...getInlineNodes(el, chapterHref, chapterIndexMap));
    }
  });
  return result;
}

function inlinePlainText(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.text;
      if (n.type === 'br') return ' ';
      return inlinePlainText(n.children);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolveImageBlobUrl(
  zip: JSZip,
  chapterHref: string,
  src: string,
  blobUrlCache: Map<string, string>,
  createdUrls: string[]
): Promise<string | null> {
  if (!src || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
    return null;
  }
  const fullPath = resolveZipPath(chapterHref, src);
  const key = fullPath.toLowerCase();
  const cached = blobUrlCache.get(key);
  if (cached) return cached;
  const entry = getZipFileCaseInsensitive(zip, fullPath);
  if (!entry) return null;
  const ext = fullPath.split('.').pop()?.toLowerCase() || '';
  const mimeMap: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
  };
  const blobData = await entry.async('arraybuffer');
  const blob = new Blob([blobData], { type: mimeMap[ext] || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(key, url);
  createdUrls.push(url);
  return url;
}

async function extractBlocks(
  root: Element,
  zip: JSZip,
  chapterHref: string,
  chapterIndex: number,
  chapterIndexMap: Map<string, number>,
  blobUrlCache: Map<string, string>,
  createdUrls: string[],
  counter: { value: number }
): Promise<ContentBlock[]> {
  const blocks: ContentBlock[] = [];

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = (child.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) {
        blocks.push({
          type: 'paragraph',
          id: `ep-${chapterIndex}-${counter.value++}`,
          children: [{ type: 'text', text }],
          plainText: text,
        });
      }
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'nav' || tag === 'head') continue;

    if (/^h[1-6]$/.test(tag)) {
      const level = parseInt(tag[1], 10);
      const children = getInlineNodes(el, chapterHref, chapterIndexMap);
      const plain = inlinePlainText(children);
      if (plain) {
        blocks.push({
          type: 'heading',
          id: el.getAttribute('id') || `ep-${chapterIndex}-${counter.value++}`,
          level,
          children,
          plainText: plain,
        });
      }
      continue;
    }

    if (tag === 'p') {
      const img = el.querySelector('img');
      if (img && !(el.textContent || '').trim()) {
        const src = await resolveImageBlobUrl(
          zip,
          chapterHref,
          img.getAttribute('src') || '',
          blobUrlCache,
          createdUrls
        );
        if (src) {
          blocks.push({
            type: 'image',
            id: `ep-${chapterIndex}-${counter.value++}`,
            src,
            alt: img.getAttribute('alt') || 'Illustration',
          });
        }
        continue;
      }
      const children = getInlineNodes(el, chapterHref, chapterIndexMap);
      const plain = inlinePlainText(children);
      if (plain) {
        blocks.push({
          type: 'paragraph',
          id: el.getAttribute('id') || `ep-${chapterIndex}-${counter.value++}`,
          children,
          plainText: plain,
        });
      }
      continue;
    }

    if (tag === 'blockquote') {
      const inner = await extractBlocks(
        el,
        zip,
        chapterHref,
        chapterIndex,
        chapterIndexMap,
        blobUrlCache,
        createdUrls,
        counter
      );
      if (inner.length > 0) {
        const plain = inner
          .map((b) => ('plainText' in b ? b.plainText : ''))
          .filter(Boolean)
          .join(' ');
        blocks.push({
          type: 'blockquote',
          id: `ep-${chapterIndex}-${counter.value++}`,
          blocks: inner,
          plainText: plain,
        });
      }
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => {
          const children = getInlineNodes(li, chapterHref, chapterIndexMap);
          return { children, plainText: inlinePlainText(children) };
        })
        .filter((it) => it.plainText.length > 0);
      if (items.length > 0) {
        blocks.push({
          type: 'list',
          id: `ep-${chapterIndex}-${counter.value++}`,
          ordered: tag === 'ol',
          items,
        });
      }
      continue;
    }

    if (tag === 'pre') {
      const code = el.textContent || '';
      if (code.trim()) {
        blocks.push({
          type: 'code',
          id: `ep-${chapterIndex}-${counter.value++}`,
          language: 'text',
          code: code.replace(/^\n+|\n+$/g, ''),
        });
      }
      continue;
    }

    if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length > 0) {
        const toCells = (tr: Element) =>
          Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            (cell.textContent || '').replace(/\s+/g, ' ').trim()
          );
        const headers = toCells(trs[0]);
        const rows = trs.slice(1).map(toCells);
        blocks.push({
          type: 'table',
          id: `ep-${chapterIndex}-${counter.value++}`,
          headers,
          rows,
        });
      }
      continue;
    }

    if (tag === 'img') {
      const src = await resolveImageBlobUrl(
        zip,
        chapterHref,
        el.getAttribute('src') || '',
        blobUrlCache,
        createdUrls
      );
      if (src) {
        blocks.push({
          type: 'image',
          id: `ep-${chapterIndex}-${counter.value++}`,
          src,
          alt: el.getAttribute('alt') || 'Illustration',
        });
      }
      continue;
    }

    if (tag === 'figure') {
      const img = el.querySelector('img');
      const caption = el.querySelector('figcaption')?.textContent?.trim();
      if (img) {
        const src = await resolveImageBlobUrl(
          zip,
          chapterHref,
          img.getAttribute('src') || '',
          blobUrlCache,
          createdUrls
        );
        if (src) {
          blocks.push({
            type: 'image',
            id: `ep-${chapterIndex}-${counter.value++}`,
            src,
            alt: img.getAttribute('alt') || caption || 'Illustration',
            caption,
          });
        }
      }
      continue;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'hr', id: `ep-${chapterIndex}-${counter.value++}` });
      continue;
    }

    // Container element (div, section, article, main, etc.) — recurse
    const nested = await extractBlocks(
      el,
      zip,
      chapterHref,
      chapterIndex,
      chapterIndexMap,
      blobUrlCache,
      createdUrls,
      counter
    );
    blocks.push(...nested);
  }

  return blocks;
}

export async function parseEpubBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: {
    id?: string;
    coverOverride?: string;
    isSample?: boolean;
  }
): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();
  const createdUrls: string[] = [];
  const blobUrlCache = new Map<string, string>();

  // Locate OPF via META-INF/container.xml
  const containerFile = getZipFileCaseInsensitive(zip, 'META-INF/container.xml');
  if (!containerFile) {
    throw new Error('This EPUB archive is missing META-INF/container.xml.');
  }
  const containerXml = parser.parseFromString(await containerFile.async('text'), 'application/xml');
  const rootfileEl = containerXml.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Could not locate the package OPF manifest inside this EPUB.');
  }

  const opfFile = getZipFileCaseInsensitive(zip, opfPath);
  if (!opfFile) {
    throw new Error(`Missing package file: ${opfPath}`);
  }
  const opfXml = parser.parseFromString(await opfFile.async('text'), 'application/xml');

  const title =
    opfXml.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() ||
    firstText(opfXml, 'title') ||
    stripExtension(fileName);
  const author =
    opfXml.getElementsByTagNameNS('*', 'creator')[0]?.textContent?.trim() ||
    firstText(opfXml, 'creator') ||
    'Unknown Author';
  const language =
    opfXml.getElementsByTagNameNS('*', 'language')[0]?.textContent?.trim() || undefined;
  const publisher =
    opfXml.getElementsByTagNameNS('*', 'publisher')[0]?.textContent?.trim() || undefined;
  const description =
    opfXml.getElementsByTagNameNS('*', 'description')[0]?.textContent?.trim() || undefined;

  // Build manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  Array.from(opfXml.getElementsByTagNameNS('*', 'item')).forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifest.set(id, {
        href: resolveZipPath(opfPath, href),
        mediaType: item.getAttribute('media-type') || '',
        properties: item.getAttribute('properties') || '',
      });
    }
  });

  // Extract cover image if available
  let coverUrl = options?.coverOverride;
  if (!coverUrl) {
    const coverMeta = Array.from(opfXml.getElementsByTagNameNS('*', 'meta')).find(
      (m) => m.getAttribute('name') === 'cover'
    );
    const coverId = coverMeta?.getAttribute('content');
    const coverItem =
      (coverId && manifest.get(coverId)) ||
      Array.from(manifest.values()).find((m) => m.properties.includes('cover-image'));
    if (coverItem) {
      const entry = getZipFileCaseInsensitive(zip, coverItem.href);
      if (entry) {
        const data = await entry.async('arraybuffer');
        const blob = new Blob([data], { type: coverItem.mediaType || 'image/jpeg' });
        coverUrl = URL.createObjectURL(blob);
        createdUrls.push(coverUrl);
      }
    }
  }

  // Spine reading order
  const spineIds = Array.from(opfXml.getElementsByTagNameNS('*', 'itemref'))
    .map((ref) => ref.getAttribute('idref'))
    .filter((id): id is string => Boolean(id));

  const chapterIndexMap = new Map<string, number>();
  const spineHrefs: { id: string; href: string }[] = [];
  spineIds.forEach((id) => {
    const entry = manifest.get(id);
    if (entry) {
      chapterIndexMap.set(entry.href.toLowerCase(), spineHrefs.length);
      spineHrefs.push({ id, href: entry.href });
    }
  });

  // Extract TOC labels from NAV (EPUB 3) or NCX (EPUB 2)
  const tocLabelByHref = new Map<string, string>();
  const toc: TocItem[] = [];

  const navItem = Array.from(manifest.values()).find((m) => m.properties.includes('nav'));
  if (navItem) {
    const navFile = getZipFileCaseInsensitive(zip, navItem.href);
    if (navFile) {
      const navDoc = parser.parseFromString(await navFile.async('text'), 'application/xhtml+xml');
      const tocNav =
        Array.from(navDoc.querySelectorAll('nav')).find((n) =>
          (n.getAttribute('epub:type') || n.getAttribute('type') || '').includes('toc')
        ) || navDoc.querySelector('nav');
      tocNav?.querySelectorAll('a').forEach((a, idx) => {
        const label = a.textContent?.trim() || `Chapter ${idx + 1}`;
        const rawHref = a.getAttribute('href') || '';
        const [pathPart, anchor] = rawHref.split('#');
        const resolved = resolveZipPath(navItem.href, pathPart || '');
        const chIdx = chapterIndexMap.get(resolved.toLowerCase());
        if (chIdx !== undefined) {
          if (!tocLabelByHref.has(resolved.toLowerCase())) {
            tocLabelByHref.set(resolved.toLowerCase(), label);
          }
          toc.push({
            id: `epub-toc-${idx}`,
            label,
            level: 1,
            chapterIndex: chIdx,
            anchorId: anchor || undefined,
          });
        }
      });
    }
  }

  if (toc.length === 0) {
    const ncxItem = Array.from(manifest.values()).find(
      (m) => m.mediaType === 'application/x-dtbncx+xml' || m.href.toLowerCase().endsWith('.ncx')
    );
    if (ncxItem) {
      const ncxFile = getZipFileCaseInsensitive(zip, ncxItem.href);
      if (ncxFile) {
        const ncxXml = parser.parseFromString(await ncxFile.async('text'), 'application/xml');
        const navPoints = Array.from(ncxXml.getElementsByTagNameNS('*', 'navPoint'));
        navPoints.forEach((np, idx) => {
          const label = np.getElementsByTagNameNS('*', 'text')[0]?.textContent?.trim() || `Chapter ${idx + 1}`;
          const src = np.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src') || '';
          const [pathPart, anchor] = src.split('#');
          const resolved = resolveZipPath(ncxItem.href, pathPart || '');
          const chIdx = chapterIndexMap.get(resolved.toLowerCase());
          if (chIdx !== undefined) {
            if (!tocLabelByHref.has(resolved.toLowerCase())) {
              tocLabelByHref.set(resolved.toLowerCase(), label);
            }
            toc.push({
              id: `ncx-toc-${idx}`,
              label,
              level: 1,
              chapterIndex: chIdx,
              anchorId: anchor || undefined,
            });
          }
        });
      }
    }
  }

  // Parse each spine chapter
  const chapters: ChapterContent[] = [];
  let totalWords = 0;

  for (let idx = 0; idx < spineHrefs.length; idx++) {
    const { id, href } = spineHrefs[idx];
    const chFile = getZipFileCaseInsensitive(zip, href);
    if (!chFile) continue;
    const rawHtml = await chFile.async('text');
    let chDoc = parser.parseFromString(rawHtml, 'application/xhtml+xml');
    if (chDoc.querySelector('parsererror')) {
      chDoc = parser.parseFromString(rawHtml, 'text/html');
    }
    const body = chDoc.querySelector('body') || chDoc.documentElement;
    if (!body) continue;

    const counter = { value: 0 };
    const blocks = await extractBlocks(
      body,
      zip,
      href,
      idx,
      chapterIndexMap,
      blobUrlCache,
      createdUrls,
      counter
    );

    const firstHeading = blocks.find((b) => b.type === 'heading');
    const chapterTitle =
      tocLabelByHref.get(href.toLowerCase()) ||
      (firstHeading && firstHeading.type === 'heading' ? firstHeading.plainText : '') ||
      chDoc.querySelector('title')?.textContent?.trim() ||
      `Section ${idx + 1}`;

    const plainText = blocks
      .map((b) => {
        if ('plainText' in b) return b.plainText;
        if (b.type === 'list') return b.items.map((it) => it.plainText).join('\n');
        if (b.type === 'code') return b.code;
        if (b.type === 'table') return [b.headers.join(' '), ...b.rows.map((r) => r.join(' '))].join('\n');
        return '';
      })
      .filter(Boolean)
      .join('\n\n');

    const wordCount = countWords(plainText);
    totalWords += wordCount;

    chapters.push({
      id,
      title: chapterTitle,
      href,
      blocks,
      wordCount,
      plainText,
    });
  }

  if (chapters.length === 0) {
    throw new Error('No readable chapters were found inside this EPUB file.');
  }

  // Fallback TOC from chapter titles
  const finalToc: TocItem[] =
    toc.length > 0
      ? toc
      : chapters.map((ch, idx) => ({
          id: `ch-toc-${idx}`,
          label: ch.title,
          level: 1,
          chapterIndex: idx,
        }));

  return {
    id: options?.id || makeDocId('epub', fileName, buffer.byteLength),
    fileName,
    title,
    author,
    format: 'epub',
    language,
    publisher,
    description,
    coverUrl,
    fileSizeBytes: buffer.byteLength,
    wordCount: totalWords,
    toc: finalToc,
    chapters,
    cleanup: () => {
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    },
    isSample: options?.isSample,
    openedAt: Date.now(),
  };
}
