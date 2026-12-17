'use client';

import { useCallback, useRef, useState } from 'react';
import type {
  ChatMessage,
  ChatSettings,
  Conversation,
  SSEEvent,
  StreamStatusPhase,
} from '@/types/chat';

interface UseChatOptions {
  conversation: Conversation | null;
  settings: ChatSettings;
  updateConversation: (
    id: string,
    updater: (conv: Conversation) => Conversation
  ) => void;
}

export function useChat({
  conversation,
  settings,
  updateConversation,
}: UseChatOptions) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusPhase, setStatusPhase] = useState<StreamStatusPhase | null>(null);
  const [statusDetail, setStatusDetail] = useState<string>('');
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const stopGenerating = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStatusPhase(null);
    setStatusDetail('');
    setStreamingMessageId(null);
  }, []);

  const executeStream = useCallback(
    async (params: {
      conversationId: string;
      sessionId: string;
      userMessageText: string;
      attachmentNote?: string;
      truncateFromMessageId?: string;
      truncateLocalIndex?: number;
    }) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const localUserMsgId = `local_u_${crypto.randomUUID()}`;
      const localAsstMsgId = `local_a_${crypto.randomUUID()}`;
      const now = Date.now();

      const userMsg: ChatMessage = {
        id: localUserMsgId,
        role: 'user',
        content: params.userMessageText,
        createdAt: now,
        attachmentNote: params.attachmentNote,
        editedAt: params.truncateFromMessageId ? now : undefined,
      };

      const assistantPlaceholder: ChatMessage = {
        id: localAsstMsgId,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
      };

      updateConversation(params.conversationId, (conv) => {
        const baseMessages =
          params.truncateLocalIndex !== undefined
            ? conv.messages.slice(0, params.truncateLocalIndex)
            : conv.messages;
        return {
          ...conv,
          messages: [...baseMessages, userMsg, assistantPlaceholder],
          updatedAt: now,
        };
      });

      setIsStreaming(true);
      setStatusPhase('thinking');
      setStatusDetail('Connecting…');
      setStreamingMessageId(localAsstMsgId);

      let currentUserMsgId = localUserMsgId;
      let currentAsstMsgId = localAsstMsgId;

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: params.userMessageText,
            sessionId: params.sessionId || undefined,
            webSearchMode: settings.webSearchMode,
            model: settings.model,
            temperature: settings.temperature,
            maxOutputTokens: settings.maxOutputTokens,
            truncateFromMessageId: params.truncateFromMessageId,
          }),
        });

        if (!response.ok) {
          let errMessage = `Request failed (${response.status})`;
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errMessage = errJson.error;
          } catch {
            // Ignore non-JSON error body
          }
          throw new Error(errMessage);
        }

        if (!response.body) {
          throw new Error('Streaming response body unavailable.');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';

        const processEvent = (event: SSEEvent) => {
          if (event.type === 'status') {
            setStatusPhase(event.phase);
            setStatusDetail(event.detail ?? '');
            return;
          }

          if (event.type === 'meta') {
            const prevUserId = currentUserMsgId;
            const prevAsstId = currentAsstMsgId;
            const serverUserId = event.userMessageId;
            const serverAsstId = event.assistantMessageId;

            currentUserMsgId = serverUserId;
            currentAsstMsgId = serverAsstId;
            setStreamingMessageId(serverAsstId);

            updateConversation(params.conversationId, (conv) => ({
              ...conv,
              sessionId: event.sessionId,
              messages: conv.messages.map((m) => {
                if (m.id === prevUserId) {
                  return { ...m, id: serverUserId };
                }
                if (m.id === prevAsstId) {
                  return {
                    ...m,
                    id: serverAsstId,
                    sources: event.sources,
                    search: event.search,
                  };
                }
                return m;
              }),
            }));
            return;
          }

          if (event.type === 'delta') {
            const targetAsstId = currentAsstMsgId;
            setStatusPhase('generating');
            updateConversation(params.conversationId, (conv) => ({
              ...conv,
              messages: conv.messages.map((m) =>
                m.id === targetAsstId
                  ? { ...m, content: m.content + event.text }
                  : m
              ),
              updatedAt: Date.now(),
            }));
            return;
          }

          if (event.type === 'done') {
            const targetAsstId = currentAsstMsgId;
            setStatusPhase('completed');
            updateConversation(params.conversationId, (conv) => ({
              ...conv,
              title:
                event.suggestedTitle && conv.title === 'New Chat'
                  ? event.suggestedTitle
                  : conv.title,
              messages: conv.messages.map((m) =>
                m.id === targetAsstId ? { ...m, metrics: event.metrics } : m
              ),
              updatedAt: Date.now(),
            }));
            return;
          }

          if (event.type === 'error') {
            const targetAsstId = currentAsstMsgId;
            setStatusPhase('error');
            updateConversation(params.conversationId, (conv) => ({
              ...conv,
              messages: conv.messages.map((m) =>
                m.id === targetAsstId
                  ? {
                      ...m,
                      content: m.content || event.message,
                      isError: true,
                    }
                  : m
              ),
              updatedAt: Date.now(),
            }));
          }
        };

        const flushFrames = (frames: string[]) => {
          for (const frame of frames) {
            const line = frame
              .split(/\r?\n/)
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            const jsonText = line.slice(6).trim();
            if (!jsonText) continue;
            try {
              const parsedEvent = JSON.parse(jsonText) as SSEEvent;
              processEvent(parsedEvent);
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split(/\r?\n\r?\n/);
          sseBuffer = frames.pop() ?? '';
          flushFrames(frames);
        }

        sseBuffer += decoder.decode();
        if (sseBuffer.trim()) {
          flushFrames(sseBuffer.split(/\r?\n\r?\n/));
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const targetAsstId = currentAsstMsgId;
        const message =
          err instanceof Error ? err.message : 'Something went wrong.';
        setStatusPhase('error');
        updateConversation(params.conversationId, (conv) => ({
          ...conv,
          messages: conv.messages.map((m) =>
            m.id === targetAsstId
              ? { ...m, content: m.content || message, isError: true }
              : m
          ),
          updatedAt: Date.now(),
        }));
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
        setStreamingMessageId(null);
        setStatusPhase(null);
        setStatusDetail('');
      }
    },
    [settings, updateConversation]
  );

  const sendMessage = useCallback(
    async (text: string, attachmentNote?: string) => {
      if (!conversation || isStreaming) return;
      const clean = text.trim();
      if (!clean) return;

      await executeStream({
        conversationId: conversation.id,
        sessionId: conversation.sessionId,
        userMessageText: clean,
        attachmentNote,
      });
    },
    [conversation, isStreaming, executeStream]
  );

  const editAndResend = useCallback(
    async (messageId: string, newContent: string) => {
      if (!conversation || isStreaming) return;
      const clean = newContent.trim();
      if (!clean) return;

      const idx = conversation.messages.findIndex((m) => m.id === messageId);
      if (idx === -1) return;

      await executeStream({
        conversationId: conversation.id,
        sessionId: conversation.sessionId,
        userMessageText: clean,
        truncateFromMessageId: messageId.startsWith('msg_') ? messageId : undefined,
        truncateLocalIndex: idx,
      });
    },
    [conversation, isStreaming, executeStream]
  );

  const regenerateAssistantMessage = useCallback(
    async (assistantMessageId: string) => {
      if (!conversation || isStreaming) return;
      const asstIdx = conversation.messages.findIndex(
        (m) => m.id === assistantMessageId
      );
      if (asstIdx <= 0) return;

      // Find preceding user message
      let userIdx = asstIdx - 1;
      while (userIdx >= 0 && conversation.messages[userIdx].role !== 'user') {
        userIdx -= 1;
      }
      if (userIdx < 0) return;

      const userMsg = conversation.messages[userIdx];
      await executeStream({
        conversationId: conversation.id,
        sessionId: conversation.sessionId,
        userMessageText: userMsg.content,
        attachmentNote: userMsg.attachmentNote,
        truncateFromMessageId: userMsg.id.startsWith('msg_')
          ? userMsg.id
          : undefined,
        truncateLocalIndex: userIdx,
      });
    },
    [conversation, isStreaming, executeStream]
  );

  return {
    isStreaming,
    statusPhase,
    statusDetail,
    streamingMessageId,
    sendMessage,
    stopGenerating,
    editAndResend,
    regenerateAssistantMessage,
  };
}
