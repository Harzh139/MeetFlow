"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Cpu,
  Crown,
  Database,
  ExternalLink,
  Link2,
  Loader2,
  Moon,
  Palette,
  Play,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sun,
  Trophy,
  Unlink,
  User,
} from "lucide-react";
import type {
  ArenaMode,
  LegendsCorner,
  ManagerPersonality,
  SyncHistoryRecord,
  SystemStatus,
  ThemePreference,
  UserSettings,
  WisprConnectionPublicStatus,
} from "@/types/meetflow";
import {
  ARENA_MODE_LIST,
  MANAGER_PERSONALITIES,
} from "@/lib/arena-theme";
import {
  cornerToArenaMode,
  cornerToManagerPersonality,
  LEGENDS_CORNER_OPTIONS,
} from "@/lib/legends";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface SettingsViewProps {
  settings: UserSettings;
  systemStatus: SystemStatus;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onSyncCompleted: () => Promise<void>;
  onToast: (text: string, tone?: "success" | "info" | "error") => void;
}

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function SettingsView({
  settings,
  systemStatus,
  onSaveSettings,
  onSyncCompleted,
  onToast,
}: SettingsViewProps) {
  const [form, setForm] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [wisprStatus, setWisprStatus] =
    useState<WisprConnectionPublicStatus | null>(null);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryRecord[]>([]);
  const [connectingWispr, setConnectingWispr] = useState(false);
  const [disconnectingWispr, setDisconnectingWispr] = useState(false);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);
  const [testingWispr, setTestingWispr] = useState(false);
  const [wisprError, setWisprError] = useState<string | null>(null);
  const [wisprTestSummary, setWisprTestSummary] = useState<string | null>(null);
  const [wisprDiagnostics, setWisprDiagnostics] = useState<{
    toolName: string;
    toolParams: string[];
    requiredParams: string[];
    attempts: Array<{
      args: Record<string, unknown>;
      parsedCount: number;
      error: string | null;
      rawPreview: string | null;
    }>;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);

  async function readJsonSafe(res: Response): Promise<Record<string, unknown>> {
    const text = await res.text();
    if (!text.trim()) return {};
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      const preview = text.trim().slice(0, 120);
      throw new Error(
        `Server returned a non-JSON response (HTTP ${res.status}): ${preview}`
      );
    }
  }

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function loadWisprAndSync() {
    const [wRes, sRes] = await Promise.all([
      fetch("/api/wispr/status", { cache: "no-store" }),
      fetch("/api/sync", { cache: "no-store" }),
    ]);
    if (wRes.ok) {
      const data = await wRes.json();
      setWisprStatus(data.status);
    }
    if (sRes.ok) {
      const data = await sRes.json();
      setSyncHistory(data.history ?? []);
    }
  }

  useEffect(() => {
    void loadWisprAndSync();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(form);
    } finally {
      setSaving(false);
    }
  }

  async function handleThemeChange(theme: ThemePreference) {
    setForm((prev) => ({ ...prev, theme }));
    await onSaveSettings({ theme });
  }

  async function handleArenaModeChange(arenaMode: ArenaMode) {
    const modeCfg = ARENA_MODE_LIST.find((m) => m.id === arenaMode);
    const nextPersonality = modeCfg?.defaultPersonality ?? form.aiPersonality;
    setForm((prev) => ({
      ...prev,
      arenaMode,
      aiPersonality: nextPersonality,
    }));
    await onSaveSettings({
      arenaMode,
      aiPersonality: nextPersonality,
    });
  }

  async function handlePersonalityChange(aiPersonality: ManagerPersonality) {
    setForm((prev) => ({ ...prev, aiPersonality }));
    await onSaveSettings({ aiPersonality });
  }

  async function handleLegendsCornerChange(legendsCorner: LegendsCorner) {
    const nextPersonality = cornerToManagerPersonality(legendsCorner);
    const nextMode = cornerToArenaMode(legendsCorner);
    setForm((prev) => ({
      ...prev,
      legendsCorner,
      aiPersonality: nextPersonality,
      arenaMode: nextMode,
    }));
    await onSaveSettings({
      legendsCorner,
      aiPersonality: nextPersonality,
      arenaMode: nextMode,
    });
  }

  async function handleDailyEntranceToggle(dailyEntranceEnabled: boolean) {
    setForm((prev) => ({ ...prev, dailyEntranceEnabled }));
    await onSaveSettings({ dailyEntranceEnabled });
  }

  async function handleConnectWispr() {
    setConnectingWispr(true);
    setWisprError(null);
    setWisprTestSummary(null);
    try {
      const res = await fetch("/api/wispr/connect", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data.error || "Unable to start Wispr Flow browser authorization.";
        setWisprError(msg);
        onToast(msg, "error");
        return;
      }
      if (data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to connect Wispr Flow.";
      setWisprError(msg);
      onToast(msg, "error");
    } finally {
      setConnectingWispr(false);
    }
  }

  async function handleTestWispr() {
    setTestingWispr(true);
    setWisprError(null);
    setWisprTestSummary(null);
    setWisprDiagnostics(null);
    try {
      const res = await fetch("/api/wispr/test", { method: "POST" });
      const data = await res.json();
      if (data.status) setWisprStatus(data.status);
      if (data.listDiagnostics) setWisprDiagnostics(data.listDiagnostics);
      if (!res.ok || !data.ok) {
        const msg = data.error || "Wispr Flow MCP connection test failed.";
        setWisprError(msg);
        onToast(msg, "error");
        return;
      }
      const toolsCount = Array.isArray(data.tools) ? data.tools.length : 0;
      const sampleNote =
        Array.isArray(data.meetingSampleTitles) && data.meetingSampleTitles.length > 0
          ? ` (${data.meetingSampleTitles.slice(0, 3).join(", ")})`
          : "";
      const meetingsNote =
        typeof data.recentMeetingsCount === "number"
          ? ` Found ${data.recentMeetingsCount} recent meeting(s)${sampleNote}.`
          : data.warning
            ? ` Note: ${data.warning}`
            : "";
      const summary = `Verified live MCP session (${toolsCount} read-only tool${toolsCount === 1 ? "" : "s"}).${meetingsNote}`;
      setWisprTestSummary(summary);
      onToast(summary, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Connection test failed.";
      setWisprError(msg);
      onToast(msg, "error");
    } finally {
      setTestingWispr(false);
    }
  }

  async function handleDisconnectWispr() {
    setDisconnectingWispr(true);
    setWisprError(null);
    setWisprTestSummary(null);
    try {
      const res = await fetch("/api/wispr/disconnect", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setWisprStatus(data.status);
        setConfirmDisconnectOpen(false);
        await onSyncCompleted();
        onToast("Disconnected and revoked Wispr Flow session.", "info");
      }
    } finally {
      setDisconnectingWispr(false);
    }
  }

  async function handleRunSync() {
    setSyncing(true);
    setWisprError(null);
    setSyncProgress("Checking Wispr Flow meetings...");
    try {
      let totalProcessed = 0;
      let totalTasksCreated = 0;
      let lastChecked = 0;
      let lastSkippedDuplicate = 0;
      let lastPending = 0;
      let lastActiveSkipped = 0;
      let remaining = 0;
      let lastStatus: SyncHistoryRecord["status"] = "success";
      let lastErrorMessage: string | null = null;

      const MAX_BATCHES = 12;
      for (let batch = 1; batch <= MAX_BATCHES; batch++) {
        const res = await fetch("/api/sync", { method: "POST" });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg =
            (typeof data.error === "string" && data.error) ||
            "Meeting sync failed.";
          setWisprError(msg);
          onToast(msg, "error");
          return;
        }
        const rec = data.syncRecord as SyncHistoryRecord;
        if (data.listDiagnostics) {
          setWisprDiagnostics(
            data.listDiagnostics as NonNullable<typeof wisprDiagnostics>
          );
        }
        lastChecked = rec.meetingsChecked;
        lastSkippedDuplicate = rec.meetingsSkippedDuplicate;
        lastPending = rec.meetingsPendingTranscript;
        lastActiveSkipped = Array.isArray(data.skippedActiveIds)
          ? data.skippedActiveIds.length
          : 0;
        totalProcessed += rec.meetingsProcessed;
        totalTasksCreated += rec.tasksCreated;
        lastStatus = rec.status;
        if (rec.errorMessage) {
          lastErrorMessage = rec.errorMessage;
          setWisprError(rec.errorMessage);
        }
        remaining =
          typeof data.remainingUnprocessedCount === "number"
            ? data.remainingUnprocessedCount
            : 0;

        await loadWisprAndSync();
        await onSyncCompleted();

        if (rec.status === "failed" || remaining <= 0 || rec.meetingsProcessed === 0) {
          break;
        }
        setSyncProgress(
          `Synced ${totalProcessed} meeting${totalProcessed === 1 ? "" : "s"} (${remaining} remaining)...`
        );
      }

      const pendingNote =
        lastPending > 0 ? `, ${lastPending} pending transcript` : "";
      const activeNote =
        lastActiveSkipped > 0 ? `, ${lastActiveSkipped} in progress` : "";
      const remainingNote =
        remaining > 0 ? `, ${remaining} more remaining (click Sync Now again)` : "";
      if (lastStatus === "failed" && lastErrorMessage) {
        onToast(`Sync failed: ${lastErrorMessage}`, "error");
      } else {
        onToast(
          `Sync complete: ${lastChecked} checked, ${totalProcessed} processed, ${totalTasksCreated} tasks created, ${lastSkippedDuplicate} skipped${pendingNote}${activeNote}${remainingNote}.`,
          lastStatus === "failed" ? "error" : "success"
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Meeting sync failed.";
      setWisprError(msg);
      onToast(msg, "error");
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--mf-accent-text)]">
          Control Room · Experience Modes &amp; Configuration
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--mf-text)]">
          Control Room
        </h1>
        <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
          Switch between the four Champions&apos; Arena experience modes, configure The Manager AI personality, and manage integrations.
        </p>
      </div>

      {/* SECTION 1: CHAMPIONS' ARENA EXPERIENCE MODES */}
      <section className="mf-card p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--mf-accent-text)]" />
              <h2 className="text-base font-semibold text-[var(--mf-text)]">
                Experience Modes
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
              Choose your Arena atmosphere. Persists across web sessions and automatically themes the Desktop Companion orb.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => void handleThemeChange("dark")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                (form.theme ?? "dark") === "dark"
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> Dark
            </button>
            <button
              type="button"
              onClick={() => void handleThemeChange("light")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                form.theme === "light"
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" /> Light
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {ARENA_MODE_LIST.map((mode) => {
            const active = (form.arenaMode ?? "champions_arena") === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => void handleArenaModeChange(mode.id)}
                className={`rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] shadow-[var(--mf-shadow-glow)]"
                    : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] hover:border-[var(--mf-border-strong)] hover:bg-[var(--mf-surface-hover)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--mf-text)]">
                    {mode.name}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {mode.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="h-3.5 w-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
                  {mode.pillar}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {mode.description}
                </p>
                {active && (
                  <div className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Active Mode
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Choose Your Corner (The Legends' Lounge) */}
        <div className="border-t border-[var(--mf-border)] pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[var(--mf-accent-text)]" />
                <h3 className="text-sm font-semibold text-[var(--mf-text)]">
                  The Legends&apos; Lounge — Choose Your Corner
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-[var(--mf-text-muted)]">
                Select your preferred corner to influence AI communication personality and dashboard emphasis. Capabilities, permissions, and factual accuracy remain identical.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {LEGENDS_CORNER_OPTIONS.map((opt) => {
              const selected = (form.legendsCorner ?? "all_three") === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleLegendsCornerChange(opt.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] shadow-[var(--mf-shadow-glow)]"
                      : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] hover:border-[var(--mf-border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--mf-text)]">
                      {opt.label}
                    </span>
                    <div className="flex items-center gap-1">
                      {opt.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-2.5 w-2.5 rounded-full border border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mf-accent-text)]">
                    {opt.tagline}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--mf-text-secondary)]">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-[var(--mf-text)]">
                Optional Daily Entrance Experience
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
                Show the cinematic Legends&apos; Lounge welcome once per day (always skippable, never forced on every login).
              </p>
            </div>
            <input
              type="checkbox"
              checked={form.dailyEntranceEnabled ?? true}
              onChange={(e) => void handleDailyEntranceToggle(e.target.checked)}
              className="h-4 w-4 accent-[var(--mf-accent)]"
            />
          </label>
        </div>

        {/* AI Manager Personality Selector */}
        <div className="border-t border-[var(--mf-border)] pt-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--mf-text)]">
                The Manager — AI Assistant Personality
              </h3>
              <p className="mt-0.5 text-xs text-[var(--mf-text-muted)]">
                Changes communication style only — all four personalities use the exact same backend, database, tools, and factual grounding.
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {MANAGER_PERSONALITIES.map((p) => {
              const selected = (form.aiPersonality ?? "the_manager") === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handlePersonalityChange(p.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)]"
                      : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] hover:border-[var(--mf-border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--mf-text)]">
                      {p.name}
                    </span>
                    <span className="text-[10px] font-medium text-[var(--mf-text-muted)]">
                      {p.subtitle}
                    </span>
                  </div>
                  <p className="mt-2 text-xs italic leading-relaxed text-[var(--mf-text-secondary)]">
                    &ldquo;{p.sampleQuote}&rdquo;
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 2: INTEGRATIONS */}
      <section className="mf-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-[var(--mf-accent-text)]" />
          <h2 className="text-base font-semibold text-[var(--mf-text)]">
            Integrations
          </h2>
        </div>

        {/* Status Grid: Gemini & Supabase (never expose secrets) */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                <Cpu className="h-4 w-4 text-[var(--mf-accent-text)]" />
                Gemini AI Engine
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  systemStatus.hasGeminiApiKey && !systemStatus.mockModeEnabled
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-amber-500/15 text-amber-300"
                }`}
              >
                {systemStatus.hasGeminiApiKey && !systemStatus.mockModeEnabled
                  ? "Configured"
                  : "Mock / Unconfigured"}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
              Model:{" "}
              <code className="font-mono text-[var(--mf-text-secondary)]">
                {systemStatus.configuredModel}
              </code>
              {systemStatus.fallbackModel
                ? ` · Fallback: ${systemStatus.fallbackModel}`
                : ""}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                <Database className="h-4 w-4 text-sky-400" />
                Database Storage
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  systemStatus.storageBackend === "supabase"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-sky-500/15 text-sky-300"
                }`}
              >
                {systemStatus.storageBackend === "supabase"
                  ? "Supabase Connected"
                  : "Local JSON Store"}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
              Credentials stay strictly server-side and are never sent to the browser.
            </p>
          </div>
        </div>

        {/* Wispr Flow Remote MCP Card */}
        <div className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--mf-text)]">
                  Wispr Flow Remote MCP
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    wisprStatus?.connected
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-500/15 text-zinc-400"
                  }`}
                >
                  {wisprStatus?.connected ? "Connected" : "Not Connected"}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--mf-text-muted)]">
                OAuth 2.1 + PKCE (S256) · Dynamic Client Registration · Public client · Scopes:{" "}
                <code className="font-mono text-[var(--mf-text-secondary)]">
                  openid offline_access
                </code>
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Tokens are stored server-side only and never exposed to frontend code.
              </p>
              {wisprStatus?.connected && wisprStatus.lastSyncAt && (
                <p className="mt-1.5 text-[11px] text-[var(--mf-text-muted)]">
                  Last sync: {new Date(wisprStatus.lastSyncAt).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!wisprStatus?.connected ? (
                <button
                  type="button"
                  onClick={handleConnectWispr}
                  disabled={connectingWispr}
                  className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {connectingWispr ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  Connect Wispr Flow
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRunSync}
                    disabled={syncing}
                    className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {syncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={handleTestWispr}
                    disabled={testingWispr}
                    className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
                  >
                    {testingWispr ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={handleConnectWispr}
                    disabled={connectingWispr}
                    className="mf-btn-secondary px-3 py-2 text-xs font-medium"
                  >
                    Reconnect
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnectOpen(true)}
                    disabled={disconnectingWispr}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>

          {syncProgress && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-3.5 py-2 text-xs text-[var(--mf-accent-text)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              {syncProgress}
            </div>
          )}
          {wisprTestSummary && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {wisprTestSummary}
            </div>
          )}
          {wisprDiagnostics && (
            <details className="mt-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg)] px-3.5 py-2.5 text-xs text-[var(--mf-text-secondary)]">
              <summary className="cursor-pointer font-medium text-[var(--mf-text)]">
                MCP Diagnostics ({wisprDiagnostics.toolName} · params:{" "}
                {wisprDiagnostics.toolParams.join(", ") || "none"})
              </summary>
              <div className="mt-2 space-y-2 font-mono text-[11px]">
                {wisprDiagnostics.attempts.map((a, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-2"
                  >
                    <div>
                      Attempt #{idx + 1}: args={JSON.stringify(a.args)} →{" "}
                      <span className="font-semibold text-[var(--mf-text)]">
                        {a.parsedCount} parsed
                      </span>
                    </div>
                    {a.error && (
                      <div className="mt-1 text-rose-300">Error: {a.error}</div>
                    )}
                    {a.rawPreview && (
                      <div className="mt-1 break-all text-[var(--mf-text-muted)]">
                        Preview: {a.rawPreview}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
          {wisprError && (
            <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {wisprError}
            </div>
          )}

          {syncHistory.length > 0 && (
            <div className="mt-4 border-t border-[var(--mf-border)] pt-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mf-text-muted)]">
                Recent Sync History
              </div>
              <div className="mt-2 space-y-1.5">
                {syncHistory.slice(0, 4).map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mf-text-secondary)]"
                  >
                    <span>
                      {new Date(h.startedAt).toLocaleString()} ·{" "}
                      {h.meetingsChecked} checked, {h.meetingsProcessed} processed,{" "}
                      {h.tasksCreated} tasks
                      {h.meetingsPendingTranscript > 0
                        ? `, ${h.meetingsPendingTranscript} pending`
                        : ""}
                      {h.errorMessage ? ` · ${h.errorMessage}` : ""}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        h.status === "success"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : h.status === "partial"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {h.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: ACCOUNT, ROLLOVER, AI MODELS & OPTIONAL GAMIFICATION */}
      <form onSubmit={handleSubmit} className="mf-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-[var(--mf-accent-text)]" />
          <h2 className="text-base font-semibold text-[var(--mf-text)]">
            Account &amp; Workspace Preferences
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Display Name (&ldquo;Me&rdquo; identity for task assignment)
            </label>
            <input
              type="text"
              value={form.userIdentity}
              onChange={(e) =>
                setForm((p) => ({ ...p, userIdentity: e.target.value }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Timezone
            </label>
            <select
              value={form.timezone}
              onChange={(e) =>
                setForm((p) => ({ ...p, timezone: e.target.value }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Daily Rollover Time (24h)
            </label>
            <input
              type="time"
              value={form.dailyRolloverTime}
              onChange={(e) =>
                setForm((p) => ({ ...p, dailyRolloverTime: e.target.value }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Auto-Sync Interval (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.syncIntervalMinutes}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  syncIntervalMinutes: Math.max(5, Number(e.target.value) || 15),
                }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Primary Gemini Model
            </label>
            <input
              type="text"
              value={form.primaryModel}
              onChange={(e) =>
                setForm((p) => ({ ...p, primaryModel: e.target.value }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Fallback Gemini Model
            </label>
            <input
              type="text"
              value={form.fallbackModel}
              onChange={(e) =>
                setForm((p) => ({ ...p, fallbackModel: e.target.value }))
              }
              className="mf-input mt-1.5 w-full px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--mf-border)] pt-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3 text-xs">
            <span className="font-medium text-[var(--mf-text)]">
              Automatic Daily Task Rollover
            </span>
            <input
              type="checkbox"
              checked={form.autoRolloverEnabled}
              onChange={(e) =>
                setForm((p) => ({ ...p, autoRolloverEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3 text-xs">
            <span className="font-medium text-[var(--mf-text)]">
              Automatic Wispr Flow Sync
            </span>
            <input
              type="checkbox"
              checked={form.syncEnabled}
              onChange={(e) =>
                setForm((p) => ({ ...p, syncEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-[var(--mf-text)]">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              MeetFlow XP &amp; Achievements (Optional)
            </span>
            <input
              type="checkbox"
              checked={form.gamificationEnabled ?? true}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  gamificationEnabled: e.target.checked,
                }))
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-[var(--mf-text)]">
              <Bell className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
              Sync &amp; Rollover Notifications
            </span>
            <input
              type="checkbox"
              checked={form.notifications.syncNotifications}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  notifications: {
                    ...p.notifications,
                    syncNotifications: e.target.checked,
                    rolloverSummary: e.target.checked,
                  },
                }))
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Preferences
          </button>
        </div>
      </form>

      {/* SECTION 4: PRIVACY & DATA */}
      <section className="mf-card p-6">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-400" />
          <h2 className="text-base font-semibold text-[var(--mf-text)]">
            Privacy &amp; Data
          </h2>
        </div>
        <div className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
          <p>
            • All API keys (Gemini, Supabase service credentials) and Wispr Flow OAuth tokens remain strictly on the server and are never exposed to client code.
          </p>
          <p>
            • Wispr Flow MCP access is strictly read-only and uses OAuth 2.1 with PKCE (S256). You can revoke and disconnect your session at any time above.
          </p>
          <p>
            • Arcade fair-play sessions store only game IDs and server timestamps to enforce the rolling 2-hour break limit.
          </p>
        </div>
      </section>

      <ConfirmDialog
        open={confirmDisconnectOpen}
        title="Disconnect Wispr Flow?"
        description="This revokes your stored Wispr Flow OAuth session and stops automatic meeting syncing until you reconnect. Previously synced meetings and tasks remain safe."
        confirmLabel="Disconnect"
        danger
        loading={disconnectingWispr}
        onConfirm={handleDisconnectWispr}
        onCancel={() => setConfirmDisconnectOpen(false)}
      />
    </div>
  );
}
