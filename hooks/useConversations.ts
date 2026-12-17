'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChatMessage, ChatSettings, Conversation } from '@/types/chat';

const STORAGE_KEY = 'chatbot.conversations.v1';
const SETTINGS_KEY = 'chatbot.settings.v1';

export const DEFAULT_SETTINGS: ChatSettings = {
  model: 'gemini-3.5-flash-lite',
  temperature: 0.7,
  maxOutputTokens: 4096,
  webSearchMode: 'auto',
};

function createEmptyConversation(): Conversation {
  const now = Date.now();
  return {
    id: `conv_${crypto.randomUUID()}`,
    sessionId: '',
    title: 'New Chat',
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [settings, setSettings] = useState<ChatSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate browser-local UI history & settings once on mount
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Conversation[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setConversations(parsed);
            setActiveId(parsed[0].id);
          } else {
            const initial = createEmptyConversation();
            setConversations([initial]);
            setActiveId(initial.id);
          }
        } else {
          const initial = createEmptyConversation();
          setConversations([initial]);
          setActiveId(initial.id);
        }

        const rawSettings = localStorage.getItem(SETTINGS_KEY);
        if (rawSettings) {
          const parsedSettings = JSON.parse(rawSettings) as Partial<ChatSettings>;
          setSettings((prev) => ({ ...prev, ...parsedSettings }));
        }
      } catch {
        const initial = createEmptyConversation();
        setConversations([initial]);
        setActiveId(initial.id);
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // Ignore storage quota errors
    }
  }, [conversations, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings, hydrated]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null,
    [conversations, activeId]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, searchQuery]);

  const createConversation = useCallback(() => {
    const next = createEmptyConversation();
    setConversations((prev) => [next, ...prev]);
    setActiveId(next.id);
    return next;
  }, []);

  const selectConversation = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const renameConversation = useCallback((id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed, updatedAt: Date.now() } : c
      )
    );
  }, []);

  const deleteConversation = useCallback(
    async (id: string) => {
      const target = conversations.find((c) => c.id === id);
      if (target?.sessionId) {
        fetch('/api/chat/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: target.sessionId }),
        }).catch(() => {});
      }

      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptyConversation();
          setActiveId(fresh.id);
          return [fresh];
        }
        if (id === activeId) {
          setActiveId(remaining[0].id);
        }
        return remaining;
      });
    },
    [conversations, activeId]
  );

  const clearConversationMessages = useCallback(
    async (id: string) => {
      const target = conversations.find((c) => c.id === id);
      if (target?.sessionId) {
        fetch('/api/chat/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: target.sessionId }),
        }).catch(() => {});
      }

      setConversations((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                sessionId: '',
                title: 'New Chat',
                messages: [],
                updatedAt: Date.now(),
              }
            : c
        )
      );
    },
    [conversations]
  );

  const updateConversation = useCallback(
    (id: string, updater: (conv: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? updater(c) : c))
      );
    },
    []
  );

  const updateMessages = useCallback(
    (id: string, updater: (messages: ChatMessage[]) => ChatMessage[]) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, messages: updater(c.messages), updatedAt: Date.now() }
            : c
        )
      );
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<ChatSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    hydrated,
    conversations,
    filteredConversations,
    activeConversation,
    activeId,
    searchQuery,
    setSearchQuery,
    settings,
    updateSettings,
    createConversation,
    selectConversation,
    renameConversation,
    deleteConversation,
    clearConversationMessages,
    updateConversation,
    updateMessages,
  };
}
