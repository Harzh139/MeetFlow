import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getFreeTierQuotaStatus,
  runMeetFlowAssistantTurn,
} from "@/lib/assistant/provider";
import {
  appendAssistantMessage,
  clearAssistantMessages,
  getUserSettings,
  listAssistantMessages,
} from "@/lib/storage";
import {
  buildAssistantCorsHeaders,
  isAssistantRequestAuthorized,
  unauthorizedAssistantResponse,
} from "@/lib/assistant/http";

export const dynamic = "force-dynamic";

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  source: z.enum(["web", "desktop"]).optional().default("web"),
  mode: z.enum(["text", "voice"]).optional().default("text"),
  persona: z
    .enum(["jarvis_hinglish", "jarvis_hindi", "jarvis_english"])
    .optional()
    .default("jarvis_hinglish"),
  managerPersonality: z
    .enum(["tribal_chief", "the_chase", "the_captain", "the_manager"])
    .optional(),
  activeContext: z
    .object({
      view: z.string().max(40).optional(),
      selectedMeetingId: z.string().max(100).nullable().optional(),
      selectedMeetingTitle: z.string().max(200).nullable().optional(),
    })
    .optional(),
});

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildAssistantCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    const [messages, settings] = await Promise.all([
      listAssistantMessages(40),
      getUserSettings(),
    ]);
    return NextResponse.json(
      {
        messages,
        userIdentity: settings.userIdentity,
        arenaMode: settings.arenaMode ?? "champions_arena",
        aiPersonality: settings.aiPersonality ?? "the_manager",
        quota: getFreeTierQuotaStatus(),
      },
      { status: 200, headers: buildAssistantCorsHeaders(request) }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to load conversation.";
    return NextResponse.json(
      { error: msg },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    const body = await request.json();
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid message." },
        { status: 400, headers: buildAssistantCorsHeaders(request) }
      );
    }

    const [history, settings] = await Promise.all([
      listAssistantMessages(20),
      getUserSettings(),
    ]);

    const userMsg = await appendAssistantMessage({
      role: "user",
      content: parsed.data.message,
      source: parsed.data.source,
      mode: parsed.data.mode,
    });

    const turn = await runMeetFlowAssistantTurn({
      message: parsed.data.message,
      history,
      userIdentity: settings.userIdentity,
      timezone: settings.timezone,
      persona: parsed.data.persona,
      managerPersonality:
        parsed.data.managerPersonality ??
        settings.aiPersonality ??
        "the_manager",
      activeContext: parsed.data.activeContext,
    });

    const assistantMsg = await appendAssistantMessage({
      role: "assistant",
      content: turn.reply,
      spokenText: turn.spokenText,
      source: parsed.data.source,
      mode: parsed.data.mode,
      toolsUsed: turn.toolsUsed,
      pendingAction: turn.pendingAction,
      actionStatus: turn.pendingAction ? "pending" : null,
    });

    return NextResponse.json(
      {
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        quota: turn.quotaStatus,
        quotaExhausted: turn.quotaExhausted,
      },
      {
        status: turn.quotaExhausted ? 429 : 200,
        headers: buildAssistantCorsHeaders(request),
      }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "MeetFlow AI failed to respond.";
    return NextResponse.json(
      { error: msg },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    await clearAssistantMessages();
    return NextResponse.json(
      { cleared: true },
      { status: 200, headers: buildAssistantCorsHeaders(request) }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to clear conversation.";
    return NextResponse.json(
      { error: msg },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}
