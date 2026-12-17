import crypto from 'node:crypto';
import {
  buildQuickTitle,
  DEFAULT_GEMINI_MODEL,
  isGeminiConfigured,
  streamGeminiChat,
} from '@/lib/gemini';
import { conversationMemory } from '@/lib/conversation-memory';
import { metricsTracker } from '@/lib/metrics';
import { chatRateLimiter, getClientIdentifier } from '@/lib/rate-limit';
import { resolveOrCreateSessionId } from '@/lib/session';
import {
  ALLOWED_MODELS,
  ChatRequestSchema,
  MAX_REQUEST_BYTES,
  sanitizeUserText,
  toSafeErrorMessage,
} from '@/lib/validation';
import {
  analyzeSearchIntent,
  runSearchPipeline,
  type OrchestratedSearchOutput,
} from '@/lib/web-search';
import type { SSEEvent } from '@/types/chat';

function encodeSSE(event: SSEEvent): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(req: Request): Promise<Response> {
  const requestStart = Date.now();
  const clientKey = getClientIdentifier(req);
  const rate = chatRateLimiter.check(clientKey);

  if (!rate.allowed) {
    return Response.json(
      {
        error: 'Too many requests. Please slow down and try again shortly.',
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSeconds),
          'X-RateLimit-Limit': String(rate.limit),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  if (!isGeminiConfigured()) {
    return Response.json(
      {
        error: 'Server AI provider is not configured.',
        code: 'MISSING_API_KEY',
      },
      { status: 503 }
    );
  }

  const contentLength = Number(req.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return Response.json(
      { error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413 }
    );
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return Response.json(
      { error: 'Invalid request body.', code: 'INVALID_BODY' },
      { status: 400 }
    );
  }

  if (Buffer.byteLength(rawBodyText, 'utf8') > MAX_REQUEST_BYTES) {
    return Response.json(
      { error: 'Request payload exceeds size limit.', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBodyText);
  } catch {
    return Response.json(
      { error: 'Malformed JSON payload.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = ChatRequestSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid chat request.',
        code: 'VALIDATION_ERROR',
      },
      { status: 400 }
    );
  }

  const cleanMessage = sanitizeUserText(parsed.data.message);
  if (!cleanMessage) {
    return Response.json(
      { error: 'Message cannot be empty.', code: 'VALIDATION_ERROR' },
      { status: 400 }
    );
  }

  const { sessionId } = resolveOrCreateSessionId(parsed.data.sessionId);

  if (parsed.data.truncateFromMessageId) {
    conversationMemory.truncateFromMessageId(
      sessionId,
      parsed.data.truncateFromMessageId
    );
  }

  const history = conversationMemory.getContextMessages(sessionId);
  const isFirstTurn = history.length === 0;

  const requestedModel = parsed.data.model;
  const selectedModel =
    requestedModel && (ALLOWED_MODELS as readonly string[]).includes(requestedModel)
      ? requestedModel
      : DEFAULT_GEMINI_MODEL;

  const userMessageId = `msg_${crypto.randomUUID()}`;
  const assistantMessageId = `msg_${crypto.randomUUID()}`;

  const controller = new AbortController();
  const onReqAbort = () => controller.abort();
  req.signal.addEventListener('abort', onReqAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(streamController) {
      const push = (event: SSEEvent) => {
        if (controller.signal.aborted && event.type !== 'done') return;
        try {
          streamController.enqueue(encodeSSE(event));
        } catch {
          // Stream already closed
        }
      };

      let searchMs = 0;
      let searchTriggered = false;
      let cacheHit = false;
      let ttftMs: number | null = null;
      let fullText = '';
      let modelUsed = selectedModel;

      try {
        const intent = analyzeSearchIntent(cleanMessage, parsed.data.webSearchMode);
        let searchResult: OrchestratedSearchOutput = {
          metadata: {
            triggered: false,
            mode: parsed.data.webSearchMode,
            reason: intent.reason,
            providersUsed: [],
            cached: false,
            durationMs: 0,
          },
          sources: [],
          contextBlock: '',
        };

        if (intent.shouldSearch) {
          push({
            type: 'status',
            phase: 'searching',
            detail: intent.reason,
          });
          searchResult = await runSearchPipeline({
            query: cleanMessage,
            mode: parsed.data.webSearchMode,
            signal: controller.signal,
          });
          searchMs = searchResult.metadata.durationMs;
          searchTriggered = searchResult.metadata.triggered;
          cacheHit = searchResult.metadata.cached;
        } else {
          push({
            type: 'status',
            phase: 'thinking',
            detail: 'Preparing response…',
          });
        }

        push({
          type: 'meta',
          sessionId,
          model: selectedModel,
          search: searchResult.metadata,
          sources: searchResult.sources,
          userMessageId,
          assistantMessageId,
        });

        push({
          type: 'status',
          phase: 'generating',
        });

        const result = await streamGeminiChat({
          model: selectedModel,
          history,
          userMessage: cleanMessage,
          searchContext: searchResult.contextBlock,
          sources: searchResult.sources,
          unavailableReason: searchResult.metadata.unavailableReason,
          temperature: parsed.data.temperature,
          maxOutputTokens: parsed.data.maxOutputTokens,
          signal: controller.signal,
          onToken: (delta) => {
            if (ttftMs === null) {
              ttftMs = Date.now() - requestStart;
            }
            fullText += delta;
            push({ type: 'delta', text: delta });
          },
        });

        modelUsed = result.modelUsed;
        fullText = result.fullText;

        if (!fullText.trim()) {
          throw new Error('Model returned an empty response. Please try again.');
        }

        const now = Date.now();
        conversationMemory.appendMessage(sessionId, {
          id: userMessageId,
          role: 'user',
          content: cleanMessage,
          createdAt: requestStart,
        });
        conversationMemory.appendMessage(sessionId, {
          id: assistantMessageId,
          role: 'assistant',
          content: fullText,
          createdAt: now,
        });

        const totalMs = now - requestStart;
        metricsTracker.record({
          timestamp: now,
          model: modelUsed,
          ttftMs,
          totalMs,
          searchMs,
          searchTriggered,
          cacheHit,
          aborted: false,
        });

        push({
          type: 'done',
          metrics: {
            ttftMs,
            totalMs,
            searchMs: searchTriggered ? searchMs : undefined,
            model: modelUsed,
            cacheHit: searchTriggered ? cacheHit : undefined,
          },
          suggestedTitle: isFirstTurn ? buildQuickTitle(cleanMessage) : undefined,
        });
      } catch (err) {
        const aborted = controller.signal.aborted;
        const now = Date.now();

        // Preserve partial assistant text if aborted after tokens were emitted
        if (aborted && fullText.trim().length > 0) {
          conversationMemory.appendMessage(sessionId, {
            id: userMessageId,
            role: 'user',
            content: cleanMessage,
            createdAt: requestStart,
          });
          conversationMemory.appendMessage(sessionId, {
            id: assistantMessageId,
            role: 'assistant',
            content: fullText,
            createdAt: now,
          });
        }

        const safeErr = toSafeErrorMessage(err);
        metricsTracker.record({
          timestamp: now,
          model: modelUsed,
          ttftMs,
          totalMs: now - requestStart,
          searchMs,
          searchTriggered,
          cacheHit,
          aborted,
          error: aborted ? undefined : safeErr.code,
        });

        if (!aborted) {
          push({
            type: 'error',
            message: safeErr.message,
            code: safeErr.code,
            retryable: safeErr.retryable,
          });
        }
      } finally {
        req.signal.removeEventListener('abort', onReqAbort);
        try {
          streamController.close();
        } catch {
          // Ignore double-close
        }
      }
    },
    cancel() {
      controller.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-RateLimit-Limit': String(rate.limit),
      'X-RateLimit-Remaining': String(rate.remaining),
    },
  });
}
