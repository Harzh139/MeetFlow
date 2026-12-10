# MeetFlow — AI Meeting Intelligence & Personal Execution Platform

MeetFlow transforms meetings into structured intelligence, verified personal commitments, tracked action items, searchable Meeting Memory, and weekly productivity insights powered by **Google Gemini** (`gemini-3.8-flash` primary, `gemini-3.7-flash` fallback) and the official **Wispr Flow Remote MCP** integration.

## Tech Stack
- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Next.js Server-Side API Routes
- **Database**: Supabase / PostgreSQL (with automatic zero-config fallback to `.data/meetflow-db.json` for local development)
- **AI**: Google Gemini API via `@google/genai` with structured JSON output (`responseSchema`) + Zod validation + exponential backoff & fallback
- **MCP**: Official `@modelcontextprotocol/sdk` (`Client` + `StreamableHTTPClientTransport`) for read-only Wispr Flow integration

## Installation

```bash
npm install
cp .env.example .env.local
```

## Environment Variables

Edit `.env.local` (never commit secrets; never prefix API keys or OAuth secrets with `NEXT_PUBLIC_`):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Recommended | — | Google Gemini API key (server-side only). If omitted, runs in grounded Mock Mode. |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Primary Gemini model ID. |
| `GEMINI_FALLBACK_MODEL` | No | `gemini-3.7-flash` | Fallback Gemini model ID used on transient 503/5xx/429 failures. |
| `MOCK_AI` | No | `false` | Set `true` to force local grounded mock analysis. |
| `NEXT_PUBLIC_APP_URL` | No | `http://localhost:3000` | Base URL for OAuth callback redirects. |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional | — | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | — | Server-side Supabase service role key. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | — | Supabase anon key. |
| `WISPR_FLOW_MCP_URL` | No | `https://api.wisprflow.ai/connect/mcp` | Official Wispr Flow remote MCP endpoint (no trailing slash). |
| `WISPR_TOKEN_ENCRYPTION_KEY` | Recommended | — | Server-side secret used for AES-256-GCM encryption of stored OAuth tokens. |

## Supabase Setup

1. Create a Supabase project and copy `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` into `.env.local`.
2. Run the SQL migration [`supabase/migrations/001_full_meetflow_schema.sql`](supabase/migrations/001_full_meetflow_schema.sql) (or [`supabase/schema.sql`](supabase/schema.sql)) in the Supabase SQL Editor.
3. This creates all 10 tables (`meetings`, `meeting_transcripts`, `meeting_summaries`, `meeting_decisions`, `tasks`, `commitments`, `task_history`, `sync_history`, `user_settings`, `oauth_connections`) with foreign keys, indexes, unique constraints, and Row Level Security (RLS) policies.

## Gemini API Setup

1. Obtain an API key from [Google AI Studio](https://aistudio.google.com/).
2. Set `GEMINI_API_KEY` in `.env.local`.
3. Optionally customize `GEMINI_MODEL` (`gemini-3.8-flash`) and `GEMINI_FALLBACK_MODEL` (`gemini-3.7-flash`) in `.env.local` or in the in-app **Settings** page.

## Wispr Flow MCP OAuth Setup

MeetFlow connects directly to Wispr Flow's official remote MCP endpoint (`https://api.wisprflow.ai/connect/mcp`) using `@modelcontextprotocol/sdk` (`Client` + `StreamableHTTPClientTransport`). **No API key, client ID, or client secret is required**:

1. Open **Settings → Wispr Flow Remote MCP Integration** and click **Connect Wispr Flow**.
2. MeetFlow queries `https://api.wisprflow.ai/connect/mcp`, reads its `WWW-Authenticate` challenge (`resource_metadata` + `openid offline_access` scopes), fetches RFC 9728 / RFC 8414 metadata (`https://mcp-auth.wisprflow.com`), registers a public PKCE (`S256`) client via Wispr Flow's advertised `/oauth2/register` endpoint, and redirects your browser to sign in with your Wispr Flow account (Google, Apple, Microsoft, or SSO).
3. After sign-in, MeetFlow exchanges the code for session tokens, encrypts them server-side with AES-256-GCM, and verifies the live MCP session by listing read-only tools.
4. Click **Test Connection** to verify live tool access and meeting retrieval, **Sync Meetings** to import new ended meetings, or **Disconnect** to revoke tokens via `/oauth2/revoke`.
5. **Read-Only Guarantee**: MeetFlow blocks any mutating MCP tool calls and never creates, edits, or deletes data inside Wispr Flow.

## Running the Application

```bash
npm run dev     # Start Next.js development server on http://localhost:3000
npm run build   # Typecheck and build production bundle
npm run start   # Run production server
```

## Running Tests

```bash
npm test        # Run full Vitest unit & integration test suite
npm run test:watch
```
