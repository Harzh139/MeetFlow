"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bomb,
  Clock,
  Gamepad2,
  Grid2X2,
  Hash,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import type {
  ArcadeAllowanceStatus,
  ArcadeGameId,
  ArcadeScoreRecord,
} from "@/types/meetflow";
import { SnakeGame } from "@/components/arcade/SnakeGame";
import { Game2048 } from "@/components/arcade/Game2048";
import { TicTacToeGame } from "@/components/arcade/TicTacToeGame";
import { MinesweeperGame } from "@/components/arcade/MinesweeperGame";
import { ReactionGame } from "@/components/arcade/ReactionGame";

interface ArcadeViewProps {
  onAllowanceChange?: (allowance: ArcadeAllowanceStatus) => void;
}

interface GameCatalogItem {
  id: ArcadeGameId;
  title: string;
  description: string;
  tag: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  scoreLabel: (record?: ArcadeScoreRecord) => string;
}

const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: "snake",
    title: "Snake",
    description: "Guide the neon serpent, collect energy orbs, and beat your high score.",
    tag: "Classic",
    gradient: "from-violet-600/25 via-indigo-600/15 to-transparent",
    icon: Sparkles,
    scoreLabel: (r) => (r && r.bestScore > 0 ? `${r.bestScore} pts` : "No score yet"),
  },
  {
    id: "2048",
    title: "2048",
    description: "Slide and merge tiles strategically to reach the 2048 tile.",
    tag: "Puzzle",
    gradient: "from-fuchsia-600/25 via-violet-600/15 to-transparent",
    icon: Grid2X2,
    scoreLabel: (r) => (r && r.bestScore > 0 ? `${r.bestScore} pts` : "No score yet"),
  },
  {
    id: "tictactoe",
    title: "Tic-Tac-Toe",
    description: "Challenge the AI across Easy, Medium, and unbeatable Hard modes.",
    tag: "Strategy",
    gradient: "from-sky-600/25 via-indigo-600/15 to-transparent",
    icon: Hash,
    scoreLabel: (r) =>
      r && (r.stats?.wins || r.stats?.losses || r.stats?.draws)
        ? `${r.stats.wins ?? 0}W · ${r.stats.draws ?? 0}D · ${r.stats.losses ?? 0}L`
        : "No rounds yet",
  },
  {
    id: "minesweeper",
    title: "Minesweeper",
    description: "Deduce mine positions across three board sizes with flagging & timer.",
    tag: "Logic",
    gradient: "from-amber-500/25 via-rose-500/15 to-transparent",
    icon: Bomb,
    scoreLabel: (r) => (r && r.bestScore > 0 ? `${r.bestScore}s best` : "Not cleared yet"),
  },
  {
    id: "reaction",
    title: "Reaction Time",
    description: "Measure your reflex speed in milliseconds with randomized intervals.",
    tag: "Reflex",
    gradient: "from-emerald-500/25 via-cyan-500/15 to-transparent",
    icon: Zap,
    scoreLabel: (r) => (r && r.bestScore > 0 ? `${r.bestScore} ms` : "No attempts yet"),
  },
];

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function getOrCreateTabId(): string {
  if (typeof window === "undefined") return "ssr";
  const key = "meetflow_arcade_tab_id";
  let existing = window.sessionStorage.getItem(key);
  if (!existing) {
    existing =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.sessionStorage.setItem(key, existing);
  }
  return existing;
}

export function ArcadeView({ onAllowanceChange }: ArcadeViewProps) {
  const [allowance, setAllowance] = useState<ArcadeAllowanceStatus | null>(null);
  const [scores, setScores] = useState<ArcadeScoreRecord[]>([]);
  const [activeGame, setActiveGame] = useState<ArcadeGameId | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pauseNotice, setPauseNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const tabIdRef = useRef<string>("");
  const activeGameRef = useRef<ArcadeGameId | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const isPausedRef = useRef<boolean>(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    tabIdRef.current = getOrCreateTabId();
  }, []);

  useEffect(() => {
    activeGameRef.current = activeGame;
  }, [activeGame]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const applyAllowance = useCallback(
    (next: ArcadeAllowanceStatus) => {
      setAllowance(next);
      onAllowanceChange?.(next);
    },
    [onAllowanceChange]
  );

  const broadcastSync = useCallback((type: string) => {
    try {
      channelRef.current?.postMessage({
        type,
        tabId: tabIdRef.current,
        ts: Date.now(),
      });
      window.localStorage.setItem(
        "meetflow_arcade_sync_ping",
        JSON.stringify({ type, tabId: tabIdRef.current, ts: Date.now() })
      );
    } catch {
      // Ignore storage/channel restrictions
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/arcade/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.allowance) applyAllowance(data.allowance);
      if (Array.isArray(data.scores)) setScores(data.scores);
    } finally {
      setLoading(false);
    }
  }, [applyAllowance]);

  const sendSessionAction = useCallback(
    async (
      action: "start" | "heartbeat" | "pause" | "end",
      gameId: ArcadeGameId,
      explicitSessionId?: string | null
    ) => {
      const res = await fetch("/api/arcade/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          gameId,
          tabId: tabIdRef.current || getOrCreateTabId(),
          sessionId: explicitSessionId ?? sessionIdRef.current,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.allowance) applyAllowance(data.allowance);
      if (action === "start" && data.session?.id) {
        setSessionId(data.session.id);
      } else if (action === "pause" || action === "end") {
        setSessionId(null);
      }
      if (data.shouldPause) {
        setIsPaused(true);
        setSessionId(null);
        if (data.reason === "session_not_active") {
          setPauseNotice(
            "Paused because another tab took over your shared Arcade session."
          );
        }
      }
      if (action === "start" || action === "pause" || action === "end") {
        broadcastSync(action);
      }
      return data;
    },
    [applyAllowance, broadcastSync]
  );

  // Initial status fetch + multi-tab sync listeners
  useEffect(() => {
    void fetchStatus();

    const handleOtherTabEvent = (senderTabId: string, type: string) => {
      if (senderTabId === tabIdRef.current) return;
      if (type === "start" && activeGameRef.current && !isPausedRef.current) {
        setIsPaused(true);
        setSessionId(null);
        setPauseNotice(
          "Gameplay paused here because Arcade was started in another tab."
        );
      }
      void fetchStatus();
    };

    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel("meetflow-arcade-sync");
      channelRef.current = bc;
      bc.onmessage = (ev) => {
        if (ev.data?.tabId) {
          handleOtherTabEvent(ev.data.tabId, ev.data.type);
        }
      };
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== "meetflow_arcade_sync_ping" || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed?.tabId) {
          handleOtherTabEvent(parsed.tabId, parsed.type);
        }
      } catch {
        // Ignore malformed payload
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [fetchStatus]);

  // Pause automatically on tab switch / window hide / page unload / component unmount
  useEffect(() => {
    const pauseIfPlaying = () => {
      if (activeGameRef.current && !isPausedRef.current) {
        setIsPaused(true);
        setPauseNotice("Paused while tab was inactive — no break time consumed.");
        void sendSessionAction("pause", activeGameRef.current, sessionIdRef.current);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        pauseIfPlaying();
      } else {
        void fetchStatus();
      }
    };

    const onPageHide = () => {
      if (activeGameRef.current && !isPausedRef.current && sessionIdRef.current) {
        try {
          navigator.sendBeacon(
            "/api/arcade/session",
            JSON.stringify({
              action: "end",
              gameId: activeGameRef.current,
              tabId: tabIdRef.current || getOrCreateTabId(),
              sessionId: sessionIdRef.current,
            })
          );
        } catch {
          // Best-effort beacon
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      if (activeGameRef.current && sessionIdRef.current) {
        void fetch("/api/arcade/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            action: "end",
            gameId: activeGameRef.current,
            tabId: tabIdRef.current || getOrCreateTabId(),
            sessionId: sessionIdRef.current,
          }),
        });
      }
    };
  }, [sendSessionAction, fetchStatus]);

  // Server heartbeat every 5s during active gameplay + 1s local visual countdown synced to server
  useEffect(() => {
    if (!activeGame || isPaused || allowance?.isExhausted) return;

    const hbTimer = window.setInterval(() => {
      void sendSessionAction("heartbeat", activeGame, sessionIdRef.current);
    }, 5000);

    const tickTimer = window.setInterval(() => {
      setAllowance((prev) => {
        if (!prev || prev.isExhausted) return prev;
        const nextRem = Math.max(0, prev.remainingSeconds - 1);
        const nextUsed = Math.min(prev.maxSeconds, prev.usedSeconds + 1);
        if (nextRem === 0) {
          void sendSessionAction("heartbeat", activeGame, sessionIdRef.current);
        }
        return {
          ...prev,
          remainingSeconds: nextRem,
          usedSeconds: nextUsed,
          isExhausted: nextRem <= 0,
        };
      });
    }, 1000);

    return () => {
      window.clearInterval(hbTimer);
      window.clearInterval(tickTimer);
    };
  }, [activeGame, isPaused, allowance?.isExhausted, sendSessionAction]);

  // Refresh server status every 15s when exhausted or idle so rolling-window unlocks appear live
  useEffect(() => {
    const refreshMs = allowance?.isExhausted ? 5000 : 15000;
    const timer = window.setInterval(() => {
      if (!activeGame || isPaused || allowance?.isExhausted) {
        void fetchStatus();
      }
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [activeGame, isPaused, allowance?.isExhausted, fetchStatus]);

  async function handleLaunchGame(gameId: ArcadeGameId) {
    setPauseNotice(null);
    setActiveGame(gameId);
    const res = await sendSessionAction("start", gameId, null);
    if (res?.shouldPause || res?.allowance?.isExhausted) {
      setIsPaused(true);
    } else {
      setIsPaused(false);
    }
  }

  async function handleTogglePause() {
    if (!activeGame) return;
    if (allowance?.isExhausted) return;
    if (isPaused) {
      setPauseNotice(null);
      const res = await sendSessionAction("start", activeGame, null);
      if (!res?.shouldPause) {
        setIsPaused(false);
      }
    } else {
      setIsPaused(true);
      await sendSessionAction("pause", activeGame, sessionIdRef.current);
    }
  }

  async function handleExitGame() {
    if (activeGame && !isPaused) {
      await sendSessionAction("end", activeGame, sessionIdRef.current);
    }
    setActiveGame(null);
    setIsPaused(false);
    setPauseNotice(null);
    await fetchStatus();
  }

  async function persistScore(params: {
    gameId: ArcadeGameId;
    score?: number;
    lowerIsBetter?: boolean;
    statsDelta?: Record<string, number>;
  }) {
    const res = await fetch("/api/arcade/scores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.scores)) setScores(data.scores);
    }
  }

  const scoresByGame = useMemo(() => {
    const map = new Map<ArcadeGameId, ArcadeScoreRecord>();
    for (const s of scores) map.set(s.gameId, s);
    return map;
  }, [scores]);

  const remainingSec = allowance?.remainingSeconds ?? 600;
  const usedSec = allowance?.usedSeconds ?? 0;
  const remainingMins = Math.ceil(remainingSec / 60);
  const progressPct = Math.round((remainingSec / 600) * 100);
  const isLocked = Boolean(allowance?.isExhausted);

  const activeCatalogItem = activeGame
    ? GAME_CATALOG.find((g) => g.id === activeGame) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-3 py-1 text-xs font-medium text-[var(--mf-accent-text)]">
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>Fair-Play Break Mode</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--mf-text)]">
            MeetFlow Arcade
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Recharge with a quick mini-game. Up to 10 minutes of active play per rolling 2-hour window.
          </p>
        </div>

        {activeGame && (
          <button
            type="button"
            onClick={() => void handleExitGame()}
            className="mf-btn-secondary inline-flex items-center gap-2 self-start px-3.5 py-2 text-xs font-medium sm:self-auto"
          >
            <ArrowLeft className="h-4 w-4" />
            All Games
          </button>
        )}
      </div>

      {/* Server-Authoritative Allowance Status Bar */}
      <section className="mf-card p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                isLocked
                  ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                  : "border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
              }`}
            >
              {isLocked ? <Lock className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-[var(--mf-text)]">
                  {loading
                    ? "Syncing allowance..."
                    : isLocked
                      ? "0 minutes remaining"
                      : `${remainingMins} minute${remainingMins === 1 ? "" : "s"} remaining.`}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isLocked
                      ? "bg-rose-500/15 text-rose-300"
                      : activeGame && !isPaused
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-[var(--mf-bg-subtle)] text-[var(--mf-text-secondary)]"
                  }`}
                >
                  {isLocked
                    ? "Limit Reached"
                    : activeGame && !isPaused
                      ? "Active Play"
                      : isPaused
                        ? "Paused (Timer Stopped)"
                        : "Ready"}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--mf-text-muted)] tabular-nums">
                <span>Remaining: {formatDuration(remainingSec)}</span>
                <span>Used (2h window): {formatDuration(usedSec)}</span>
                {allowance?.nextMinuteInSeconds ? (
                  <span className="text-[var(--mf-accent-text)]">
                    Next minute unlocks in: {formatDuration(allowance.nextMinuteInSeconds)}
                  </span>
                ) : (
                  <span>Full 10m allowance available</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-[var(--mf-text-muted)]">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Server-verified rolling 2h window</span>
          </div>
        </div>

        {/* Allowance Progress Bar */}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--mf-bg-subtle)]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${progressPct}%`,
              background: isLocked
                ? "#f43f5e"
                : progressPct <= 25
                  ? "#f59e0b"
                  : "var(--mf-accent-gradient)",
            }}
          />
        </div>
      </section>

      {/* Exhausted Fair-Play Lock Banner */}
      {isLocked && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-6 text-center">
          <Lock className="mx-auto h-8 w-8 text-rose-400" />
          <h2 className="mt-3 text-base font-semibold text-white">
            Break time is over! Your next Arcade minutes will become available as your previous play sessions age out of the 2-hour window.
          </h2>
          {allowance?.nextMinuteInSeconds && (
            <p className="mt-2 text-sm font-medium tabular-nums text-rose-200">
              Next available minute in{" "}
              <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-mono">
                {formatDuration(allowance.nextMinuteInSeconds)}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Game Selection Grid */}
      {!activeGame && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {GAME_CATALOG.map((game) => {
            const Icon = game.icon;
            const record = scoresByGame.get(game.id);
            return (
              <div
                key={game.id}
                className="mf-card mf-card-hover flex flex-col justify-between overflow-hidden"
              >
                <div>
                  <div
                    className={`relative flex h-32 items-center justify-center bg-gradient-to-br ${game.gradient} border-b border-[var(--mf-border)]`}
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-black/35 text-white shadow-lg backdrop-blur-xs">
                      <Icon className="h-7 w-7" />
                    </div>
                    <span className="absolute right-3 top-3 rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                      {game.tag}
                    </span>
                  </div>

                  <div className="p-5">
                    <h3 className="text-base font-semibold text-[var(--mf-text)]">
                      {game.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                      {game.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--mf-border)] px-5 py-3.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mf-text-muted)]">
                    <Trophy className="h-3.5 w-3.5 text-amber-400" />
                    {game.scoreLabel(record)}
                  </span>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => void handleLaunchGame(game.id)}
                    className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Play
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Game Stage */}
      {activeGame && activeCatalogItem && (
        <section className="mf-card relative overflow-hidden p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mf-border)] pb-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--mf-text)]">
                {activeCatalogItem.title}
              </h2>
              <p className="text-xs text-[var(--mf-text-muted)]">
                {activeCatalogItem.description}
              </p>
            </div>

            <button
              type="button"
              disabled={isLocked}
              onClick={() => void handleTogglePause()}
              className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
            >
              {isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" /> Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" /> Pause
                </>
              )}
            </button>
          </div>

          {pauseNotice && isPaused && !isLocked && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              {pauseNotice}
            </div>
          )}

          <div className="relative">
            {activeGame === "snake" && (
              <SnakeGame
                isPaused={isPaused}
                isLocked={isLocked}
                bestScore={scoresByGame.get("snake")?.bestScore ?? 0}
                onScoreSaved={(score) =>
                  void persistScore({ gameId: "snake", score })
                }
              />
            )}
            {activeGame === "2048" && (
              <Game2048
                isPaused={isPaused}
                isLocked={isLocked}
                bestScore={scoresByGame.get("2048")?.bestScore ?? 0}
                onScoreSaved={(score) =>
                  void persistScore({ gameId: "2048", score })
                }
              />
            )}
            {activeGame === "tictactoe" && (
              <TicTacToeGame
                isPaused={isPaused}
                isLocked={isLocked}
                stats={scoresByGame.get("tictactoe")?.stats ?? {}}
                onResult={(outcome) =>
                  void persistScore({
                    gameId: "tictactoe",
                    statsDelta: {
                      [outcome === "win"
                        ? "wins"
                        : outcome === "loss"
                          ? "losses"
                          : "draws"]: 1,
                    },
                  })
                }
              />
            )}
            {activeGame === "minesweeper" && (
              <MinesweeperGame
                isPaused={isPaused}
                isLocked={isLocked}
                bestScore={scoresByGame.get("minesweeper")?.bestScore ?? 0}
                onWin={(seconds) =>
                  void persistScore({
                    gameId: "minesweeper",
                    score: seconds,
                    lowerIsBetter: true,
                    statsDelta: { wins: 1 },
                  })
                }
              />
            )}
            {activeGame === "reaction" && (
              <ReactionGame
                isPaused={isPaused}
                isLocked={isLocked}
                bestMs={scoresByGame.get("reaction")?.bestScore ?? 0}
                onBestMs={(ms) =>
                  void persistScore({
                    gameId: "reaction",
                    score: ms,
                    lowerIsBetter: true,
                  })
                }
              />
            )}

            {/* Pause / Lock Overlay */}
            {(isPaused || isLocked) && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-black/75 p-6 text-center backdrop-blur-xs">
                {isLocked ? (
                  <>
                    <Lock className="h-9 w-9 text-rose-400" />
                    <p className="mt-3 max-w-md text-sm font-semibold text-white">
                      Break time is over! Your next Arcade minutes will become available as your previous play sessions age out of the 2-hour window.
                    </p>
                    {allowance?.nextMinuteInSeconds && (
                      <p className="mt-2 text-xs font-mono text-rose-200">
                        Next minute in {formatDuration(allowance.nextMinuteInSeconds)}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <Pause className="h-9 w-9 text-amber-400" />
                    <p className="mt-3 text-base font-semibold text-white">
                      Game Paused
                    </p>
                    <p className="mt-1 text-xs text-zinc-300">
                      Your break timer is stopped while paused.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleTogglePause()}
                      className="mf-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                    >
                      <Play className="h-3.5 w-3.5" /> Resume Game
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
