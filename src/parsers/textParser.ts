import type {
  ChapterContent,
  ContentBlock,
  InlineNode,
  ParsedDocument,
  TocItem,
} from '../types/document';
import {
  countWords,
  detectFormat,
  detectLanguageFromFileName,
  makeDocId,
  stripExtension,
} from '../utils/formatters';

function slugify(text: string, fallback: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 64);
  return s || fallback;
}

export function parseInlineMarkdown(input: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;
  const len = input.length;
  let buffer = '';

  const flushBuffer = () => {
    if (buffer) {
      nodes.push({ type: 'text', text: buffer });
      buffer = '';
    }
  };

  while (i < len) {
    // Inline code
    if (input[i] === '`') {
      const end = input.indexOf('`', i + 1);
      if (end !== -1) {
        flushBuffer();
        nodes.push({ type: 'code', text: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Bold **text** or __text__
    if ((input[i] === '*' && input[i + 1] === '*') || (input[i] === '_' && input[i + 1] === '_')) {
      const marker = input.slice(i, i + 2);
      const end = input.indexOf(marker, i + 2);
      if (end !== -1) {
        flushBuffer();
        nodes.push({
          type: 'strong',
          children: parseInlineMarkdown(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // Strikethrough ~~text~~
    if (input[i] === '~' && input[i + 1] === '~') {
      const end = input.indexOf('~~', i + 2);
      if (end !== -1) {
        flushBuffer();
        nodes.push({
          type: 'del',
          children: parseInlineMarkdown(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // Italic *text* or _text_
    if (input[i] === '*' || (input[i] === '_' && (i === 0 || /\s/.test(input[i - 1])))) {
      const marker = input[i];
      const end = input.indexOf(marker, i + 1);
      if (end !== -1 && end > i + 1 && !/\s/.test(input[i + 1])) {
        flushBuffer();
        nodes.push({
          type: 'em',
          children: parseInlineMarkdown(input.slice(i + 1, end)),
        });
        i = end + 1;
        continue;
      }
    }

    // Link [label](url)
    if (input[i] === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          flushBuffer();
          const label = input.slice(i + 1, closeBracket);
          const href = input.slice(closeBracket + 2, closeParen).trim();
          nodes.push({
            type: 'link',
            href,
            children: parseInlineMarkdown(label),
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    buffer += input[i];
    i++;
  }

  flushBuffer();
  return nodes;
}

function splitMarkdownTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

export function parseMarkdownToBlocks(
  markdown: string,
  chapterIndex = 0
): { blocks: ContentBlock[]; toc: TocItem[]; plainText: string } {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ContentBlock[] = [];
  const toc: TocItem[] = [];
  const plainParts: string[] = [];
  let blockCounter = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      const code = codeLines.join('\n');
      blocks.push({
        type: 'code',
        id: `b-${chapterIndex}-${blockCounter++}`,
        language,
        code,
      });
      plainParts.push(code);
      continue;
    }

    // Markdown image block ![alt](url "optional caption")
    const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(trimmed);
    if (imgMatch) {
      const alt = imgMatch[1] || 'Image';
      const rawSrc = imgMatch[2].trim();
      const caption = imgMatch[3] || undefined;
      const isSafe =
        rawSrc.startsWith('https://') ||
        rawSrc.startsWith('http://') ||
        rawSrc.startsWith('/') ||
        rawSrc.startsWith('data:image/');
      if (isSafe) {
        blocks.push({
          type: 'image',
          id: `b-${chapterIndex}-${blockCounter++}`,
          src: rawSrc,
          alt,
          caption,
        });
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', id: `b-${chapterIndex}-${blockCounter++}` });
      i++;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s+#+$/, '').trim();
      const id = slugify(text, `heading-${blockCounter}`);
      blockCounter++;
      blocks.push({
        type: 'heading',
        id,
        level,
        children: parseInlineMarkdown(text),
        plainText: text,
      });
      if (level <= 3) {
        toc.push({
          id: `toc-${chapterIndex}-${toc.length}`,
          label: text,
          level,
          chapterIndex,
          anchorId: id,
        });
      }
      plainParts.push(text);
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const headers = splitMarkdownTableRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitMarkdownTableRow(lines[i]));
        i++;
      }
      blocks.push({
        type: 'table',
        id: `b-${chapterIndex}-${blockCounter++}`,
        headers,
        rows,
      });
      plainParts.push(headers.join(' '), ...rows.map((r) => r.join(' ')));
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const quoteText = quoteLines.join('\n');
      const inner = parseMarkdownToBlocks(quoteText, chapterIndex);
      blocks.push({
        type: 'blockquote',
        id: `b-${chapterIndex}-${blockCounter++}`,
        blocks: inner.blocks,
        plainText: inner.plainText,
      });
      plainParts.push(inner.plainText);
      continue;
    }

    // Unordered or ordered list
    if (/^([-*+]|\d+\.)\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: { checked?: boolean; children: InlineNode[]; plainText: string }[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        const match = ordered
          ? /^\d+\.\s+(.*)$/.exec(current)
          : /^[-*+]\s+(.*)$/.exec(current);
        if (!match) break;
        let itemText = match[1];
        let checked: boolean | undefined;
        const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(itemText);
        if (taskMatch) {
          checked = taskMatch[1].toLowerCase() === 'x';
          itemText = taskMatch[2];
        }
        items.push({
          checked,
          children: parseInlineMarkdown(itemText),
          plainText: itemText,
        });
        i++;
      }
      blocks.push({
        type: 'list',
        id: `b-${chapterIndex}-${blockCounter++}`,
        ordered,
        items,
      });
      plainParts.push(...items.map((it) => it.plainText));
      continue;
    }

    // Paragraph (join consecutive lines until blank or block start)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        cur.startsWith('#') ||
        cur.startsWith('>') ||
        /^([-*+]|\d+\.)\s+/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    const paraText = paraLines.join(' ');
    blocks.push({
      type: 'paragraph',
      id: `b-${chapterIndex}-${blockCounter++}`,
      children: parseInlineMarkdown(paraText),
      plainText: paraText,
    });
    plainParts.push(paraText);
  }

  return { blocks, toc, plainText: plainParts.join('\n\n') };
}

export function parseCsvText(text: string, delimiter = ','): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }
  return { headers: rows[0], rows: rows.slice(1) };
}

export function parseTextLikeDocument(
  fileName: string,
  text: string,
  fileSizeBytes: number,
  options?: {
    id?: string;
    title?: string;
    author?: string;
    coverUrl?: string;
    description?: string;
    isSample?: boolean;
  }
): ParsedDocument {
  const format = detectFormat(fileName);
  const language = detectLanguageFromFileName(fileName);
  const id = options?.id || makeDocId('doc', fileName, fileSizeBytes);
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const wordCount = countWords(normalized);

  if (format === 'markdown') {
    const parsed = parseMarkdownToBlocks(normalized, 0);
    const firstH1 = parsed.blocks.find((b) => b.type === 'heading' && b.level === 1);
    const derivedTitle =
      options?.title ||
      (firstH1 && firstH1.type === 'heading' ? firstH1.plainText : stripExtension(fileName));

    const chapter: ChapterContent = {
      id: 'ch-0',
      title: derivedTitle,
      href: fileName,
      blocks: parsed.blocks,
      wordCount,
      plainText: parsed.plainText,
    };

    return {
      id,
      fileName,
      title: derivedTitle,
      author: options?.author || 'Markdown Document',
      format: 'markdown',
      language: 'markdown',
      coverUrl: options?.coverUrl,
      description: options?.description,
      fileSizeBytes,
      wordCount,
      toc: parsed.toc,
      chapters: [chapter],
      rawText: normalized,
      lines,
      isSample: options?.isSample,
      openedAt: Date.now(),
    };
  }

  if (format === 'csv') {
    const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : ',';
    const csv = parseCsvText(normalized, delimiter);
    return {
      id,
      fileName,
      title: options?.title || stripExtension(fileName),
      author: options?.author || `${csv.rows.length} rows · ${csv.headers.length} columns`,
      format: 'csv',
      language: 'text',
      coverUrl: options?.coverUrl,
      description: options?.description,
      fileSizeBytes,
      wordCount,
      toc: [],
      rawText: normalized,
      lines,
      csvHeaders: csv.headers,
      csvRows: csv.rows,
      isSample: options?.isSample,
      openedAt: Date.now(),
    };
  }

  if (format === 'json') {
    let jsonFormatted = normalized;
    let jsonValid = true;
    try {
      jsonFormatted = JSON.stringify(JSON.parse(normalized), null, 2);
    } catch {
      jsonValid = false;
    }
    const formattedLines = jsonFormatted.split('\n');
    return {
      id,
      fileName,
      title: options?.title || stripExtension(fileName),
      author: options?.author || (jsonValid ? 'Valid JSON' : 'JSON (raw)'),
      format: 'json',
      language: 'json',
      coverUrl: options?.coverUrl,
      description: options?.description,
      fileSizeBytes,
      wordCount,
      toc: [],
      rawText: normalized,
      lines: formattedLines,
      jsonFormatted,
      jsonValid,
      isSample: options?.isSample,
      openedAt: Date.now(),
    };
  }

  // Code or plain text — auto-generate outline from top-level declarations for code
  const toc: TocItem[] = [];
  if (format === 'code') {
    lines.forEach((line, idx) => {
      const m =
        /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(fn|struct|enum|trait|impl|function|class|interface|def)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
          line
        );
      if (m) {
        toc.push({
          id: `sym-${idx}`,
          label: `${m[1]} ${m[2]}`,
          level: 1,
          lineNumber: idx + 1,
        });
      }
    });
  } else {
    // Plain text: detect section lines or chapter markers
    lines.forEach((line, idx) => {
      if (/^(chapter|section|part)\s+[\dIVX]+/i.test(line.trim())) {
        toc.push({
          id: `sec-${idx}`,
          label: line.trim().slice(0, 60),
          level: 1,
          lineNumber: idx + 1,
        });
      }
    });
  }

  return {
    id,
    fileName,
    title: options?.title || stripExtension(fileName),
    author: options?.author || (format === 'code' ? language.toUpperCase() + ' Source' : 'Plain Text'),
    format,
    language,
    coverUrl: options?.coverUrl,
    description: options?.description,
    fileSizeBytes,
    wordCount,
    toc,
    rawText: normalized,
    lines,
    isSample: options?.isSample,
    openedAt: Date.now(),
  };
}
