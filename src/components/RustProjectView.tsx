import { useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download, FileCode2, FileText } from 'lucide-react';
import { RUST_PROJECT_FILES } from '../data/rustProject';
import { tokenizeLine, tokenClassName } from '../utils/syntaxHighlight';

export function RustProjectView() {
  const [selectedPath, setSelectedPath] = useState(RUST_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const activeFile =
    RUST_PROJECT_FILES.find((f) => f.path === selectedPath) || RUST_PROJECT_FILES[0];

  const handleCopy = () => {
    void navigator.clipboard.writeText(activeFile.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder('bookme-rust-windows');
      RUST_PROJECT_FILES.forEach((f) => {
        folder?.file(f.path, f.content);
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bookme-rust-windows.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloading(false);
    }
  };

  const lines = activeFile.content.split('\n');

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--stroke-subtle)] bg-[var(--layer-surface)] px-6 py-4">
        <div className="space-y-0.5 min-w-0">
          <h1 className="text-base font-semibold text-[var(--text-primary)] tracking-tight">
            BookMe Native Rust Project (Windows 11)
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {RUST_PROJECT_FILES.length} files · Rust source, PowerShell build script, Inno Setup / NSIS / WiX installers & GitHub Actions Windows workflow
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          disabled={downloading}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>{downloading ? 'Packaging…' : 'Download project (.zip)'}</span>
        </button>
      </div>

      {/* File explorer + code viewer */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="Rust project files"
          className="w-full md:w-[270px] shrink-0 overflow-y-auto fluent-scroll border-b md:border-b-0 md:border-r border-[var(--stroke-subtle)] bg-[var(--mica-alt)] p-3 space-y-0.5"
        >
          {RUST_PROJECT_FILES.map((file) => {
            const active = file.path === selectedPath;
            const isCode = file.language === 'rust' || file.language === 'toml';
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[12.5px] transition-colors ${
                  active
                    ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isCode ? (
                  <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--accent)]' : 'opacity-70'}`} />
                ) : (
                  <FileText className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--accent)]' : 'opacity-70'}`} />
                )}
                <span className="truncate font-mono">{file.path}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col bg-[var(--card-surface)]">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--stroke-subtle)] px-5 py-2.5">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] truncate">
                {activeFile.path}
              </div>
              <div className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                {activeFile.description}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--stroke-strong)] bg-[var(--layer-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--card-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy file'}</span>
            </button>
          </div>

          <div className="flex-1 overflow-auto fluent-scroll p-5">
            <pre className="font-mono text-[12.5px] leading-[1.65] text-[var(--text-primary)]">
              <code>
                {lines.map((line, idx) => (
                  <div key={idx} className="flex gap-4 hover:bg-black/[0.025] dark:hover:bg-white/[0.025] px-1 rounded-[2px]">
                    <span className="w-8 shrink-0 select-none text-right text-[var(--text-tertiary)] opacity-60 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="whitespace-pre">
                      {tokenizeLine(line, activeFile.language).map((tok, tIdx) => (
                        <span key={tIdx} className={tokenClassName(tok.kind)}>
                          {tok.text}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
