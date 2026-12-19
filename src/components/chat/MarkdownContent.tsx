import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MarkdownContentProps {
  content: string;
  showLineNumbers?: boolean;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-950 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded-md bg-violet-500/12 px-1.5 py-0.5 font-mono text-[12px] text-violet-700 dark:text-violet-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return (
        <em key={idx} className="italic text-slate-600 dark:text-[#A9A3BC]">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

const CodeBlock: React.FC<{ language: string; code: string; showLineNumbers: boolean }> = ({
  language,
  code,
  showLineNumbers,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const lines = code.split('\n');

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-violet-500/20 bg-[#0B0717]">
      <div className="flex items-center justify-between border-b border-violet-500/15 px-3.5 py-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-violet-300/80">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-violet-200/80 transition-colors hover:bg-violet-500/15 hover:text-white"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-violet-100">
        {lines.map((line, i) => (
          <div key={i} className="flex">
            {showLineNumbers && (
              <span className="mr-4 w-5 shrink-0 select-none text-right text-violet-400/40 tabular-nums">
                {i + 1}
              </span>
            )}
            <span>{line}</span>
          </div>
        ))}
      </pre>
    </div>
  );
};

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  showLineNumbers = false,
}) => {
  const blocks = content.split(/```(\w*)\n([\s\S]*?)```/g);
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < blocks.length; i += 3) {
    const prose = blocks[i];
    if (prose && prose.trim()) {
      const lines = prose.split('\n');
      let lineIdx = 0;
      let chunkKey = 0;

      while (lineIdx < lines.length) {
        const raw = lines[lineIdx];
        const trimmed = raw.trim();

        if (!trimmed) {
          lineIdx += 1;
          continue;
        }

        if (/^#{1,4}\s+/.test(trimmed)) {
          elements.push(
            <h4
              key={`${i}-h-${chunkKey++}`}
              className="mt-4 mb-1.5 font-display text-[15px] font-semibold text-slate-950 dark:text-white first:mt-0"
            >
              {renderInline(trimmed.replace(/^#{1,4}\s+/, ''))}
            </h4>,
          );
          lineIdx += 1;
          continue;
        }

        if (/^[-*]\s+/.test(trimmed)) {
          const items: string[] = [];
          while (lineIdx < lines.length && /^[-*]\s+/.test(lines[lineIdx].trim())) {
            items.push(lines[lineIdx].trim().replace(/^[-*]\s+/, ''));
            lineIdx += 1;
          }
          elements.push(
            <ul key={`${i}-ul-${chunkKey++}`} className="my-2 list-disc space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-slate-700 dark:text-[#CFCBE0]">
              {items.map((item, li) => (
                <li key={li}>{renderInline(item)}</li>
              ))}
            </ul>,
          );
          continue;
        }

        if (/^\d+\.\s+/.test(trimmed)) {
          const items: string[] = [];
          while (lineIdx < lines.length && /^\d+\.\s+/.test(lines[lineIdx].trim())) {
            items.push(lines[lineIdx].trim().replace(/^\d+\.\s+/, ''));
            lineIdx += 1;
          }
          elements.push(
            <ol key={`${i}-ol-${chunkKey++}`} className="my-2 list-decimal space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-slate-700 dark:text-[#CFCBE0]">
              {items.map((item, li) => (
                <li key={li}>{renderInline(item)}</li>
              ))}
            </ol>,
          );
          continue;
        }

        const paraLines: string[] = [];
        while (
          lineIdx < lines.length &&
          lines[lineIdx].trim() &&
          !/^#{1,4}\s+/.test(lines[lineIdx].trim()) &&
          !/^[-*]\s+/.test(lines[lineIdx].trim()) &&
          !/^\d+\.\s+/.test(lines[lineIdx].trim())
        ) {
          paraLines.push(lines[lineIdx].trim());
          lineIdx += 1;
        }
        elements.push(
          <p
            key={`${i}-p-${chunkKey++}`}
            className="my-2 text-[14.5px] leading-relaxed text-slate-700 dark:text-[#CFCBE0] first:mt-0 last:mb-0"
          >
            {renderInline(paraLines.join(' '))}
          </p>,
        );
      }
    }

    const lang = blocks[i + 1];
    const code = blocks[i + 2];
    if (code !== undefined) {
      elements.push(
        <CodeBlock
          key={`code-${i}`}
          language={lang || 'text'}
          code={code.trimEnd()}
          showLineNumbers={showLineNumbers}
        />,
      );
    }
  }

  return <div className="space-y-1">{elements}</div>;
};
