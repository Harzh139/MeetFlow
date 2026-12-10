import type { DuplicateMatch, TaskRecord } from "@/types/meetflow";

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "to",
  "for",
  "of",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "and",
  "or",
  "be",
  "is",
  "are",
  "will",
  "should",
  "need",
  "needs",
  "please",
  "task",
  "action",
  "item",
  "follow",
  "up",
]);

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSignificantTokens(value: string): Set<string> {
  const normalized = normalizeText(value);
  const tokens = normalized
    .split(" ")
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

export function computeTaskFingerprint(
  title: string,
  assignedPerson: string | null
): string {
  const titleTokens = Array.from(extractSignificantTokens(title)).sort();
  const normalizedTitle =
    titleTokens.length > 0 ? titleTokens.join("-") : normalizeText(title);
  const assigneeKey = assignedPerson
    ? normalizeText(assignedPerson).split(" ")[0] || "unassigned"
    : "unassigned";
  return `${normalizedTitle}::${assigneeKey}`;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function sameAssignee(a: string | null, b: string | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const na = normalizeText(a);
  const nb = normalizeText(b);
  return na === nb || na.startsWith(nb) || nb.startsWith(na);
}

/**
 * Finds the strongest duplicate match for a candidate task against existing tasks.
 * Prevents duplicate creation across repeated imports or overlapping meetings.
 */
export function findDuplicateTask(
  candidate: {
    title: string;
    description?: string;
    assignedPerson: string | null;
  },
  existingTasks: TaskRecord[],
  options?: { includeCompleted?: boolean }
): DuplicateMatch | null {
  const includeCompleted = options?.includeCompleted ?? false;
  const candidateNormTitle = normalizeText(candidate.title);
  const candidateFingerprint = computeTaskFingerprint(
    candidate.title,
    candidate.assignedPerson
  );
  const candidateTitleTokens = extractSignificantTokens(candidate.title);
  const candidateFullTokens = extractSignificantTokens(
    `${candidate.title} ${candidate.description ?? ""}`
  );

  let bestMatch: DuplicateMatch | null = null;

  for (const existing of existingTasks) {
    if (!includeCompleted && existing.status === "completed") {
      continue;
    }

    const existingNormTitle = normalizeText(existing.title);
    const existingFingerprint =
      existing.fingerprint ||
      computeTaskFingerprint(existing.title, existing.assignedPerson);

    // 1. Exact title or exact fingerprint match
    if (
      candidateNormTitle === existingNormTitle ||
      candidateFingerprint === existingFingerprint
    ) {
      return {
        existingTaskId: existing.id,
        existingTaskTitle: existing.title,
        existingAssignee: existing.assignedPerson,
        existingSourceMeeting: existing.sourceMeeting,
        similarity: 1,
        reason: "Exact match with an active task",
      };
    }

    // 2. Substring containment for substantial titles
    if (
      candidateNormTitle.length >= 16 &&
      existingNormTitle.length >= 16 &&
      (candidateNormTitle.includes(existingNormTitle) ||
        existingNormTitle.includes(candidateNormTitle)) &&
      sameAssignee(candidate.assignedPerson, existing.assignedPerson)
    ) {
      const match: DuplicateMatch = {
        existingTaskId: existing.id,
        existingTaskTitle: existing.title,
        existingAssignee: existing.assignedPerson,
        existingSourceMeeting: existing.sourceMeeting,
        similarity: 0.92,
        reason: "Title overlaps closely with an existing task for the same owner",
      };
      if (!bestMatch || match.similarity > bestMatch.similarity) {
        bestMatch = match;
      }
      continue;
    }

    // 3. Token Jaccard similarity on title + combined context
    const existingTitleTokens = extractSignificantTokens(existing.title);
    const titleSim = jaccardSimilarity(candidateTitleTokens, existingTitleTokens);

    const existingFullTokens = extractSignificantTokens(
      `${existing.title} ${existing.description}`
    );
    const fullSim = jaccardSimilarity(candidateFullTokens, existingFullTokens);

    const assigneeMatches = sameAssignee(
      candidate.assignedPerson,
      existing.assignedPerson
    );

    const weightedSim =
      titleSim * 0.7 + fullSim * 0.2 + (assigneeMatches ? 0.1 : 0);

    const threshold = assigneeMatches ? 0.68 : 0.78;
    if (weightedSim >= threshold) {
      const rounded = Math.round(weightedSim * 100) / 100;
      if (!bestMatch || rounded > bestMatch.similarity) {
        bestMatch = {
          existingTaskId: existing.id,
          existingTaskTitle: existing.title,
          existingAssignee: existing.assignedPerson,
          existingSourceMeeting: existing.sourceMeeting,
          similarity: rounded,
          reason: assigneeMatches
            ? `High similarity (${Math.round(rounded * 100)}%) for the same owner`
            : `High similarity (${Math.round(rounded * 100)}%) with existing task`,
        };
      }
    }
  }

  return bestMatch;
}
