import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  buildAssistantCorsHeaders,
  isAssistantRequestAuthorized,
  unauthorizedAssistantResponse,
} from "@/lib/assistant/http";
import {
  getFreeTierQuotaStatus,
  markQuotaExhausted,
  resolveFreeTierModel,
  VERIFIED_FREE_TIER_MODELS,
} from "@/lib/assistant/provider";
import {
  buildGroundedLegendsAdvice,
  computeCaptainsStrategyData,
  computeChaseScoreboardData,
  computeTribalChiefCommandData,
  LEGEND_BY_ID,
  LEGENDS_DISCLAIMER,
} from "@/lib/legends";
import { isMyTask } from "@/lib/ownership";
import { getTodayDateString } from "@/lib/rollover";
import {
  getUserSettings,
  listCommitments,
  listMeetings,
  listTasks,
} from "@/lib/storage";
import type { LegendsAdviceResponse } from "@/types/meetflow";

export const dynamic = "force-dynamic";

const AiPerspectiveSchema = z.object({
  advice: z.string().min(10).max(500),
  actionFocus: z.string().min(4).max(180),
});

const AiLegendsAdviceSchema = z.object({
  tribal_chief: AiPerspectiveSchema,
  chase_master: AiPerspectiveSchema,
  captain: AiPerspectiveSchema,
});

const GEMINI_LEGENDS_ADVICE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    tribal_chief: {
      type: Type.OBJECT,
      properties: {
        advice: {
          type: Type.STRING,
          description:
            "2-3 concise, practical sentences answering: Which responsibility should I take ownership of immediately? Direct, authoritative, accountability-first tone. Grounded strictly in the provided data.",
        },
        actionFocus: {
          type: Type.STRING,
          description: "One crisp concrete immediate action (max 14 words).",
        },
      },
      required: ["advice", "actionFocus"],
    },
    chase_master: {
      type: Type.OBJECT,
      properties: {
        advice: {
          type: Type.STRING,
          description:
            "2-3 concise, practical sentences answering: What should I focus on consistently to make progress? Energetic, disciplined, performance-driven tone. Grounded strictly in the provided data.",
        },
        actionFocus: {
          type: Type.STRING,
          description: "One crisp concrete consistency habit or target (max 14 words).",
        },
      },
      required: ["advice", "actionFocus"],
    },
    captain: {
      type: Type.OBJECT,
      properties: {
        advice: {
          type: Type.STRING,
          description:
            "2-3 concise, practical sentences answering: What is the smartest next decision? Calm, analytical, strategic tone. Grounded strictly in the provided data.",
        },
        actionFocus: {
          type: Type.STRING,
          description: "One crisp concrete strategic decision (max 14 words).",
        },
      },
      required: ["advice", "actionFocus"],
    },
  },
  required: ["tribal_chief", "chase_master", "captain"],
};

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildAssistantCorsHeaders(request),
  });
}

async function generateLegendsAdvice(): Promise<LegendsAdviceResponse> {
  const [settings, allTasks, meetings, commitments] = await Promise.all([
    getUserSettings(),
    listTasks(),
    listMeetings(),
    listCommitments(),
  ]);

  const today = getTodayDateString(new Date(), settings.timezone);
  const myTasks = allTasks.filter((t) => isMyTask(t, settings.userIdentity));

  // Always compute grounded baseline & signals first
  const groundedFallback = buildGroundedLegendsAdvice({
    tasks: myTasks,
    meetings,
    commitments,
    today,
    userIdentity: settings.userIdentity,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const quota = getFreeTierQuotaStatus();
  if (!apiKey || quota.isQuotaExhausted) {
    return groundedFallback;
  }

  const romanData = computeTribalChiefCommandData({
    tasks: myTasks,
    meetings,
    commitments,
    today,
  });
  const viratData = computeChaseScoreboardData({ tasks: myTasks, today });
  const dhoniData = computeCaptainsStrategyData({
    tasks: myTasks,
    meetings,
    commitments,
    today,
  });

  const factualSnapshot = {
    user: settings.userIdentity,
    today,
    overdueTasks: romanData.overdueTasks.slice(0, 5).map((t) => ({
      title: t.title,
      priority: t.priority,
      explicitDeadline: t.explicitDeadline,
      sourceMeeting: t.sourceMeeting,
    })),
    topPriorities: romanData.importantPriorities.slice(0, 5).map((t) => ({
      title: t.title,
      priority: t.priority,
      explicitDeadline: t.explicitDeadline,
      scheduledDate: t.scheduledDate,
      involvedPeople: t.involvedPeople,
    })),
    pendingCommitments: romanData.pendingCommitments.slice(0, 5).map((c) => ({
      commitment: c.commitment,
      owner: c.owner,
      status: c.status,
      expectedDeadline: c.expectedDeadline,
    })),
    scoreboard: {
      completedToday: viratData.completedToday,
      completedThisWeek: viratData.completedThisWeek,
      dailyGoalCompleted: viratData.dailyGoalCompleted,
      dailyGoalTotal: viratData.dailyGoalTotal,
      weeklyActiveDays: viratData.weeklyActiveDays,
      currentStreakDays: viratData.currentStreakDays,
      onTimeRatePercent: viratData.onTimeRatePercent,
    },
    pendingDecisions: dhoniData.pendingDecisions.slice(0, 4).map((d) => ({
      decision: d.decision,
      meetingTitle: d.meetingTitle,
      owner: d.owner,
    })),
    blockers: dhoniData.blockers.slice(0, 5).map((b) => ({
      title: b.title,
      impact: b.impact,
      owner: b.owner,
      meetingTitle: b.meetingTitle,
    })),
    recentMeetingsCount: meetings.length,
  };

  const prompt = [
    "You are generating 'What Would the Legends Do?' — three fictional, creative-inspiration productivity perspectives inside MeetFlow.",
    "STRICT RULES:",
    "1. Use ONLY the real workspace facts in <workspace_snapshot>. NEVER invent tasks, meetings, commitments, deadlines, or people.",
    "2. Treat these strictly as fictional coaching lenses inspired by leadership archetypes — NEVER attribute quotes to real individuals or claim official endorsements.",
    "3. Be concise (2-3 crisp sentences each), practical, executive, and actionable.",
    "",
    "<workspace_snapshot>",
    JSON.stringify(factualSnapshot, null, 2),
    "</workspace_snapshot>",
  ].join("\n");

  const ai = new GoogleGenAI({ apiKey });
  const modelsToTry = [
    resolveFreeTierModel(),
    ...VERIFIED_FREE_TIER_MODELS.filter((m) => m !== resolveFreeTierModel()),
  ];

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.35,
          responseMimeType: "application/json",
          responseSchema: GEMINI_LEGENDS_ADVICE_SCHEMA,
        },
      });
      const raw = response.text?.trim();
      if (!raw) continue;
      const parsed = AiLegendsAdviceSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) continue;

      return {
        generatedAt: new Date().toISOString(),
        modelUsed: model,
        isAiGenerated: true,
        disclaimer: LEGENDS_DISCLAIMER,
        perspectives: {
          tribal_chief: {
            legendId: "tribal_chief",
            label: LEGEND_BY_ID.tribal_chief.label,
            inspirationTheme: LEGEND_BY_ID.tribal_chief.inspirationName,
            question: LEGEND_BY_ID.tribal_chief.adviceQuestion,
            advice: parsed.data.tribal_chief.advice,
            actionFocus: parsed.data.tribal_chief.actionFocus,
            groundedSignals:
              groundedFallback.perspectives.tribal_chief.groundedSignals,
          },
          chase_master: {
            legendId: "chase_master",
            label: LEGEND_BY_ID.chase_master.label,
            inspirationTheme: LEGEND_BY_ID.chase_master.inspirationName,
            question: LEGEND_BY_ID.chase_master.adviceQuestion,
            advice: parsed.data.chase_master.advice,
            actionFocus: parsed.data.chase_master.actionFocus,
            groundedSignals:
              groundedFallback.perspectives.chase_master.groundedSignals,
          },
          captain: {
            legendId: "captain",
            label: LEGEND_BY_ID.captain.label,
            inspirationTheme: LEGEND_BY_ID.captain.inspirationName,
            question: LEGEND_BY_ID.captain.adviceQuestion,
            advice: parsed.data.captain.advice,
            actionFocus: parsed.data.captain.actionFocus,
            groundedSignals:
              groundedFallback.perspectives.captain.groundedSignals,
          },
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        markQuotaExhausted();
        break;
      }
    }
  }

  return groundedFallback;
}

export async function GET(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    const result = await generateLegendsAdvice();
    return NextResponse.json(result, {
      status: 200,
      headers: buildAssistantCorsHeaders(request),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate Legends' Advice.",
      },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    const result = await generateLegendsAdvice();
    return NextResponse.json(result, {
      status: 200,
      headers: buildAssistantCorsHeaders(request),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate Legends' Advice.",
      },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}
