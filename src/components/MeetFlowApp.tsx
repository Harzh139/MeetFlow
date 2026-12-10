"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  History,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  Sparkles,
  User,
  X,
} from "lucide-react";
import type {
  MeetingRecord,
  SystemStatus,
  TaskRecord,
} from "@/types/meetflow";
import { DashboardView } from "@/components/DashboardView";
import { AnalyzeMeetingView } from "@/components/AnalyzeMeetingView";
import { MeetingHistoryView } from "@/components/MeetingHistoryView";
import { RolloverView } from "@/components/RolloverView";

type ActiveTab = "dashboard" | "analyze" | "history" | "rollover";

interface ToastMessage {
  id: number;
  text: string;
  tone: "success" | "info" | "error";
}

export function MeetFlowApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("dashboard");
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    null
  );
  const [systemStatus, setSystemStatus] = useState<SystemStatus>({
    configuredModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.8-flash",
    hasGeminiApiKey: false,
    mockModeEnabled: true,
    storageBackend: "local-json",
    today: new Date().toISOString().slice(0, 10),
  });
  const [userIdentity, setUserIdentity] = useState("Harsh");
  const [loading, setLoading] = useState(true);
  const [rollingOver, setRollingOver] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage["tone"] = "success") => {
      const id = Date.now();
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
      }, 4500);
    },
    []
  );

  const fetchAllData = useCallback(async () => {
    try {
      const [statusRes, tasksRes, meetingsRes] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }),
        fetch("/api/tasks", { cache: "no-store" }),
        fetch("/api/meetings", { cache: "no-store" }),
      ]);

      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as SystemStatus;
        setSystemStatus(statusData);
      }
      if (tasksRes.ok) {
        const tasksData = await tasksRes.json();
        setTasks(tasksData.tasks ?? []);
      }
      if (meetingsRes.ok) {
        const meetingsData = await meetingsRes.json();
        setMeetings(meetingsData.meetings ?? []);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load workspace data",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  async function handleRunRollover(targetDate?: string) {
    setRollingOver(true);
    try {
      const res = await fetch("/api/tasks/rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(targetDate ? { targetDate } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Rollover failed", "error");
        return;
      }

      setTasks(data.tasks ?? []);
      if (data.rolledCount > 0) {
        showToast(
          `Rolled over ${data.rolledCount} unfinished task${data.rolledCount === 1 ? "" : "s"} to ${data.targetDate}. Explicit deadlines preserved.`,
          "success"
        );
      } else {
        showToast(
          `No unfinished tasks needed rollover for ${data.targetDate}.`,
          "info"
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Rollover failed",
        "error"
      );
    } finally {
      setRollingOver(false);
    }
  }

  async function handleUpdateTask(
    taskId: string,
    patch: Partial<TaskRecord>
  ) {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to update task", "error");
      return;
    }
    setTasks((prev) => prev.map((t) => (t.id === taskId ? data.task : t)));
    showToast("Task updated", "success");
  }

  async function handleDeleteTask(taskId: string) {
    const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    if (!res.ok) {
      showToast("Failed to delete task", "error");
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    showToast("Task deleted", "info");
  }

  async function handleDeleteMeeting(meetingId: string) {
    const res = await fetch(`/api/meetings/${meetingId}`, { method: "DELETE" });
    if (!res.ok) {
      showToast("Failed to delete meeting", "error");
      return;
    }
    setMeetings((prev) => prev.filter((m) => m.id !== meetingId));
    if (selectedMeetingId === meetingId) {
      setSelectedMeetingId(null);
    }
    showToast("Meeting deleted from history", "info");
  }

  async function handleMeetingSaved(result: {
    meetingId: string;
    savedCount: number;
    skippedDuplicatesCount: number;
  }) {
    await fetchAllData();
    setSelectedMeetingId(result.meetingId);
    setActiveTab("dashboard");
    const dupNote =
      result.skippedDuplicatesCount > 0
        ? ` (${result.skippedDuplicatesCount} duplicate${result.skippedDuplicatesCount === 1 ? "" : "s"} skipped)`
        : "";
    showToast(
      `Meeting saved with ${result.savedCount} action item${result.savedCount === 1 ? "" : "s"}${dupNote}.`,
      "success"
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      badge: tasks.filter((t) => t.status !== "completed").length,
    },
    {
      id: "analyze",
      label: "Analyze Meeting",
      icon: Sparkles,
    },
    {
      id: "history",
      label: "Meeting History",
      icon: History,
      badge: meetings.length,
    },
    {
      id: "rollover",
      label: "Daily Rollover",
      icon: RefreshCw,
      badge: tasks.filter(
        (t) => t.status !== "completed" && t.scheduledDate < systemStatus.today
      ).length,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full flex-col justify-between border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div>
          {/* Brand Header */}
          <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-slate-900">
                MeetFlow
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Meeting-to-Action AI
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex flex-row gap-1 overflow-x-auto p-3 lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${active ? "text-indigo-600" : "text-slate-400"}`}
                    />
                    {item.label}
                  </span>
                  {typeof item.badge === "number" && item.badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active
                          ? "bg-indigo-100 text-indigo-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Identity & Model Status */}
        <div className="hidden space-y-3 border-t border-slate-100 p-4 lg:block">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <label
              htmlFor="sidebar-identity"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              <User className="h-3 w-3" />
              Active User (&ldquo;Me&rdquo;)
            </label>
            <input
              id="sidebar-identity"
              type="text"
              value={userIdentity}
              onChange={(e) => setUserIdentity(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Cpu className="h-3.5 w-3.5 text-indigo-500" />
                Primary
              </span>
              <span className="font-mono font-semibold text-slate-800">
                {systemStatus.configuredModel}
              </span>
            </div>
            {systemStatus.fallbackModel && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Fallback</span>
                <span className="font-mono font-medium text-slate-600">
                  {systemStatus.fallbackModel}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-500">AI Mode</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  systemStatus.mockModeEnabled
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {systemStatus.mockModeEnabled ? "Mock Mode" : "Live Gemini"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Database className="h-3.5 w-3.5 text-slate-400" />
                Storage
              </span>
              <span className="font-medium text-slate-700">
                {systemStatus.storageBackend === "supabase"
                  ? "Supabase"
                  : "Local JSON"}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 sm:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">
          {loading ? (
            <div className="flex h-64 items-center justify-center">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                Loading MeetFlow workspace...
              </div>
            </div>
          ) : (
            <>
              {activeTab === "dashboard" && (
                <DashboardView
                  tasks={tasks}
                  today={systemStatus.today}
                  meetingsCount={meetings.length}
                  rollingOver={rollingOver}
                  onRunRollover={() => handleRunRollover()}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenAnalyze={() => setActiveTab("analyze")}
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setActiveTab("history");
                  }}
                />
              )}

              {activeTab === "analyze" && (
                <AnalyzeMeetingView
                  existingTasks={tasks}
                  systemStatus={systemStatus}
                  userIdentity={userIdentity}
                  onUserIdentityChange={setUserIdentity}
                  onSaved={handleMeetingSaved}
                />
              )}

              {activeTab === "history" && (
                <MeetingHistoryView
                  meetings={meetings}
                  tasks={tasks}
                  selectedMeetingId={selectedMeetingId}
                  onSelectMeeting={setSelectedMeetingId}
                  onDeleteMeeting={handleDeleteMeeting}
                  onToggleTaskStatus={(task) =>
                    handleUpdateTask(task.id, {
                      status:
                        task.status === "completed" ? "pending" : "completed",
                    })
                  }
                  onOpenAnalyze={() => setActiveTab("analyze")}
                />
              )}

              {activeTab === "rollover" && (
                <RolloverView
                  tasks={tasks}
                  today={systemStatus.today}
                  rollingOver={rollingOver}
                  onRunRollover={handleRunRollover}
                  onMarkComplete={(taskId) =>
                    handleUpdateTask(taskId, { status: "completed" })
                  }
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.tone === "error"
              ? "border-rose-200 bg-rose-600 text-white"
              : toast.tone === "info"
                ? "border-slate-700 bg-slate-900 text-white"
                : "border-emerald-200 bg-emerald-600 text-white"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 hover:bg-white/15"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
