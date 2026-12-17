'use client';

import { Globe, Sparkles } from 'lucide-react';
import type { StreamStatusPhase } from '@/types/chat';

export function LoadingIndicator({
  phase,
  detail,
}: {
  phase: StreamStatusPhase | null;
  detail?: string;
}) {
  if (!phase || phase === 'completed' || phase === 'error') return null;

  const isSearching = phase === 'searching';

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-zinc-100/80 px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-300">
      {isSearching ? (
        <Globe className="h-3.5 w-3.5 animate-spin text-emerald-500" />
      ) : (
        <Sparkles className="h-3.5 w-3.5 animate-pulse text-blue-500" />
      )}
      <span>
        {isSearching
          ? detail || 'Searching live web sources…'
          : phase === 'thinking'
            ? 'Thinking…'
            : 'Generating response…'}
      </span>
    </div>
  );
}
