import { NextResponse } from "next/server";
import { getWisprTokens, saveWisprPendingState } from "@/lib/storage";
import {
  buildWisprAuthorizationRequest,
  getWisprRedirectUri,
} from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const redirectUri = getWisprRedirectUri(origin);
    const existing = await getWisprTokens();
    const cachedClientId =
      existing && existing.redirectUri === redirectUri
        ? existing.clientId
        : null;

    const { authorizationUrl, pendingState } =
      await buildWisprAuthorizationRequest({
        redirectUri,
        cachedClientId,
      });

    await saveWisprPendingState(pendingState);

    return NextResponse.json({
      authorizationUrl,
      redirectUri,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to start Wispr Flow browser authorization.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
