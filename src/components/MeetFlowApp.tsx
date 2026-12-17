"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Crown,
  Gamepad2,
  Handshake,
  LayoutDashboard,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Trophy,
  Video,
  X,
} from "lucide-react";
import type {
  ArcadeAllowanceStatus,
  CommitmentRecord,
  CommitmentStatus,
  LegendId,
  LegendsCorner,
  ManagerPersonality,
  MeetingRecord,
  SystemStatus,
  TaskPriority,
  TaskRecord,
  UserSettings,
} from "@/types/meetflow";
import { OverviewView } from "@/components/OverviewView";
import { TasksView } from "@/components/TasksView";
import { MeetingsHubView } from "@/components/MeetingsHubView";
import { CommitmentsView } from "@/components/CommitmentsView";
import { CalendarView } from "@/components/CalendarView";
import { InsightsView } from "@/components/InsightsView";
import { ChampionshipsView } from "@/components/ChampionshipsView";
import { LegendsLoungeView } from "@/components/legends/LegendsLoungeView";
import { DailyEntranceOverlay } from "@/components/legends/DailyEntranceOverlay";
import { ArcadeView } from "@/components/arcade/ArcadeView";
import { SettingsView } from "@/components/SettingsView";
import { MeetFlowAssistantPanel } from "@/components/assistant/MeetFlowAssistantPanel";
import { ArenaCrestIcon } from "@/components/arena/ArenaGraphics";
import { getArenaModeConfig } from "@/lib/arena-theme";
import { cornerToArenaMode, cornerToManagerPersonality } from "@/lib/legends";
import { isMyTask } from "@/lib/ownership";

type ActiveNav =
  | "overview"
  | "legends"
  | "tasks"
  | "meetings"
  | "commitments"
  | "calendar"
  | "insights"
  | "championships"
  | "arcade"
  | "settings";

interface ToastMessage {
  id: number;
  text: string;
  tone: "success" | "info" | "error";
}

const APP_VERSION = "v2.0.0";

const DEFAULT_SETTINGS: UserSettings = {
  userIdentity: "Harsh",
  timezone: "Asia/Kolkata",
  dailyRolloverTime: "09:00",
  autoRolloverEnabled: true,
  syncEnabled: true,
  syncIntervalMinutes: 15,
  primaryModel: "gemini-3.8-flash",
  fallbackModel: "gemini-3.7-flash",
  theme: "dark",
  accentColor: "violet",
  arenaMode: "champions_arena",
  aiPersonality: "the_manager",
  legendsCorner: "all_three",
  dailyEntranceEnabled: true,
  gamificationEnabled: true,
  notifications: {
    overdueAlerts: true,
    commitmentReminders: true,
    syncNotifications: true,
    rolloverSummary: true,
  },
  updatedAt: new Date().toISOString(),
};

export function MeetFlowApp() {
  const [activeNav, setActiveNav] = useState<ActiveNav>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [commitments, setCommitments] = useState<CommitmentRecord[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    null
  );
  const [initialMeetingsSubTab, setInitialMeetingsSubTab] = useState<
    "history" | "analyze" | "memory" | undefined
  >(undefined);
  const [openNewTaskFlag, setOpenNewTaskFlag] = useState(false);
  const [arcadeAllowance, setArcadeAllowance] =
    useState<ArcadeAllowanceStatus | null>(null);

  const [systemStatus, setSystemStatus] = useState<SystemStatus>({
    configuredModel: "gemini-3.8-flash",
    fallbackModel: "gemini-3.7-flash",
    hasGeminiApiKey: false,
    mockModeEnabled: true,
    storageBackend: "local-json",
    today: new Date().toISOString().slice(0, 10),
    timezone: "Asia/Kolkata",
    wisprConnected: false,
  });
  const [loading, setLoading] = useState(true);
  const [rollingOver, setRollingOver] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [entranceOpen, setEntranceOpen] = useState(false);
  const [initialLegendRoom, setInitialLegendRoom] = useState<LegendId | null>(
    null
  );

  // Trigger optional Daily Entrance at most once per calendar day (never forced on every login)
  useEffect(() => {
    if (loading || typeof window === "undefined") return;
    if (settings.dailyEntranceEnabled === false) return;
    const seenKey = `meetflow_legends_entrance_seen_${systemStatus.today}`;
    try {
      if (!window.localStorage.getItem(seenKey)) {
        window.localStorage.setItem(seenKey, "1");
        setEntranceOpen(true);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [loading, settings.dailyEntranceEnabled, systemStatus.today]);

  // Sync theme & Champions' Arena Experience Mode CSS tokens to <html>
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute(
      "data-theme",
      settings.theme ?? "dark"
    );
    document.documentElement.setAttribute(
      "data-arena-mode",
      settings.arenaMode ?? "champions_arena"
    );
  }, [settings.theme, settings.arenaMode]);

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

  const fetchAllData = useCallback(
    async (runAutoRollover = false) => {
      try {
        const [
          statusRes,
          tasksRes,
          meetingsRes,
          commitmentsRes,
          settingsRes,
          arcadeRes,
        ] = await Promise.all([
          fetch("/api/status", { cache: "no-store" }),
          fetch(
            runAutoRollover ? "/api/tasks?autoRollover=true" : "/api/tasks",
            { cache: "no-store" }
          ),
          fetch("/api/meetings", { cache: "no-store" }),
          fetch("/api/commitments", { cache: "no-store" }),
          fetch("/api/settings", { cache: "no-store" }),
          fetch("/api/arcade/status", { cache: "no-store" }),
        ]);

        if (statusRes.ok) {
          setSystemStatus((await statusRes.json()) as SystemStatus);
        }
        if (tasksRes.ok) {
          const tasksData = await tasksRes.json();
          setTasks(tasksData.tasks ?? []);
          if (runAutoRollover && tasksData.rolledCount > 0) {
            showToast(
              `Carried over ${tasksData.rolledCount} unfinished task${tasksData.rolledCount === 1 ? "" : "s"} to ${tasksData.today}. Explicit deadlines preserved.`,
              "info"
            );
          }
        }
        if (meetingsRes.ok) {
          const meetingsData = await meetingsRes.json();
          setMeetings(meetingsData.meetings ?? []);
        }
        if (commitmentsRes.ok) {
          const commitmentsData = await commitmentsRes.json();
          setCommitments(commitmentsData.commitments ?? []);
        }
        if (settingsRes.ok) {
          const settingsData = await settingsRes.json();
          if (settingsData.settings) {
            setSettings(settingsData.settings as UserSettings);
          }
        }
        if (arcadeRes.ok) {
          const arcadeData = await arcadeRes.json();
          if (arcadeData.allowance) {
            setArcadeAllowance(arcadeData.allowance as ArcadeAllowanceStatus);
          }
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Failed to load workspace data",
          "error"
        );
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "settings") setActiveNav("settings");
      else if (tabParam === "legends" || tabParam === "lounge")
        setActiveNav("legends");
      else if (tabParam === "tasks" || tabParam === "dashboard")
        setActiveNav("tasks");
      else if (tabParam === "meetings" || tabParam === "history")
        setActiveNav("meetings");
      else if (tabParam === "commitments") setActiveNav("commitments");
      else if (tabParam === "calendar") setActiveNav("calendar");
      else if (tabParam === "insights") setActiveNav("insights");
      else if (tabParam === "championships" || tabParam === "achievements")
        setActiveNav("championships");
      else if (tabParam === "arcade") setActiveNav("arcade");

      if (params.get("wispr_connected") === "1") {
        showToast("Wispr Flow connected successfully!", "success");
        window.history.replaceState({}, "", "/");
      } else if (params.get("wispr_error")) {
        showToast(
          `Wispr Flow authorization failed: ${params.get("wispr_error")}`,
          "error"
        );
        window.history.replaceState({}, "", "/");
      }
    }
    void fetchAllData(true);
  }, [fetchAllData, showToast]);

  // Preserve automatic Wispr Flow background sync (never interrupted by Arcade)
  useEffect(() => {
    if (!settings.syncEnabled || !systemStatus.wisprConnected) return;

    let cancelled = false;
    const runDueSync = async () => {
      try {
        const res = await fetch("/api/cron/sync", {
          method: "POST",
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const processed = data.summary?.syncRecord?.meetingsProcessed ?? 0;
        if (processed > 0 && !cancelled) {
          await fetchAllData(false);
          if (settings.notifications.syncNotifications) {
            showToast(
              `Synced ${processed} new Wispr Flow meeting${processed === 1 ? "" : "s"}.`,
              "info"
            );
          }
        }
      } catch {
        // Silent background retry
      }
    };

    void runDueSync();

    const intervalMs = Math.max(5, settings.syncIntervalMinutes) * 60 * 1000;
    const timer = window.setInterval(() => {
      void runDueSync();
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void runDueSync();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [
    settings.syncEnabled,
    settings.syncIntervalMinutes,
    settings.notifications.syncNotifications,
    systemStatus.wisprConnected,
    fetchAllData,
    showToast,
  ]);

  async function handleRunRollover(targetDate?: string) {
    setRollingOver(true);
    try {
      const res = await fetch("/api/tasks/rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          targetDate
            ? { targetDate, ensureWorkingDayTarget: false }
            : { ensureWorkingDayTarget: true }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Rollover failed", "error");
        return;
      }

      setTasks(data.tasks ?? []);
      if (data.rolledCount > 0) {
        showToast(
          `Carried over ${data.rolledCount} unfinished task${data.rolledCount === 1 ? "" : "s"} to ${data.targetDate}. Explicit deadlines preserved.`,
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

  async function handleCreateTask(payload: {
    title: string;
    description: string;
    assignedPerson: string | null;
    priority: TaskPriority;
    scheduledDate: string;
    explicitDeadline: string | null;
    notes?: string;
    disableRollover?: boolean;
    fixedDate?: boolean;
  }) {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        category:
          payload.assignedPerson?.toLowerCase() ===
          settings.userIdentity.toLowerCase()
            ? "mine"
            : "other",
        assignmentType: payload.assignedPerson ? "explicit" : "unassigned",
        assignmentConfidence: payload.assignedPerson ? "high" : "low",
        explicitDeadlineRaw: payload.explicitDeadline,
        sourceMeeting: "Manual Task",
        supportingContext: "Created manually in MeetFlow",
        status: "pending",
        confirmed: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to create task", "error");
      return;
    }
    setTasks((prev) => [data.task, ...prev]);
    showToast("Task created", "success");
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
    showToast("Meeting deleted", "info");
  }

  async function handleCreateCommitment(payload: {
    commitment: string;
    owner: string;
    meetingDate: string;
    expectedDeadline: string | null;
    supportingContext: string;
  }) {
    const res = await fetch("/api/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to log commitment", "error");
      return;
    }
    setCommitments((prev) => [data.commitment, ...prev]);
    showToast("Commitment logged", "success");
  }

  async function handleUpdateCommitment(
    id: string,
    patch: { status?: CommitmentStatus }
  ) {
    const res = await fetch(`/api/commitments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to update commitment", "error");
      return;
    }
    setCommitments((prev) =>
      prev.map((c) => (c.id === id ? data.commitment : c))
    );
    showToast("Commitment updated", "success");
  }

  async function handleDeleteCommitment(id: string) {
    const res = await fetch(`/api/commitments/${id}`, { method: "DELETE" });
    if (!res.ok) {
      showToast("Failed to remove commitment", "error");
      return;
    }
    setCommitments((prev) => prev.filter((c) => c.id !== id));
    showToast("Commitment removed", "info");
  }

  async function handleSaveSettings(patch: Partial<UserSettings>) {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to save settings", "error");
      return;
    }
    setSettings(data.settings as UserSettings);
    await fetchAllData(false);
    showToast("Settings saved", "success");
  }

  async function handleCornerChange(corner: LegendsCorner) {
    await handleSaveSettings({
      legendsCorner: corner,
      aiPersonality: cornerToManagerPersonality(corner),
      arenaMode: cornerToArenaMode(corner),
    });
  }

  async function handleMeetingSaved(result: {
    meetingId: string;
    savedCount: number;
    skippedDuplicatesCount: number;
  }) {
    await fetchAllData(false);
    setSelectedMeetingId(result.meetingId);
    const dupNote =
      result.skippedDuplicatesCount > 0
        ? ` (${result.skippedDuplicatesCount} duplicate${result.skippedDuplicatesCount === 1 ? "" : "s"} skipped)`
        : "";
    showToast(
      `Meeting saved with ${result.savedCount} action item${result.savedCount === 1 ? "" : "s"}${dupNote}.`,
      "success"
    );
  }

  const myTasks = useMemo(
    () => tasks.filter((t) => isMyTask(t, settings.userIdentity)),
    [tasks, settings.userIdentity]
  );

  const openTasksCount = myTasks.filter((t) => t.status !== "completed").length;
  const openCommitmentsCount = commitments.filter(
    (c) => c.status === "open" || c.status === "at_risk"
  ).length;
  const activeArenaMode = settings.arenaMode ?? "champions_arena";
  const activeArenaConfig = getArenaModeConfig(activeArenaMode);

  const navItems: Array<{
    id: ActiveNav;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }> = [
    { id: "overview", label: "Champions' Arena", icon: LayoutDashboard },
    { id: "legends", label: "Legends' Lounge", icon: Crown },
    {
      id: "tasks",
      label: "Match Card",
      icon: CheckSquare,
      badge: openTasksCount > 0 ? openTasksCount : undefined,
    },
    {
      id: "meetings",
      label: "Team Huddle",
      icon: Video,
      badge: meetings.length > 0 ? meetings.length : undefined,
    },
    {
      id: "commitments",
      label: "Player Contracts",
      icon: Handshake,
      badge: openCommitmentsCount > 0 ? openCommitmentsCount : undefined,
    },
    { id: "calendar", label: "Match Schedule", icon: CalendarDays },
    { id: "insights", label: "Performance Centre", icon: BarChart3 },
    { id: "championships", label: "Championships", icon: Trophy },
    {
      id: "arcade",
      label: "Entertainment Zone",
      icon: Gamepad2,
      badge: arcadeAllowance
        ? arcadeAllowance.isExhausted
          ? "0m"
          : `${Math.ceil(arcadeAllowance.remainingSeconds / 60)}m`
        : undefined,
    },
    { id: "settings", label: "Control Room", icon: Settings },
  ];

  const initials = (settings.userIdentity || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function selectNav(id: ActiveNav) {
    setActiveNav(id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-[var(--mf-bg)] text-[var(--mf-text)]">
      {/* Mobile Top Bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--mf-border)] bg-[var(--mf-surface)]/95 px-4 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
            style={{ background: "var(--mf-accent-gradient)" }}
          >
            <ArenaCrestIcon className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight">MeetFlow Arena</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="rounded-lg p-2 text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)]"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col justify-between border-r border-[var(--mf-border)] bg-[var(--mf-surface)] transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarCollapsed ? "lg:w-[76px]" : "lg:w-[252px]"
        } ${
          mobileMenuOpen
            ? "w-[252px] translate-x-0"
            : "w-[252px] -translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex h-16 items-center justify-between border-b border-[var(--mf-border)] px-4">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                style={{ background: "var(--mf-accent-gradient)" }}
              >
                <ArenaCrestIcon className="h-5 w-5" />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold tracking-tight text-[var(--mf-text)]">
                    MeetFlow
                  </div>
                  <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
                    Champions&apos; Arena
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden rounded-lg p-1.5 text-[var(--mf-text-muted)] transition hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)] lg:inline-flex"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* 7 Primary Navigation Entries */}
          <nav className="space-y-1 p-3" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectNav(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`group relative flex w-full items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                    sidebarCollapsed ? "justify-center" : "justify-between"
                  } ${
                    active
                      ? "bg-[var(--mf-accent-soft)] text-[var(--mf-text)]"
                      : "text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
                  }`}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full"
                      style={{ background: "var(--mf-accent)" }}
                    />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                        active
                          ? "text-[var(--mf-accent-text)]"
                          : "text-[var(--mf-text-muted)] group-hover:text-[var(--mf-text-secondary)]"
                      }`}
                    />
                    {!sidebarCollapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </span>

                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active
                          ? "bg-[var(--mf-accent-border)] text-[var(--mf-text)]"
                          : "bg-[var(--mf-bg-subtle)] text-[var(--mf-text-muted)]"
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

        {/* Sidebar Footer: Profile, Wispr Flow Status, App Version */}
        <div className="border-t border-[var(--mf-border)] p-3 space-y-2.5">
          {/* Wispr Flow Connection Status */}
          <button
            type="button"
            onClick={() => selectNav("settings")}
            title="Wispr Flow MCP Status"
            className={`flex w-full items-center rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-2 text-left transition hover:border-[var(--mf-border-strong)] ${
              sidebarCollapsed ? "justify-center" : "justify-between"
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  systemStatus.wisprConnected
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                    : "bg-zinc-500"
                }`}
              />
              {!sidebarCollapsed && (
                <span className="truncate text-xs font-medium text-[var(--mf-text-secondary)]">
                  Wispr Flow
                </span>
              )}
            </span>
            {!sidebarCollapsed && (
              <span
                className={`text-[10px] font-semibold ${
                  systemStatus.wisprConnected
                    ? "text-emerald-400"
                    : "text-[var(--mf-text-muted)]"
                }`}
              >
                {systemStatus.wisprConnected ? "Connected" : "Offline"}
              </span>
            )}
          </button>

          {/* User Profile & Version */}
          <div
            className={`flex items-center rounded-xl px-2 py-1.5 ${
              sidebarCollapsed ? "justify-center" : "justify-between gap-2.5"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                style={{ background: "var(--mf-accent-gradient)" }}
              >
                {initials}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--mf-text)]">
                    {settings.userIdentity}
                  </div>
                  <div className="truncate text-[10px] text-[var(--mf-text-muted)]">
                    {activeArenaConfig.shortName} · {APP_VERSION}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 pt-14 lg:pt-0">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 lg:py-8">
          {loading ? (
            <div className="flex h-64 items-center justify-center">
              <div className="flex items-center gap-2.5 text-sm font-medium text-[var(--mf-text-secondary)]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--mf-accent)]" />
                Loading MeetFlow workspace...
              </div>
            </div>
          ) : (
            <>
              {activeNav === "overview" && (
                <OverviewView
                  tasks={myTasks}
                  meetings={meetings}
                  commitments={commitments}
                  today={systemStatus.today}
                  userIdentity={settings.userIdentity}
                  arenaMode={activeArenaMode}
                  legendsCorner={settings.legendsCorner ?? "all_three"}
                  gamificationEnabled={settings.gamificationEnabled ?? true}
                  arcadeAllowance={arcadeAllowance}
                  rollingOver={rollingOver}
                  onRunRollover={() => handleRunRollover()}
                  onOpenAssistant={() => setAssistantOpen(true)}
                  onToggleTask={(task) =>
                    handleUpdateTask(task.id, {
                      status:
                        task.status === "completed" ? "pending" : "completed",
                    })
                  }
                  onNavigate={(tab, opts) => {
                    if (opts?.meetingId) setSelectedMeetingId(opts.meetingId);
                    if (opts?.openAnalyze) setInitialMeetingsSubTab("analyze");
                    if (opts?.openNewTask) setOpenNewTaskFlag(true);
                    if (opts?.legendId) setInitialLegendRoom(opts.legendId);
                    setActiveNav(tab);
                  }}
                />
              )}

              {activeNav === "legends" && (
                <LegendsLoungeView
                  tasks={myTasks}
                  meetings={meetings}
                  commitments={commitments}
                  today={systemStatus.today}
                  userIdentity={settings.userIdentity}
                  legendsCorner={settings.legendsCorner ?? "all_three"}
                  initialActiveLegend={initialLegendRoom}
                  onConsumeInitialLegend={() => setInitialLegendRoom(null)}
                  onCornerChange={handleCornerChange}
                  onReplayEntrance={() => setEntranceOpen(true)}
                  onToggleTask={(task) =>
                    handleUpdateTask(task.id, {
                      status:
                        task.status === "completed" ? "pending" : "completed",
                    })
                  }
                  onUpdateCommitment={handleUpdateCommitment}
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setInitialMeetingsSubTab("history");
                    setActiveNav("meetings");
                  }}
                  onNavigate={(tab) => setActiveNav(tab)}
                />
              )}

              {activeNav === "tasks" && (
                <TasksView
                  tasks={myTasks}
                  today={systemStatus.today}
                  userIdentity={settings.userIdentity}
                  rollingOver={rollingOver}
                  initialOpenNewTask={openNewTaskFlag}
                  onConsumeInitialNewTask={() => setOpenNewTaskFlag(false)}
                  onRunRollover={() => handleRunRollover()}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setInitialMeetingsSubTab("history");
                    setActiveNav("meetings");
                  }}
                />
              )}

              {activeNav === "meetings" && (
                <MeetingsHubView
                  meetings={meetings}
                  tasks={tasks}
                  systemStatus={systemStatus}
                  userIdentity={settings.userIdentity}
                  selectedMeetingId={selectedMeetingId}
                  initialSubTab={initialMeetingsSubTab}
                  onConsumeInitialSubTab={() =>
                    setInitialMeetingsSubTab(undefined)
                  }
                  onSelectMeeting={setSelectedMeetingId}
                  onDeleteMeeting={handleDeleteMeeting}
                  onToggleTaskStatus={(task) =>
                    handleUpdateTask(task.id, {
                      status:
                        task.status === "completed" ? "pending" : "completed",
                    })
                  }
                  onUserIdentityChange={(name) =>
                    setSettings((prev) => ({ ...prev, userIdentity: name }))
                  }
                  onSaved={handleMeetingSaved}
                />
              )}

              {activeNav === "commitments" && (
                <CommitmentsView
                  commitments={commitments}
                  today={systemStatus.today}
                  userIdentity={settings.userIdentity}
                  onCreateCommitment={handleCreateCommitment}
                  onUpdateCommitment={handleUpdateCommitment}
                  onDeleteCommitment={handleDeleteCommitment}
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setInitialMeetingsSubTab("history");
                    setActiveNav("meetings");
                  }}
                />
              )}

              {activeNav === "calendar" && (
                <CalendarView
                  tasks={myTasks}
                  meetings={meetings}
                  today={systemStatus.today}
                  onRescheduleTask={(taskId, newScheduledDate) =>
                    handleUpdateTask(taskId, {
                      scheduledDate: newScheduledDate,
                    })
                  }
                  onToggleTask={(task) =>
                    handleUpdateTask(task.id, {
                      status:
                        task.status === "completed" ? "pending" : "completed",
                    })
                  }
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setInitialMeetingsSubTab("history");
                    setActiveNav("meetings");
                  }}
                />
              )}

              {activeNav === "insights" && (
                <InsightsView
                  tasks={tasks}
                  meetings={meetings}
                  commitments={commitments}
                  today={systemStatus.today}
                  userIdentity={settings.userIdentity}
                  onCreateCommitment={handleCreateCommitment}
                  onUpdateCommitment={handleUpdateCommitment}
                  onDeleteCommitment={handleDeleteCommitment}
                  onOpenMeeting={(meetingId) => {
                    setSelectedMeetingId(meetingId);
                    setInitialMeetingsSubTab("history");
                    setActiveNav("meetings");
                  }}
                />
              )}

              {activeNav === "championships" && (
                <ChampionshipsView
                  tasks={myTasks}
                  meetings={meetings}
                  commitments={commitments}
                  today={systemStatus.today}
                />
              )}

              {activeNav === "arcade" && (
                <ArcadeView onAllowanceChange={setArcadeAllowance} />
              )}

              {activeNav === "settings" && (
                <SettingsView
                  settings={settings}
                  systemStatus={systemStatus}
                  onSaveSettings={handleSaveSettings}
                  onSyncCompleted={() => fetchAllData(false)}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Optional Daily Entrance Experience */}
      <DailyEntranceOverlay
        open={entranceOpen}
        userIdentity={settings.userIdentity}
        today={systemStatus.today}
        tasks={myTasks}
        meetings={meetings}
        commitments={commitments}
        legendsCorner={settings.legendsCorner ?? "all_three"}
        dailyEntranceEnabled={settings.dailyEntranceEnabled ?? true}
        onSelectLegend={(legendId) => {
          setEntranceOpen(false);
          setInitialLegendRoom(legendId);
          setActiveNav("legends");
        }}
        onSkip={() => setEntranceOpen(false)}
        onToggleAutoShow={(enabled) => {
          void handleSaveSettings({ dailyEntranceEnabled: enabled });
        }}
      />

      {/* The Manager — Persistent Floating Companion (follows across every screen) */}
      <MeetFlowAssistantPanel
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        arenaMode={activeArenaMode}
        managerPersonality={settings.aiPersonality ?? "the_manager"}
        onPersonalityChange={(p: ManagerPersonality) => {
          void handleSaveSettings({ aiPersonality: p });
        }}
        activeContext={{
          view: activeNav,
          selectedMeetingId,
          selectedMeetingTitle:
            meetings.find((m) => m.id === selectedMeetingId)?.title ?? null,
        }}
        onDataMutated={() => fetchAllData(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-xl backdrop-blur-md sm:text-sm ${
            toast.tone === "error"
              ? "border-rose-500/40 bg-rose-950/90 text-rose-100"
              : toast.tone === "info"
                ? "border-[var(--mf-accent-border)] bg-[var(--mf-surface-elevated)]/95 text-[var(--mf-text)]"
                : "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 hover:bg-white/10"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
