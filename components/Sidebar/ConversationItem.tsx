'use client';

import { Check, MessageSquare, Pencil, Trash2, X } from 'lucide-react';
import { memo, useState, type KeyboardEvent } from 'react';
import type { Conversation } from '@/types/chat';

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export const ConversationItem = memo(function ConversationItem({
  conversation,
  isActive,
  onSelect,
  onRename,
  onDelete,
}: ConversationItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conversation.title);

  const commitRename = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== conversation.title) {
      onRename(conversation.id, trimmed);
    }
    setEditing(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      setDraft(conversation.title);
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 rounded-xl bg-zinc-200/70 px-2 py-1.5 dark:bg-zinc-800">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commitRename}
          autoFocus
          aria-label="Rename conversation"
          className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none dark:text-zinc-100"
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={commitRename}
          aria-label="Confirm rename"
          className="rounded p-1 text-emerald-600 hover:bg-zinc-300/60 dark:text-emerald-400 dark:hover:bg-zinc-700"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setDraft(conversation.title);
            setEditing(false);
          }}
          aria-label="Cancel rename"
          className="rounded p-1 text-zinc-500 hover:bg-zinc-300/60 dark:hover:bg-zinc-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`group flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm transition-colors ${
        isActive
          ? 'bg-zinc-200/80 font-medium text-zinc-900 dark:bg-zinc-800/90 dark:text-zinc-100'
          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(conversation.id)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <MessageSquare className="h-4 w-4 shrink-0 opacity-70" />
        <span className="truncate">{conversation.title}</span>
      </button>

      <div
        className={`flex shrink-0 items-center gap-0.5 ${
          isActive
            ? 'opacity-100'
            : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDraft(conversation.title);
            setEditing(true);
          }}
          aria-label="Rename conversation"
          title="Rename"
          className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-300/60 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(conversation.id);
          }}
          aria-label="Delete conversation"
          title="Delete"
          className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
