"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import type {
  SyncHistoryRecord,
  UserSettings,
  WisprConnectionPublicStatus,
} from "@/types/meetflow";

interface SettingsViewProps {
  settings: UserSettings;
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
  const [testingWispr, setTestingWispr] = useState(false);
  const [wisprError, setWisprError] = useState<string | null>(null);
  const [wisprTestSummary, setWisprTestSummary] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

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
    loadWisprAndSync();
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
    try {
      const res = await fetch("/api/wispr/test", { method: "POST" });
      const data = await res.json();
      if (data.status) setWisprStatus(data.status);
      if (!res.ok || !data.ok) {
        const msg = data.error || "Wispr Flow MCP connection test failed.";
        setWisprError(msg);
        onToast(msg, "error");
        return;
      }
      const toolsCount = Array.isArray(data.tools) ? data.tools.length : 0;
      const meetingsNote =
        typeof data.recentMeetingsCount === "number"
          ? ` Found ${data.recentMeetingsCount} recent meeting(s).`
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
        onToast("Disconnected and revoked Wispr Flow session.", "info");
      }
    } finally {
      setDisconnectingWispr(false);
    }
  }

  async function handleRunSync() {
    setSyncing(true);
    setWisprError(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Meeting sync failed.";
        setWisprError(msg);
        onToast(msg, "error");
        return;
      }
      const rec = data.syncRecord as SyncHistoryRecord;
      onToast(
        `Sync complete: ${rec.meetingsProcessed} processed, ${rec.tasksCreated} tasks created, ${rec.meetingsSkippedDuplicate} skipped as duplicates, ${rec.meetingsPendingTranscript} awaiting transcript.`,
        rec.status === "failed" ? "error" : "success"
      );
      await loadWisprAndSync();
      await onSyncCompleted();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Meeting sync failed.";
      setWisprError(msg);
      onToast(msg, "error");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings & Integrations
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Configure Wispr Flow MCP synchronization, Gemini models, timezone,
          daily rollover schedule, and notifications.
        </p>
      </div>

      {/* Wispr Flow MCP Connection Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Wispr Flow Remote MCP Integration
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  wisprStatus?.connected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {wisprStatus?.connected ? "Connected" : "Not Connected"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Official read-only MCP endpoint:{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                {wisprStatus?.endpoint ?? "https://api.wisprflow.ai/connect/mcp"}
              </code>
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Browser-based OAuth 2.1 + PKCE discovered directly from Wispr Flow. No API keys or manual client credentials required. Strictly read-only.
            </p>
            {wisprStatus?.connected && wisprStatus.availableTools.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                <span className="font-medium text-slate-500">Read-only MCP tools:</span>
                {wisprStatus.availableTools.map((tool) => (
                  <span
                    key={tool}
                    className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            )}
            {(wisprError || wisprStatus?.lastError) && (
              <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {wisprError || wisprStatus?.lastError}
              </div>
            )}
            {wisprTestSummary && (
              <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {wisprTestSummary}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wisprStatus?.connected ? (
              <>
                <button
                  type="button"
                  onClick={handleRunSync}
                  disabled={syncing}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Sync Meetings
                </button>
                <button
                  type="button"
                  onClick={handleTestWispr}
                  disabled={testingWispr}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {testingWispr ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  Test Connection
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectWispr}
                  disabled={disconnectingWispr}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnectWispr}
                disabled={connectingWispr}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {connectingWispr ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                Connect Wispr Flow
              </button>
            )}
          </div>
        </div>

        {/* Sync History Table */}
        {syncHistory.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Recent Synchronization Runs
            </h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-400">
                    <th className="py-1.5 pr-3">Time</th>
                    <th className="py-1.5 pr-3">Provider</th>
                    <th className="py-1.5 pr-3">Status</th>
                    <th className="py-1.5 pr-3">Processed</th>
                    <th className="py-1.5 pr-3">Pending</th>
                    <th className="py-1.5 pr-3">Skipped</th>
                    <th className="py-1.5">Tasks / Commitments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {syncHistory.slice(0, 5).map((run) => (
                    <tr key={run.id} className="text-slate-700">
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {run.completedAt.replace("T", " ").slice(0, 16)}
                      </td>
                      <td className="py-2 pr-3">{run.provider}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            run.status === "success"
                              ? "bg-emerald-100 text-emerald-700"
                              : run.status === "partial"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3">{run.meetingsProcessed}</td>
                      <td className="py-2 pr-3">{run.meetingsPendingTranscript}</td>
                      <td className="py-2 pr-3">{run.meetingsSkippedDuplicate}</td>
                      <td className="py-2">
                        {run.tasksCreated} / {run.commitmentsCreated}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Main Settings Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Identity & Timezone */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Your Name (&ldquo;Me&rdquo; for Action Items &amp; Commitments)
            </label>
            <input
              type="text"
              value={form.userIdentity}
              onChange={(e) =>
                setForm({ ...form, userIdentity: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Timezone (Default: Asia/Kolkata)
            </label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          {/* Gemini Models */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Cpu className="h-3.5 w-3.5 text-indigo-500" />
              Primary Gemini Model
            </label>
            <input
              type="text"
              value={form.primaryModel}
              onChange={(e) =>
                setForm({ ...form, primaryModel: e.target.value })
              }
              placeholder="gemini-3.8-flash"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Fallback Gemini Model
            </label>
            <input
              type="text"
              value={form.fallbackModel}
              onChange={(e) =>
                setForm({ ...form, fallbackModel: e.target.value })
              }
              placeholder="gemini-3.7-flash"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Rollover & Sync Schedule */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Daily Rollover Time (24h, in configured timezone)
            </label>
            <input
              type="time"
              value={form.dailyRolloverTime}
              onChange={(e) =>
                setForm({ ...form, dailyRolloverTime: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={form.autoRolloverEnabled}
                onChange={(e) =>
                  setForm({ ...form, autoRolloverEnabled: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              Automatically roll over unfinished personal tasks after rollover time
            </label>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Meeting Sync Polling Interval (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.syncIntervalMinutes}
              onChange={(e) =>
                setForm({
                  ...form,
                  syncIntervalMinutes: Math.max(
                    5,
                    Number(e.target.value) || 15
                  ),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={form.syncEnabled}
                onChange={(e) =>
                  setForm({ ...form, syncEnabled: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              Enable automatic background meeting & transcript sync when Wispr Flow is connected
            </label>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="border-t border-slate-100 pt-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Bell className="h-3.5 w-3.5" />
            Notification Preferences
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                ["overdueAlerts", "Overdue task deadline alerts"],
                ["commitmentReminders", "Approaching commitment deadline reminders"],
                ["syncNotifications", "Wispr Flow meeting sync notifications"],
                ["rolloverSummary", "Daily rollover summary toasts"],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={form.notifications[key]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      notifications: {
                        ...form.notifications,
                        [key]: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
}
