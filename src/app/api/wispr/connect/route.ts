import { NextResponse } from "next/server";
import { getWisprTokens } from "@/lib/storage";
import {
  buildWisprAuthorizationRequest,
  encryptToken,
  getWisprRedirectUri,
  WISPR_OAUTH_STATE_COOKIE,
} from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const reqUrl = new URL(request.url);
    const redirectUri = getWisprRedirectUri(reqUrl.origin);
    const existing = await getWisprTokens().catch(() => null);
    const cachedClientId =
      existing && existing.redirectUri === redirectUri
        ? existing.clientId
        : null;

    const { authorizationUrl, pendingState } =
      await buildWisprAuthorizationRequest({
        redirectUri,
        cachedClientId,
      });

    const response = NextResponse.json({
      authorizationUrl,
      redirectUri,
    });

    // Store encrypted PKCE + CSRF state in an HttpOnly cookie so it works
    // reliably across serverless / Vercel instances without local disk writes.
    response.cookies.set(
      WISPR_OAUTH_STATE_COOKIE,
      encryptToken(JSON.stringify(pendingState)),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: reqUrl.protocol === "https:",
        path: "/",
        maxAge: 15 * 60, // 15 minutes
      }
    );

    return response;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to start Wispr Flow browser authorization.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
