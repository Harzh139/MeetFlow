import { NextResponse } from "next/server";
import { consumeWisprPendingState, saveWisprTokens } from "@/lib/storage";
import {
  decryptToken,
  exchangeWisprAuthorizationCode,
  getAppBaseUrl,
  WisprFlowMcpClient,
} from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const appBase = getAppBaseUrl(url.origin);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const oauthErrorDescription = url.searchParams.get("error_description");

  if (oauthError) {
    const reason = encodeURIComponent(oauthErrorDescription || oauthError);
    return NextResponse.redirect(`${appBase}/?tab=settings&wispr_error=${reason}`);
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${appBase}/?tab=settings&wispr_error=${encodeURIComponent("Missing OAuth code or state parameter from Wispr Flow.")}`
    );
  }

  try {
    const pendingState = await consumeWisprPendingState(state);
    if (!pendingState) {
      return NextResponse.redirect(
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
      return NextResponse.redirect(
        `${appBase}/?tab=settings&wispr_error=${encodeURIComponent(verification.error || "Signed in, but MCP verification failed.")}`
      );
    }

    return NextResponse.redirect(`${appBase}/?tab=settings&wispr_connected=1`);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "OAuth token exchange failed.";
    return NextResponse.redirect(
      `${appBase}/?tab=settings&wispr_error=${encodeURIComponent(message)}`
    );
  }
}
