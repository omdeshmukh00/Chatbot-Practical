# NovaChat — Production-Ready ChatGPT Clone (Next.js + Google Gemini)

A fast, responsive, ChatGPT-inspired AI assistant built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and the official **`@google/genai`** SDK.

## Key Capabilities

- **Streaming Gemini Responses (SSE)**: Sub-second Time-To-First-Token (TTFT) with `gemini-3.5-flash-lite` default and configurable models (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-4-neon`, `gemini-4-carbon`).
- **Automatic Real-Time Web Search**: Automatically detects time-sensitive queries (weather, crypto, stocks, sports, news/current topics) and queries specialized live providers (Open-Meteo, CoinGecko, Yahoo Finance, ESPN) plus configurable general search providers (Tavily, Serper, Brave, or Wikipedia fallback).
- **Database-Free In-Memory Conversation Context**: Server-side JavaScript `Map` storage keyed by HMAC-signed session tokens with configurable TTL expiration, bounded context length, and oldest-session eviction.
- **LRU + TTL Caching Layer**: O(1) JavaScript `Map`-backed cache with category-aware TTLs (15–20s real-time quotes/weather, 60s general search) and hit/miss telemetry.
- **ChatGPT-Like UI**: Collapsible sidebar + mobile drawer, search conversations, inline rename/delete, Markdown + GFM tables + lazy-loaded `highlight.js` code blocks, copy response/code, edit & resend, regenerate, stop generating (`AbortController`), dark/light theme, and workspace telemetry modal.

## Project Structure

```text
app/
  api/
    chat/
      route.ts          # SSE streaming chat endpoint
      clear/route.ts    # Server-side session clear endpoint
    search/route.ts     # Standalone cached web search endpoint
    health/route.ts     # Runtime health, cache, memory & TTFT metrics
  globals.css
  layout.tsx
  page.tsx
components/
  Chat/
    ChatWindow.tsx
    CodeBlock.tsx
    MessageBubble.tsx
    MessageInput.tsx
    StreamingMessage.tsx
  Sidebar/
    ConversationItem.tsx
    Sidebar.tsx
  UI/
    LoadingIndicator.tsx
    SettingsModal.tsx
    ThemeToggle.tsx
hooks/
  useChat.ts
  useConversations.ts
lib/
  cache.ts
  conversation-memory.ts
  gemini.ts
  metrics.ts
  network.ts
  rate-limit.ts
  session.ts
  validation.ts
  web-search.ts
types/
  chat.ts
tests/
  unit.test.ts
  api-integration.test.ts
```

## Environment Variables

Configure `.env` or `.env.local` (never put secrets in `NEXT_PUBLIC_*` variables):

```env
GOOGLE_GENERATIVE_API=your_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
WEB_SEARCH_PROVIDER=tavily
WEB_SEARCH_API_KEY=your_search_provider_key
NODE_ENV=development
```

If `WEB_SEARCH_API_KEY` is omitted, ordinary Gemini chat and specialized live providers (Open-Meteo weather, CoinGecko crypto, Yahoo Finance stocks, Wikipedia fallback) remain operational, and general web search limitations are clearly surfaced in response metadata.

## Commands

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Typecheck, lint, and tests
npm run typecheck
npm run lint
npm test

# Production build & start
npm run build
npm run start
```

## In-Memory Storage Limitations

- **Ephemeral**: Server-side conversation memory (`Map`) is cleared when the Node.js process restarts or when a session exceeds `SESSION_TTL_MS`.
- **Single-Instance**: Multiple server replicas do not share in-memory `Map` state.
- **Browser vs Server State**: Browser `localStorage` stores UI history/titles locally for display, while trusted model context lives exclusively in server-side memory.

# Chatbot-Practical
