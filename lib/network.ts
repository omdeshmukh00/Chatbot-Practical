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
 * Fast IPv4-forced HTTP/HTTPS JSON client using node:https / node:http directly,
 * bypassing Next.js/undici Happy Eyeballs stalls on dual-stack hosts.
 */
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
  ensureFastNetworkDefaults();
  const parsed = new URL(rawUrl);
  const transport = parsed.protocol === 'http:' ? http : https;
  const timeoutMs = options.timeoutMs ?? 3500;

  return new Promise<T>((resolve, reject) => {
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
          'User-Agent': 'Mozilla/5.0 (compatible; NovaChat/1.0)',
          Accept: 'application/json',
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
          try {
            resolve(JSON.parse(text) as T);
          } catch {
            reject(new Error(`Invalid JSON from ${parsed.hostname}`));
          }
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
