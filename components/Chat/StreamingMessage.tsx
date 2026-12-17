'use client';

import dynamic from 'next/dynamic';
import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';

const LazyCodeBlock = dynamic(
  () => import('./CodeBlock').then((mod) => mod.CodeBlock),
  {
    ssr: false,
    loading: () => (
      <pre className="my-3 overflow-x-auto rounded-xl border border-zinc-800 bg-[#16181d] p-3.5 font-mono text-[13px] text-zinc-200">
        Loading syntax highlight…
      </pre>
    ),
  }
);

const markdownComponents: Components = {
  code({ className, children, ...props }) {
    const match = /language-(\w+)/.exec(className || '');
    const codeText = String(children).replace(/\n$/, '');
    const isBlock = Boolean(match) || codeText.includes('\n');

    if (isBlock) {
      return <LazyCodeBlock language={match?.[1]} code={codeText} />;
    }

    return (
      <code
        className="rounded-md bg-zinc-200/75 px-1.5 py-0.5 font-mono text-[0.86em] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
        {...props}
      >
        {children}
      </code>
    );
  },
  a({ href, children }) {
    const safeHref =
      href && (href.startsWith('http://') || href.startsWith('https://'))
        ? href
        : undefined;
    if (!safeHref) return <span>{children}</span>;
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-600 underline decoration-blue-600/40 underline-offset-2 transition-colors hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
      >
        {children}
      </a>
    );
  },
  table({ children }) {
    return (
      <div className="my-3 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full border-collapse text-left text-sm">
          {children}
        </table>
      </div>
    );
  },
  th({ children }) {
    return (
      <th className="border-b border-zinc-200 bg-zinc-50 px-3 py-2 font-semibold text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        {children}
      </th>
    );
  },
  td({ children }) {
    return (
      <td className="border-b border-zinc-100 px-3 py-2 text-zinc-700 dark:border-zinc-800/70 dark:text-zinc-300">
        {children}
      </td>
    );
  },
  ul({ children }) {
    return <ul className="my-2 ml-5 list-disc space-y-1">{children}</ul>;
  },
  ol({ children }) {
    return <ol className="my-2 ml-5 list-decimal space-y-1">{children}</ol>;
  },
  blockquote({ children }) {
    return (
      <blockquote className="my-3 border-l-3 border-zinc-300 pl-3.5 italic text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        {children}
      </blockquote>
    );
  },
  p({ children }) {
    return <p className="my-2 leading-7 first:mt-0 last:mb-0">{children}</p>;
  },
  h1({ children }) {
    return <h1 className="mt-5 mb-2 text-xl font-semibold">{children}</h1>;
  },
  h2({ children }) {
    return <h2 className="mt-4 mb-2 text-lg font-semibold">{children}</h2>;
  },
  h3({ children }) {
    return <h3 className="mt-3 mb-1.5 text-base font-semibold">{children}</h3>;
  },
};

export const StreamingMessage = memo(function StreamingMessage({
  content,
  isStreaming,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  return (
    <div className="prose-sm max-w-none break-words text-[15px] leading-7 text-zinc-800 dark:text-zinc-100">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
      {isStreaming && <span className="streaming-cursor" aria-hidden="true" />}
    </div>
  );
});
