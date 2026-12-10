import { MeetingAnalysisSchema } from "@/lib/schema";
import { resolveDeadlineFromMeetingDate } from "@/lib/deadlines";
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

function findInvolvedParticipants(
  sentence: string,
  owner: string | null,
  knownParticipants: string[]
): string[] {
  const lower = sentence.toLowerCase();
  const ownerLower = owner?.toLowerCase() ?? "";
  return knownParticipants.filter((participant) => {
    const pLower = participant.trim().toLowerCase();
    if (!pLower || pLower === ownerLower) return false;
    const escaped = pLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
  });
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

      // 4. Suggested / unconfirmed actions & ideas (kept separate from explicit commitments)
      if (
        /\b(maybe someone should|we should probably|might also help to|maybe we should|let me double-check|someone should|idea:|we could|either .+ or .+ can)\b/.test(
          lower
        )
      ) {
        const deadline = resolveDeadlineFromMeetingDate(sentence, meetingDate);
        const isSelfTentative = /\blet me double-check\b/i.test(lower);
        const isAmbiguous = /\b(either .+ or|we should probably|someone should)\b/i.test(
          lower
        );
        const owner = isSelfTentative ? utterance.speaker : null;
        suggestedActions.push({
          title: cleanTaskTitle(sentence),
          description: sentence,
          assignedPerson: owner,
          assignmentType: isAmbiguous ? "unclear" : owner ? "unclear" : "unassigned",
          assignmentConfidence: "low",
          involvedPeople: findInvolvedParticipants(
            sentence,
            owner,
            detectedSpeakers
          ),
          priority: inferPriority(sentence),
          explicitDeadline: deadline.dueDate,
          explicitDeadlineRaw: deadline.raw,
          sourceMeeting: meetingTitle,
          supportingContext: utterance.rawLine,
          status: "pending",
          reasonForSuggestion: isAmbiguous
            ? "Ownership is ambiguous — please confirm who owns this action before saving."
            : "Mentioned as a suggestion or tentative idea; requires confirmation before committing.",
        });
        continue;
      }

      // 5. Explicit commitments ("I'll", "I will", "I also need to", "I need to")
      if (
        /\b(i'll|i will|i also need to|i need to)\b/i.test(sentence) &&
        !/\bdon't want to\b/i.test(lower)
      ) {
        const deadline = resolveDeadlineFromMeetingDate(sentence, meetingDate);
        const owner = utterance.speaker;
        const involvedPeople = findInvolvedParticipants(
          sentence,
          owner,
          detectedSpeakers
        );
        const task: ExtractedTask = {
          title: cleanTaskTitle(sentence),
          description: sentence,
          assignedPerson: owner,
          assignmentType: owner ? "explicit" : "unclear",
          assignmentConfidence: owner ? "high" : "low",
          involvedPeople,
          priority: inferPriority(sentence),
          explicitDeadline: deadline.dueDate,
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
            assignmentType: "unclear",
            assignmentConfidence: "low",
            reasonForSuggestion:
              "Commitment detected without an identified speaker label — please confirm owner.",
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

  const followUps: MeetingAnalysis["followUps"] = [];
  const commitments: NonNullable<MeetingAnalysis["commitments"]> = [];

  for (const item of [...myActionItems, ...otherActionItems]) {
    const isPersonalPromise =
      /\b(i'll|i will|i am going to|i can take|will send|will share|will finish|will coordinate)\b/i.test(
        item.supportingContext
      ) &&
      !/\b(maybe|perhaps|might|could possibly|if we want|what if)\b/i.test(
        item.supportingContext
      );

    if (isPersonalPromise && item.assignedPerson) {
      commitments.push({
        commitment: item.title,
        owner: item.assignedPerson,
        expectedDeadline: item.explicitDeadline,
        expectedDeadlineRaw: item.explicitDeadlineRaw,
        supportingContext: item.supportingContext,
        relatedTaskTitle: item.title,
      });
    }

    if (
      /\b(follow up|share|send|review|check in|next week|sync|deliverable)\b/i.test(
        item.supportingContext
      )
    ) {
      followUps.push({
        item: item.title,
        ownerIfMentioned: item.assignedPerson,
        expectedDeliverable: item.description,
        dueDateIfMentioned: item.explicitDeadline,
        supportingContext: item.supportingContext,
      });
    }
  }

  const normalizedDecisions = decisions.map((d) => ({
    ...d,
    status: /\b(pending|approval|sign-off|confirm with|tbd|wait for)\b/i.test(
      `${d.decision} ${d.supportingContext}`
    )
      ? ("pending_approval" as const)
      : ("finalized" as const),
  }));

  const meetingObjective =
    utterances[0]?.text
      ? `Align on ${meetingTitle}: ${utterances[0].text.slice(0, 140)}`
      : `Review progress, decisions, and next steps for ${meetingTitle}.`;

  const candidate: MeetingAnalysis = {
    executiveSummary,
    meetingObjective,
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
    decisions: normalizedDecisions,
    blockers,
    myActionItems,
    otherActionItems,
    suggestedActions,
    followUps,
    commitments,
    unresolvedQuestions,
  };

  // Validate against the exact Zod schema used for live Gemini responses
  return MeetingAnalysisSchema.parse(candidate);
}
