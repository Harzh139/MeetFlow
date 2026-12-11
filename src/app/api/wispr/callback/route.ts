import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  consumeWisprPendingState,
  saveWisprTokens,
  updateUserSettings,
} from "@/lib/storage";
import {
  decryptToken,
  exchangeWisprAuthorizationCode,
  getAppBaseUrl,
  WISPR_OAUTH_STATE_COOKIE,
  WisprFlowMcpClient,
  type WisprOAuthPendingState,
} from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

function redirectWithCleanup(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(WISPR_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const appBase = getAppBaseUrl(url.origin);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const oauthErrorDescription = url.searchParams.get("error_description");

  if (oauthError) {
    const reason = encodeURIComponent(oauthErrorDescription || oauthError);
    return redirectWithCleanup(
      `${appBase}/?tab=settings&wispr_error=${reason}`
    );
  }

  if (!code || !state) {
    return redirectWithCleanup(
      `${appBase}/?tab=settings&wispr_error=${encodeURIComponent("Missing OAuth code or state parameter from Wispr Flow.")}`
    );
  }

  try {
    let pendingState: WisprOAuthPendingState | null = null;

    // 1. Primary: read encrypted HttpOnly cookie (works across Vercel serverless instances)
    const cookieStore = await cookies();
    const encryptedCookie = cookieStore.get(WISPR_OAUTH_STATE_COOKIE)?.value;
    if (encryptedCookie) {
      try {
        const parsed = JSON.parse(
          decryptToken(encryptedCookie)
        ) as WisprOAuthPendingState;
        if (parsed && parsed.state === state) {
          pendingState = parsed;
        }
      } catch {
        // Ignore malformed cookie and fall through
      }
    }

    // 2. Fallback: local storage pending state
    if (!pendingState) {
      pendingState = await consumeWisprPendingState(state).catch(() => null);
    }

    if (!pendingState) {
      return redirectWithCleanup(
        `${appBase}/?tab=settings&wispr_error=${encodeURIComponent("Invalid or expired authorization session. Please click Connect Wispr Flow again.")}`
      );
    }

    const tokens = await exchangeWisprAuthorizationCode({
      code,
      pendingState,
    });

    // Immediately verify live MCP session against https://api.wisprflow.ai/connect/mcp
    const accessToken = decryptToken(tokens.accessTokenEncrypted);
    const client = new WisprFlowMcpClient(accessToken);
    const verification = await client.verifyConnection();

    await saveWisprTokens({
      ...tokens,
      lastVerifiedAt: verification.ok ? new Date().toISOString() : null,
      availableTools: verification.tools,
      lastError: verification.error,
    });

    if (!verification.ok) {
      return redirectWithCleanup(
        `${appBase}/?tab=settings&wispr_error=${encodeURIComponent(verification.error || "Signed in, but MCP verification failed.")}`
      );
    }

    // Automatically enable background meeting sync when Wispr Flow connects
    await updateUserSettings({ syncEnabled: true }).catch(() => {});

    return redirectWithCleanup(`${appBase}/?tab=settings&wispr_connected=1`);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "OAuth token exchange failed.";
    return redirectWithCleanup(
      `${appBase}/?tab=settings&wispr_error=${encodeURIComponent(message)}`
    );
  }
}
