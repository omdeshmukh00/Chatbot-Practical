import type { MessageRole } from '@/types/chat';

/**
 * Server-side in-memory conversation storage using JavaScript Map.
 *
 * IMPORTANT PRODUCTION LIMITATIONS:
 * - Storage is ephemeral: restarting the Node.js process clears all sessions.
 * - Single-instance only: multiple server instances/workers do not share memory.
 * - Conversations do not persist permanently on the server.
 */

export interface StoredMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
}

export interface ConversationSession {
  messages: StoredMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface MemoryConfig {
  ttlMs: number;
  maxMessagesPerSession: number;
  maxContextChars: number;
  maxActiveSessions: number;
}

const DEFAULT_CONFIG: MemoryConfig = {
  ttlMs: Math.max(10_000, Number(process.env.SESSION_TTL_MS ?? 30 * 60 * 1000)),
  maxMessagesPerSession: Math.max(
    2,
    Number(process.env.MAX_CONTEXT_MESSAGES ?? 24)
  ),
  maxContextChars: Math.max(
    2000,
    Number(process.env.MAX_CONTEXT_CHARS ?? 32_000)
  ),
  maxActiveSessions: Math.max(
    10,
    Number(process.env.MAX_ACTIVE_SESSIONS ?? 1000)
  ),
};

export class ConversationMemoryStore {
  private readonly sessions = new Map<string, ConversationSession>();
  private readonly config: MemoryConfig;
  private lastSweepAt = Date.now();

  constructor(config?: Partial<MemoryConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  getSession(sessionId: string): ConversationSession | undefined {
    this.maybeSweepExpired();
    const record = this.sessions.get(sessionId);
    if (!record) return undefined;

    if (Date.now() - record.updatedAt >= this.config.ttlMs) {
      this.sessions.delete(sessionId);
      return undefined;
    }

    // Touch LRU order
    this.sessions.delete(sessionId);
    this.sessions.set(sessionId, record);
    return record;
  }

  /**
   * Returns a trimmed slice of trusted server-side messages ready for Gemini context.
   */
  getContextMessages(sessionId: string): StoredMessage[] {
    const session = this.getSession(sessionId);
    if (!session || session.messages.length === 0) return [];

    const maxMsgs = this.config.maxMessagesPerSession;
    const recent = session.messages.slice(-maxMsgs);

    // Enforce total character budget from newest backwards so recent context stays intact.
    const selected: StoredMessage[] = [];
    let charCount = 0;
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      const msg = recent[i];
      if (
        selected.length > 0 &&
        charCount + msg.content.length > this.config.maxContextChars
      ) {
        break;
      }
      selected.unshift(msg);
      charCount += msg.content.length;
    }

    // Gemini conversation turns should start with a 'user' turn.
    while (selected.length > 0 && selected[0].role !== 'user') {
      selected.shift();
    }

    return selected;
  }

  appendMessage(sessionId: string, message: StoredMessage): void {
    const now = Date.now();
    let session = this.getSession(sessionId);
    if (!session) {
      this.ensureCapacity();
      session = { messages: [], createdAt: now, updatedAt: now };
    }

    session.messages.push({
      id: message.id,
      role: message.role,
      content: message.content,
      createdAt: message.createdAt,
    });

    // Keep bounded per-session history (retain a slight buffer over maxMessagesPerSession).
    const cap = Math.max(this.config.maxMessagesPerSession * 2, 40);
    if (session.messages.length > cap) {
      session.messages = session.messages.slice(-cap);
    }

    session.updatedAt = now;
    this.sessions.delete(sessionId);
    this.sessions.set(sessionId, session);
  }

  /**
   * Truncates server-side history starting from a trusted messageId (used for Edit & Resend or Regenerate).
   * Returns true if the message existed and history was truncated cleanly.
   */
  truncateFromMessageId(sessionId: string, messageId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session) return false;

    const idx = session.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return false;

    session.messages = session.messages.slice(0, idx);
    session.updatedAt = Date.now();
    this.sessions.set(sessionId, session);
    return true;
  }

  clearSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  sweepExpired(): number {
    const now = Date.now();
    let removed = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.updatedAt >= this.config.ttlMs) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  getStats() {
    this.sweepExpired();
    let totalMessages = 0;
    for (const session of this.sessions.values()) {
      totalMessages += session.messages.length;
    }
    return {
      activeSessions: this.sessions.size,
      maxActiveSessions: this.config.maxActiveSessions,
      totalMessages,
      ttlMs: this.config.ttlMs,
      maxMessagesPerSession: this.config.maxMessagesPerSession,
      maxContextChars: this.config.maxContextChars,
    };
  }

  private ensureCapacity(): void {
    this.sweepExpired();
    while (this.sessions.size >= this.config.maxActiveSessions) {
      const oldestId = this.sessions.keys().next().value;
      if (!oldestId) break;
      this.sessions.delete(oldestId);
    }
  }

  private maybeSweepExpired(): void {
    const now = Date.now();
    if (now - this.lastSweepAt < 30_000) return;
    this.lastSweepAt = now;
    this.sweepExpired();
  }
}

const globalForMemory = globalThis as typeof globalThis & {
  __conversationMemory?: ConversationMemoryStore;
};

export const conversationMemory: ConversationMemoryStore =
  globalForMemory.__conversationMemory ?? new ConversationMemoryStore();

if (process.env.NODE_ENV !== 'production') {
  globalForMemory.__conversationMemory = conversationMemory;
}
