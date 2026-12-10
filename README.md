# MeetFlow — AI Meeting-to-Action Manager

MeetFlow transforms raw meeting transcripts into structured summaries, decisions, blockers, unresolved questions, concise follow-up reports, and tracked action items using **Google Gemini 4 Hydrogen** (`gemini-4-hydrogen`) and the official `@google/genai` TypeScript SDK.

## Tech Stack
- **Next.js 15 (App Router) + TypeScript**
- **Tailwind CSS v4**
- **Google Gemini API (`@google/genai`)** with structured JSON output (`responseMimeType: "application/json"` + `responseSchema`)
- **Zod** for strict runtime JSON schema validation
- **Supabase** (optional persistent storage backend; defaults seamlessly to local `.data/meetflow-db.json` for zero-config MVP)

## Environment Configuration

Copy `.env.example` to `.env.local`:

```bash
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODEL=gemini-3.8-flash
MOCK_AI=false

# Optional Supabase persistence (run supabase/schema.sql in your project)
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

- All Gemini calls run strictly **server-side** in `POST /api/analyze` — `GEMINI_API_KEY` is never exposed to frontend code.
- If `GEMINI_API_KEY` is omitted (or `MOCK_AI=true`), MeetFlow automatically runs in grounded **Mock Mode**, extracting real quotes, speakers, decisions, blockers, and tasks directly from the submitted transcript and validating against the exact same JSON schema.

## Core Features
1. **Action Dashboard**: Pending, overdue, completed, and carried-forward task metrics with filtering, search, quick status toggling, inline editing, and transcript context previews.
2. **Meeting Transcript Import**: Paste transcripts, upload `.txt`/`.md`/`.vtt`/`.srt` files, or load sample transcripts.
3. **Gemini 4 Hydrogen AI Analysis**: Generates Executive Summary, Concise Follow-Up Report, Discussion Points, Decisions, Blockers, My Action Items, Others' Action Items, Suggested Actions requiring confirmation, and Unresolved Questions.
4. **Editable Task Review Before Saving**: Edit every task field, confirm suggested actions, and catch duplicates before committing.
5. **Meeting History**: Browse past analyzed meetings, copy Markdown follow-up reports, inspect linked tasks, and view raw transcripts.
6. **Daily Rollover & Carry-Forward Tracking**: Automatically or manually rolls unfinished tasks from prior days onto today, tracks `carryForwardCount` and `rolloverHistory`, and **strictly preserves explicit deadlines**.
7. **Duplicate Prevention**: Detects and prevents duplicate active tasks both in the review workbench and on the server.

## Scripts
```bash
npm run dev     # Start development server
npm test        # Run Vitest unit tests
npm run build   # Typecheck and build for production
npm run start   # Run production server
```
