import crypto from "crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { WisprConnectionPublicStatus } from "@/types/meetflow";

export const WISPR_FLOW_MCP_ENDPOINT = (
  process.env.WISPR_FLOW_MCP_URL?.trim() || "https://api.wisprflow.ai/connect/mcp"
).replace(/\/+$/, "");

export const WISPR_OAUTH_STATE_COOKIE = "meetflow_wispr_oauth";

/**
 * Strictly read-only guard: MeetFlow must NEVER invoke any mutating tool on Wispr Flow.
 */
const FORBIDDEN_MUTATION_WORDS = new Set([
  "create",
  "update",
  "edit",
  "delete",
  "remove",
  "destroy",
  "write",
  "mutate",
  "archive",
  "trash",
  "modify",
  "set",
  "put",
  "patch",
  "post",
]);

function isForbiddenMutationTool(toolName: string): boolean {
  const parts = toolName
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return parts.some((p) => FORBIDDEN_MUTATION_WORDS.has(p));
}

export function assertReadOnlyTool(toolName: string): void {
  if (isForbiddenMutationTool(toolName)) {
    throw new Error(
      `Blocked non-read-only MCP tool "${toolName}". Wispr Flow integration is strictly read-only.`
    );
  }
}

export interface WisprStoredTokens {
  accessTokenEncrypted: string;
  refreshTokenEncrypted: string | null;
  tokenType: string;
  scope: string;
  expiresAt: string | null;
  clientId: string;
  redirectUri: string;
  resource: string;
  tokenEndpoint: string;
  authorizationEndpoint: string;
  revocationEndpoint: string | null;
  accountLabel: string | null;
  connectedAt: string;
  lastSyncAt: string | null;
  lastVerifiedAt: string | null;
  availableTools: string[];
  lastError: string | null;
}

export interface WisprOAuthPendingState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  resource: string;
  scope: string;
  tokenEndpoint: string;
  authorizationEndpoint: string;
  revocationEndpoint: string | null;
  createdAt: string;
}

export interface WisprRemoteMeeting {
  externalId: string;
  title: string;
  meetingDate: string; // YYYY-MM-DD
  startedAt: string | null;
  endedAt: string | null;
  hasEnded: boolean;
  attendees: string[];
  summary: string | null;
  notes: string | null;
  transcript: string | null;
  transcriptReady: boolean;
  hasMoreTranscript?: boolean;
  calendarEventId?: string | null;
}

export interface WisprListMeetingsDiagnostics {
  toolName: string;
  toolParams: string[];
  requiredParams: string[];
  attempts: Array<{
    args: Record<string, unknown>;
    parsedCount: number;
    error: string | null;
    rawPreview: string | null;
  }>;
}

export interface WisprMeetingProvider {
  readonly providerName: "wispr_flow" | "wispr_flow_demo";
  listRecentMeetings(options?: {
    sinceIso?: string;
    limit?: number;
  }): Promise<WisprRemoteMeeting[]>;
  listRecentMeetingsWithDiagnostics?(options?: {
    sinceIso?: string;
    limit?: number;
  }): Promise<{ meetings: WisprRemoteMeeting[] } & WisprListMeetingsDiagnostics>;
  getFullTranscript(externalMeetingId: string): Promise<{
    transcript: string | null;
    summary: string | null;
    notes: string | null;
    attendees: string[];
    pagesFetched: number;
  }>;
}

// ---------------------------------------------------------------------------
// Server-side AES-256-GCM encryption for stored OAuth tokens
// ---------------------------------------------------------------------------

function deriveEncryptionKey(): Buffer {
  const secret =
    process.env.WISPR_TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "meetflow-local-dev-token-key";
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptToken(plaintext: string): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptToken(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted token format.");
  }
  const key = deriveEncryptionKey();
  const iv = Buffer.from(parts[0], "base64");
  const tag = Buffer.from(parts[1], "base64");
  const encrypted = Buffer.from(parts[2], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8"
  );
}

// ---------------------------------------------------------------------------
// MCP Authorization Discovery (RFC 9728 + RFC 8414 + PKCE S256)
// Discovers auth requirements directly from https://api.wisprflow.ai/connect/mcp
// ---------------------------------------------------------------------------

export interface OAuthDiscoveryMetadata {
  resource: string;
  authorizationServer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string | null;
  revocationEndpoint: string | null;
  scopes: string[];
  supportsPkceS256: boolean;
}

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function getAppBaseUrl(requestOrigin?: string): string {
  if (requestOrigin && /^https?:\/\//i.test(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, "");
  }
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:3000"
  );
}

export function getWisprRedirectUri(requestOrigin?: string): string {
  return `${getAppBaseUrl(requestOrigin)}/api/wispr/callback`;
}

/**
 * Parses Bearer challenge parameters from WWW-Authenticate header:
 * e.g. Bearer resource_metadata="https://...", scope="openid offline_access"
 */
export function parseWwwAuthenticateHeader(header: string | null): {
  resourceMetadataUrl: string | null;
  scope: string | null;
} {
  if (!header) return { resourceMetadataUrl: null, scope: null };
  const resourceMatch = header.match(/resource_metadata="([^"]+)"/i);
  const scopeMatch = header.match(/scope="([^"]+)"/i);
  return {
    resourceMetadataUrl: resourceMatch?.[1] ?? null,
    scope: scopeMatch?.[1] ?? null,
  };
}

/**
 * Determines the supported authentication/authorization flow directly from the
 * Wispr Flow MCP server (https://api.wisprflow.ai/connect/mcp) per MCP Auth spec.
 */
export async function discoverWisprOAuthMetadata(
  mcpUrl: string = WISPR_FLOW_MCP_ENDPOINT,
  fetchImpl: typeof fetch = fetch
): Promise<OAuthDiscoveryMetadata> {
  const cleanMcpUrl = mcpUrl.replace(/\/+$/, "");
  const parsedUrl = new URL(cleanMcpUrl);
  const origin = parsedUrl.origin;

  // Step 1: Probe the MCP endpoint to read its 401 WWW-Authenticate challenge
  let resourceMetadataUrl: string | null = null;
  let challengedScopes: string[] = [];

  try {
    const probeRes = await fetchImpl(cleanMcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "meetflow", version: "1.0.0" },
        },
      }),
    });

    const wwwAuth = probeRes.headers.get("www-authenticate");
    const parsedChallenge = parseWwwAuthenticateHeader(wwwAuth);
    resourceMetadataUrl = parsedChallenge.resourceMetadataUrl;
    if (parsedChallenge.scope) {
      challengedScopes = parsedChallenge.scope.split(/\s+/).filter(Boolean);
    }
  } catch {
    // Fall through to standard well-known discovery below
  }

  // Step 2: Fetch RFC 9728 Protected Resource Metadata
  const prmCandidates = [
    resourceMetadataUrl,
    `${origin}/.well-known/oauth-protected-resource`,
    `${origin}/.well-known/oauth-protected-resource${parsedUrl.pathname}`,
  ].filter((u): u is string => Boolean(u));

  let resource = cleanMcpUrl;
  let authServerOrigin = origin;
  let prmScopes: string[] = [];

  for (const candidate of prmCandidates) {
    try {
      const prmRes = await fetchImpl(candidate, {
        headers: { Accept: "application/json" },
      });
      if (!prmRes.ok) continue;
      const prm = (await prmRes.json()) as {
        resource?: string;
        authorization_servers?: string[];
        scopes_supported?: string[];
      };
      if (prm.resource) resource = prm.resource;
      if (
        Array.isArray(prm.authorization_servers) &&
        prm.authorization_servers[0]
      ) {
        authServerOrigin = prm.authorization_servers[0].replace(/\/+$/, "");
      }
      if (Array.isArray(prm.scopes_supported)) {
        prmScopes = prm.scopes_supported;
      }
      break;
    } catch {
      // Try next candidate
    }
  }

  // Step 3: Fetch RFC 8414 Authorization Server Metadata (with OIDC fallback)
  interface AuthServerMetadataResponse {
    authorization_endpoint?: string;
    token_endpoint?: string;
    registration_endpoint?: string;
    revocation_endpoint?: string;
    scopes_supported?: string[];
    code_challenge_methods_supported?: string[];
  }
  let meta: AuthServerMetadataResponse | null = null;

  for (const suffix of [
    "/.well-known/oauth-authorization-server",
    "/.well-known/openid-configuration",
  ]) {
    try {
      const res = await fetchImpl(`${authServerOrigin}${suffix}`, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        meta = (await res.json()) as AuthServerMetadataResponse;
        break;
      }
    } catch {
      // Try next well-known endpoint
    }
  }

  if (!meta?.authorization_endpoint || !meta?.token_endpoint) {
    throw new Error(
      `Unable to discover OAuth endpoints from Wispr Flow MCP (${cleanMcpUrl}). Verify network connectivity to ${authServerOrigin}.`
    );
  }

  const scopes =
    challengedScopes.length > 0
      ? challengedScopes
      : prmScopes.length > 0
        ? prmScopes
        : Array.isArray(meta.scopes_supported) && meta.scopes_supported.length > 0
          ? meta.scopes_supported
          : ["openid", "offline_access"];

  const supportsPkceS256 =
    !Array.isArray(meta.code_challenge_methods_supported) ||
    meta.code_challenge_methods_supported.includes("S256");

  return {
    resource,
    authorizationServer: authServerOrigin,
    authorizationEndpoint: meta.authorization_endpoint,
    tokenEndpoint: meta.token_endpoint,
    registrationEndpoint: meta.registration_endpoint ?? null,
    revocationEndpoint: meta.revocation_endpoint ?? null,
    scopes,
    supportsPkceS256,
  };
}

/**
 * Initiates the browser-based OAuth 2.1 + PKCE authorization flow discovered directly
 * from the Wispr Flow MCP server. Uses the server's public client registration endpoint
 * when advertised — no manual client ID or secret required from the user.
 */
export async function buildWisprAuthorizationRequest(params: {
  redirectUri: string;
  cachedClientId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{
  authorizationUrl: string;
  pendingState: WisprOAuthPendingState;
}> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const metadata = await discoverWisprOAuthMetadata(
    WISPR_FLOW_MCP_ENDPOINT,
    fetchImpl
  );

  let clientId = params.cachedClientId?.trim() || "";

  if (!clientId) {
    if (!metadata.registrationEndpoint) {
      throw new Error(
        `Wispr Flow's authorization server (${metadata.authorizationServer}) did not advertise a public client registration endpoint.`
      );
    }

    const regRes = await fetchImpl(metadata.registrationEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_name: "MeetFlow",
        redirect_uris: [params.redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });

    if (!regRes.ok) {
      const errBody = await regRes.text().catch(() => "");
      throw new Error(
        `Wispr Flow client registration failed (${regRes.status}): ${errBody.slice(0, 200)}`
      );
    }

    const regData = (await regRes.json()) as { client_id?: string };
    if (!regData.client_id) {
      throw new Error(
        "Wispr Flow client registration response did not include a client_id."
      );
    }
    clientId = regData.client_id;
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const scopeStr = metadata.scopes.join(" ");

  const authUrl = new URL(metadata.authorizationEndpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", params.redirectUri);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("resource", metadata.resource);
  if (scopeStr) {
    authUrl.searchParams.set("scope", scopeStr);
  }

  return {
    authorizationUrl: authUrl.toString(),
    pendingState: {
      state,
      codeVerifier,
      redirectUri: params.redirectUri,
      clientId,
      resource: metadata.resource,
      scope: scopeStr,
      tokenEndpoint: metadata.tokenEndpoint,
      authorizationEndpoint: metadata.authorizationEndpoint,
      revocationEndpoint: metadata.revocationEndpoint,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function exchangeWisprAuthorizationCode(params: {
  code: string;
  pendingState: WisprOAuthPendingState;
  fetchImpl?: typeof fetch;
}): Promise<WisprStoredTokens> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.pendingState.redirectUri,
    client_id: params.pendingState.clientId,
    code_verifier: params.pendingState.codeVerifier,
    resource: params.pendingState.resource,
  });

  const res = await fetchImpl(params.pendingState.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Wispr Flow authorization code exchange failed (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const tokenData = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    token_type?: string;
    scope?: string;
    expires_in?: number;
  };

  if (!tokenData.access_token) {
    throw new Error(
      "Wispr Flow token response did not include an access_token."
    );
  }

  const now = Date.now();
  const expiresAt =
    typeof tokenData.expires_in === "number"
      ? new Date(now + tokenData.expires_in * 1000).toISOString()
      : null;

  return {
    accessTokenEncrypted: encryptToken(tokenData.access_token),
    refreshTokenEncrypted: tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : null,
    tokenType: tokenData.token_type || "Bearer",
    scope: tokenData.scope || params.pendingState.scope || "openid offline_access",
    expiresAt,
    clientId: params.pendingState.clientId,
    redirectUri: params.pendingState.redirectUri,
    resource: params.pendingState.resource,
    tokenEndpoint: params.pendingState.tokenEndpoint,
    authorizationEndpoint: params.pendingState.authorizationEndpoint,
    revocationEndpoint: params.pendingState.revocationEndpoint,
    accountLabel: "Wispr Flow Account",
    connectedAt: new Date(now).toISOString(),
    lastSyncAt: null,
    lastVerifiedAt: null,
    availableTools: [],
    lastError: null,
  };
}

export async function refreshWisprTokensIfNeeded(
  tokens: WisprStoredTokens,
  fetchImpl: typeof fetch = fetch
): Promise<{ tokens: WisprStoredTokens; refreshed: boolean }> {
  if (!tokens.expiresAt || !tokens.refreshTokenEncrypted) {
    return { tokens, refreshed: false };
  }

  const expiresMs = Date.parse(tokens.expiresAt);
  const twoMinutes = 2 * 60 * 1000;
  if (Number.isNaN(expiresMs) || expiresMs - Date.now() > twoMinutes) {
    return { tokens, refreshed: false };
  }

  const refreshToken = decryptToken(tokens.refreshTokenEncrypted);
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: tokens.clientId,
    resource: tokens.resource || WISPR_FLOW_MCP_ENDPOINT,
  });

  const res = await fetchImpl(tokens.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(
      `Wispr Flow session expired and refresh failed (${res.status}). Please reconnect Wispr Flow in Settings.`
    );
  }

  const tokenData = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    token_type?: string;
    scope?: string;
    expires_in?: number;
  };

  if (!tokenData.access_token) {
    throw new Error("Wispr Flow token refresh response missing access_token.");
  }

  const updated: WisprStoredTokens = {
    ...tokens,
    accessTokenEncrypted: encryptToken(tokenData.access_token),
    refreshTokenEncrypted: tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : tokens.refreshTokenEncrypted,
    tokenType: tokenData.token_type || tokens.tokenType,
    scope: tokenData.scope || tokens.scope,
    expiresAt:
      typeof tokenData.expires_in === "number"
        ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
        : tokens.expiresAt,
    lastError: null,
  };

  return { tokens: updated, refreshed: true };
}

/**
 * Best-effort token revocation on disconnect using the server's revocation_endpoint.
 */
export async function revokeWisprTokens(
  tokens: WisprStoredTokens,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!tokens.revocationEndpoint) return;
  const targets: Array<{ token: string; hint: string }> = [];
  if (tokens.refreshTokenEncrypted) {
    try {
      targets.push({
        token: decryptToken(tokens.refreshTokenEncrypted),
        hint: "refresh_token",
      });
    } catch {
      // Ignore decrypt errors on cleanup
    }
  }
  try {
    targets.push({
      token: decryptToken(tokens.accessTokenEncrypted),
      hint: "access_token",
    });
  } catch {
    // Ignore
  }

  for (const item of targets) {
    try {
      await fetchImpl(tokens.revocationEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          token: item.token,
          token_type_hint: item.hint,
          client_id: tokens.clientId,
        }).toString(),
      });
    } catch {
      // Best-effort revocation
    }
  }
}

export function toPublicWisprStatus(
  tokens: WisprStoredTokens | null
): WisprConnectionPublicStatus {
  return {
    connected: Boolean(tokens),
    mode: tokens ? "oauth" : "disconnected",
    endpoint: WISPR_FLOW_MCP_ENDPOINT,
    accountLabel: tokens?.accountLabel ?? null,
    connectedAt: tokens?.connectedAt ?? null,
    expiresAt: tokens?.expiresAt ?? null,
    scopes: tokens?.scope ? tokens.scope.split(/\s+/).filter(Boolean) : [],
    lastSyncAt: tokens?.lastSyncAt ?? null,
    lastVerifiedAt: tokens?.lastVerifiedAt ?? null,
    availableTools: tokens?.availableTools ?? [],
    lastError: tokens?.lastError ?? null,
  };
}

// ---------------------------------------------------------------------------
// Official MCP SDK Read-Only Client for Wispr Flow
// ---------------------------------------------------------------------------

function parseMcpToolContent(result: unknown): unknown {
  if (!result || typeof result !== "object") return null;
  const r = result as {
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };
  if (r.structuredContent !== undefined) return r.structuredContent;
  if (Array.isArray(r.content)) {
    const textParts = r.content
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => (c.text as string).trim())
      .filter(Boolean);
    if (textParts.length === 0) return null;

    const joined = textParts.join("\n").trim();
    try {
      return JSON.parse(joined);
    } catch {
      // Check if a fenced JSON block is embedded in markdown text
      const fenceMatch = joined.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenceMatch?.[1]) {
        try {
          return JSON.parse(fenceMatch[1].trim());
        } catch {
          // Fall through
        }
      }
      // If multiple content blocks exist, see if any single block is valid JSON
      if (textParts.length > 1) {
        for (const part of textParts) {
          if (part.startsWith("{") || part.startsWith("[")) {
            try {
              return JSON.parse(part);
            } catch {
              // Continue
            }
          }
        }
      }
      return joined;
    }
  }
  return result;
}

function extractMcpErrorText(result: unknown): string {
  if (!result || typeof result !== "object") return "Unknown MCP tool error";
  const r = result as {
    content?: Array<{ type?: string; text?: string }>;
    message?: string;
    error?: string;
  };
  if (Array.isArray(r.content)) {
    const text = r.content
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text as string)
      .join(" ")
      .trim();
    if (text) return text.slice(0, 400);
  }
  return r.message || r.error || "MCP tool returned isError=true";
}

function normalizeAttendeesList(rawAttendees: unknown): string[] {
  if (!Array.isArray(rawAttendees)) return [];
  return rawAttendees
    .map((a) =>
      typeof a === "string"
        ? a.trim()
        : typeof a === "object" && a !== null
          ? String(
              (a as Record<string, unknown>).name ??
                (a as Record<string, unknown>).display_name ??
                (a as Record<string, unknown>).email ??
                ""
            ).trim()
          : ""
    )
    .filter((s) => s.length > 0);
}

/**
 * Extracts a character-offset continuation marker (`start_char`) from either a
 * structured JSON object or a Wispr Flow truncated text/markdown payload.
 */
export function extractStartCharOffset(payload: unknown): number | null {
  if (typeof payload === "string") {
    const match = payload.match(
      /(?:next_start_char|start_char)\s*(?:=|:|"?:)\s*"?(\d+)"?/i
    );
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
  }

  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;

  for (const key of [
    "next_start_char",
    "nextStartChar",
    "transcript_next_start_char",
  ]) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return val;
    }
    if (typeof val === "string" && /^\d+$/.test(val.trim())) {
      const parsed = Number.parseInt(val.trim(), 10);
      if (parsed > 0) return parsed;
    }
  }

  // Check nested transcript object or raw transcript text for truncation markers
  if (typeof obj.transcript === "string") {
    return extractStartCharOffset(obj.transcript);
  }
  if (obj.transcript && typeof obj.transcript === "object") {
    const nested = extractStartCharOffset(obj.transcript);
    if (nested !== null) return nested;
  }
  if (typeof obj.text === "string") {
    return extractStartCharOffset(obj.text);
  }
  if (typeof obj.content === "string") {
    return extractStartCharOffset(obj.content);
  }
  return null;
}

/**
 * Removes Wispr Flow's trailing truncation/continuation instruction line from a chunk
 * so the stored transcript remains clean verbatim text.
 */
export function stripTruncationMarker(text: string): string {
  return text
    .replace(
      /\n*\[[^\]]*(?:truncat|start_char|more characters|continue)[^\]]*\]\s*$/i,
      ""
    )
    .replace(/\n*(?:---\s*)?(?:Truncated|Continued).*?start_char\s*[:=]\s*\d+[^\n]*$/i, "")
    .trim();
}

export function normalizeRemoteMeeting(
  raw: Record<string, unknown>
): WisprRemoteMeeting | null {
  const externalId = String(
    raw.meeting_id ??
      raw.meetingId ??
      raw.id ??
      raw.uuid ??
      raw.note_id ??
      raw.noteId ??
      raw.recording_id ??
      raw.event_id ??
      raw.eventId ??
      ""
  ).trim();
  if (!externalId) return null;

  const title = String(
    raw.title ?? raw.name ?? raw.subject ?? raw.meeting_title ?? "Untitled Wispr Meeting"
  ).trim();
  const startedAt =
    raw.started_at ??
    raw.start_time ??
    raw.startTime ??
    raw.start ??
    raw.start_iso ??
    raw.scheduled_start ??
    raw.meeting_date ??
    raw.date ??
    raw.recorded_at ??
    raw.timestamp ??
    raw.datetime ??
    raw.created_at ??
    raw.createdAt ??
    null;
  const endedAt =
    raw.ended_at ??
    raw.end_time ??
    raw.endTime ??
    raw.end ??
    raw.end_iso ??
    raw.scheduled_end ??
    null;
  const dateSource = String(startedAt ?? endedAt ?? new Date().toISOString());
  const parsedDateMs = Date.parse(dateSource);
  const meetingDate = /^\d{4}-\d{2}-\d{2}/.test(dateSource)
    ? dateSource.slice(0, 10)
    : !Number.isNaN(parsedDateMs)
      ? new Date(parsedDateMs).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const startedStr = startedAt ? String(startedAt).trim() : "";
  const endedStr = endedAt ? String(endedAt).trim() : "";
  const startedMs = startedStr ? Date.parse(startedStr) : NaN;
  const endedMs = endedStr ? Date.parse(endedStr) : NaN;
  const hasExplicitTimezone = (value: string) =>
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const TZ_SKEW_TOLERANCE_MS = 14 * 60 * 60 * 1000;
  const statusStr = String(raw.status ?? "").toLowerCase();
  const explicitlyActive = [
    "in_progress",
    "in-progress",
    "live",
    "active",
    "ongoing",
    "recording",
    "scheduled",
    "upcoming",
  ].includes(statusStr);

  const hasContentInline = Boolean(
    raw.transcript || raw.summary || raw.notes || raw.content || raw.markdown
  );
  const nowMs = Date.now();
  const endedAtIndicatesDone =
    Boolean(endedStr) &&
    (Number.isNaN(endedMs) ||
      endedMs <= nowMs ||
      (!hasExplicitTimezone(endedStr) && endedMs <= nowMs + TZ_SKEW_TOLERANCE_MS));
  const startedAtIndicatesDone =
    !endedStr &&
    (Number.isNaN(startedMs) ||
      startedMs <= nowMs - 2 * 60 * 1000 ||
      (!hasExplicitTimezone(startedStr) &&
        startedMs <= nowMs + TZ_SKEW_TOLERANCE_MS));

  const hasEnded = explicitlyActive
    ? false
    : statusStr === "completed" ||
      statusStr === "ended" ||
      statusStr === "finished" ||
      statusStr === "processed" ||
      hasContentInline ||
      endedAtIndicatesDone ||
      startedAtIndicatesDone;

  const attendees = normalizeAttendeesList(raw.attendees ?? raw.participants);

  const transcript =
    typeof raw.transcript === "string" && raw.transcript.trim().length > 0
      ? raw.transcript.trim()
      : null;
  const summary =
    typeof raw.summary === "string" && raw.summary.trim().length > 0
      ? raw.summary.trim()
      : null;
  const notes =
    typeof raw.notes === "string" && raw.notes.trim().length > 0
      ? raw.notes.trim()
      : typeof raw.content === "string" && raw.content.trim().length > 0
        ? raw.content.trim()
        : typeof raw.markdown === "string" && raw.markdown.trim().length > 0
          ? raw.markdown.trim()
          : null;

  return {
    externalId,
    title,
    meetingDate,
    startedAt: startedAt ? String(startedAt) : null,
    endedAt: endedAt ? String(endedAt) : null,
    hasEnded,
    attendees,
    summary,
    notes,
    transcript,
    transcriptReady: Boolean(transcript || summary || notes),
    hasMoreTranscript: Boolean(
      raw.has_more ??
        raw.hasMore ??
        raw.next_cursor ??
        raw.nextCursor ??
        raw.next_start_char ??
        raw.nextStartChar
    ),
    calendarEventId:
      raw.calendar_event_id ?? raw.calendar_id
        ? String(raw.calendar_event_id ?? raw.calendar_id)
        : null,
  };
}

function extractMeetingsFromMarkdownTable(text: string): WisprRemoteMeeting[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|") && l.endsWith("|"));
  if (lines.length < 3) return [];

  const splitRow = (line: string) =>
    line
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.replace(/\*\*/g, "").replace(/`/g, "").trim());

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const idIdx = headers.findIndex((h) => /^(?:meeting[\s_-]?id|note[\s_-]?id|id)$/.test(h));
  if (idIdx === -1) return [];

  const titleIdx = headers.findIndex((h) => /^(?:title|name|subject|meeting)$/.test(h));
  const dateIdx = headers.findIndex((h) => /date|time|start|created/.test(h));

  const parsed: WisprRemoteMeeting[] = [];
  const seen = new Set<string>();
  for (let i = 2; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    const id = cells[idIdx]?.trim();
    if (!id || id.length < 4 || /^-+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const normalized = normalizeRemoteMeeting({
      meeting_id: id,
      title: (titleIdx >= 0 ? cells[titleIdx] : "") || "Untitled Wispr Meeting",
      started_at:
        (dateIdx >= 0 && cells[dateIdx] ? cells[dateIdx] : null) ??
        new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      status: "completed",
    });
    if (normalized) parsed.push(normalized);
  }
  return parsed;
}

/**
 * Parses meetings from either a structured JSON payload or a markdown/text list
 * returned by Wispr Flow's `search_meetings` tool.
 */
export function extractMeetingsFromPayload(payload: unknown): WisprRemoteMeeting[] {
  if (typeof payload === "string") {
    const trimmed = payload.trim();
    if (!trimmed) return [];

    // 1. Check for embedded JSON (plain or fenced)
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return extractMeetingsFromPayload(JSON.parse(trimmed));
      } catch {
        // Fall through to markdown parser
      }
    }
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      try {
        return extractMeetingsFromPayload(JSON.parse(fenceMatch[1].trim()));
      } catch {
        // Fall through
      }
    }

    // 2. Check for markdown tables
    const tableMeetings = extractMeetingsFromMarkdownTable(trimmed);
    if (tableMeetings.length > 0) return tableMeetings;

    // 3. Split markdown/text into meeting blocks without splitting individual bullet fields
    const hasHeadings = /(?:^|\n)#{1,4}\s+/.test(trimmed);
    const hasRules = /\n---+\s*\n/.test(trimmed);
    const hasNumbered = /(?:^|\n)\d+\.\s+/.test(trimmed);
    const blocks = hasHeadings
      ? trimmed.split(/\n(?=#{1,4}\s)/)
      : hasRules
        ? trimmed.split(/\n---+\s*\n/)
        : hasNumbered
          ? trimmed.split(/\n(?=\d+\.\s)/)
          : trimmed.split(/\n{2,}/);

    const parsed: WisprRemoteMeeting[] = [];
    const seenIds = new Set<string>();

    const extractFromBlocks = (candidateBlocks: string[]) => {
      for (const block of candidateBlocks) {
        const idMatch = block.match(
          /(?:\*{0,2}(?:meeting[\s_-]?id|meetingId|note[\s_-]?id|id)\*{0,2})\s*[:=]\s*[\s*`"'(\[]*([a-zA-Z0-9][a-zA-Z0-9._-]{3,})/i
        );
        const rawId = idMatch?.[1]?.replace(/[,.;:)\]]+$/, "");
        if (!rawId || seenIds.has(rawId)) continue;
        seenIds.add(rawId);

        const titleMatch =
          block.match(/^#{1,4}\s+(.+)$/m) ||
          block.match(/^\d+\.\s+\*{0,2}([^\n*]+?)\*{0,2}(?:\s*\(|$)/m) ||
          block.match(/(?:\*{0,2}(?:title|name|subject|meeting)\*{0,2})\s*[:=]\s*["'*`]?([^\n"'*`]+)["'*`]?/i) ||
          block.match(/^\*\*([^\n*]{3,120})\*\*/m);
        const dateMatch =
          block.match(/(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}[^\s,\]]*)?)/) ||
          block.match(
            /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})/i
          );

        const normalized = normalizeRemoteMeeting({
          meeting_id: rawId,
          title:
            titleMatch?.[1]?.replace(/\*\*/g, "").trim() ||
            "Untitled Wispr Meeting",
          started_at:
            dateMatch?.[1] ?? new Date(Date.now() - 10 * 60 * 1000).toISOString(),
          status: "completed",
        });
        if (normalized) parsed.push(normalized);
      }
    };

    extractFromBlocks(blocks);

    // Fallback: line-by-line bullet list where each bullet is a separate meeting
    if (parsed.length === 0) {
      extractFromBlocks(trimmed.split(/\n(?=[*-]\s)/));
    }

    return parsed;
  }

  if (Array.isArray(payload)) {
    return payload
      .filter(
        (i): i is Record<string, unknown> => typeof i === "object" && i !== null
      )
      .map(normalizeRemoteMeeting)
      .filter((m): m is WisprRemoteMeeting => m !== null);
  }

  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const arrayKeys = [
      "meetings",
      "notes",
      "items",
      "events",
      "results",
      "matches",
      "hits",
      "records",
      "data",
    ];

    for (const key of arrayKeys) {
      const val = obj[key];
      if (Array.isArray(val)) {
        return val
          .filter(
            (i): i is Record<string, unknown> => typeof i === "object" && i !== null
          )
          .map(normalizeRemoteMeeting)
          .filter((m): m is WisprRemoteMeeting => m !== null);
      }
    }

    // Unwrap nested wrapper objects like { data: { meetings: [...] } } or { result: { ... } }
    for (const wrapperKey of ["data", "result", "response", "payload"]) {
      const nested = obj[wrapperKey];
      if (nested && typeof nested === "object" && !Array.isArray(nested)) {
        const inner = extractMeetingsFromPayload(nested);
        if (inner.length > 0) return inner;
      }
      if (typeof nested === "string") {
        const inner = extractMeetingsFromPayload(nested);
        if (inner.length > 0) return inner;
      }
    }

    // Single meeting object fallback
    if (obj.meeting_id || obj.meetingId || obj.id || obj.uuid || obj.note_id) {
      const single = normalizeRemoteMeeting(obj);
      return single ? [single] : [];
    }
  }

  return [];
}

/**
 * Clamps a requested page/result limit to any `minimum`/`maximum` bounds declared
 * in the MCP tool's JSON Schema property definition.
 */
export function clampLimitToSchema(
  requested: number,
  propSchema: unknown
): number {
  let value = Math.max(1, Math.floor(requested));
  if (propSchema && typeof propSchema === "object") {
    const schema = propSchema as {
      minimum?: number;
      maximum?: number;
      exclusiveMaximum?: number;
    };
    if (typeof schema.maximum === "number" && Number.isFinite(schema.maximum)) {
      value = Math.min(value, Math.max(1, Math.floor(schema.maximum)));
    }
    if (
      typeof schema.exclusiveMaximum === "number" &&
      Number.isFinite(schema.exclusiveMaximum)
    ) {
      value = Math.min(value, Math.max(1, Math.ceil(schema.exclusiveMaximum) - 1));
    }
    if (typeof schema.minimum === "number" && Number.isFinite(schema.minimum)) {
      value = Math.max(value, Math.ceil(schema.minimum));
    }
  }
  return value;
}

export interface WisprToolInfo {
  name: string;
  description: string | null;
  inputParams: string[];
  requiredParams: string[];
}

/**
 * Builds schema-aware arguments for Wispr Flow's `get_meeting` (or compatible) MCP tool.
 * Explicitly passes `view_transcript: {}` on the first chunk and `{ start_char }` on
 * subsequent chunks so Wispr Flow includes the verbatim transcript.
 */
export function buildGetMeetingArgs(params: {
  externalMeetingId: string;
  schemaProps: Record<string, unknown>;
  startChar: number | null;
  cursor: string | null;
}): Record<string, unknown> {
  const { externalMeetingId, schemaProps, startChar, cursor } = params;
  const args: Record<string, unknown> = {};

  if ("meeting_id" in schemaProps) args.meeting_id = externalMeetingId;
  else if ("meetingId" in schemaProps) args.meetingId = externalMeetingId;
  else if ("note_id" in schemaProps) args.note_id = externalMeetingId;
  else args.id = externalMeetingId;

  // Wispr Flow MCP requires `view_transcript: {}` (or `{ start_char }`) — or `true` if boolean — to include transcripts
  if ("view_transcript" in schemaProps) {
    const vtSchema = schemaProps.view_transcript as
      | { type?: string; properties?: Record<string, unknown> }
      | undefined;
    if (vtSchema?.type === "boolean") {
      args.view_transcript = true;
      if (startChar !== null && "start_char" in schemaProps) {
        args.start_char = startChar;
      }
    } else {
      args.view_transcript =
        startChar !== null ? { start_char: startChar } : {};
    }
  } else {
    if ("include_full_transcript" in schemaProps) {
      args.include_full_transcript = true;
    }
    if ("include_transcript" in schemaProps) {
      args.include_transcript = true;
    }
    if (startChar !== null && "start_char" in schemaProps) {
      args.start_char = startChar;
    }
  }

  if (cursor) {
    if ("next_cursor" in schemaProps) args.next_cursor = cursor;
    else if ("page_token" in schemaProps) args.page_token = cursor;
    else if ("cursor" in schemaProps) args.cursor = cursor;
  }

  return args;
}

/**
 * Extracts transcript text, summary, notes, and attendees from a single `get_meeting`
 * MCP tool response (either structured JSON or plain markdown/text).
 */
export function parseTranscriptPage(page: unknown): {
  transcriptChunk: string | null;
  summary: string | null;
  notes: string | null;
  attendees: string[];
  nextStartChar: number | null;
  nextCursor: string | null;
} {
  if (typeof page === "string") {
    const nextStartChar = extractStartCharOffset(page);
    const cleaned = stripTruncationMarker(page);
    return {
      transcriptChunk: cleaned || null,
      summary: null,
      notes: null,
      attendees: [],
      nextStartChar,
      nextCursor: null,
    };
  }

  if (!page || typeof page !== "object") {
    return {
      transcriptChunk: null,
      summary: null,
      notes: null,
      attendees: [],
      nextStartChar: null,
      nextCursor: null,
    };
  }

  const rawObj = page as Record<string, unknown>;
  // Unwrap nested { meeting: {...} } / { data: { meeting: {...} } } / { result: {...} } wrappers if present
  const unwrapMeetingObj = (candidate: Record<string, unknown>): Record<string, unknown> => {
    if (
      candidate.transcript !== undefined ||
      candidate.transcript_text !== undefined ||
      candidate.full_transcript !== undefined ||
      candidate.summary !== undefined ||
      candidate.notes !== undefined ||
      candidate.meeting_notes !== undefined ||
      candidate.segments !== undefined ||
      candidate.utterances !== undefined
    ) {
      return candidate;
    }
    for (const key of ["meeting", "data", "result"]) {
      const nested = candidate[key];
      if (nested && typeof nested === "object" && !Array.isArray(nested)) {
        return unwrapMeetingObj(nested as Record<string, unknown>);
      }
    }
    return candidate;
  };
  const obj = unwrapMeetingObj(rawObj);

  const nextStartChar = extractStartCharOffset(obj) ?? extractStartCharOffset(rawObj);
  let transcriptChunk: string | null = null;

  const rawTranscript =
    obj.transcript ??
    obj.transcript_text ??
    obj.full_transcript ??
    obj.verbatim_transcript;

  if (typeof rawTranscript === "string" && rawTranscript.trim()) {
    transcriptChunk = stripTruncationMarker(rawTranscript);
  } else if (Array.isArray(rawTranscript)) {
    transcriptChunk = formatTranscriptSegments(rawTranscript);
  } else if (rawTranscript && typeof rawTranscript === "object") {
    const tObj = rawTranscript as Record<string, unknown>;
    if (typeof tObj.text === "string" && tObj.text.trim()) {
      transcriptChunk = stripTruncationMarker(tObj.text);
    } else if (typeof tObj.content === "string" && tObj.content.trim()) {
      transcriptChunk = stripTruncationMarker(tObj.content);
    } else if (Array.isArray(tObj.segments)) {
      transcriptChunk = formatTranscriptSegments(tObj.segments);
    } else if (Array.isArray(tObj.utterances)) {
      transcriptChunk = formatTranscriptSegments(tObj.utterances);
    }
  } else if (Array.isArray(obj.segments)) {
    transcriptChunk = formatTranscriptSegments(obj.segments);
  } else if (Array.isArray(obj.utterances)) {
    transcriptChunk = formatTranscriptSegments(obj.utterances);
  }

  const rawSummary = obj.summary ?? obj.ai_summary ?? obj.overview;
  const summary =
    typeof rawSummary === "string" && rawSummary.trim()
      ? rawSummary.trim()
      : null;
  const rawNotes =
    obj.notes ??
    obj.meeting_notes ??
    obj.ai_notes ??
    obj.formatted_notes ??
    obj.content ??
    obj.markdown ??
    obj.body ??
    obj.text;
  const notes =
    typeof rawNotes === "string" && rawNotes.trim()
      ? stripTruncationMarker(rawNotes)
      : null;
  const attendees = normalizeAttendeesList(obj.attendees ?? obj.participants);

  const nextCursor =
    (typeof obj.next_cursor === "string" && obj.next_cursor) ||
    (typeof obj.nextCursor === "string" && obj.nextCursor) ||
    (typeof obj.nextPageToken === "string" && obj.nextPageToken) ||
    null;

  return {
    transcriptChunk: transcriptChunk || null,
    summary,
    notes,
    attendees,
    nextStartChar,
    nextCursor,
  };
}

function formatTranscriptSegments(segments: unknown[]): string | null {
  const formatted = segments
    .map((seg) => {
      if (typeof seg === "string") return seg.trim();
      if (seg && typeof seg === "object") {
        const s = seg as Record<string, unknown>;
        const speaker = s.speaker ? `${String(s.speaker)}: ` : "";
        return `${speaker}${String(s.text ?? s.content ?? "")}`.trim();
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
  return formatted || null;
}

export class WisprFlowMcpClient implements WisprMeetingProvider {
  public readonly providerName = "wispr_flow" as const;
  private readonly accessToken: string;
  private readonly endpoint: string;

  constructor(accessToken: string, endpoint: string = WISPR_FLOW_MCP_ENDPOINT) {
    this.accessToken = accessToken;
    this.endpoint = endpoint;
  }

  private async withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(
      { name: "meetflow", version: "1.0.0" },
      { capabilities: {} }
    );
    const transport = new StreamableHTTPClientTransport(new URL(this.endpoint), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      },
    });

    await client.connect(transport);
    try {
      return await fn(client);
    } finally {
      await client.close().catch(() => {});
    }
  }

  private async callReadOnlyTool(
    client: Client,
    name: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    assertReadOnlyTool(name);
    const result = await client.callTool({ name, arguments: args });
    if (result && typeof result === "object" && (result as { isError?: boolean }).isError) {
      throw new Error(
        `Wispr Flow MCP tool "${name}" failed: ${extractMcpErrorText(result)}`
      );
    }
    return parseMcpToolContent(result);
  }

  /**
   * Opens a live MCP session and lists available read-only tools to verify
   * that the user's OAuth authorization is active and accepted by Wispr Flow.
   */
  async verifyConnection(): Promise<{
    ok: boolean;
    tools: string[];
    toolDetails: WisprToolInfo[];
    error: string | null;
  }> {
    try {
      const toolDetails = await this.withClient(async (client) => {
        const res = await client.listTools();
        return res.tools
          .filter((t) => !isForbiddenMutationTool(t.name))
          .map((t) => {
            const schema = t.inputSchema as
              | { properties?: Record<string, unknown>; required?: string[] }
              | undefined;
            return {
              name: t.name,
              description: t.description ?? null,
              inputParams: Object.keys(schema?.properties ?? {}),
              requiredParams: Array.isArray(schema?.required)
                ? schema.required
                : [],
            };
          });
      });
      return {
        ok: true,
        tools: toolDetails.map((t) => t.name),
        toolDetails,
        error: null,
      };
    } catch (err) {
      return {
        ok: false,
        tools: [],
        toolDetails: [],
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect to Wispr Flow MCP server.",
      };
    }
  }

  async listRecentMeetings(options?: {
    sinceIso?: string;
    limit?: number;
  }): Promise<WisprRemoteMeeting[]> {
    const { meetings } = await this.listRecentMeetingsWithDiagnostics(options);
    return meetings;
  }

  async listRecentMeetingsWithDiagnostics(options?: {
    sinceIso?: string;
    limit?: number;
  }): Promise<{
    meetings: WisprRemoteMeeting[];
    toolName: string;
    toolParams: string[];
    requiredParams: string[];
    attempts: Array<{
      args: Record<string, unknown>;
      parsedCount: number;
      error: string | null;
      rawPreview: string | null;
    }>;
  }> {
    return this.withClient(async (client) => {
      const { tools } = await client.listTools();
      const readOnlyTools = tools.filter(
        (t) => !isForbiddenMutationTool(t.name)
      );

      // Prefer Wispr Flow's `search_meetings` / `list_meetings` / `get_meetings`
      // and explicitly avoid upcoming-meeting or calendar-only tools.
      const listTool =
        readOnlyTools.find((t) => /^search_meetings$/i.test(t.name)) ||
        readOnlyTools.find((t) =>
          /(?:^|_)(?:list|get|recent|search)_meetings$/i.test(t.name)
        ) ||
        readOnlyTools.find(
          (t) =>
            /list.*meeting|get.*meetings|recent.*meeting|search.*meeting/i.test(
              t.name
            ) && !/upcoming|series|calendar/i.test(t.name)
        ) ||
        readOnlyTools.find(
          (t) =>
            /meeting/i.test(t.name) &&
            !/upcoming|series|calendar|share_link/i.test(t.name)
        );

      if (!listTool) {
        throw new Error(
          `No read-only meeting listing tool was advertised by Wispr Flow MCP (available tools: ${readOnlyTools.map((t) => t.name).join(", ") || "none"}).`
        );
      }

      const schema = listTool.inputSchema as
        | { properties?: Record<string, unknown>; required?: string[] }
        | undefined;
      const schemaProps = schema?.properties ?? {};
      const requiredProps = new Set(
        Array.isArray(schema?.required) ? schema.required : []
      );
      const propNames = Object.keys(schemaProps);

      const limitKey =
        "limit" in schemaProps
          ? "limit"
          : "page_size" in schemaProps
            ? "page_size"
            : "max_results" in schemaProps
              ? "max_results"
              : "count" in schemaProps
                ? "count"
                : null;
      const requestedLimit = options?.limit ?? 25;
      const clampedLimit = limitKey
        ? clampLimitToSchema(requestedLimit, schemaProps[limitKey])
        : requestedLimit;
      const baseArgs: Record<string, unknown> = {};
      if (limitKey) {
        baseArgs[limitKey] = clampedLimit;
      }

      const applyDateWindow = (
        target: Record<string, unknown>,
        sinceIso: string,
        untilIso?: string
      ) => {
        const sinceDate = sinceIso.slice(0, 10);
        const untilDate = (untilIso ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()).slice(0, 10);
        if ("since" in schemaProps) target.since = sinceIso;
        else if ("after" in schemaProps) target.after = sinceIso;
        else if ("started_after" in schemaProps) target.started_after = sinceIso;
        else if ("created_after" in schemaProps) target.created_after = sinceIso;
        else if ("start_date" in schemaProps) target.start_date = sinceDate;
        else if ("from_date" in schemaProps) target.from_date = sinceDate;
        else if ("date_from" in schemaProps) target.date_from = sinceDate;
        else if ("date_range" in schemaProps) {
          const drSchema = schemaProps.date_range as
            | { type?: string; properties?: Record<string, unknown> }
            | undefined;
          if (drSchema?.type === "object" || drSchema?.properties) {
            const drProps = drSchema.properties ?? {};
            const drObj: Record<string, unknown> = {};
            if ("start" in drProps) drObj.start = sinceDate;
            else if ("start_date" in drProps) drObj.start_date = sinceDate;
            else if ("from" in drProps) drObj.from = sinceDate;
            else if ("after" in drProps) drObj.after = sinceIso;
            if ("end" in drProps) drObj.end = untilDate;
            else if ("end_date" in drProps) drObj.end_date = untilDate;
            else if ("to" in drProps) drObj.to = untilDate;
            else if ("before" in drProps) drObj.before = untilIso ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
            target.date_range = Object.keys(drObj).length > 0 ? drObj : { start: sinceDate, end: untilDate };
          } else {
            target.date_range = `${sinceDate}..${untilDate}`;
          }
        }
        if (untilIso) {
          if ("end_date" in schemaProps) target.end_date = untilDate;
          else if ("to_date" in schemaProps) target.to_date = untilDate;
          else if ("date_to" in schemaProps) target.date_to = untilDate;
        }
      };

      // Build ordered candidate argument sets to handle Wispr Flow MCP's search_meetings
      // filter & limit requirements cleanly without silently returning 0 meetings.
      const candidateArgsList: Record<string, unknown>[] = [];
      const seenCandidateKeys = new Set<string>();
      const pushCandidate = (candidate: Record<string, unknown>) => {
        const key = JSON.stringify(candidate);
        if (!seenCandidateKeys.has(key)) {
          seenCandidateKeys.add(key);
          candidateArgsList.push(candidate);
        }
      };

      const addCandidatesForBase = (argsBase: Record<string, unknown>) => {
        // Attempt A: default args (with explicit sinceIso if provided, and query="" only if required)
        const a1: Record<string, unknown> = { ...argsBase };
        if (options?.sinceIso) {
          applyDateWindow(a1, options.sinceIso);
        }
        if (requiredProps.has("query") && !("query" in a1)) {
          a1.query = "";
        }
        pushCandidate(a1);

        // Attempt B: 30-day lookback date window (handles search_meetings requiring a date filter)
        const thirtyDaysAgoIso = new Date(
          Date.now() - 30 * 24 * 60 * 60 * 1000
        ).toISOString();
        const a2: Record<string, unknown> = { ...argsBase };
        applyDateWindow(a2, options?.sinceIso ?? thirtyDaysAgoIso);
        if (requiredProps.has("query")) {
          a2.query = "";
        }
        pushCandidate(a2);

        // Attempt C: broad semantic query when `query` is supported and prior attempts returned 0
        if ("query" in schemaProps) {
          const a3: Record<string, unknown> = {
            ...argsBase,
            query: "meeting",
          };
          if (options?.sinceIso) {
            applyDateWindow(a3, options.sinceIso);
          }
          pushCandidate(a3);
        }
      };

      addCandidatesForBase(baseArgs);

      // Fallback: if the server has an undocumented limit cap (e.g. max 10 or 20) where
      // Verify's limit=5 succeeds but Sync's limit=25 fails or returns 0, retry with limit=5
      // and with no limit parameter.
      if (limitKey && clampedLimit > 5) {
        addCandidatesForBase({ [limitKey]: 5 });
        addCandidatesForBase({});
      } else if (limitKey) {
        addCandidatesForBase({});
      }

      const attempts: Array<{
        args: Record<string, unknown>;
        parsedCount: number;
        error: string | null;
        rawPreview: string | null;
      }> = [];
      let lastError: Error | null = null;

      for (const candidateArgs of candidateArgsList) {
        try {
          const payload = await this.callReadOnlyTool(
            client,
            listTool.name,
            candidateArgs
          );
          const parsed = extractMeetingsFromPayload(payload);
          const rawPreview =
            typeof payload === "string"
              ? payload.slice(0, 300)
              : payload !== null && payload !== undefined
                ? JSON.stringify(payload).slice(0, 300)
                : null;
          attempts.push({
            args: candidateArgs,
            parsedCount: parsed.length,
            error: null,
            rawPreview,
          });
          if (parsed.length > 0) {
            return {
              meetings: parsed,
              toolName: listTool.name,
              toolParams: propNames,
              requiredParams: Array.from(requiredProps),
              attempts,
            };
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          lastError = err instanceof Error ? err : new Error(msg);
          attempts.push({
            args: candidateArgs,
            parsedCount: 0,
            error: msg,
            rawPreview: null,
          });
        }
      }

      // If every single attempt threw an error, surface the last error instead of silently returning 0
      if (attempts.length > 0 && attempts.every((a) => a.error !== null) && lastError) {
        throw lastError;
      }

      return {
        meetings: [],
        toolName: listTool.name,
        toolParams: propNames,
        requiredParams: Array.from(requiredProps),
        attempts,
      };
    });
  }

  /**
   * Explicitly requests the full transcript for a meeting via Wispr Flow's `get_meeting`
   * tool (`view_transcript: {}`), following both `start_char` character-offset chunks
   * and cursor pagination until the complete transcript is retrieved.
   */
  async getFullTranscript(externalMeetingId: string): Promise<{
    transcript: string | null;
    summary: string | null;
    notes: string | null;
    attendees: string[];
    pagesFetched: number;
  }> {
    return this.withClient(async (client) => {
      const { tools } = await client.listTools();
      const readOnlyTools = tools.filter(
        (t) => !isForbiddenMutationTool(t.name)
      );

      // Prefer Wispr Flow's `get_meeting` (which supports `view_transcript`) or
      // a dedicated transcript tool; avoid `get_meeting_by_calendar_id`,
      // `get_upcoming_meeting`, and `get_scratchpad_note`.
      const transcriptTool =
        readOnlyTools.find((t) => /(?:^|_)get_meeting$/i.test(t.name)) ||
        readOnlyTools.find((t) => /transcript/i.test(t.name)) ||
        readOnlyTools.find(
          (t) =>
            /get.*meeting|meeting.*detail/i.test(t.name) &&
            !/calendar|upcoming|series/i.test(t.name)
        );

      if (!transcriptTool) {
        return {
          transcript: null,
          summary: null,
          notes: null,
          attendees: [],
          pagesFetched: 0,
        };
      }

      const schemaProps =
        (
          transcriptTool.inputSchema as
            | { properties?: Record<string, unknown> }
            | undefined
        )?.properties ?? {};

      const chunks: string[] = [];
      let summary: string | null = null;
      let notes: string | null = null;
      let attendees: string[] = [];
      let cursor: string | null = null;
      let startChar: number | null = null;
      let pagesFetched = 0;
      const MAX_PAGES = 25;

      while (pagesFetched < MAX_PAGES) {
        const args = buildGetMeetingArgs({
          externalMeetingId,
          schemaProps,
          startChar,
          cursor,
        });

        let page: unknown;
        try {
          page = await this.callReadOnlyTool(
            client,
            transcriptTool.name,
            args
          );
        } catch (err) {
          // If the server rejects `view_transcript` on page 1, retry with just the meeting ID
          if (pagesFetched === 0 && "view_transcript" in args) {
            const fallbackArgs = { ...args };
            delete fallbackArgs.view_transcript;
            page = await this.callReadOnlyTool(
              client,
              transcriptTool.name,
              fallbackArgs
            );
          } else {
            throw err;
          }
        }
        pagesFetched++;

        const parsed = parseTranscriptPage(page);

        if (parsed.transcriptChunk) {
          // Avoid duplicating identical chunks if the server repeats a page
          if (chunks[chunks.length - 1] !== parsed.transcriptChunk) {
            chunks.push(parsed.transcriptChunk);
          }
        }
        if (!summary && parsed.summary) summary = parsed.summary;
        if (!notes && parsed.notes) notes = parsed.notes;
        if (attendees.length === 0 && parsed.attendees.length > 0) {
          attendees = parsed.attendees;
        }

        // Continue with Wispr Flow `start_char` offset pagination when present
        if (
          parsed.nextStartChar !== null &&
          (startChar === null || parsed.nextStartChar > startChar)
        ) {
          startChar = parsed.nextStartChar;
          continue;
        }

        // Otherwise continue with cursor pagination when present
        if (parsed.nextCursor && parsed.nextCursor !== cursor) {
          cursor = parsed.nextCursor;
          continue;
        }

        break;
      }

      return {
        transcript: chunks.length > 0 ? chunks.join("\n") : null,
        summary,
        notes,
        attendees,
        pagesFetched,
      };
    });
  }
}

// ---------------------------------------------------------------------------
// Fixture Provider (used exclusively in automated Vitest unit tests)
// ---------------------------------------------------------------------------

export function createDemoWisprProvider(
  customMeetings?: WisprRemoteMeeting[]
): WisprMeetingProvider {
  const defaultMeetings: WisprRemoteMeeting[] = customMeetings ?? [];

  return {
    providerName: "wispr_flow_demo",
    async listRecentMeetings() {
      return defaultMeetings;
    },
    async getFullTranscript(externalMeetingId: string) {
      const found = defaultMeetings.find(
        (m) => m.externalId === externalMeetingId
      );
      return {
        transcript: found?.transcript ?? null,
        summary: found?.summary ?? null,
        notes: found?.notes ?? null,
        attendees: found?.attendees ?? [],
        pagesFetched: found?.transcript ? 1 : 0,
      };
    },
  };
}
