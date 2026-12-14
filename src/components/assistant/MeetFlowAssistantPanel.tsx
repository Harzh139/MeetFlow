"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Loader2,
  Mic,
  MicOff,
  Minus,
  PhoneOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  AssistantConversationState,
  AssistantMessageRecord,
  AssistantVoicePersona,
  FreeTierQuotaStatus,
  ManagerPersonality,
} from "@/types/assistant";
import type { ArenaMode } from "@/types/meetflow";
import {
  getArenaModeConfig,
  MANAGER_PERSONALITIES,
} from "@/lib/arena-theme";
import {
  cancelJarvisSpeech,
  createSpeechRecognition,
  speakAsJarvis,
  type BrowserSpeechRecognitionLike,
} from "@/lib/assistant/voice-engine";

interface MeetFlowAssistantPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  arenaMode?: ArenaMode;
  managerPersonality?: ManagerPersonality;
  onPersonalityChange?: (personality: ManagerPersonality) => void;
  activeContext: {
    view: string;
    selectedMeetingId?: string | null;
    selectedMeetingTitle?: string | null;
  };
  onDataMutated?: () => Promise<void>;
}

const STATE_LABEL: Record<AssistantConversationState, string> = {
  idle: "Ready — Click mic or type",
  listening: "Listening... (speak naturally)",
  processing: "Thinking with MeetFlow data...",
  speaking: "Speaking (JARVIS Hindi)...",
  waiting_confirmation: "Waiting for your confirmation",
  disconnected: "Disconnected — Reconnecting...",
  quota_exhausted: "Free-tier quota reached",
};

export function MeetFlowAssistantPanel({
  open,
  onOpenChange,
  arenaMode = "champions_arena",
  managerPersonality = "the_manager",
  onPersonalityChange,
  activeContext,
  onDataMutated,
}: MeetFlowAssistantPanelProps) {
  const modeConfig = getArenaModeConfig(arenaMode);
  const [messages, setMessages] = useState<AssistantMessageRecord[]>([]);
  const [quota, setQuota] = useState<FreeTierQuotaStatus | null>(null);
  const [convState, setConvState] =
    useState<AssistantConversationState>("idle");
  const [persona, setPersona] =
    useState<AssistantVoicePersona>("jarvis_hinglish");
  const [muted, setMuted] = useState(false);
  const [inputText, setInputText] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  // Draggable orb position (persisted across page visits & follows across all tabs)
  const [orbPos, setOrbPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    dragging: boolean;
    moved: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, moved: false, offsetX: 0, offsetY: 0 });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem("meetflow_web_orb_pos");
      if (saved) {
        const parsed = JSON.parse(saved) as { x: number; y: number };
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setOrbPos({
            x: Math.max(12, Math.min(parsed.x, window.innerWidth - 72)),
            y: Math.max(12, Math.min(parsed.y, window.innerHeight - 72)),
          });
          return;
        }
      }
    } catch {
      // Fallback to bottom-right
    }
    setOrbPos({
      x: Math.max(12, window.innerWidth - 84),
      y: Math.max(12, window.innerHeight - 84),
    });
  }, []);

  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      if (!dragRef.current.dragging) return;
      const nextX = Math.max(
        12,
        Math.min(e.clientX - dragRef.current.offsetX, window.innerWidth - 72)
      );
      const nextY = Math.max(
        12,
        Math.min(e.clientY - dragRef.current.offsetY, window.innerHeight - 72)
      );
      dragRef.current.moved = true;
      setOrbPos({ x: nextX, y: nextY });
    }
    function onPointerUp() {
      if (!dragRef.current.dragging) return;
      dragRef.current.dragging = false;
      setOrbPos((curr) => {
        if (curr) {
          try {
            window.localStorage.setItem(
              "meetflow_web_orb_pos",
              JSON.stringify(curr)
            );
          } catch {
            // Ignore
          }
        }
        return curr;
      });
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const recognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/assistant/chat", { cache: "no-store" });
      if (!res.ok) {
        setConvState("disconnected");
        return;
      }
      const data = await res.json();
      setMessages(data.messages ?? []);
      if (data.quota) {
        setQuota(data.quota);
        if (data.quota.isQuotaExhausted) {
          setConvState("quota_exhausted");
        } else {
          setConvState((prev) => (prev === "disconnected" ? "idle" : prev));
        }
      }
    } catch {
      setConvState("disconnected");
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadHistory();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.getVoices();
      }
    }
  }, [open, loadHistory]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, liveTranscript, convState]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setLiveTranscript("");
  }, []);

  const sendMessage = useCallback(
    async (text: string, mode: "text" | "voice") => {
      const clean = text.trim();
      if (!clean) return;
      cancelJarvisSpeech();
      setVoiceError(null);
      setConvState("processing");

      const optimisticUser: AssistantMessageRecord = {
        id: `temp-${Date.now()}`,
        role: "user",
        content: clean,
        source: "web",
        mode,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      try {
        const res = await fetch("/api/assistant/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            source: "web",
            mode,
            persona,
            managerPersonality,
            activeContext,
          }),
        });

        const data = await res.json();
        if (data.quota) setQuota(data.quota);

        if (data.assistantMessage) {
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== optimisticUser.id),
            data.userMessage ?? optimisticUser,
            data.assistantMessage,
          ]);

          const hasPending = Boolean(data.assistantMessage.pendingAction);
          if (data.quotaExhausted || res.status === 429) {
            setConvState("quota_exhausted");
            return;
          }

          if (!muted) {
            const spoken = speakAsJarvis({
              text:
                data.assistantMessage.spokenText ??
                data.assistantMessage.content,
              persona,
              onStart: () => setConvState("speaking"),
              onEnd: () =>
                setConvState(hasPending ? "waiting_confirmation" : "idle"),
              onError: () =>
                setConvState(hasPending ? "waiting_confirmation" : "idle"),
            });
            if (!spoken) {
              setConvState(hasPending ? "waiting_confirmation" : "idle");
            }
          } else {
            setConvState(hasPending ? "waiting_confirmation" : "idle");
          }
        } else {
          setConvState("idle");
        }
      } catch {
        setConvState("disconnected");
        setVoiceError("Could not reach MeetFlow backend. Check connection.");
      }
    },
    [persona, managerPersonality, muted, activeContext]
  );

  const startListening = useCallback(() => {
    // Immediate speech cancellation when user interrupts assistant
    cancelJarvisSpeech();
    setVoiceError(null);

    if (recognitionRef.current) {
      stopListening();
      setConvState("idle");
      return;
    }

    const rec = createSpeechRecognition(persona);
    if (!rec) {
      setVoiceError(
        "Browser voice recognition unavailable here. Use text input below."
      );
      return;
    }

    let finalTranscript = "";
    recognitionRef.current = rec;
    setConvState("listening");
    setLiveTranscript("");

    rec.onresult = (ev) => {
      let interim = "";
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) {
          finalTranscript += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      setLiveTranscript((finalTranscript + " " + interim).trim());
    };

    rec.onerror = (ev) => {
      recognitionRef.current = null;
      setConvState("idle");
      if (ev.error === "not-allowed") {
        setVoiceError("Microphone permission denied. Please allow microphone access.");
      } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setVoiceError(`Voice recognition error: ${ev.error}`);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      const captured = finalTranscript.trim();
      setLiveTranscript("");
      if (captured) {
        void sendMessage(captured, "voice");
      } else {
        setConvState((prev) => (prev === "listening" ? "idle" : prev));
      }
    };

    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setConvState("idle");
    }
  }, [persona, sendMessage, stopListening]);

  async function handleConfirmDecision(
    actionId: string,
    decision: "confirm" | "deny"
  ) {
    setConfirmingId(actionId);
    try {
      const res = await fetch("/api/assistant/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision, source: "web" }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessages((prev) => [
          ...prev.map((m) =>
            m.pendingAction?.actionId === actionId
              ? {
                  ...m,
                  actionStatus:
                    decision === "confirm"
                      ? ("confirmed" as const)
                      : ("denied" as const),
                }
              : m
          ),
          ...(data.assistantMessage ? [data.assistantMessage] : []),
        ]);
        if (data.mutated && onDataMutated) {
          await onDataMutated();
        }
        if (data.assistantMessage && !muted) {
          speakAsJarvis({
            text:
              data.assistantMessage.spokenText ??
              data.assistantMessage.content,
            persona,
            onStart: () => setConvState("speaking"),
            onEnd: () => setConvState("idle"),
            onError: () => setConvState("idle"),
          });
        } else {
          setConvState("idle");
        }
      }
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleClearHistory() {
    cancelJarvisSpeech();
    await fetch("/api/assistant/chat", { method: "DELETE" });
    setMessages([]);
    setConvState("idle");
  }

  function handleEndConversation() {
    cancelJarvisSpeech();
    stopListening();
    setConvState("idle");
    onOpenChange(false);
  }

  // Collapsed Draggable Floating Orb (follows user across every screen & keeps live voice active!)
  if (!open) {
    return (
      <button
        type="button"
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          dragRef.current = {
            dragging: true,
            moved: false,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top,
          };
        }}
        onClick={() => {
          if (!dragRef.current.moved) {
            onOpenChange(true);
          }
        }}
        style={
          orbPos
            ? {
                left: `${orbPos.x}px`,
                top: `${orbPos.y}px`,
                background: modeConfig.orbGradient,
                boxShadow: `0 0 28px ${modeConfig.orbGlow}, 0 8px 20px rgba(0,0,0,0.55)`,
              }
            : {
                right: "20px",
                bottom: "20px",
                background: modeConfig.orbGradient,
                boxShadow: `0 0 28px ${modeConfig.orbGlow}, 0 8px 20px rgba(0,0,0,0.55)`,
              }
        }
        className={`fixed z-50 flex h-14 w-14 cursor-grab items-center justify-center rounded-full text-white transition-transform hover:scale-105 active:cursor-grabbing ${
          convState === "speaking"
            ? "ring-4 ring-emerald-400/50 animate-pulse"
            : convState === "listening"
              ? "ring-4 ring-red-400/60 animate-pulse"
              : ""
        }`}
        aria-label="Open The Manager AI Companion"
        title="Click to open The Manager · Drag anywhere on screen"
      >
        <Sparkles className="h-6 w-6" />
      </button>
    );
  }

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex h-[620px] max-h-[86vh] w-[400px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--mf-accent-border)] bg-[var(--mf-surface)] shadow-2xl"
      role="dialog"
      aria-label="MeetFlow AI Assistant"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div
            className="relative flex h-8 w-8 items-center justify-center rounded-full text-white"
            style={{
              background: modeConfig.orbGradient,
              boxShadow: `0 0 16px ${modeConfig.orbGlow}`,
            }}
          >
            <Sparkles className="h-4 w-4" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--mf-bg-subtle)] ${
                convState === "disconnected"
                  ? "bg-red-500"
                  : convState === "quota_exhausted"
                    ? "bg-amber-400"
                    : "bg-emerald-400"
              }`}
            />
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--mf-text)]">
              The Manager
            </div>
            <div className="text-[10px] text-[var(--mf-text-muted)]">
              {modeConfig.shortName}
              {quota ? ` · ${quota.activeModel}` : ""}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <select
            value={managerPersonality}
            onChange={(e) =>
              onPersonalityChange?.(e.target.value as ManagerPersonality)
            }
            aria-label="AI Manager personality"
            className="mf-input px-2 py-1 text-[10px]"
          >
            {MANAGER_PERSONALITIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!muted) cancelJarvisSpeech();
              setMuted((m) => !m);
            }}
            className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            aria-label={muted ? "Unmute voice" : "Mute voice"}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleClearHistory()}
            className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            aria-label="Clear conversation"
            title="Clear conversation"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            aria-label="Minimize to floating orb"
            title="Minimize to floating orb (keeps voice active)"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleEndConversation}
            className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            aria-label="Close MeetFlow AI"
            title="End conversation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Central Animated Orb & Voice Controls */}
      <div className="flex flex-col items-center border-b border-[var(--mf-border)] px-4 py-4" style={{ background: "var(--mf-hero-glow)" }}>
        <button
          type="button"
          onClick={startListening}
          disabled={convState === "quota_exhausted"}
          style={
            convState === "idle"
              ? {
                  background: modeConfig.orbGradient,
                  boxShadow: `0 0 24px ${modeConfig.orbGlow}`,
                }
              : undefined
          }
          className={`relative flex h-16 w-16 items-center justify-center rounded-full transition-all duration-300 ${
            convState === "listening"
              ? "scale-110 bg-gradient-to-br from-red-500 to-amber-500 shadow-[0_0_32px_rgba(220,38,38,0.65)]"
              : convState === "speaking"
                ? "scale-105 bg-gradient-to-br from-emerald-400 to-amber-500 shadow-[0_0_28px_rgba(52,211,153,0.6)]"
                : convState === "processing"
                  ? "animate-pulse bg-gradient-to-br from-amber-500 to-emerald-600 shadow-[0_0_24px_rgba(212,175,55,0.55)]"
                  : "hover:scale-105"
          }`}
          aria-label={
            convState === "listening" ? "Stop listening" : "Start voice command"
          }
        >
          {convState === "processing" ? (
            <Loader2 className="h-7 w-7 animate-spin text-white" />
          ) : convState === "listening" ? (
            <MicOff className="h-7 w-7 text-white" />
          ) : (
            <Mic className="h-7 w-7 text-white" />
          )}
        </button>

        <p className="mt-2.5 text-xs font-medium text-[var(--mf-text-secondary)]">
          {STATE_LABEL[convState]}
        </p>

        {liveTranscript && (
          <p className="mt-1 max-w-full truncate rounded-lg bg-[var(--mf-bg-subtle)] px-2.5 py-1 text-xs italic text-[var(--mf-accent-text)]">
            &ldquo;{liveTranscript}&rdquo;
          </p>
        )}

        {voiceError && (
          <p className="mt-1 text-center text-[11px] text-rose-400">
            {voiceError}
          </p>
        )}

        {convState === "speaking" && (
          <button
            type="button"
            onClick={() => {
              cancelJarvisSpeech();
              setConvState("idle");
            }}
            className="mt-2 inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-1 text-[11px] font-medium text-rose-300"
          >
            <PhoneOff className="h-3 w-3" /> Interrupt
          </button>
        )}
      </div>

      {/* Conversation History */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
      >
        {messages.length === 0 ? (
          <div className="space-y-2.5 py-4 text-center">
            <p className="text-xs font-medium text-[var(--mf-text)]">
              Namaste Sir — MeetFlow AI online hai.
            </p>
            <p className="text-[11px] text-[var(--mf-text-muted)]">
              Click the orb to speak or try a quick prompt:
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {[
                "What should I focus on today?",
                "What was discussed in my last meeting?",
                "Any pending commitments?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q, "text")}
                  className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--mf-text-secondary)] transition hover:border-[var(--mf-accent-border)] hover:text-[var(--mf-text)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  m.role === "user"
                    ? "bg-[var(--mf-accent-strong)] text-white"
                    : "border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text)]"
                }`}
              >
                {m.content}
              </div>

              {/* Confirmation Card for Write Actions */}
              {m.pendingAction && (
                <div className="mt-2 w-[90%] rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] p-3 text-xs">
                  <div className="font-semibold text-[var(--mf-text)]">
                    Confirm Action
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--mf-text-secondary)]">
                    {m.pendingAction.summary}
                  </p>
                  {m.actionStatus === "pending" ? (
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={confirmingId === m.pendingAction.actionId}
                        onClick={() =>
                          void handleConfirmDecision(
                            m.pendingAction!.actionId,
                            "confirm"
                          )
                        }
                        className="mf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold"
                      >
                        <Check className="h-3 w-3" /> Confirm
                      </button>
                      <button
                        type="button"
                        disabled={confirmingId === m.pendingAction.actionId}
                        onClick={() =>
                          void handleConfirmDecision(
                            m.pendingAction!.actionId,
                            "deny"
                          )
                        }
                        className="mf-btn-secondary px-3 py-1.5 text-[11px] font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <span className="mt-2 inline-block rounded-full bg-[var(--mf-bg-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--mf-text-muted)]">
                      {m.actionStatus}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Text Input Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!inputText.trim()) return;
          const msg = inputText;
          setInputText("");
          void sendMessage(msg, "text");
        }}
        className="flex items-center gap-2 border-t border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={
            convState === "processing" || convState === "quota_exhausted"
          }
          placeholder="Ask MeetFlow AI anything..."
          className="mf-input flex-1 px-3 py-2 text-xs"
        />
        <button
          type="submit"
          disabled={
            !inputText.trim() ||
            convState === "processing" ||
            convState === "quota_exhausted"
          }
          className="mf-btn-primary flex h-8 w-8 items-center justify-center disabled:opacity-40"
          aria-label="Send message"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
