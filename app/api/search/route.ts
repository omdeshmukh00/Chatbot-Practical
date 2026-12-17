import { getClientIdentifier, searchRateLimiter } from '@/lib/rate-limit';
import {
  MAX_REQUEST_BYTES,
  SearchRequestSchema,
  sanitizeUserText,
  toSafeErrorMessage,
} from '@/lib/validation';
import { runSearchPipeline } from '@/lib/web-search';

export async function POST(req: Request): Promise<Response> {
  const clientKey = getClientIdentifier(req);
  const rate = searchRateLimiter.check(clientKey);

  if (!rate.allowed) {
    return Response.json(
      { error: 'Too many search requests. Please retry shortly.' },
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

  const contentLength = Number(req.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return Response.json({ error: 'Request payload is too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Malformed JSON payload.' }, { status: 400 });
  }

  const parsed = SearchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid search request.' },
      { status: 400 }
    );
  }

  try {
    const query = sanitizeUserText(parsed.data.query);
    const result = await runSearchPipeline({
      query,
      mode: 'always',
      signal: req.signal,
    });

    return Response.json(
      {
        query,
        metadata: result.metadata,
        results: result.sources.slice(0, parsed.data.maxResults),
      },
      {
        status: 200,
        headers: {
          'X-Cache': result.metadata.cached ? 'HIT' : 'MISS',
          'X-Search-Duration-Ms': String(result.metadata.durationMs),
        },
      }
    );
  } catch (err) {
    const safe = toSafeErrorMessage(err);
    return Response.json({ error: safe.message, code: safe.code }, { status: safe.status });
  }
}
