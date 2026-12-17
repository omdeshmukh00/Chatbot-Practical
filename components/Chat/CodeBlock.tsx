'use client';

import hljs from 'highlight.js/lib/common';
import { Check, Copy } from 'lucide-react';
import { memo, useMemo, useState } from 'react';

interface CodeBlockProps {
  language?: string;
  code: string;
}

export const CodeBlock = memo(function CodeBlock({
  language,
  code,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const { highlightedHtml, displayLang } = useMemo(() => {
    const cleanLang = (language || '').toLowerCase().trim();
    try {
      if (cleanLang && hljs.getLanguage(cleanLang)) {
        return {
          highlightedHtml: hljs.highlight(code, { language: cleanLang }).value,
          displayLang: cleanLang,
        };
      }
      const auto = hljs.highlightAuto(code);
      return {
        highlightedHtml: auto.value,
        displayLang: cleanLang || auto.language || 'text',
      };
    } catch {
      return {
        highlightedHtml: '',
        displayLang: cleanLang || 'text',
      };
    }
  }, [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="group my-3 overflow-hidden rounded-xl border border-zinc-800/80 bg-[#16181d] text-zinc-100 shadow-sm">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-[#1e2128] px-3.5 py-2 text-xs text-zinc-400">
        <span className="font-mono uppercase tracking-wider text-[11px]">
          {displayLang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-zinc-300 transition-colors hover:bg-zinc-700/60 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed">
        {highlightedHtml ? (
          <code
            className={`hljs font-mono language-${displayLang}`}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          <code className="font-mono">{code}</code>
        )}
      </pre>
    </div>
  );
});
