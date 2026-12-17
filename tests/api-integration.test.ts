import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as clearPost } from '@/app/api/chat/clear/route';
import { POST as chatPost } from '@/app/api/chat/route';
import { GET as healthGet } from '@/app/api/health/route';
import { POST as searchPost } from '@/app/api/search/route';
import { conversationMemory } from '@/lib/conversation-memory';

vi.mock('next/server', () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock('@/lib/gemini', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/gemini')>();
  return {
    ...actual,
    isGeminiConfigured: vi.fn(() => true),
    streamGeminiChat: vi.fn(async (opts: import('@/lib/gemini').StreamGeminiOptions) => {
      // Echo back history awareness so multi-turn memory can be asserted
      const historyJoined = opts.history.map((h) => `${h.role}:${h.content}`).join('|');
      const chunks = historyJoined.includes('John')
        ? ['Your name is ', 'John.']
        : ['Hello ', 'from mocked Gemini!'];
      for (const c of chunks) {
        if (opts.signal?.aborted) throw new Error('Aborted');
        opts.onToken(c);
      }
      return {
        fullText: chunks.join(''),
        modelUsed: opts.model || 'gemini-3.5-flash-lite',
        ttftMs: 12,
        totalMs: 25,
      };
    }),
  };
});

async function readSSEEvents(res: Response) {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter((block) => block.includes('data: '))
    .map((block) => {
      const line = block.split('\n').find((l) => l.startsWith('data: '));
      return JSON.parse(line!.slice(6));
    });
}

describe('API Route Handlers integration', () => {
  beforeEach(() => {
    conversationMemory.sweepExpired();
  });

  it('GET /api/health returns system status, cache, memory, and metrics', async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('ok');
    expect(data.ai.configured).toBe(true);
    expect(data.memory.persistence).toBe('ephemeral-in-memory');
    expect(data.cache).toHaveProperty('hitRate');
  });

  it('POST /api/chat validates bad payloads with 400', async () => {
    const res = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '' }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('POST /api/chat streams SSE tokens, preserves server memory across turns, and clears cleanly', async () => {
    const turn1 = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'My name is John.',
          webSearchMode: 'off',
        }),
      })
    );
    expect(turn1.status).toBe(200);
    expect(turn1.headers.get('content-type')).toContain('text/event-stream');

    const events1 = await readSSEEvents(turn1);
    const meta1 = events1.find((e) => e.type === 'meta');
    const deltas1 = events1.filter((e) => e.type === 'delta').map((e) => e.text).join('');
    const done1 = events1.find((e) => e.type === 'done');

    expect(meta1.sessionId).toMatch(/^sid\./);
    expect(deltas1).toBe('Hello from mocked Gemini!');
    expect(done1.suggestedTitle).toBe('My name is John.');

    // Turn 2 with same signed sessionId should recall "John" from server memory
    const turn2 = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: meta1.sessionId,
          message: 'What is my name?',
          webSearchMode: 'off',
        }),
      })
    );
    const events2 = await readSSEEvents(turn2);
    const deltas2 = events2.filter((e) => e.type === 'delta').map((e) => e.text).join('');
    expect(deltas2).toBe('Your name is John.');

    // Clear session
    const clearRes = await clearPost(
      new Request('http://localhost/api/chat/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: meta1.sessionId }),
      })
    );
    expect(clearRes.status).toBe(200);
    const clearJson = await clearRes.json();
    expect(clearJson.cleared).toBe(true);
    expect(clearJson.existed).toBe(true);
  });

  it('POST /api/chat/clear rejects forged session IDs', async () => {
    const res = await clearPost(
      new Request('http://localhost/api/chat/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'forged-id' }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('POST /api/search validates empty query', async () => {
    const res = await searchPost(
      new Request('http://localhost/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '   ' }),
      })
    );
    expect(res.status).toBe(400);
  });
});
