'use client';

import { ArrowUp, Globe, Paperclip, Square, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import type { WebSearchMode } from '@/types/chat';

const SUPPORTED_TEXT_EXT = /\.(txt|md|markdown|json|csv|ts|tsx|js|jsx|py|html|css|yml|yaml|xml|log)$/i;
const MAX_ATTACHMENT_BYTES = 16_000;

interface MessageInputProps {
  isStreaming: boolean;
  webSearchMode: WebSearchMode;
  onChangeWebSearchMode: (mode: WebSearchMode) => void;
  onSend: (text: string, attachmentNote?: string) => void;
  onStop: () => void;
}

export function MessageInput({
  isStreaming,
  webSearchMode,
  onChangeWebSearchMode,
  onSend,
  onStop,
}: MessageInputProps) {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<{
    name: string;
    content: string;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  const handleSubmit = () => {
    if (isStreaming) return;
    const trimmed = text.trim();
    if (!trimmed && !attachment) return;

    const finalPayload = attachment
      ? `${trimmed || `Please analyze the attached file (${attachment.name}).`}\n\n\`\`\`\n// Attached file: ${attachment.name}\n${attachment.content}\n\`\`\``
      : trimmed;

    onSend(finalPayload, attachment?.name);
    setText('');
    setAttachment(null);
    setAttachmentError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentError(null);

    if (!SUPPORTED_TEXT_EXT.test(file.name)) {
      setAttachmentError(
        `Unsupported file type (${file.name}). Plain text, Markdown, JSON, CSV, and code files are supported.`
      );
      return;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachmentError(
        `File exceeds ${(MAX_ATTACHMENT_BYTES / 1000).toFixed(0)} KB limit for inline context.`
      );
      return;
    }

    try {
      const content = await file.text();
      setAttachment({ name: file.name, content });
    } catch {
      setAttachmentError('Could not read the selected file.');
    }
  };

  const cycleWebSearchMode = () => {
    const next: WebSearchMode =
      webSearchMode === 'auto'
        ? 'always'
        : webSearchMode === 'always'
          ? 'off'
          : 'auto';
    onChangeWebSearchMode(next);
  };

  const webLabel =
    webSearchMode === 'auto'
      ? 'Web: Auto'
      : webSearchMode === 'always'
        ? 'Web: Always'
        : 'Web: Off';

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 pt-2 sm:px-4 sm:pb-5">
      {attachmentError && (
        <div className="mb-2 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <span>{attachmentError}</span>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="ml-2 rounded p-0.5 hover:bg-amber-200/50 dark:hover:bg-amber-800/40"
            aria-label="Dismiss file warning"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {attachment && (
        <div className="mb-2 inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
          <Paperclip className="h-3.5 w-3.5 text-zinc-400" />
          <span className="max-w-[220px] truncate font-medium">
            {attachment.name}
          </span>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            aria-label="Remove attachment"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="relative flex flex-col rounded-3xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-sm transition-shadow focus-within:border-zinc-300 focus-within:shadow-md dark:border-zinc-800 dark:bg-[#17191f] dark:focus-within:border-zinc-700">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resizeTextarea();
          }}
          onKeyDown={handleKeyDown}
          placeholder="Message NovaChat… (Shift + Enter for new line)"
          rows={1}
          aria-label="Message input"
          className="max-h-[180px] min-h-[28px] w-full resize-none bg-transparent py-1 text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.yml,.yaml,.xml,.log"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach text or code file"
              aria-label="Attach file"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Paperclip className="h-4 w-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>

            <button
              type="button"
              onClick={cycleWebSearchMode}
              title="Toggle automatic live web search"
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                webSearchMode === 'always'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : webSearchMode === 'auto'
                    ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    : 'text-zinc-400 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:bg-zinc-800'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{webLabel}</span>
            </button>
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!text.trim() && !attachment}
              aria-label="Send message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white transition-all hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-35 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
        Powered by Google Gemini. Server context is stored in ephemeral memory and resets on server restart.
      </p>
    </div>
  );
}
