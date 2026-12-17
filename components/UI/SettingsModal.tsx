'use client';

import { Activity, Database, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ChatSettings, ModelOption } from '@/types/chat';

interface HealthSnapshot {
  status: string;
  uptimeSeconds: number;
  ai: {
    configured: boolean;
    defaultModel: string;
    availableModels: ModelOption[];
  };
  webSearch: {
    generalProvider: string | null;
    generalWebSearchConfigured: boolean;
    specializedProviders: string[];
  };
  cache: {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    hitRate: number;
  };
  memory: {
    activeSessions: number;
    totalMessages: number;
    ttlMs: number;
    persistence: string;
  };
  metrics: {
    totalRequests: number;
    totalErrors: number;
    avgTtftMs: number | null;
    p95TtftMs: number | null;
    avgTotalMs: number | null;
    avgSearchMs: number | null;
  };
}

interface SettingsModalProps {
  open: boolean;
  settings: ChatSettings;
  onUpdateSettings: (patch: Partial<ChatSettings>) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  settings,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const loadHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        setHealth((await res.json()) as HealthSnapshot);
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<HealthSnapshot>) : null))
      .then((data) => {
        if (!cancelled && data) setHealth(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Settings"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-zinc-950"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Workspace Settings &amp; Telemetry
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-5 text-sm">
          {/* Generation parameters */}
          <div className="space-y-3">
            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <span>Temperature</span>
                <span className="font-mono text-zinc-500">
                  {settings.temperature.toFixed(1)}
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.1}
                value={settings.temperature}
                onChange={(e) =>
                  onUpdateSettings({ temperature: Number(e.target.value) })
                }
                className="w-full accent-zinc-900 dark:accent-zinc-100"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <span>Max Output Tokens</span>
                <span className="font-mono text-zinc-500">
                  {settings.maxOutputTokens}
                </span>
              </label>
              <input
                type="range"
                min={512}
                max={8192}
                step={512}
                value={settings.maxOutputTokens}
                onChange={(e) =>
                  onUpdateSettings({ maxOutputTokens: Number(e.target.value) })
                }
                className="w-full accent-zinc-900 dark:accent-zinc-100"
              />
            </div>
          </div>

          {/* Storage architecture note */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-100">
              <Database className="h-3.5 w-3.5 text-blue-500" />
              <span>Memory &amp; Storage Architecture</span>
            </div>
            <p>
              Chat UI history is saved locally in your browser&apos;s{' '}
              <code>localStorage</code>. Server-side conversation context is
              stored strictly in ephemeral Node.js in-memory <code>Map</code>{' '}
              storage (no database) and clears on server restart or session TTL
              expiration.
            </p>
          </div>

          {/* Live Health & Latency Metrics */}
          <div className="rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                <Activity className="h-3.5 w-3.5 text-emerald-500" />
                <span>Live Server Health &amp; Latency</span>
              </div>
              <button
                type="button"
                onClick={loadHealth}
                disabled={loadingHealth}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingHealth ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
            </div>

            {health ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-400">Gemini API</div>
                  <div className="mt-0.5 flex items-center gap-1 font-medium text-zinc-800 dark:text-zinc-100">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    {health.ai.configured ? 'Configured (Server)' : 'Missing Key'}
                  </div>
                </div>

                <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-400">Avg TTFT</div>
                  <div className="mt-0.5 font-mono font-medium text-zinc-800 dark:text-zinc-100">
                    {health.metrics.avgTtftMs !== null
                      ? `${health.metrics.avgTtftMs}ms`
                      : '—'}
                  </div>
                </div>

                <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-400">
                    Active Memory Sessions
                  </div>
                  <div className="mt-0.5 font-mono font-medium text-zinc-800 dark:text-zinc-100">
                    {health.memory.activeSessions} ({health.memory.totalMessages}{' '}
                    msgs)
                  </div>
                </div>

                <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-400">Cache Hit Rate</div>
                  <div className="mt-0.5 font-mono font-medium text-zinc-800 dark:text-zinc-100">
                    {(health.cache.hitRate * 100).toFixed(0)}% ({health.cache.size}/
                    {health.cache.maxSize})
                  </div>
                </div>

                <div className="col-span-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-400">
                    Web Search Providers
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                    Live specialized: {health.webSearch.specializedProviders.join(', ')}
                    <br />
                    General search:{' '}
                    {health.webSearch.generalWebSearchConfigured
                      ? health.webSearch.generalProvider
                      : 'Unconfigured (public reference fallback active)'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400">Loading server metrics…</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
