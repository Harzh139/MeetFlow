import { NextResponse } from "next/server";
import { getFreeTierQuotaStatus } from "@/lib/assistant/provider";
import { getUserSettings } from "@/lib/storage";
import {
  buildAssistantCorsHeaders,
  isAssistantRequestAuthorized,
  unauthorizedAssistantResponse,
} from "@/lib/assistant/http";

export const dynamic = "force-dynamic";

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
  const settings = await getUserSettings();
  const quota = getFreeTierQuotaStatus();
  return NextResponse.json(
    {
      online: true,
      assistantName: "The Manager — MeetFlow AI",
      userIdentity: settings.userIdentity,
      timezone: settings.timezone,
      arenaMode: settings.arenaMode ?? "champions_arena",
      aiPersonality: settings.aiPersonality ?? "the_manager",
      legendsCorner: settings.legendsCorner ?? "all_three",
      dailyEntranceEnabled: settings.dailyEntranceEnabled ?? true,
      quota,
    },
    { status: 200, headers: buildAssistantCorsHeaders(request) }
  );
}
