import { NextResponse } from "next/server";

/**
 * Shared authentication & CORS helpers for MeetFlow Web + Electron Desktop Companion.
 * If MEETFLOW_COMPANION_TOKEN is configured in env, desktop requests must supply
 * `Authorization: Bearer <token>` or `X-MeetFlow-Companion-Token: <token>`.
 */
export function buildAssistantCorsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin") ?? "*";
  return {
    "Access-Control-Allow-Origin": origin === "null" ? "*" : origin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-MeetFlow-Companion-Token",
  };
}

export function isAssistantRequestAuthorized(request: Request): boolean {
  const expected = process.env.MEETFLOW_COMPANION_TOKEN?.trim();
  if (!expected) return true;

  // Same-origin web requests from the Next.js app are allowed when sec-fetch-site is same-origin
  if (request.headers.get("sec-fetch-site") === "same-origin") {
    return true;
  }

  const bearer = request.headers.get("authorization");
  const headerToken = request.headers.get("x-meetflow-companion-token");
  return bearer === `Bearer ${expected}` || headerToken === expected;
}

export function unauthorizedAssistantResponse(request: Request) {
  return NextResponse.json(
    { error: "Unauthorized MeetFlow AI request. Check companion token." },
    { status: 401, headers: buildAssistantCorsHeaders(request) }
  );
}
