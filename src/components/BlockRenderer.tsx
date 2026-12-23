import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import type { ContentBlock, InlineNode } from '../types/document';
import { safeExternalHref } from '../utils/formatters';
import { tokenizeLine, tokenClassName } from '../utils/syntaxHighlight';

interface BlockRendererProps {
  blocks: ContentBlock[];
  searchQuery: string;
  activeBlockId?: string;
  onInternalChapterLink?: (chapterIndex: number) => void;
  onImageClick?: (image: { src: string; alt: string; caption?: string }) => void;
}

function highlightText(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="rounded-[2px] bg-[var(--search-hit)] px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function renderInlines(
  nodes: InlineNode[],
  searchQuery: string,
  onInternalChapterLink?: (chapterIndex: number) => void
): ReactNode {
  return nodes.map((node, idx) => {
    switch (node.type) {
      case 'text':
        return <span key={idx}>{highlightText(node.text, searchQuery)}</span>;
      case 'strong':
        return (
          <strong key={idx} className="font-semibold">
            {renderInlines(node.children, searchQuery, onInternalChapterLink)}
          </strong>
        );
      case 'em':
        return (
          <em key={idx} className="italic">
            {renderInlines(node.children, searchQuery, onInternalChapterLink)}
          </em>
        );
      case 'del':
        return (
          <del key={idx} className="line-through opacity-75">
            {renderInlines(node.children, searchQuery, onInternalChapterLink)}
          </del>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="rounded px-1.5 py-0.5 font-mono text-[0.86em] bg-black/[0.06] dark:bg-white/[0.09]"
          >
            {node.text}
          </code>
        );
      case 'link': {
        if (node.chapterIndex !== undefined && onInternalChapterLink) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onInternalChapterLink(node.chapterIndex!)}
              className="text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
            >
              {renderInlines(node.children, searchQuery, onInternalChapterLink)}
            </button>
          );
        }
        const safe = safeExternalHref(node.href);
        if (!safe) {
          return <span key={idx}>{renderInlines(node.children, searchQuery, onInternalChapterLink)}</span>;
        }
        return (
          <a
            key={idx}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
          >
            {renderInlines(node.children, searchQuery, onInternalChapterLink)}
          </a>
        );
      }
      case 'br':
        return <br key={idx} />;
    }
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');

  const handleCopy = () => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="my-5 overflow-hidden rounded-lg border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-black/25">
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-black/[0.06] dark:border-white/[0.07] text-xs opacity-80">
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto fluent-scroll p-4 font-mono text-[13px] leading-[1.6]">
        <code>
          {lines.map((line, lineIdx) => (
            <div key={lineIdx} className="min-h-[1.2em]">
              {tokenizeLine(line, language).map((tok, tIdx) => (
                <span key={tIdx} className={tokenClassName(tok.kind)}>
                  {tok.text}
                </span>
              ))}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

export function BlockRenderer({
  blocks,
  searchQuery,
  activeBlockId,
  onInternalChapterLink,
  onImageClick,
}: BlockRendererProps) {
  return (
    <div className="space-y-4">
      {blocks.map((block) => {
        const isHit = activeBlockId === block.id;
        const hitClass = isHit ? 'rounded-md ring-2 ring-[var(--accent)]/60 bg-[var(--accent-subtle)] px-2 -mx-2 py-1' : '';

        switch (block.type) {
          case 'heading': {
            const sizeClasses: Record<number, string> = {
              1: 'text-[1.85em] font-bold tracking-tight mt-2 mb-4 leading-[1.22] [text-wrap:balance]',
              2: 'text-[1.35em] font-semibold tracking-tight mt-8 mb-3 leading-[1.3] [text-wrap:balance]',
              3: 'text-[1.12em] font-semibold mt-6 mb-2 leading-[1.35]',
              4: 'text-[1em] font-semibold mt-5 mb-2',
              5: 'text-[0.95em] font-semibold mt-4 mb-1.5',
              6: 'text-[0.9em] font-semibold mt-4 mb-1.5 opacity-85',
            };
            const Tag = `h${Math.min(6, Math.max(1, block.level))}` as
              | 'h1'
              | 'h2'
              | 'h3'
              | 'h4'
              | 'h5'
              | 'h6';
            return (
              <Tag key={block.id} id={block.id} className={`${sizeClasses[block.level] || sizeClasses[3]} ${hitClass}`}>
                {renderInlines(block.children, searchQuery, onInternalChapterLink)}
              </Tag>
            );
          }

          case 'paragraph':
            return (
              <p key={block.id} id={block.id} className={`leading-[inherit] ${hitClass}`}>
                {renderInlines(block.children, searchQuery, onInternalChapterLink)}
              </p>
            );

          case 'blockquote':
            return (
              <blockquote
                key={block.id}
                id={block.id}
                className={`my-5 rounded-lg border border-black/[0.08] bg-black/[0.025] px-5 py-4 italic opacity-95 dark:border-white/[0.08] dark:bg-white/[0.03] ${hitClass}`}
              >
                <BlockRenderer
                  blocks={block.blocks}
                  searchQuery={searchQuery}
                  onInternalChapterLink={onInternalChapterLink}
                  onImageClick={onImageClick}
                />
              </blockquote>
            );

          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag
                key={block.id}
                id={block.id}
                className={`my-3 space-y-2 pl-6 ${
                  block.ordered ? 'list-decimal' : 'list-disc'
                } ${hitClass}`}
              >
                {block.items.map((item, idx) => (
                  <li key={idx} className="leading-[inherit]">
                    {item.checked !== undefined && (
                      <input
                        type="checkbox"
                        checked={item.checked}
                        readOnly
                        className="mr-2 align-middle accent-[var(--accent)]"
                      />
                    )}
                    {renderInlines(item.children, searchQuery, onInternalChapterLink)}
                  </li>
                ))}
              </ListTag>
            );
          }

          case 'code':
            return <CodeBlock key={block.id} language={block.language} code={block.code} />;

          case 'table':
            return (
              <div
                key={block.id}
                className="my-5 overflow-x-auto fluent-scroll rounded-lg border border-black/[0.09] dark:border-white/[0.09]"
              >
                <table className="w-full border-collapse text-left text-[0.86em]">
                  <thead>
                    <tr className="border-b border-black/[0.09] bg-black/[0.03] dark:border-white/[0.09] dark:bg-white/[0.04]">
                      {block.headers.map((h, i) => (
                        <th key={i} className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b border-black/[0.05] last:border-b-0 dark:border-white/[0.05]"
                      >
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3.5 py-2 align-top">
                            {highlightText(cell, searchQuery)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'image':
            return (
              <figure key={block.id} className="my-7 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() =>
                    onImageClick?.({
                      src: block.src,
                      alt: block.alt,
                      caption: block.caption,
                    })
                  }
                  title="Click to inspect full resolution"
                  className="group relative overflow-hidden rounded-lg border border-black/[0.08] bg-black/[0.02] dark:border-white/[0.08] dark:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  <img
                    src={block.src}
                    alt={block.alt}
                    referrerPolicy="no-referrer"
                    className="max-h-[540px] w-auto object-contain transition-transform duration-200 group-hover:scale-[1.015]"
                  />
                  {onImageClick && (
                    <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-md bg-black/65 px-2.5 py-1 font-sans text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                      Zoom full res
                    </span>
                  )}
                </button>
                {block.caption && (
                  <figcaption className="mt-2.5 text-center font-sans text-xs opacity-70">
                    {block.caption}
                  </figcaption>
                )}
              </figure>
            );

          case 'hr':
            return (
              <hr
                key={block.id}
                className="my-7 border-0 border-t border-black/[0.1] dark:border-white/[0.1]"
              />
            );
        }
      })}
    </div>
  );
}
