/**
 * Lightweight in-memory performance and error telemetry.
 * Tracks rolling TTFT, total response latency, web search latency, and error counts.
 */

export interface RequestTimingSample {
  timestamp: number;
  model: string;
  ttftMs: number | null;
  totalMs: number;
  searchMs: number;
  searchTriggered: boolean;
  cacheHit: boolean;
  aborted: boolean;
  error?: string;
}

class MetricsTracker {
  private readonly samples: RequestTimingSample[] = [];
  private readonly maxSamples = 200;
  private totalRequests = 0;
  private totalErrors = 0;
  private totalAborted = 0;

  record(sample: RequestTimingSample): void {
    this.totalRequests += 1;
    if (sample.error) this.totalErrors += 1;
    if (sample.aborted) this.totalAborted += 1;

    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  recordError(): void {
    this.totalRequests += 1;
    this.totalErrors += 1;
  }

  getSummary() {
    const validTtft = this.samples
      .map((s) => s.ttftMs)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const totals = this.samples.map((s) => s.totalMs).filter(Number.isFinite);
    const searches = this.samples
      .filter((s) => s.searchTriggered)
      .map((s) => s.searchMs);

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
    const p95 = (arr: number[]) => {
      if (arr.length === 0) return null;
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    };

    return {
      totalRequests: this.totalRequests,
      totalErrors: this.totalErrors,
      totalAborted: this.totalAborted,
      recentSampleCount: this.samples.length,
      avgTtftMs: avg(validTtft),
      p95TtftMs: p95(validTtft),
      avgTotalMs: avg(totals),
      avgSearchMs: avg(searches),
      lastSample: this.samples.at(-1) ?? null,
    };
  }
}

const globalForMetrics = globalThis as typeof globalThis & {
  __chatbotMetrics?: MetricsTracker;
};

export const metricsTracker: MetricsTracker =
  globalForMetrics.__chatbotMetrics ?? new MetricsTracker();

if (process.env.NODE_ENV !== 'production') {
  globalForMetrics.__chatbotMetrics = metricsTracker;
}
