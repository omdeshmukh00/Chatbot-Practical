'use client';

import {
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { Conversation } from '@/types/chat';
import { ConversationItem } from './ConversationItem';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseDesktop: () => void;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  conversations,
  activeId,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  desktopOpen,
  mobileOpen,
  onCloseDesktop,
  onCloseMobile,
  onOpenSettings,
}: SidebarProps) {
  const sidebarContent = (
    <div className="flex h-full w-72 flex-col border-r border-zinc-200 bg-[var(--sidebar-bg)] dark:border-zinc-800/80">
      <div className="flex items-center justify-between px-3 py-3">
        <div className="flex items-center gap-2 px-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            NovaChat
          </span>
        </div>

        <button
          type="button"
          onClick={mobileOpen ? onCloseMobile : onCloseDesktop}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {mobileOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="space-y-2 px-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-800 shadow-2xs transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          <span>New Chat</span>
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search conversations…"
            aria-label="Search conversations"
            className="h-9 w-full rounded-xl border border-zinc-200/80 bg-white/80 pl-8 pr-3 text-xs text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-300 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-700"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-1">
        <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          Browser History
        </p>
        {conversations.length === 0 ? (
          <p className="px-3 py-4 text-xs text-zinc-400 dark:text-zinc-500">
            No matching conversations.
          </p>
        ) : (
          <div className="space-y-0.5">
            {conversations.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={conv.id === activeId}
                onSelect={(id) => {
                  onSelectConversation(id);
                  onCloseMobile();
                }}
                onRename={onRenameConversation}
                onDelete={onDeleteConversation}
              />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-zinc-200/80 p-3 dark:border-zinc-800/80">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-zinc-700 transition-colors hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-blue-600 to-emerald-500 text-xs font-semibold text-white">
              AI
            </div>
            <div className="leading-tight">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Workspace Settings
              </div>
              <div className="text-[11px] text-zinc-400">
                Model, Search &amp; Health
              </div>
            </div>
          </div>
          <Settings className="h-4 w-4 text-zinc-400" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden h-full shrink-0 overflow-hidden transition-all duration-200 md:block ${
          desktopOpen ? 'w-72' : 'w-0'
        }`}
        aria-hidden={!desktopOpen}
      >
        {desktopOpen && sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
