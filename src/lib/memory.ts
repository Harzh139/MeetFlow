import {
  generateGeminiTextWithFallback,
  getConfiguredGeminiModel,
  isGeminiConfigured,
  isMockModeForced,
} from "@/lib/gemini";
import type {
  CommitmentRecord,
  MeetingRecord,
  MemoryCitation,
  MemoryQueryResult,
  TaskRecord,
} from "@/types/meetflow";

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "what",
  "which",
  "who",
  "when",
  "where",
  "why",
  "how",
  "did",
  "do",
  "does",
  "we",
  "i",
  "me",
  "my",
  "our",
  "you",
  "they",
  "about",
  "for",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "and",
  "or",
  "that",
  "this",
  "still",
  "during",
  "any",
  "all",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

interface CandidateChunk {
  meetingId: string;
  meetingTitle: string;
  meetingDate: string;
  matchType: MemoryCitation["matchType"];
  text: string;
  boost: number;
}

function buildMeetingChunks(
  meetings: MeetingRecord[],
  tasks: TaskRecord[],
  commitments: CommitmentRecord[]
): CandidateChunk[] {
  const chunks: CandidateChunk[] = [];

  for (const m of meetings) {
    chunks.push({
      meetingId: m.id,
      meetingTitle: m.title,
      meetingDate: m.meetingDate,
      matchType: "summary",
      text: `${m.title} (${m.meetingDate}) — ${m.analysis.executiveSummary}`,
      boost: 1.2,
    });

    for (const d of m.analysis.decisions ?? []) {
      chunks.push({
        meetingId: m.id,
        meetingTitle: m.title,
        meetingDate: m.meetingDate,
        matchType: "decision",
        text: `Decision (${d.status ?? "finalized"}): ${d.decision}. Rationale: ${d.rationale}. Quote: "${d.supportingContext}"`,
        boost: 1.6,
      });
    }

    for (const b of m.analysis.blockers ?? []) {
      chunks.push({
        meetingId: m.id,
        meetingTitle: m.title,
        meetingDate: m.meetingDate,
        matchType: "blocker",
        text: `Blocker [${b.impact}]: ${b.title} — ${b.description}. Quote: "${b.supportingContext}"`,
        boost: 1.5,
      });
    }

    // Split raw transcript into overlapping line windows (~4 lines each) for retrieval
    const lines = m.transcript
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    for (let i = 0; i < lines.length; i += 3) {
      const windowText = lines.slice(i, i + 4).join(" ");
      if (windowText.length > 10) {
        chunks.push({
          meetingId: m.id,
          meetingTitle: m.title,
          meetingDate: m.meetingDate,
          matchType: "transcript",
          text: windowText,
          boost: 1.0,
        });
      }
    }
  }

  for (const t of tasks) {
    chunks.push({
      meetingId: t.sourceMeetingId ?? "manual",
      meetingTitle: t.sourceMeeting,
      meetingDate: t.scheduledDate,
      matchType: "task",
      text: `Task [${t.status}] (${t.assignedPerson ?? "Unassigned"}): ${t.title} — ${t.description}. ${t.explicitDeadline ? `Due: ${t.explicitDeadline}. ` : ""}Context: "${t.supportingContext}"`,
      boost: 1.45,
    });
  }

  for (const c of commitments) {
    chunks.push({
      meetingId: c.sourceMeetingId ?? "manual",
      meetingTitle: c.sourceMeeting,
      meetingDate: c.meetingDate,
      matchType: "commitment",
      text: `Commitment [${c.status}] by ${c.owner}: ${c.commitment}${c.expectedDeadline ? ` (Expected: ${c.expectedDeadline})` : ""}. Quote: "${c.supportingContext}"`,
      boost: 1.6,
    });
  }

  return chunks;
}

/**
 * Retrieval-based search across meeting metadata, decisions, blockers, tasks,
 * commitments, and transcript windows. Never sends full history to Gemini.
 */
export function retrieveRelevantMemory(
  query: string,
  meetings: MeetingRecord[],
  tasks: TaskRecord[],
  commitments: CommitmentRecord[],
  limit = 6
): MemoryCitation[] {
  const queryTokens = tokenize(query);
  const queryLower = query.toLowerCase();
  const chunks = buildMeetingChunks(meetings, tasks, commitments);

  if (chunks.length === 0) return [];

  // Intent words vs specific topic/entity tokens
  const INTENT_TOKENS = new Set([
    "decide",
    "decided",
    "decision",
    "decisions",
    "approved",
    "agreed",
    "blocker",
    "blockers",
    "blocked",
    "risk",
    "risks",
    "unresolved",
    "issue",
    "issues",
    "problem",
    "problems",
    "promise",
    "promised",
    "commit",
    "commitment",
    "commitments",
    "task",
    "tasks",
    "action",
    "assigned",
    "complete",
    "deliverable",
    "meeting",
    "meetings",
    "discussed",
    "yesterday",
    "last",
    "week",
    "recent",
    "open",
  ]);
  const topicTokens = queryTokens.filter((t) => !INTENT_TOKENS.has(t));

  // Intent boosts based on what the user is asking about
  const wantsDecision = /\b(decide|decided|decision|decisions|approved|agreed)\b/i.test(query);
  const wantsBlocker = /\b(blocker|blockers|blocked|risk|unresolved|issue|problem)\b/i.test(query);
  const wantsCommitment = /\b(promise|promised|commit|commitment|commitments|agreed to)\b/i.test(query);
  const wantsTask = /\b(task|tasks|action|assigned|complete|deliverable)\b/i.test(query);

  // Compute IDF across chunks
  const df = new Map<string, number>();
  const chunkTokensList = chunks.map((chunk) => {
    const tokens = new Set(tokenize(`${chunk.meetingTitle} ${chunk.text}`));
    for (const tok of tokens) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
    return tokens;
  });

  const N = chunks.length;
  const scored: MemoryCitation[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const tokenSet = chunkTokensList[i];
    const haystackLower = `${chunk.meetingTitle} ${chunk.text}`.toLowerCase();

    let score = 0;
    let topicHits = 0;
    for (const qt of queryTokens) {
      const isTopic = !INTENT_TOKENS.has(qt);
      if (tokenSet.has(qt)) {
        const idf = Math.log(1 + N / (1 + (df.get(qt) ?? 1)));
        score += (isTopic ? 1.5 : 0.4) + idf;
        if (isTopic) topicHits++;
      } else if (haystackLower.includes(qt) && qt.length >= 4) {
        score += isTopic ? 0.8 : 0.25;
        if (isTopic) topicHits++;
      }
    }

    // If the user asked about specific entities/topics (e.g. "Quantum Rocket Propulsion"),
    // require at least one topic match so we never return unrelated meetings.
    if (topicTokens.length > 0 && topicHits === 0) {
      continue;
    }

    // Phrase match bonus for multi-word entity names (e.g. "Permissions Lab", "School News")
    const bigrams: string[] = [];
    for (let j = 0; j < queryTokens.length - 1; j++) {
      bigrams.push(`${queryTokens[j]} ${queryTokens[j + 1]}`);
    }
    for (const bg of bigrams) {
      if (haystackLower.includes(bg)) {
        score += 2.5;
      }
    }

    // Intent alignment bonus
    if (wantsDecision && chunk.matchType === "decision") score *= 1.45;
    if (wantsBlocker && chunk.matchType === "blocker") score *= 1.5;
    if (wantsCommitment && chunk.matchType === "commitment") score *= 1.5;
    if (wantsTask && chunk.matchType === "task") score *= 1.4;

    // For broad intent-only queries (e.g. "What blockers are still unresolved?"),
    // surface matching structured items cleanly.
    if (score === 0 && topicTokens.length === 0) {
      if (wantsBlocker && chunk.matchType === "blocker") score = 1.5;
      else if (wantsCommitment && chunk.matchType === "commitment") score = 1.5;
      else if (wantsDecision && chunk.matchType === "decision") score = 1.2;
      else if (queryLower.includes("yesterday") || queryLower.includes("last week")) {
        score = 0.4;
      }
    }

    if (score > 0) {
      scored.push({
        meetingId: chunk.meetingId,
        meetingTitle: chunk.meetingTitle,
        meetingDate: chunk.meetingDate,
        matchType: chunk.matchType,
        excerpt: chunk.text.length > 320 ? `${chunk.text.slice(0, 317)}...` : chunk.text,
        score: Math.round(score * chunk.boost * 100) / 100,
      });
    }
  }

  // Sort by score descending, deduplicating near-identical excerpts
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const top: MemoryCitation[] = [];

  for (const item of scored) {
    const key = `${item.meetingId}::${item.matchType}::${item.excerpt.slice(0, 60)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    top.push(item);
    if (top.length >= limit) break;
  }

  return top;
}

function buildGroundedFallbackAnswer(
  query: string,
  citations: MemoryCitation[]
): string {
  if (citations.length === 0) {
    return `No recorded meetings, decisions, blockers, tasks, or commitments matched "${query}". MeetFlow does not fabricate historical decisions when no supporting meeting record exists.`;
  }

  const lines = [
    `Based on ${citations.length} retrieved record${citations.length === 1 ? "" : "s"} from your meeting history:`,
    "",
  ];

  for (const c of citations.slice(0, 5)) {
    lines.push(
      `- **[${c.meetingTitle} — ${c.meetingDate}]** (${c.matchType}): ${c.excerpt}`
    );
  }

  return lines.join("\n");
}

/**
 * Answers a natural-language question using retrieval-augmented search over Meeting Memory.
 * Only sends the retrieved top-K excerpts to Gemini (never the entire meeting history).
 */
export async function queryMeetingMemory(params: {
  query: string;
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
  commitments: CommitmentRecord[];
  limit?: number;
  primaryModel?: string;
  fallbackModel?: string | null;
  forceMock?: boolean;
}): Promise<MemoryQueryResult> {
  const citations = retrieveRelevantMemory(
    params.query,
    params.meetings,
    params.tasks,
    params.commitments,
    params.limit ?? 6
  );

  const uniqueMeetingIds = new Set(citations.map((c) => c.meetingId));
  const configuredModel = params.primaryModel || getConfiguredGeminiModel();

  if (citations.length === 0) {
    return {
      query: params.query,
      answer: buildGroundedFallbackAnswer(params.query, []),
      citations: [],
      matchedMeetingsCount: 0,
      modelUsed: "retrieval-only",
      isMock: true,
    };
  }

  const useMock =
    Boolean(params.forceMock) || isMockModeForced() || !isGeminiConfigured();

  if (useMock) {
    return {
      query: params.query,
      answer: buildGroundedFallbackAnswer(params.query, citations),
      citations,
      matchedMeetingsCount: uniqueMeetingIds.size,
      modelUsed: `retrieval + mock (${configuredModel})`,
      isMock: true,
    };
  }

  const contextBlock = citations
    .map(
      (c, idx) =>
        `[${idx + 1}] Meeting: "${c.meetingTitle}" (${c.meetingDate}) | Type: ${c.matchType}\nExcerpt: ${c.excerpt}`
    )
    .join("\n\n");

  try {
    const res = await generateGeminiTextWithFallback({
      primaryModel: params.primaryModel,
      fallbackModel: params.fallbackModel,
      systemInstruction: [
        "You are MeetFlow's Meeting Memory assistant.",
        "Answer the user's question STRICTLY using the retrieved meeting excerpts provided below.",
        "Cite source meetings by title and date (e.g., [Meeting Title, YYYY-MM-DD]).",
        "NEVER fabricate historical decisions, commitments, deadlines, or task owners.",
        "If the excerpts do not contain enough information to answer, state that clearly.",
      ].join("\n"),
      contents: `Question: ${params.query}\n\nRetrieved Meeting Context:\n${contextBlock}`,
    });

    return {
      query: params.query,
      answer: res.text,
      citations,
      matchedMeetingsCount: uniqueMeetingIds.size,
      modelUsed: res.modelUsed,
      isMock: false,
    };
  } catch {
    return {
      query: params.query,
      answer: buildGroundedFallbackAnswer(params.query, citations),
      citations,
      matchedMeetingsCount: uniqueMeetingIds.size,
      modelUsed: "retrieval-fallback",
      isMock: true,
    };
  }
}
