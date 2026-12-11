import { NextResponse } from "next/server";
import { getWisprTokens, saveWisprTokens } from "@/lib/storage";
import {
  decryptToken,
  refreshWisprTokensIfNeeded,
  toPublicWisprStatus,
  WisprFlowMcpClient,
} from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function POST() {
  const stored = await getWisprTokens();
  if (!stored) {
    return NextResponse.json(
      {
        error:
          "Wispr Flow is not connected. Click Connect Wispr Flow to sign in via your browser.",
      },
      { status: 400 }
    );
  }

  try {
    const { tokens } = await refreshWisprTokensIfNeeded(stored);
    const accessToken = decryptToken(tokens.accessTokenEncrypted);
    const client = new WisprFlowMcpClient(accessToken);

    const verification = await client.verifyConnection();
    let recentMeetingsCount: number | null = null;
    let meetingSampleTitles: string[] = [];
    let fetchWarning: string | null = null;

    if (verification.ok) {
      try {
        const meetings = await client.listRecentMeetings({ limit: 5 });
        recentMeetingsCount = meetings.length;
        meetingSampleTitles = meetings.map((m) => m.title);
      } catch (err) {
        fetchWarning =
          err instanceof Error ? err.message : "Could not list meetings.";
      }
    }

    const updated = {
      ...tokens,
      lastVerifiedAt: verification.ok
        ? new Date().toISOString()
        : tokens.lastVerifiedAt,
      availableTools: verification.tools,
      lastError: verification.error ?? fetchWarning,
    };
    await saveWisprTokens(updated);

    if (!verification.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: verification.error,
          status: toPublicWisprStatus(updated),
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      tools: verification.tools,
      toolDetails: verification.toolDetails,
      recentMeetingsCount,
      meetingSampleTitles,
      warning: fetchWarning,
      status: toPublicWisprStatus(updated),
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to verify Wispr Flow MCP connection.";
    await saveWisprTokens({ ...stored, lastError: message }).catch(() => {});
    return NextResponse.json(
      {
        ok: false,
        error: message,
        status: toPublicWisprStatus({ ...stored, lastError: message }),
      },
      { status: 502 }
    );
  }
}
