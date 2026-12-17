import crypto from 'node:crypto';

/**
 * Generates and verifies cryptographically unpredictable, HMAC-signed session IDs.
 * Prevents clients from guessing or hijacking another session's in-memory context.
 */

const globalForSession = globalThis as typeof globalThis & {
  __chatbotSessionSecret?: string;
};

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!globalForSession.__chatbotSessionSecret) {
    globalForSession.__chatbotSessionSecret = crypto
      .randomBytes(32)
      .toString('hex');
  }
  return globalForSession.__chatbotSessionSecret;
}

const TOKEN_PATTERN = /^sid\.[A-Za-z0-9_-]{24,64}\.[A-Za-z0-9_-]{20,64}$/;

function signId(rawId: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(rawId)
    .digest('base64url')
    .slice(0, 32);
}

export function createSecureSessionId(): string {
  const rawId = crypto.randomBytes(24).toString('base64url');
  const sig = signId(rawId);
  return `sid.${rawId}.${sig}`;
}

export function isValidSecureSessionId(sessionId: unknown): sessionId is string {
  if (typeof sessionId !== 'string' || !TOKEN_PATTERN.test(sessionId)) {
    return false;
  }
  const parts = sessionId.split('.');
  if (parts.length !== 3) return false;
  const [, rawId, providedSig] = parts;
  const expectedSig = signId(rawId);

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function resolveOrCreateSessionId(candidate?: unknown): {
  sessionId: string;
  isNew: boolean;
} {
  if (isValidSecureSessionId(candidate)) {
    return { sessionId: candidate, isNew: false };
  }
  return { sessionId: createSecureSessionId(), isNew: true };
}
