import { CACHE_TTL_MS, sharedCache, type CacheCategory } from '@/lib/cache';
import { fastFetchJson, fastFetchText } from '@/lib/network';
import { sanitizeHttpUrl, sanitizeWebSnippet } from '@/lib/validation';
import type { SearchMetadata, SourceCitation, WebSearchMode } from '@/types/chat';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  provider: string;
  publishedAt?: string;
}

export interface SearchProviderResponse {
  provider: string;
  results: SearchResultItem[];
  contextSummary: string;
  category: CacheCategory;
  ttlMs?: number;
}

export interface SearchProvider {
  readonly id: string;
  readonly isConfigured: () => boolean;
  search(query: string, signal?: AbortSignal): Promise<SearchProviderResponse>;
}

export interface SearchIntent {
  shouldSearch: boolean;
  reason: string;
  domains: Array<'weather' | 'crypto' | 'stocks' | 'sports' | 'general'>;
  normalizedQuery: string;
}

const WEATHER_RE =
  /\b(weather|wheather|forecast|temperature|rain|snow|humidity|wind speed|uv index|sunny|storm|celsius|fahrenheit)\b/i;
const CRYPTO_RE =
  /\b(bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|ripple|xrp|cardano|ada|crypto|cryptocurrency|altcoin|usdt|bnb|avax|matic|sui)\b/i;
const STOCK_RE =
  /\b(stock|stocks|share|shares|stock price|stock prize|share price|share prize|nasdaq|nyse|nse|bse|sensex|nifty|s&p ?500|dow jones|ticker|market cap|ipo|nvda|aapl|msft|googl|amzn|tsla|meta|amd|spy|qqq|jio|reliance)\b/i;
const SPORTS_RE =
  /\b(score|scores|standings|match|game today|played today|nba|nfl|mlb|nhl|premier league|epl|champions league|ufc|f1|formula 1|world cup|ipl)\b/i;
const TEMPORAL_RE =
  /\b(latest|recent|recently|today|tonight|this week|this month|this year|right now|currently|current|live|breaking|news|headlines|update|updates|2025|2026|who is|who's|prime minister|president|winner|who won|price of|prize of|how much is|release date|new version|ceo of)\b/i;
const STATIC_CODE_OR_MEMORY_RE =
  /^(write|refactor|debug|fix|explain|convert|translate|summarize this|what is my name|remember my|who am i)\b/i;

function isRealSecret(value?: string): boolean {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return false;
  if (/^(your_|placeholder|changeme|replace_me|example|xxx)/i.test(trimmed)) {
    return false;
  }
  return true;
}

export function analyzeSearchIntent(
  query: string,
  mode: WebSearchMode = 'auto'
): SearchIntent {
  const trimmed = query.trim();

  if (mode === 'off') {
    return {
      shouldSearch: false,
      reason: 'Web search disabled by user.',
      domains: [],
      normalizedQuery: trimmed,
    };
  }

  const domains: SearchIntent['domains'] = [];
  if (WEATHER_RE.test(trimmed)) domains.push('weather');
  if (CRYPTO_RE.test(trimmed)) domains.push('crypto');
  if (STOCK_RE.test(trimmed)) domains.push('stocks');
  if (SPORTS_RE.test(trimmed)) domains.push('sports');

  const hasTemporal = TEMPORAL_RE.test(trimmed);

  if (mode === 'always') {
    if (domains.length === 0) domains.push('general');
    return {
      shouldSearch: true,
      reason: 'Manual web search enabled.',
      domains,
      normalizedQuery: trimmed,
    };
  }

  if (domains.length > 0) {
    return {
      shouldSearch: true,
      reason: `Detected real-time ${domains.join(', ')} query.`,
      domains,
      normalizedQuery: trimmed,
    };
  }

  if (hasTemporal && !STATIC_CODE_OR_MEMORY_RE.test(trimmed)) {
    return {
      shouldSearch: true,
      reason: 'Detected time-sensitive or current-events question.',
      domains: ['general'],
      normalizedQuery: trimmed,
    };
  }

  return {
    shouldSearch: false,
    reason: 'General knowledge / reasoning query; no external lookup needed.',
    domains: [],
    normalizedQuery: trimmed,
  };
}

function extractLocationFromWeatherQuery(query: string): string {
  const inMatch = query.match(
    /\b(?:in|for|at|around)\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,.-]{1,45}?)(?=\s*(?:\?|$|\b(?:right now|today|now|tomorrow|this week|weather|wheather|forecast)\b))/i
  );
  if (inMatch?.[1]) {
    return inMatch[1].trim().replace(/[?.!,]+$/, '');
  }
  const cleaned = query
    .replace(WEATHER_RE, '')
    .replace(/\b(what is|whats|what's|tell me|the|current|today|right now|now|please|how is)\b/gi, '')
    .replace(/[?.!]+/g, '')
    .trim();
  return cleaned.length >= 2 ? cleaned : 'New York';
}

const CRYPTO_ID_MAP: Record<string, { id: string; symbol: string; name: string }> = {
  bitcoin: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  btc: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  ethereum: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  eth: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  solana: { id: 'solana', symbol: 'SOL', name: 'Solana' },
  sol: { id: 'solana', symbol: 'SOL', name: 'Solana' },
  dogecoin: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  doge: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  ripple: { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  xrp: { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  cardano: { id: 'cardano', symbol: 'ADA', name: 'Cardano' },
  ada: { id: 'cardano', symbol: 'ADA', name: 'Cardano' },
  bnb: { id: 'binancecoin', symbol: 'BNB', name: 'BNB' },
  avax: { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche' },
  sui: { id: 'sui', symbol: 'SUI', name: 'Sui' },
};

const STOCK_ALIAS_MAP: Record<string, string> = {
  apple: 'AAPL',
  microsoft: 'MSFT',
  google: 'GOOGL',
  alphabet: 'GOOGL',
  amazon: 'AMZN',
  tesla: 'TSLA',
  nvidia: 'NVDA',
  meta: 'META',
  netflix: 'NFLX',
  amd: 'AMD',
  intel: 'INTC',
  reliance: 'RELIANCE.NS',
  jio: 'JPL.NS',
  'jio platform': 'JPL.NS',
  'jio platforms': 'JPL.NS',
  'jio financial': 'JIOFIN.NS',
  tcs: 'TCS.NS',
  infosys: 'INFY.NS',
  hdfc: 'HDFCBANK.NS',
  's&p 500': '^GSPC',
  's&p500': '^GSPC',
  nasdaq: '^IXIC',
  'dow jones': '^DJI',
  nifty: '^NSEI',
  sensex: '^BSESN',
};

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
};

async function fetchJsonWithTimeout<T>(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  return fastFetchJson<T>(url, options);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function detectGoogleNewsEdition(query: string): { hl: string; gl: string; ceid: string } {
  if (/\b(india|indian|nse|bse|sensex|nifty|rupee|inr|jio|reliance|tata|mumbai|delhi|bengaluru|bangalore|modi)\b/i.test(query)) {
    return { hl: 'en-IN', gl: 'IN', ceid: 'IN:en' };
  }
  return { hl: 'en-US', gl: 'US', ceid: 'US:en' };
}

function normalizeQueryForSearch(query: string): string {
  return query.replace(/\bprize\b/gi, 'price').trim();
}

/**
 * Default Google Search Provider:
 * 1) Uses Google Custom Search JSON API when GOOGLE_CSE_ID is configured.
 * 2) Otherwise uses official Google News Search RSS (zero extra API key required).
 */
export const googleSearchProvider: SearchProvider = {
  id: 'google',
  isConfigured: () => true,
  async search(query, signal) {
    const cleanQuery = normalizeQueryForSearch(query);
    const cseId = process.env.GOOGLE_CSE_ID?.trim();
    const apiKey =
      (isRealSecret(process.env.GOOGLE_SEARCH_API_KEY)
        ? process.env.GOOGLE_SEARCH_API_KEY?.trim()
        : undefined) ??
      (isRealSecret(process.env.WEB_SEARCH_API_KEY)
        ? process.env.WEB_SEARCH_API_KEY?.trim()
        : undefined) ??
      (isRealSecret(process.env.GOOGLE_GENERATIVE_API)
        ? process.env.GOOGLE_GENERATIVE_API?.trim()
        : undefined);

    if (cseId && apiKey) {
      try {
        const cseData = await fetchJsonWithTimeout<{
          items?: Array<{ title?: string; link?: string; snippet?: string }>;
        }>(
          `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
            apiKey
          )}&cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(cleanQuery)}&num=5`,
          { signal, timeoutMs: 4500 }
        );

        const cseResults = normalizeSearchResults(
          (cseData.items ?? []).map((item) => ({
            title: item.title,
            url: item.link,
            snippet: item.snippet,
          })),
          'Google Search'
        );

        if (cseResults.length > 0) {
          return {
            provider: 'google',
            category: 'search',
            ttlMs: CACHE_TTL_MS.search,
            results: cseResults,
            contextSummary: cseResults.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
          };
        }
      } catch {
        // Fall through to Google News RSS if CSE fails or lacks quota
      }
    }

    const { hl, gl, ceid } = detectGoogleNewsEdition(cleanQuery);
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      cleanQuery
    )}&hl=${hl}&gl=${gl}&ceid=${encodeURIComponent(ceid)}`;

    const xml = await fastFetchText(rssUrl, { signal, timeoutMs: 4500 });
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);

    const results: SearchResultItem[] = [];
    for (const match of items) {
      const block = match[1];
      const rawTitle = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
      const rawLink = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '').trim();
      const rawDate = decodeXmlEntities(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '').trim();
      const rawSource = decodeXmlEntities(
        block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? 'Google News'
      );
      const rawDesc = decodeXmlEntities(
        block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? ''
      );

      const cleanUrl = sanitizeHttpUrl(rawLink);
      if (!cleanUrl || !rawTitle) continue;

      const cleanTitle = sanitizeWebSnippet(rawTitle, 140);
      const cleanDesc = sanitizeWebSnippet(rawDesc, 320);
      const snippet =
        cleanDesc && cleanDesc.toLowerCase() !== cleanTitle.toLowerCase()
          ? `${cleanTitle} (${rawSource}${rawDate ? `, ${rawDate}` : ''}) — ${cleanDesc}`
          : `${cleanTitle} (${rawSource}${rawDate ? `, ${rawDate}` : ''})`;

      results.push({
        title: cleanTitle,
        url: cleanUrl,
        snippet,
        provider: `Google (${rawSource})`,
        publishedAt: rawDate || undefined,
      });
    }

    return {
      provider: 'google',
      category: 'search',
      ttlMs: CACHE_TTL_MS.search,
      results,
      contextSummary: results.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
    };
  },
};

/**
 * Specialized live Weather provider (Open-Meteo, no API key required).
 */
export const openMeteoWeatherProvider: SearchProvider = {
  id: 'open-meteo',
  isConfigured: () => true,
  async search(query, signal) {
    const location = extractLocationFromWeatherQuery(query);
    const geo = await fetchJsonWithTimeout<{
      results?: Array<{
        name: string;
        country?: string;
        admin1?: string;
        latitude: number;
        longitude: number;
        timezone?: string;
      }>;
    }>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        location
      )}&count=1&language=en&format=json`,
      { signal, timeoutMs: 2200 }
    );

    const place = geo.results?.[0];
    if (!place) {
      return {
        provider: 'open-meteo',
        results: [],
        contextSummary: '',
        category: 'realtime',
      };
    }

    const forecast = await fetchJsonWithTimeout<{
      current?: {
        time: string;
        temperature_2m: number;
        relative_humidity_2m: number;
        apparent_temperature: number;
        wind_speed_10m: number;
        weather_code: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`,
      { signal, timeoutMs: 2200 }
    );

    const cur = forecast.current;
    if (!cur) {
      return {
        provider: 'open-meteo',
        results: [],
        contextSummary: '',
        category: 'realtime',
      };
    }

    const tempF = ((cur.temperature_2m * 9) / 5 + 32).toFixed(1);
    const condition = WEATHER_CODE_LABELS[cur.weather_code] ?? `Code ${cur.weather_code}`;
    const placeLabel = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
    const high = forecast.daily?.temperature_2m_max?.[0];
    const low = forecast.daily?.temperature_2m_min?.[0];
    const rangeStr =
      high !== undefined && low !== undefined ? ` Today's high ${high}°C / low ${low}°C.` : '';

    const snippet = sanitizeWebSnippet(
      `Live weather in ${placeLabel} (${cur.time}): ${condition}, ${cur.temperature_2m}°C (${tempF}°F), feels like ${cur.apparent_temperature}°C, humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h.${rangeStr}`
    );

    const url = `https://open-meteo.com/en/docs#latitude=${place.latitude}&longitude=${place.longitude}`;
    return {
      provider: 'open-meteo',
      category: 'realtime',
      ttlMs: 20_000,
      results: [
        {
          title: `Live Weather: ${placeLabel}`,
          url,
          snippet,
          provider: 'Open-Meteo',
          publishedAt: cur.time,
        },
      ],
      contextSummary: snippet,
    };
  },
};

/**
 * Specialized live Crypto provider (CoinGecko, no API key required).
 */
export const coinGeckoProvider: SearchProvider = {
  id: 'coingecko',
  isConfigured: () => true,
  async search(query, signal) {
    const lower = query.toLowerCase();
    const matched = new Map<string, { id: string; symbol: string; name: string }>();
    for (const [token, info] of Object.entries(CRYPTO_ID_MAP)) {
      if (new RegExp(`\\b${token}\\b`, 'i').test(lower)) {
        matched.set(info.id, info);
      }
    }
    if (matched.size === 0) {
      matched.set('bitcoin', CRYPTO_ID_MAP.bitcoin);
      matched.set('ethereum', CRYPTO_ID_MAP.ethereum);
    }

    const ids = Array.from(matched.keys()).slice(0, 5).join(',');
    const data = await fetchJsonWithTimeout<
      Record<string, { usd?: number; usd_24h_change?: number; last_updated_at?: number }>
    >(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
        ids
      )}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`,
      { signal, timeoutMs: 2200 }
    );

    const results: SearchResultItem[] = [];
    for (const info of matched.values()) {
      const quote = data[info.id];
      if (!quote || typeof quote.usd !== 'number') continue;
      const change =
        typeof quote.usd_24h_change === 'number'
          ? `${quote.usd_24h_change >= 0 ? '+' : ''}${quote.usd_24h_change.toFixed(2)}% (24h)`
          : '';
      const updated = quote.last_updated_at
        ? new Date(quote.last_updated_at * 1000).toISOString()
        : undefined;
      const snippet = sanitizeWebSnippet(
        `${info.name} (${info.symbol}): $${quote.usd.toLocaleString('en-US', {
          maximumFractionDigits: 4,
        })} USD ${change}`.trim()
      );
      results.push({
        title: `${info.name} (${info.symbol}) Live Price`,
        url: `https://www.coingecko.com/en/coins/${info.id}`,
        snippet,
        provider: 'CoinGecko',
        publishedAt: updated,
      });
    }

    return {
      provider: 'coingecko',
      category: 'realtime',
      ttlMs: 15_000,
      results,
      contextSummary: results.map((r) => r.snippet).join('\n'),
    };
  },
};

/**
 * Specialized live Stocks/Indices provider (Yahoo Finance chart + symbol search).
 */
export const yahooFinanceProvider: SearchProvider = {
  id: 'yahoo-finance',
  isConfigured: () => true,
  async search(query, signal) {
    const tickers = new Set<string>();
    const upperMatches = query.match(/\b[A-Z]{2,6}(?:\.[A-Z]{1,3})?\b/g) ?? [];
    const ignoreWords = new Set([
      'USD', 'INR', 'EUR', 'GBP', 'CEO', 'ETF', 'NYSE', 'NSE', 'BSE', 'IPO',
      'WHAT', 'PRICE', 'PRIZE', 'STOCK', 'SHARE', 'TODAY', 'LIVE', 'NOW',
      'BTC', 'ETH', 'SOL', 'DOGE', 'XRP', 'THE', 'AND', 'FOR',
    ]);
    for (const sym of upperMatches) {
      if (!ignoreWords.has(sym)) tickers.add(sym);
    }

    const lower = query.toLowerCase();
    for (const [alias, ticker] of Object.entries(STOCK_ALIAS_MAP)) {
      if (lower.includes(alias)) tickers.add(ticker);
    }

    // Dynamic symbol search if no known ticker matched
    if (tickers.size === 0) {
      const searchTerms = normalizeQueryForSearch(query)
        .replace(STOCK_RE, '')
        .replace(/\b(what is|whats|the|current|today|of|in|price|rate|value)\b/gi, '')
        .trim();
      if (searchTerms.length >= 2) {
        try {
          const symData = await fetchJsonWithTimeout<{
            quotes?: Array<{ symbol?: string; quoteType?: string }>;
          }>(
            `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
              searchTerms
            )}&quotesCount=3`,
            { signal, timeoutMs: 1800 }
          );
          for (const q of symData.quotes ?? []) {
            if (q.symbol) {
              tickers.add(q.symbol);
              break;
            }
          }
        } catch {
          // Ignore symbol lookup timeouts; Google News provider runs in parallel
        }
      }
    }

    if (tickers.size === 0) {
      return {
        provider: 'yahoo-finance',
        category: 'realtime',
        ttlMs: 15_000,
        results: [],
        contextSummary: '',
      };
    }

    const selected = Array.from(tickers).slice(0, 3);
    const results: SearchResultItem[] = [];

    await Promise.all(
      selected.map(async (symbol) => {
        try {
          const payload = await fetchJsonWithTimeout<{
            chart?: {
              result?: Array<{
                meta?: {
                  symbol?: string;
                  shortName?: string;
                  currency?: string;
                  regularMarketPrice?: number;
                  chartPreviousClose?: number;
                  regularMarketTime?: number;
                  exchangeName?: string;
                };
              }>;
            };
          }>(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
              symbol
            )}?interval=1d&range=1d`,
            { signal, timeoutMs: 2200 }
          );
          const meta = payload.chart?.result?.[0]?.meta;
          if (!meta || typeof meta.regularMarketPrice !== 'number') return;

          const prev = meta.chartPreviousClose;
          let changeText = '';
          if (typeof prev === 'number' && prev > 0) {
            const diff = meta.regularMarketPrice - prev;
            const pct = (diff / prev) * 100;
            changeText = ` (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}, ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
          }
          const updated = meta.regularMarketTime
            ? new Date(meta.regularMarketTime * 1000).toISOString()
            : undefined;
          const label = meta.shortName ? `${meta.shortName} (${meta.symbol})` : meta.symbol ?? symbol;
          const snippet = sanitizeWebSnippet(
            `${label}: ${meta.regularMarketPrice.toFixed(2)} ${meta.currency ?? 'USD'}${changeText} on ${meta.exchangeName ?? 'market'}.`
          );

          results.push({
            title: `${label} Quote`,
            url: `https://finance.yahoo.com/quote/${encodeURIComponent(meta.symbol ?? symbol)}`,
            snippet,
            provider: 'Yahoo Finance',
            publishedAt: updated,
          });
        } catch {
          // Ignore individual ticker timeouts
        }
      })
    );

    return {
      provider: 'yahoo-finance',
      category: 'realtime',
      ttlMs: 15_000,
      results,
      contextSummary: results.map((r) => r.snippet).join('\n'),
    };
  },
};

/**
 * Specialized live Sports provider (ESPN public scoreboard endpoint).
 */
export const espnSportsProvider: SearchProvider = {
  id: 'espn',
  isConfigured: () => true,
  async search(query, signal) {
    const lower = query.toLowerCase();
    let sportPath = 'basketball/nba';
    let leagueLabel = 'NBA';
    if (/\bnfl|football|super bowl\b/i.test(lower)) {
      sportPath = 'football/nfl';
      leagueLabel = 'NFL';
    } else if (/\bmlb|baseball\b/i.test(lower)) {
      sportPath = 'baseball/mlb';
      leagueLabel = 'MLB';
    } else if (/\bnhl|hockey\b/i.test(lower)) {
      sportPath = 'hockey/nhl';
      leagueLabel = 'NHL';
    } else if (/\bpremier league|epl|soccer|champions league\b/i.test(lower)) {
      sportPath = 'soccer/eng.1';
      leagueLabel = 'Premier League';
    }

    const data = await fetchJsonWithTimeout<{
      events?: Array<{
        id?: string;
        name?: string;
        date?: string;
        status?: { type?: { shortDetail?: string } };
        competitions?: Array<{
          competitors?: Array<{
            team?: { shortDisplayName?: string; abbreviation?: string };
            score?: string;
          }>;
        }>;
      }>;
    }>(`https://site.api.espn.com/apis/site/v2/sports/${sportPath}/scoreboard`, {
      signal,
      timeoutMs: 3000,
    });

    const events = (data.events ?? []).slice(0, 5);
    const results: SearchResultItem[] = events.map((ev) => {
      const comps = ev.competitions?.[0]?.competitors ?? [];
      const matchup = comps
        .map((c) => `${c.team?.shortDisplayName ?? c.team?.abbreviation ?? 'Team'} ${c.score ?? ''}`.trim())
        .join(' vs ');
      const status = ev.status?.type?.shortDetail ?? '';
      return {
        title: `${leagueLabel}: ${ev.name ?? matchup}`,
        url: `https://www.espn.com/${sportPath.split('/')[0]}/scoreboard`,
        snippet: sanitizeWebSnippet(`${matchup}${status ? ` — ${status}` : ''}`),
        provider: 'ESPN',
        publishedAt: ev.date,
      };
    });

    return {
      provider: 'espn',
      category: 'realtime',
      ttlMs: 20_000,
      results,
      contextSummary: results.map((r) => r.snippet).join('\n'),
    };
  },
};

function normalizeSearchResults(
  items: Array<{ title?: string; url?: string; snippet?: string; publishedAt?: string }>,
  providerLabel: string
): SearchResultItem[] {
  const results: SearchResultItem[] = [];
  for (const item of items) {
    const cleanUrl = sanitizeHttpUrl(item.url ?? '');
    if (!cleanUrl) continue;
    results.push({
      title: sanitizeWebSnippet(item.title ?? cleanUrl, 120),
      url: cleanUrl,
      snippet: sanitizeWebSnippet(item.snippet ?? '', 400),
      provider: providerLabel,
      publishedAt: item.publishedAt,
    });
  }
  return results;
}

/**
 * Tavily Search API provider (when WEB_SEARCH_PROVIDER=tavily with a real key).
 */
export const tavilyProvider: SearchProvider = {
  id: 'tavily',
  isConfigured: () => isRealSecret(process.env.WEB_SEARCH_API_KEY),
  async search(query, signal) {
    const apiKey = process.env.WEB_SEARCH_API_KEY?.trim();
    if (!isRealSecret(apiKey)) throw new Error('Tavily API key not configured');

    const data = await fetchJsonWithTimeout<{
      results?: Array<{ title?: string; url?: string; content?: string; published_date?: string }>;
    }>('https://api.tavily.com/search', {
      method: 'POST',
      signal,
      timeoutMs: 5000,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: 5,
        search_depth: 'basic',
      }),
    });

    const results = normalizeSearchResults(
      (data.results ?? []).map((item) => ({
        title: item.title,
        url: item.url,
        snippet: item.content,
        publishedAt: item.published_date,
      })),
      'Tavily'
    );

    return {
      provider: 'tavily',
      category: 'search',
      ttlMs: CACHE_TTL_MS.search,
      results,
      contextSummary: results.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
    };
  },
};

/**
 * Serper.dev Google Search provider (when WEB_SEARCH_PROVIDER=serper with a real key).
 */
export const serperProvider: SearchProvider = {
  id: 'serper',
  isConfigured: () => isRealSecret(process.env.WEB_SEARCH_API_KEY),
  async search(query, signal) {
    const apiKey = process.env.WEB_SEARCH_API_KEY?.trim();
    if (!isRealSecret(apiKey)) throw new Error('Serper API key not configured');

    const data = await fetchJsonWithTimeout<{
      organic?: Array<{ title?: string; link?: string; snippet?: string; date?: string }>;
    }>('https://google.serper.dev/search', {
      method: 'POST',
      signal,
      timeoutMs: 5000,
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey!,
      },
      body: JSON.stringify({ q: query, num: 5 }),
    });

    const results = normalizeSearchResults(
      (data.organic ?? []).map((item) => ({
        title: item.title,
        url: item.link,
        snippet: item.snippet,
        publishedAt: item.date,
      })),
      'Serper (Google)'
    );

    return {
      provider: 'serper',
      category: 'search',
      ttlMs: CACHE_TTL_MS.search,
      results,
      contextSummary: results.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
    };
  },
};

/**
 * Brave Web Search API provider (when WEB_SEARCH_PROVIDER=brave with a real key).
 */
export const braveProvider: SearchProvider = {
  id: 'brave',
  isConfigured: () => isRealSecret(process.env.WEB_SEARCH_API_KEY),
  async search(query, signal) {
    const apiKey = process.env.WEB_SEARCH_API_KEY?.trim();
    if (!isRealSecret(apiKey)) throw new Error('Brave Search API key not configured');

    const data = await fetchJsonWithTimeout<{
      web?: { results?: Array<{ title?: string; url?: string; description?: string; age?: string }> };
    }>(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`,
      {
        signal,
        timeoutMs: 5000,
        headers: { 'X-Subscription-Token': apiKey! },
      }
    );

    const results = normalizeSearchResults(
      (data.web?.results ?? []).map((item) => ({
        title: item.title,
        url: item.url,
        snippet: item.description,
        publishedAt: item.age,
      })),
      'Brave Search'
    );

    return {
      provider: 'brave',
      category: 'search',
      ttlMs: CACHE_TTL_MS.search,
      results,
      contextSummary: results.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
    };
  },
};

/**
 * Public Wikipedia reference provider (no key required).
 */
export const wikipediaProvider: SearchProvider = {
  id: 'wikipedia',
  isConfigured: () => true,
  async search(query, signal) {
    const data = await fetchJsonWithTimeout<{
      query?: {
        search?: Array<{ pageid: number; title: string; snippet: string; timestamp?: string }>;
      };
    }>(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query
      )}&format=json&srlimit=4&utf8=1`,
      { signal, timeoutMs: 3000 }
    );

    const results: SearchResultItem[] = (data.query?.search ?? []).map((item) => ({
      title: sanitizeWebSnippet(item.title, 120),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
      snippet: sanitizeWebSnippet(item.snippet, 350),
      provider: 'Wikipedia',
      publishedAt: item.timestamp,
    }));

    return {
      provider: 'wikipedia',
      category: 'search',
      ttlMs: CACHE_TTL_MS.search,
      results,
      contextSummary: results.map((r) => `[${r.title}] ${r.snippet}`).join('\n'),
    };
  },
};

export function getConfiguredGeneralProvider(): SearchProvider | null {
  const providerName = (process.env.WEB_SEARCH_PROVIDER ?? 'google').trim().toLowerCase();
  const hasRealKey = isRealSecret(process.env.WEB_SEARCH_API_KEY);

  if (providerName === 'none' || providerName === 'disabled') {
    return null;
  }

  if (hasRealKey) {
    if (providerName === 'serper') return serperProvider;
    if (providerName === 'brave') return braveProvider;
    if (providerName === 'tavily') return tavilyProvider;
  }

  // Google is the default search engine (uses Google CSE if configured, else Google News RSS)
  return googleSearchProvider;
}

export function getSearchCapabilitySummary() {
  const configuredGeneral = getConfiguredGeneralProvider();
  return {
    generalProvider: configuredGeneral ? configuredGeneral.id : null,
    generalWebSearchConfigured: Boolean(configuredGeneral),
    specializedProviders: [
      'google',
      'open-meteo',
      'coingecko',
      'yahoo-finance',
      'espn',
      'wikipedia',
    ],
  };
}

export interface OrchestratedSearchOutput {
  metadata: SearchMetadata;
  sources: SourceCitation[];
  contextBlock: string;
}

export async function runSearchPipeline(params: {
  query: string;
  mode: WebSearchMode;
  signal?: AbortSignal;
}): Promise<OrchestratedSearchOutput> {
  const startedAt = Date.now();
  const intent = analyzeSearchIntent(params.query, params.mode);

  if (!intent.shouldSearch) {
    return {
      metadata: {
        triggered: false,
        mode: params.mode,
        reason: intent.reason,
        providersUsed: [],
        cached: false,
        durationMs: Date.now() - startedAt,
      },
      sources: [],
      contextBlock: '',
    };
  }

  const cacheKey = `websearch:v2:${intent.domains.join('+')}:${intent.normalizedQuery.toLowerCase()}`;
  const cached = sharedCache.get(cacheKey) as
    | { sources: SourceCitation[]; contextBlock: string; providersUsed: string[]; unavailableReason?: string }
    | undefined;

  if (cached) {
    return {
      metadata: {
        triggered: true,
        mode: params.mode,
        reason: intent.reason,
        query: intent.normalizedQuery,
        providersUsed: cached.providersUsed,
        cached: true,
        durationMs: Date.now() - startedAt,
        unavailableReason: cached.unavailableReason,
      },
      sources: cached.sources,
      contextBlock: cached.contextBlock,
    };
  }

  const providersToRun: SearchProvider[] = [];
  if (intent.domains.includes('weather')) providersToRun.push(openMeteoWeatherProvider);
  if (intent.domains.includes('crypto')) providersToRun.push(coinGeckoProvider);
  if (intent.domains.includes('stocks')) providersToRun.push(yahooFinanceProvider);
  if (intent.domains.includes('sports')) providersToRun.push(espnSportsProvider);

  // Always run the default Google search engine alongside specialized market/weather/sports
  // providers so queries like newly listed stocks ("Jio Platforms") or weather advisories
  // still have fast Google search results even if a specialized endpoint lacks the symbol.
  const generalProvider = getConfiguredGeneralProvider();
  if (generalProvider) {
    providersToRun.push(generalProvider);
  }

  const settled = await Promise.allSettled(
    providersToRun.map((provider) => provider.search(intent.normalizedQuery, params.signal))
  );

  const sources: SourceCitation[] = [];
  const providersUsed: string[] = [];
  let minTtlMs = CACHE_TTL_MS.search;
  let cacheCategory: CacheCategory = 'search';
  let hadProviderError = false;

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      const value = outcome.value;
      if (value.results.length > 0) {
        providersUsed.push(value.provider);
        for (const item of value.results) {
          sources.push({
            title: item.title,
            url: item.url,
            snippet: item.snippet,
            provider: item.provider,
            publishedAt: item.publishedAt,
          });
        }
        if (value.category === 'realtime') {
          cacheCategory = 'realtime';
          minTtlMs = Math.min(minTtlMs, value.ttlMs ?? CACHE_TTL_MS.realtime);
        }
      }
    } else {
      hadProviderError = true;
    }
  }

  let unavailableReason: string | undefined;
  if (!generalProvider && sources.length === 0) {
    unavailableReason = 'Web search is disabled in server configuration.';
  } else if (sources.length === 0 && hadProviderError) {
    unavailableReason = 'External search provider timed out or returned no results.';
  }

  const contextBlock =
    sources.length > 0
      ? sources
          .slice(0, 8)
          .map(
            (s, i) =>
              `[${i + 1}] ${s.title} (${s.provider}${s.publishedAt ? `, ${s.publishedAt}` : ''})\nURL: ${s.url}\nData: ${s.snippet ?? ''}`
          )
          .join('\n\n')
      : '';

  if (sources.length > 0 || unavailableReason) {
    sharedCache.set(
      cacheKey,
      { sources: sources.slice(0, 8), contextBlock, providersUsed, unavailableReason },
      { category: cacheCategory, ttlMs: minTtlMs }
    );
  }

  return {
    metadata: {
      triggered: true,
      mode: params.mode,
      reason: intent.reason,
      query: intent.normalizedQuery,
      providersUsed,
      cached: false,
      durationMs: Date.now() - startedAt,
      unavailableReason,
    },
    sources: sources.slice(0, 8),
    contextBlock,
  };
}
