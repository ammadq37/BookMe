export type TokenKind =
  | 'plain'
  | 'keyword'
  | 'type'
  | 'string'
  | 'number'
  | 'comment'
  | 'fn'
  | 'attr'
  | 'punct'
  | 'key';

export interface SyntaxToken {
  kind: TokenKind;
  text: string;
}

const RUST_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
  'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop',
  'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'Self', 'self', 'static',
  'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while',
]);

const JS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'from', 'function', 'if', 'import', 'in', 'instanceof',
  'interface', 'let', 'new', 'null', 'of', 'private', 'public', 'readonly',
  'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type',
  'typeof', 'undefined', 'var', 'void', 'while', 'yield', 'as',
]);

const PY_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
]);

const SQL_KEYWORDS = new Set([
  'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set',
  'delete', 'create', 'table', 'index', 'drop', 'alter', 'join', 'left', 'right',
  'inner', 'outer', 'on', 'as', 'and', 'or', 'not', 'null', 'order', 'by',
  'group', 'having', 'limit', 'offset', 'distinct', 'union', 'case', 'when',
  'then', 'else', 'end', 'primary', 'key', 'foreign', 'references',
]);

const COMMON_TYPES = new Set([
  'String', 'str', 'Vec', 'Option', 'Result', 'Box', 'Arc', 'Rc', 'Mutex',
  'HashMap', 'HashSet', 'BTreeMap', 'Path', 'PathBuf', 'File', 'Instant',
  'Duration', 'Color32', 'Context', 'Ui', 'Response', 'ViewportBuilder',
  'bool', 'char', 'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'i8', 'i16',
  'i32', 'i64', 'i128', 'isize', 'f32', 'f64', 'Self', 'Some', 'None', 'Ok',
  'Err', 'number', 'string', 'boolean', 'unknown', 'never', 'Promise', 'Record',
  'Array', 'Map', 'Set', 'Document', 'DocumentKind', 'TocEntry', 'Bookmark',
  'Block', 'BookMeApp', 'ThemeTokens', 'ThemeMode', 'PdfEngine', 'EpubDoc',
  'Mmap', 'TextureHandle', 'ColorImage', 'FontDefinitions', 'FontFamily',
  'RichText', 'CentralPanel', 'SidePanel', 'TopBottomPanel', 'ScrollArea',
]);

function getKeywords(lang: string): Set<string> {
  const lower = lang.toLowerCase();
  if (lower === 'rust' || lower === 'rs') return RUST_KEYWORDS;
  if (lower === 'python' || lower === 'py') return PY_KEYWORDS;
  if (lower === 'sql') return SQL_KEYWORDS;
  if (lower === 'toml' || lower === 'yaml' || lower === 'yml' || lower === 'json') {
    return new Set(['true', 'false', 'null']);
  }
  return JS_KEYWORDS;
}

export function tokenizeLine(line: string, language: string): SyntaxToken[] {
  const lang = language.toLowerCase();
  if (lang === 'text' || lang === 'plain' || lang === 'log') {
    return [{ kind: 'plain', text: line }];
  }

  const keywords = getKeywords(lang);
  const hashComments = lang === 'python' || lang === 'py' || lang === 'toml' || lang === 'yaml' || lang === 'yml' || lang === 'bash' || lang === 'sh';
  const dashComments = lang === 'sql';
  const slashComments = !hashComments && !dashComments && lang !== 'xml' && lang !== 'html';

  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    const ch = line[i];
    const next = i + 1 < len ? line[i + 1] : '';

    // Comments
    if (slashComments && ch === '/' && next === '/') {
      tokens.push({ kind: 'comment', text: line.slice(i) });
      break;
    }
    if (hashComments && ch === '#') {
      tokens.push({ kind: 'comment', text: line.slice(i) });
      break;
    }
    if (dashComments && ch === '-' && next === '-') {
      tokens.push({ kind: 'comment', text: line.slice(i) });
      break;
    }
    if (slashComments && ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) {
        tokens.push({ kind: 'comment', text: line.slice(i) });
        break;
      }
      tokens.push({ kind: 'comment', text: line.slice(i, end + 2) });
      i = end + 2;
      continue;
    }

    // Rust attributes #[...]
    if (lang === 'rust' && ch === '#' && (next === '[' || next === '!')) {
      tokens.push({ kind: 'attr', text: line.slice(i) });
      break;
    }

    // TOML section header [dependencies]
    if (lang === 'toml' && i === 0 && ch === '[') {
      tokens.push({ kind: 'attr', text: line });
      break;
    }

    // XML/HTML tags
    if ((lang === 'xml' || lang === 'html') && ch === '<') {
      const end = line.indexOf('>', i + 1);
      if (end !== -1) {
        tokens.push({ kind: 'keyword', text: line.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }

    // Strings
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      // Avoid treating Rust lifetime 'a as a string
      if (lang === 'rust' && ch === "'" && /[a-zA-Z_]/.test(next) && line[i + 2] !== "'") {
        let k = i + 1;
        while (k < len && /[a-zA-Z0-9_]/.test(line[k])) k++;
        tokens.push({ kind: 'attr', text: line.slice(i, k) });
        i = k;
        continue;
      }
      while (j < len) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j++;
          break;
        }
        j++;
      }
      const str = line.slice(i, j);
      // Detect JSON/TOML object key
      let k = j;
      while (k < len && line[k] === ' ') k++;
      if ((lang === 'json' || lang === 'toml') && line[k] === ':') {
        tokens.push({ kind: 'key', text: str });
      } else {
        tokens.push({ kind: 'string', text: str });
      }
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-FxXoObB._]/.test(line[j])) j++;
      tokens.push({ kind: 'number', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords / types / functions
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_!]/.test(line[j])) j++;
      const word = line.slice(i, j);
      let k = j;
      while (k < len && line[k] === ' ') k++;

      if (lang === 'toml' && line[k] === '=') {
        tokens.push({ kind: 'key', text: word });
      } else if (keywords.has(word) || (lang === 'sql' && keywords.has(word.toLowerCase()))) {
        tokens.push({ kind: 'keyword', text: word });
      } else if (COMMON_TYPES.has(word) || (word.length > 1 && word[0] === word[0].toUpperCase() && /[a-z]/.test(word))) {
        tokens.push({ kind: 'type', text: word });
      } else if (line[j] === '(' || (word.endsWith('!') && lang === 'rust')) {
        tokens.push({ kind: 'fn', text: word });
      } else {
        tokens.push({ kind: 'plain', text: word });
      }
      i = j;
      continue;
    }

    // Punctuation
    if (/[{}()[\].,;:+\-*/=<>!&|?@]/.test(ch)) {
      tokens.push({ kind: 'punct', text: ch });
      i++;
      continue;
    }

    // Whitespace run
    let j = i + 1;
    while (j < len && /\s/.test(line[j])) j++;
    tokens.push({ kind: 'plain', text: line.slice(i, j) });
    i = j;
  }

  return tokens;
}

export function tokenClassName(kind: TokenKind): string {
  switch (kind) {
    case 'keyword':
      return 'text-[#0055A4] dark:text-[#60CDFF] font-medium';
    case 'type':
      return 'text-[#0E7490] dark:text-[#4EC9B0]';
    case 'string':
      return 'text-[#A31515] dark:text-[#CE9178]';
    case 'number':
      return 'text-[#098658] dark:text-[#B5CEA8]';
    case 'comment':
      return 'text-[#6A737D] dark:text-[#7C828D] italic';
    case 'fn':
      return 'text-[#795E26] dark:text-[#DCDCAA]';
    case 'attr':
      return 'text-[#6F42C1] dark:text-[#C586C0]';
    case 'key':
      return 'text-[#0451A5] dark:text-[#9CDCFE]';
    case 'punct':
      return 'text-[#5C6066] dark:text-[#9CA3AF]';
    default:
      return 'text-inherit';
  }
}
