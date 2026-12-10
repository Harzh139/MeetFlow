import { MeetingAnalysisSchema } from "@/lib/schema";
import type {
  BlockerItem,
  DecisionItem,
  DiscussionPoint,
  ExtractedTask,
  MeetingAnalysis,
  TaskPriority,
  UnresolvedQuestion,
} from "@/types/meetflow";

interface Utterance {
  speaker: string | null;
  text: string;
  rawLine: string;
}

function parseTranscriptLines(transcript: string): Utterance[] {
  const lines = transcript
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\d+$/.test(l) && !/^\d{2}:\d{2}/.test(l));

  return lines.map((rawLine) => {
    const speakerMatch = rawLine.match(/^([A-Za-z][A-Za-z0-9 .'-]{1,35}):\s+(.+)$/);
    if (speakerMatch) {
      return {
        speaker: speakerMatch[1].trim(),
        text: speakerMatch[2].trim(),
        rawLine,
      };
    }
    return {
      speaker: null,
      text: rawLine,
      rawLine,
    };
  });
}

function extractExplicitDeadline(
  text: string,
  meetingDate: string
): { iso: string | null; raw: string | null } {
  // Match explicit YYYY-MM-DD dates
  const isoMatch = text.match(
    /\b(?:by|before|on|due)\s+(\d{4}-\d{2}-\d{2})\b/i
  );
  if (isoMatch) {
    return { iso: isoMatch[1], raw: isoMatch[0] };
  }

  const standaloneIso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (standaloneIso) {
    return { iso: standaloneIso[1], raw: standaloneIso[1] };
  }

  // Match "by today" or "by tomorrow"
  if (/\b(?:by|before|due)\s+today\b/i.test(text)) {
    return { iso: meetingDate, raw: "by today" };
  }
  if (/\b(?:by|before|due)\s+tomorrow\b/i.test(text)) {
    const base = new Date(`${meetingDate}T00:00:00`);
    if (!Number.isNaN(base.getTime())) {
      base.setDate(base.getDate() + 1);
      const y = base.getFullYear();
      const m = String(base.getMonth() + 1).padStart(2, "0");
      const d = String(base.getDate()).padStart(2, "0");
      return { iso: `${y}-${m}-${d}`, raw: "by tomorrow" };
    }
  }

  // Match explicit "Month Day" e.g. "by Dec 15" or "by January 20"
  const monthMap: Record<string, number> = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
  };
  const monthDateMatch = text.match(
    /\b(?:by|before|on|due)\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i
  );
  if (monthDateMatch) {
    const year = Number(meetingDate.slice(0, 4)) || new Date().getFullYear();
    const monthNum = monthMap[monthDateMatch[1].toLowerCase()];
    const dayNum = Number(monthDateMatch[2]);
    if (monthNum && dayNum >= 1 && dayNum <= 31) {
      return {
        iso: `${year}-${String(monthNum).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`,
        raw: monthDateMatch[0],
      };
    }
  }

  // Never invent a deadline if none was explicitly stated
  return { iso: null, raw: null };
}

function inferPriority(text: string): TaskPriority {
  const lower = text.toLowerCase();
  if (
    /\b(urgent|asap|critical|escalate|immediately|blocker|p0|outage|expires)\b/.test(
      lower
    )
  ) {
    return "urgent";
  }
  if (
    /\b(before launch|before rollout|important|regression|security|high priority|must)\b/.test(
      lower
    )
  ) {
    return "high";
  }
  if (/\b(maybe|probably|nice to have|later|low priority|optional)\b/.test(lower)) {
    return "low";
  }
  return "medium";
}

function cleanTaskTitle(sentence: string): string {
  let cleaned = sentence
    .replace(
      /^(yes,?\s*|sure,?\s*|okay,?\s*|got it\.?\s*|perfect\.?\s*|good catch\.?\s*|also,?\s*)/i,
      ""
    )
    .replace(
      /^(i'll|i will|i also need to|i need to|we should probably|we should|maybe someone should|someone should|it might also help to|let me)\s+/i,
      ""
    )
    .replace(/\s+\b(?:by|before)\s+\d{4}-\d{2}-\d{2}\b.*$/i, "")
    .replace(/[.?!]+$/, "")
    .trim();

  if (cleaned.length > 92) {
    cleaned = `${cleaned.slice(0, 89).trim()}...`;
  }
  if (!cleaned) return "Follow up on discussed item";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function matchesIdentity(name: string | null, userIdentity: string): boolean {
  if (!name) return false;
  const n = name.trim().toLowerCase();
  const u = userIdentity.trim().toLowerCase();
  return n === u || n.startsWith(`${u} `) || u.startsWith(`${n} `);
}

/**
 * Grounded deterministic analyzer for Mock Mode (when GEMINI_API_KEY is absent or MOCK_AI=true).
 * Parses the submitted transcript directly so no commitments, owners, deadlines, or decisions are invented.
 * Validates its output against the exact same MeetingAnalysisSchema used for Gemini 4 Hydrogen.
 */
export function runMockMeetingAnalysis(params: {
  meetingTitle: string;
  meetingDate: string;
  userIdentity: string;
  participants: string[];
  transcript: string;
}): MeetingAnalysis {
  const { meetingTitle, meetingDate, userIdentity, transcript } = params;
  const utterances = parseTranscriptLines(transcript);

  const detectedSpeakers = Array.from(
    new Set([
      ...params.participants,
      ...utterances
        .map((u) => u.speaker)
        .filter((s): s is string => Boolean(s)),
    ])
  );

  const decisions: DecisionItem[] = [];
  const blockers: BlockerItem[] = [];
  const unresolvedQuestions: UnresolvedQuestion[] = [];
  const myActionItems: ExtractedTask[] = [];
  const otherActionItems: ExtractedTask[] = [];
  const suggestedActions: ExtractedTask[] = [];

  for (const utterance of utterances) {
    const sentences = utterance.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8);

    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();

      // 1. Decisions
      if (
        /\b(decided|agreed|let's agree|we agreed|we decided|decision is|aligned on)\b/.test(
          lower
        )
      ) {
        decisions.push({
          decision: cleanTaskTitle(sentence),
          rationale: `Explicitly agreed during ${meetingTitle}.`,
          ownerIfMentioned: utterance.speaker,
          supportingContext: utterance.rawLine,
        });
      }

      // 2. Blockers
      if (
        /\b(blocked|blocker|risk:|saturating|timed out|expires in|haven't heard back|waiting on)\b/.test(
          lower
        )
      ) {
        blockers.push({
          title: cleanTaskTitle(sentence),
          description: sentence,
          impact: /\b(critical|expires|saturating|security|legal|outage|blocked)\b/.test(
            lower
          )
            ? "high"
            : "medium",
          ownerIfMentioned: utterance.speaker,
          supportingContext: utterance.rawLine,
        });
      }

      // 3. Unresolved questions
      if (
        sentence.endsWith("?") &&
        !/\b(can you|could you|would you)\b/i.test(lower)
      ) {
        unresolvedQuestions.push({
          question: sentence,
          context: utterance.speaker
            ? `Raised by ${utterance.speaker} during the discussion without a recorded resolution.`
            : "Raised during the discussion without a recorded resolution.",
          raisedByIfMentioned: utterance.speaker,
        });
      }

      // 4. Suggested / unconfirmed actions
      if (
        /\b(maybe someone should|we should probably|might also help to|maybe we should|let me double-check)\b/.test(
          lower
        )
      ) {
        const deadline = extractExplicitDeadline(sentence, meetingDate);
        const isSelfTentative = /\blet me double-check\b/i.test(lower);
        suggestedActions.push({
          title: cleanTaskTitle(sentence),
          description: sentence,
          assignedPerson: isSelfTentative ? utterance.speaker : null,
          assignmentConfidence: isSelfTentative ? "medium" : "low",
          priority: inferPriority(sentence),
          explicitDeadline: deadline.iso,
          explicitDeadlineRaw: deadline.raw,
          sourceMeeting: meetingTitle,
          supportingContext: utterance.rawLine,
          status: "pending",
          reasonForSuggestion:
            "Mentioned as a tentative or unassigned follow-up; requires confirmation before committing.",
        });
        continue;
      }

      // 5. Explicit commitments ("I'll", "I will", "I also need to", "I need to")
      if (
        /\b(i'll|i will|i also need to|i need to)\b/i.test(sentence) &&
        !/\bdon't want to\b/i.test(lower)
      ) {
        const deadline = extractExplicitDeadline(sentence, meetingDate);
        const owner = utterance.speaker;
        const task: ExtractedTask = {
          title: cleanTaskTitle(sentence),
          description: sentence,
          assignedPerson: owner,
          assignmentConfidence: owner ? "high" : "low",
          priority: inferPriority(sentence),
          explicitDeadline: deadline.iso,
          explicitDeadlineRaw: deadline.raw,
          sourceMeeting: meetingTitle,
          supportingContext: utterance.rawLine,
          status: "pending",
        };

        if (matchesIdentity(owner, userIdentity)) {
          myActionItems.push(task);
        } else if (owner) {
          otherActionItems.push(task);
        } else {
          suggestedActions.push({
            ...task,
            assignmentConfidence: "low",
            reasonForSuggestion:
              "Commitment detected without an identified speaker label.",
          });
        }
      }
    }
  }

  // Group discussion points into 2-3 coherent segments from the transcript
  const discussionPoints: DiscussionPoint[] = [];
  const chunkSize = Math.max(2, Math.ceil(utterances.length / 3));
  for (let i = 0; i < utterances.length; i += chunkSize) {
    const slice = utterances.slice(i, i + chunkSize);
    if (slice.length === 0) continue;
    const speakers = Array.from(
      new Set(
        slice.map((u) => u.speaker).filter((s): s is string => Boolean(s))
      )
    );
    const firstSentence = slice[0].text.split(/(?<=[.!?])\s+/)[0] || slice[0].text;
    const topicLabel =
      i === 0
        ? "Opening Context & Core Objectives"
        : i + chunkSize >= utterances.length
          ? "Risks, Open Questions & Next Steps"
          : "Execution Details & Ownership Alignment";

    discussionPoints.push({
      topic: topicLabel,
      summary: slice.map((u) => `${u.speaker ? `${u.speaker}: ` : ""}${u.text}`).join(" ").slice(0, 320),
      keyTakeaways: slice.slice(0, 3).map((u) => {
        const snippet = u.text.length > 110 ? `${u.text.slice(0, 107)}...` : u.text;
        return u.speaker ? `${u.speaker}: ${snippet}` : snippet;
      }),
      speakers: speakers.length > 0 ? speakers : [firstSentence.slice(0, 24)],
    });
  }

  const totalActions = myActionItems.length + otherActionItems.length;
  const executiveSummary = [
    `${meetingTitle} (${meetingDate}) brought together ${
      detectedSpeakers.length > 0 ? detectedSpeakers.join(", ") : "the team"
    } to align on execution priorities.`,
    decisions.length > 0
      ? `The group recorded ${decisions.length} explicit decision${decisions.length === 1 ? "" : "s"}, including: ${decisions[0].decision}.`
      : "No formal decisions were explicitly finalized during the session.",
    blockers.length > 0
      ? `${blockers.length} blocker${blockers.length === 1 ? "" : "s"} or risk${blockers.length === 1 ? "" : "s"} were surfaced (${blockers[0].title}).`
      : "No explicit blockers were raised.",
    `${totalActions} committed action item${totalActions === 1 ? "" : "s"} (${myActionItems.length} assigned to ${userIdentity}, ${otherActionItems.length} to other participants) and ${suggestedActions.length} suggested follow-up${suggestedActions.length === 1 ? "" : "s"} were extracted for review.`,
  ].join(" ");

  const followUpLines: string[] = [
    `## Meeting Follow-Up: ${meetingTitle}`,
    `**Date:** ${meetingDate} | **Participants:** ${detectedSpeakers.join(", ") || "Not specified"}`,
    "",
    "### Executive Summary",
    executiveSummary,
    "",
  ];

  if (decisions.length > 0) {
    followUpLines.push("### Decisions Made");
    for (const d of decisions) {
      followUpLines.push(`- ${d.decision}`);
    }
    followUpLines.push("");
  }

  if (myActionItems.length > 0 || otherActionItems.length > 0) {
    followUpLines.push("### Action Items");
    for (const item of [...myActionItems, ...otherActionItems]) {
      const due = item.explicitDeadline ? ` *(Due: ${item.explicitDeadline})*` : "";
      followUpLines.push(
        `- **${item.assignedPerson ?? "Unassigned"}**: ${item.title}${due}`
      );
    }
    followUpLines.push("");
  }

  if (blockers.length > 0) {
    followUpLines.push("### Blockers & Risks");
    for (const b of blockers) {
      followUpLines.push(`- **[${b.impact.toUpperCase()}]** ${b.title}`);
    }
    followUpLines.push("");
  }

  if (unresolvedQuestions.length > 0) {
    followUpLines.push("### Unresolved Questions");
    for (const q of unresolvedQuestions) {
      followUpLines.push(`- ${q.question}`);
    }
  }

  const candidate: MeetingAnalysis = {
    executiveSummary,
    followUpReport: followUpLines.join("\n").trim(),
    discussionPoints:
      discussionPoints.length > 0
        ? discussionPoints
        : [
            {
              topic: meetingTitle,
              summary: transcript.slice(0, 240),
              keyTakeaways: [transcript.slice(0, 120)],
              speakers: detectedSpeakers,
            },
          ],
    decisions,
    blockers,
    myActionItems,
    otherActionItems,
    suggestedActions,
    unresolvedQuestions,
  };

  // Validate against the exact Zod schema used for live Gemini responses
  return MeetingAnalysisSchema.parse(candidate);
}
