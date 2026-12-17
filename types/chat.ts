export type MessageRole = 'user' | 'assistant';

export interface SourceCitation {
  title: string;
  url: string;
  snippet?: string;
  provider: string;
  publishedAt?: string;
}

export type WebSearchMode = 'auto' | 'always' | 'off';

export interface SearchMetadata {
  triggered: boolean;
  mode: WebSearchMode;
  reason?: string;
  query?: string;
  providersUsed: string[];
  cached: boolean;
  durationMs: number;
  unavailableReason?: string;
}

export interface ResponseMetrics {
  ttftMs: number | null;
  totalMs: number;
  searchMs?: number;
  model: string;
  cacheHit?: boolean;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  sources?: SourceCitation[];
  search?: SearchMetadata;
  metrics?: ResponseMetrics;
  isError?: boolean;
  editedAt?: number;
  attachmentNote?: string;
}

export interface Conversation {
  id: string;
  sessionId: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export type StreamStatusPhase =
  | 'thinking'
  | 'searching'
  | 'generating'
  | 'completed'
  | 'error';

export type SSEEvent =
  | { type: 'status'; phase: StreamStatusPhase; detail?: string }
  | {
      type: 'meta';
      sessionId: string;
      model: string;
      search: SearchMetadata;
      sources: SourceCitation[];
      userMessageId: string;
      assistantMessageId: string;
    }
  | { type: 'delta'; text: string }
  | {
      type: 'done';
      metrics: ResponseMetrics;
      suggestedTitle?: string;
    }
  | {
      type: 'error';
      message: string;
      code?: string;
      retryable?: boolean;
    };

export interface ChatSettings {
  model: string;
  temperature: number;
  maxOutputTokens: number;
  webSearchMode: WebSearchMode;
}

export interface ModelOption {
  id: string;
  label: string;
  description: string;
  fast?: boolean;
}
