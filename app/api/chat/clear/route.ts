import { conversationMemory } from '@/lib/conversation-memory';
import { isValidSecureSessionId } from '@/lib/session';
import { ClearChatRequestSchema } from '@/lib/validation';

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Malformed JSON payload.' }, { status: 400 });
  }

  const parsed = ClearChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid clear request.' },
      { status: 400 }
    );
  }

  const { sessionId } = parsed.data;
  if (!isValidSecureSessionId(sessionId)) {
    return Response.json(
      { error: 'Invalid or expired session identifier.' },
      { status: 400 }
    );
  }

  const existed = conversationMemory.clearSession(sessionId);
  return Response.json({
    cleared: true,
    existed,
    sessionId,
  });
}
