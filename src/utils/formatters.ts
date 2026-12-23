import type { DocumentFormat } from '../types/document';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateReadingTime(words: number): string {
  const mins = Math.max(1, Math.round(words / 235));
  return `${mins} min read`;
}

export function formatLabel(format: DocumentFormat): string {
  switch (format) {
    case 'epub':
      return 'EPUB';
    case 'pdf':
      return 'PDF';
    case 'markdown':
      return 'Markdown';
    case 'json':
      return 'JSON';
    case 'csv':
      return 'CSV';
    case 'code':
      return 'Source';
    case 'image':
      return 'Image';
    case 'text':
      return 'Text';
  }
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

export function detectLanguageFromFileName(fileName: string): string {
  const ext = getExtension(fileName);
  const map: Record<string, string> = {
    rs: 'rust',
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    mjs: 'javascript',
    cjs: 'javascript',
    py: 'python',
    toml: 'toml',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    xml: 'xml',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'css',
    sql: 'sql',
    sh: 'bash',
    bash: 'bash',
    ps1: 'bash',
    md: 'markdown',
    markdown: 'markdown',
    c: 'rust',
    cpp: 'rust',
    h: 'rust',
    go: 'rust',
    java: 'typescript',
    cs: 'typescript',
    ini: 'toml',
    cfg: 'toml',
    env: 'toml',
  };
  return map[ext] || 'text';
}

export function detectFormat(fileName: string): DocumentFormat {
  const ext = getExtension(fileName);
  if (ext === 'epub') return 'epub';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx') return 'markdown';
  if (ext === 'json' || ext === 'jsonc') return 'json';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  const imageExts = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'svg', 'tif', 'tiff']);
  if (imageExts.has(ext)) return 'image';
  const codeExts = new Set([
    'rs', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'toml', 'yaml', 'yml',
    'xml', 'html', 'htm', 'css', 'scss', 'sql', 'sh', 'bash', 'ps1', 'c', 'cpp',
    'h', 'hpp', 'go', 'java', 'cs', 'kt', 'swift', 'rb', 'php', 'lua', 'zig',
    'ini', 'cfg', 'env',
  ]);
  if (codeExts.has(ext)) return 'code';
  return 'text';
}

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0) return fileName;
  return fileName.slice(0, idx);
}

export function safeExternalHref(href: string): string | null {
  try {
    const parsed = new URL(href, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function makeDocId(prefix: string, name: string, size: number): string {
  let hash = 2166136261;
  const input = `${prefix}:${name}:${size}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}
