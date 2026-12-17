'use client';

import {
  ArrowDown,
  Code2,
  Eraser,
  Globe,
  Menu,
  PanelLeftOpen,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ThemeToggle } from '@/components/UI/ThemeToggle';
import type {
  ChatSettings,
  Conversation,
  ModelOption,
  StreamStatusPhase,
  WebSearchMode,
} from '@/types/chat';
import { MessageBubble } from './MessageBubble';
import { MessageInput } from './MessageInput';

const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-fast streaming',
    fast: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Everyday reasoning & code',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Balanced speed & quality',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'Frontier intelligence',
  },
];

const PROMPT_SUGGESTIONS = [
  {
    icon: Globe,
    title: 'Live weather check',
    prompt: "What's the current weather in Tokyo and London right now?",
  },
  {
    icon: TrendingUp,
    title: 'Live market & crypto prices',
    prompt: 'What is the current price of Bitcoin and Apple (AAPL) stock today?',
  },
  {
    icon: Code2,
    title: 'Write TypeScript code',
    prompt:
      'Write a clean, generic LRU cache with TTL expiration in TypeScript with O(1) operations.',
  },
  {
    icon: Sparkles,
    title: 'Test conversation memory',
    prompt: 'My name is Alex and I am building a Next.js AI app. Acknowledge briefly.',
  },
];

interface ChatWindowProps {
  conversation: Conversation | null;
  settings: ChatSettings;
  isStreaming: boolean;
  statusPhase: StreamStatusPhase | null;
  statusDetail: string;
  streamingMessageId: string | null;
  sidebarDesktopOpen: boolean;
  onOpenDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onSendMessage: (text: string, attachmentNote?: string) => void;
  onStopGenerating: () => void;
  onEditAndResend: (messageId: string, newContent: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onClearConversation: () => void;
  onUpdateSettings: (patch: Partial<ChatSettings>) => void;
}

export function ChatWindow({
  conversation,
  settings,
  isStreaming,
  statusPhase,
  statusDetail,
  streamingMessageId,
  sidebarDesktopOpen,
  onOpenDesktopSidebar,
  onOpenMobileSidebar,
  onSendMessage,
  onStopGenerating,
  onEditAndResend,
  onRegenerate,
  onClearConversation,
  onUpdateSettings,
}: ChatWindowProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const stickToBottomRef = useRef(true);

  const messages = useMemo(
    () => conversation?.messages ?? [],
    [conversation?.messages]
  );

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    stickToBottomRef.current = nearBottom;
    setShowScrollBtn(!nearBottom && messages.length > 0);
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    stickToBottomRef.current = true;
    setShowScrollBtn(false);
  };

  useEffect(() => {
    if (stickToBottomRef.current) {
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [messages, isStreaming]);

  const handleWebModeChange = (mode: WebSearchMode) => {
    onUpdateSettings({ webSearchMode: mode });
  };

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-background">
      {/* Top Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 px-3 sm:px-4 dark:border-zinc-800/80">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 md:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Menu className="h-5 w-5" />
          </button>

          {!sidebarDesktopOpen && (
            <button
              type="button"
              onClick={onOpenDesktopSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 md:inline-flex dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          <select
            aria-label="Select Gemini model"
            value={settings.model}
            onChange={(e) => onUpdateSettings({ model: e.target.value })}
            disabled={isStreaming}
            className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 outline-none transition-colors hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearConversation}
              disabled={isStreaming}
              title="Clear conversation"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
          <ThemeToggle />
        </div>
      </header>

      {/* Main Message Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto"
      >
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center px-4 py-10">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900">
              <Sparkles className="h-6 w-6" />
            </div>
            <h1 className="text-center text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl">
              How can I help you today?
            </h1>
            <p className="mt-2 max-w-md text-center text-sm text-zinc-500 dark:text-zinc-400">
              Ultra-fast streaming Gemini responses with automatic real-time web
              lookup for weather, stocks, crypto, sports, and current topics.
            </p>

            <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {PROMPT_SUGGESTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => {
                      stickToBottomRef.current = true;
                      onSendMessage(item.prompt);
                    }}
                    className="flex flex-col items-start gap-1.5 rounded-2xl border border-zinc-200/90 bg-white p-3.5 text-left transition-all hover:border-zinc-300 hover:bg-zinc-50 hover:shadow-xs dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700 dark:hover:bg-zinc-900"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      <Icon className="h-3.5 w-3.5 text-blue-500" />
                      <span>{item.title}</span>
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {item.prompt}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-6 px-3 py-6 sm:px-4">
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isStreamingThis={isStreaming && msg.id === streamingMessageId}
                statusPhase={msg.id === streamingMessageId ? statusPhase : null}
                statusDetail={msg.id === streamingMessageId ? statusDetail : undefined}
                canMutate={!isStreaming}
                onEditAndResend={onEditAndResend}
                onRegenerate={onRegenerate}
              />
            ))}
          </div>
        )}

        {showScrollBtn && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            aria-label="Scroll to bottom"
            className="fixed bottom-32 right-6 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-md transition-transform hover:scale-105 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="shrink-0 bg-gradient-to-t from-background via-background to-transparent">
        <MessageInput
          isStreaming={isStreaming}
          webSearchMode={settings.webSearchMode}
          onChangeWebSearchMode={handleWebModeChange}
          onSend={(text, note) => {
            stickToBottomRef.current = true;
            onSendMessage(text, note);
          }}
          onStop={onStopGenerating}
        />
      </div>
    </div>
  );
}
