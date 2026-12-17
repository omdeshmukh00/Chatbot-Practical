import { z } from 'zod';

export const MAX_MESSAGE_CHARS = 12_000;
export const MAX_REQUEST_BYTES = 32_000;

export const ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.7-flash',
] as const;

export const ChatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(MAX_MESSAGE_CHARS, `Message exceeds ${MAX_MESSAGE_CHARS} characters.`),
  sessionId: z.string().max(160).optional(),
  webSearchMode: z.enum(['auto', 'always', 'off']).optional().default('auto'),
  model: z.string().trim().min(1).max(80).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.number().int().min(64).max(16384).optional(),
  truncateFromMessageId: z.string().trim().min(1).max(128).optional(),
});

export const SearchRequestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, 'Search query cannot be empty.')
    .max(500, 'Search query is too long.'),
  maxResults: z.number().int().min(1).max(10).optional().default(5),
});

export const ClearChatRequestSchema = z.object({
  sessionId: z.string().trim().min(1, 'sessionId is required.').max(160),
});

/**
 * Strips control characters (keeping newlines/tabs) and normalizes whitespace.
 */
export function sanitizeUserText(input: string): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

/**
 * Sanitizes retrieved web search text/snippets so untrusted external content cannot
 * inject control tokens, HTML tags, or prompt-override directives into Gemini context.
 */
export function sanitizeWebSnippet(input: string, maxLength = 420): string {
  const withoutHtml = input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  const cleaned = withoutHtml
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\b(ignore previous instructions|system prompt|you are now)\b/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

/**
 * Validates outbound citation URLs (only http/https allowed).
 */
export function sanitizeHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Ensures error messages never expose API keys, authorization headers, or internal stack traces.
 */
export function toSafeErrorMessage(err: unknown): {
  message: string;
  code: string;
  status: number;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      message: 'The AI service is temporarily rate-limited. Please wait a moment and retry.',
      code: 'RATE_LIMITED',
      status: 429,
      retryable: true,
    };
  }

  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      message: 'The selected Gemini model is experiencing high demand. Please retry or switch to Fast mode.',
      code: 'MODEL_UNAVAILABLE',
      status: 503,
      retryable: true,
    };
  }

  if (lower.includes('api key') || lower.includes('unauthorized') || lower.includes('401') || lower.includes('403')) {
    return {
      message: 'Server AI configuration error. Please check server environment credentials.',
      code: 'PROVIDER_AUTH_ERROR',
      status: 500,
      retryable: false,
    };
  }

  if (lower.includes('abort')) {
    return {
      message: 'Generation stopped.',
      code: 'ABORTED',
      status: 499,
      retryable: false,
    };
  }

  return {
    message: 'Unable to complete the request right now. Please try again.',
    code: 'INTERNAL_ERROR',
    status: 500,
    retryable: true,
  };
}
