import { connection } from 'next/server';
import { sharedCache } from '@/lib/cache';
import { conversationMemory } from '@/lib/conversation-memory';
import { AVAILABLE_MODELS, DEFAULT_GEMINI_MODEL, isGeminiConfigured } from '@/lib/gemini';
import { metricsTracker } from '@/lib/metrics';
import { getSearchCapabilitySummary } from '@/lib/web-search';

export async function GET(): Promise<Response> {
  await connection();

  const geminiConfigured = isGeminiConfigured();
  const search = getSearchCapabilitySummary();
  const cache = sharedCache.getStats();
  const memory = conversationMemory.getStats();
  const metrics = metricsTracker.getSummary();

  return Response.json(
    {
      status: geminiConfigured ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      ai: {
        provider: 'google-gemini',
        configured: geminiConfigured,
        defaultModel: DEFAULT_GEMINI_MODEL,
        availableModels: AVAILABLE_MODELS,
      },
      webSearch: search,
      cache,
      memory: {
        ...memory,
        persistence: 'ephemeral-in-memory',
      },
      metrics,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
