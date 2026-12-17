import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

let initialized = false;

/**
 * Configures Node.js DNS & socket defaults once per process so external HTTPS
 * calls do not stall on unroutable IPv6 AAAA records on Windows/dual-stack networks.
 */
export function ensureFastNetworkDefaults(): void {
  if (initialized) return;
  initialized = true;
  try {
    dns.setDefaultResultOrder('ipv4first');
  } catch {
    // Ignore if unsupported
  }
  try {
    if (typeof net.setDefaultAutoSelectFamily === 'function') {
      net.setDefaultAutoSelectFamily(false);
    }
  } catch {
    // Ignore if unsupported
  }
}

/**
 * Fast IPv4-forced HTTP/HTTPS text client using node:https / node:http directly,
 * bypassing Next.js/undici Happy Eyeballs stalls on dual-stack hosts.
 */
export async function fastFetchText(
  rawUrl: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<string> {
  ensureFastNetworkDefaults();
  const parsed = new URL(rawUrl);
  const transport = parsed.protocol === 'http:' ? http : https;
  const timeoutMs = options.timeoutMs ?? 4500;

  return new Promise<string>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }

    const req = transport.request(
      parsed,
      {
        method: options.method ?? 'GET',
        family: 4,
        timeout: timeoutMs,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json, application/xml, text/xml, text/plain, */*',
          ...(options.body
            ? { 'Content-Length': String(Buffer.byteLength(options.body, 'utf8')) }
            : {}),
          ...(options.headers ?? {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          cleanup();
          const status = res.statusCode ?? 0;
          const text = Buffer.concat(chunks).toString('utf8');
          if (status < 200 || status >= 300) {
            reject(new Error(`HTTP ${status} from ${parsed.hostname}`));
            return;
          }
          resolve(text);
        });
      }
    );

    const onAbort = () => {
      cleanup();
      req.destroy(new Error('Aborted'));
      reject(new Error('Aborted'));
    };

    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort);
    };

    options.signal?.addEventListener('abort', onAbort, { once: true });

    req.on('timeout', () => {
      cleanup();
      req.destroy(new Error(`Timeout after ${timeoutMs}ms from ${parsed.hostname}`));
      reject(new Error(`Timeout after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      cleanup();
      reject(err);
    });

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

export async function fastFetchJson<T>(
  rawUrl: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const text = await fastFetchText(rawUrl, options);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON from ${new URL(rawUrl).hostname}`);
  }
}
