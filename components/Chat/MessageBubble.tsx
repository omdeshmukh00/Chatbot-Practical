'use client';

import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Pencil,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { memo, useState } from 'react';
import { LoadingIndicator } from '@/components/UI/LoadingIndicator';
import type { ChatMessage, StreamStatusPhase } from '@/types/chat';
import { StreamingMessage } from './StreamingMessage';

interface MessageBubbleProps {
  message: ChatMessage;
  isStreamingThis: boolean;
  statusPhase: StreamStatusPhase | null;
  statusDetail?: string;
  canMutate: boolean;
  onEditAndResend: (messageId: string, newContent: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  isStreamingThis,
  statusPhase,
  statusDetail,
  canMutate,
  onEditAndResend,
  onRegenerate,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setIsEditing(false);
    onEditAndResend(message.id, trimmed);
  };

  if (message.role === 'user') {
    return (
      <div className="group flex w-full justify-end">
        <div className="flex max-w-[85%] flex-col items-end gap-1.5 sm:max-w-[72%]">
          {isEditing ? (
            <div className="w-full min-w-[260px] rounded-2xl border border-zinc-300 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 sm:min-w-[380px]">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                aria-label="Edit message"
                className="w-full resize-none bg-transparent text-sm leading-relaxed text-zinc-900 outline-none dark:text-zinc-100"
                autoFocus
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setIsEditing(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                >
                  <Send className="h-3 w-3" />
                  Save &amp; Send
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-zinc-900 px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-xs dark:bg-zinc-800 dark:text-zinc-100">
              {message.attachmentNote && (
                <div className="mb-1.5 inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                  Attached: {message.attachmentNote}
                </div>
              )}
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            </div>
          )}

          {!isEditing && (
            <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
              {message.editedAt && (
                <span className="mr-1 text-[11px] text-zinc-400">Edited</span>
              )}
              <button
                type="button"
                onClick={handleCopy}
                title="Copy message"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
              {canMutate && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setIsEditing(true);
                  }}
                  title="Edit and resend"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const hasSources = Boolean(message.sources && message.sources.length > 0);
  const searchTriggered = Boolean(message.search?.triggered);

  return (
    <div className="group flex w-full items-start gap-3 sm:gap-4">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        {isStreamingThis && !message.content && (
          <LoadingIndicator phase={statusPhase} detail={statusDetail} />
        )}

        {searchTriggered && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
              <Globe className="h-3 w-3" />
              {message.search?.providersUsed.length
                ? `Live search: ${message.search.providersUsed.join(', ')}`
                : 'Web search checked'}
              {message.search?.cached ? ' (cached)' : ''}
            </span>
            {message.search?.unavailableReason && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                {message.search.unavailableReason}
              </span>
            )}
          </div>
        )}

        {message.isError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <div className="flex-1 space-y-2">
                <p>{message.content}</p>
                {canMutate && (
                  <button
                    type="button"
                    onClick={() => onRegenerate(message.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900/40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          (message.content || isStreamingThis) && (
            <StreamingMessage
              content={message.content}
              isStreaming={isStreamingThis}
            />
          )
        )}

        {hasSources && (
          <div className="pt-1">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Sources
            </p>
            <div className="flex flex-wrap gap-1.5">
              {message.sources!.map((source, idx) => (
                <a
                  key={`${source.url}-${idx}`}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.snippet || source.title}
                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <span className="truncate font-medium">{source.title}</span>
                  <span className="shrink-0 text-[10px] text-zinc-400">
                    {source.provider}
                  </span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-zinc-400" />
                </a>
              ))}
            </div>
          </div>
        )}

        {!isStreamingThis && message.content && !message.isError && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={handleCopy}
              title="Copy response"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {canMutate && (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                title="Regenerate response"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
            )}

            {message.metrics && (
              <span className="ml-auto text-[11px] text-zinc-400 dark:text-zinc-500">
                {message.metrics.model}
                {message.metrics.ttftMs !== null
                  ? ` · TTFT ${message.metrics.ttftMs}ms`
                  : ''}
                {` · ${message.metrics.totalMs}ms`}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
