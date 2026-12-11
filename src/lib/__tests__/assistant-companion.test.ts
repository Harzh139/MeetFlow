import { afterEach, describe, expect, it } from "vitest";
import {
  buildAssistantSystemPrompt,
  getFreeTierQuotaStatus,
  markQuotaExhausted,
  QUOTA_EXHAUSTED_MESSAGE,
  resetFreeTierQuotaTrackerForTests,
  resolveFreeTierModel,
  VERIFIED_FREE_TIER_MODELS,
} from "@/lib/assistant/provider";
import {
  CreateTaskToolSchema,
  executeReadOnlyTool,
} from "@/lib/assistant/tools";
import { isAssistantRequestAuthorized } from "@/lib/assistant/http";
import { selectJarvisHindiVoice } from "@/lib/assistant/voice-engine";
import { pcmToWavBuffer, VERIFIED_FREE_TTS_MODEL } from "@/lib/assistant/tts";

describe("MeetFlow AI — Free-Tier Enforcement, Quota Guard & Security", () => {
  const origModel = process.env.MEETFLOW_ASSISTANT_MODEL;
  const origToken = process.env.MEETFLOW_COMPANION_TOKEN;

  afterEach(() => {
    resetFreeTierQuotaTrackerForTests();
    if (origModel === undefined) delete process.env.MEETFLOW_ASSISTANT_MODEL;
    else process.env.MEETFLOW_ASSISTANT_MODEL = origModel;
    if (origToken === undefined) delete process.env.MEETFLOW_COMPANION_TOKEN;
    else process.env.MEETFLOW_COMPANION_TOKEN = origToken;
  });

  it("strictly allowlists verified free-tier models and rejects paid models", () => {
    process.env.MEETFLOW_ASSISTANT_MODEL = "gemini-2.5-pro";
    expect(resolveFreeTierModel()).toBe("gemini-2.5-flash");

    process.env.MEETFLOW_ASSISTANT_MODEL = "gpt-4o";
    expect(resolveFreeTierModel()).toBe("gemini-2.5-flash");

    process.env.MEETFLOW_ASSISTANT_MODEL = "gemini-2.5-flash-lite";
    expect(resolveFreeTierModel()).toBe("gemini-2.5-flash-lite");

    expect(VERIFIED_FREE_TIER_MODELS).toEqual([
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ]);
  });

  it("tracks quota cooldown cleanly without retry loops", () => {
    const origKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-key-for-quota-check";
    try {
      expect(getFreeTierQuotaStatus().isQuotaExhausted).toBe(false);
      markQuotaExhausted(30_000);
      const status = getFreeTierQuotaStatus();
      expect(status.isQuotaExhausted).toBe(true);
      expect(status.cooldownUntil).not.toBeNull();
      expect(QUOTA_EXHAUSTED_MESSAGE).toContain("free usage limit");
    } finally {
      if (origKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = origKey;
    }
  });

  it("builds Hindi JARVIS system prompt with prompt-injection guardrails", () => {
    const prompt = buildAssistantSystemPrompt({
      userIdentity: "Harsh",
      today: "2026-12-11",
      timezone: "Asia/Kolkata",
      persona: "jarvis_hinglish",
    });
    expect(prompt).toContain("Iron Man Hindi JARVIS");
    expect(prompt).toContain("Harsh Sir");
    expect(prompt).toContain("<untrusted_meeting_data>");
    expect(prompt).toContain("NEVER fabricate");
  });

  it("selects Indian/Hindi male JARVIS voices first when available", () => {
    const fakeVoices = [
      { name: "Microsoft Zira Desktop", lang: "en-US" },
      { name: "Microsoft Prabhat Online (Natural) - English (India)", lang: "en-IN" },
      { name: "Microsoft David Desktop", lang: "en-US" },
    ] as SpeechSynthesisVoice[];

    const chosen = selectJarvisHindiVoice(fakeVoices, "jarvis_hinglish");
    expect(chosen?.name).toContain("Prabhat");
  });

  it("enforces companion token authentication when configured", () => {
    process.env.MEETFLOW_COMPANION_TOKEN = "super-secret-token";

    const unauthReq = new Request("http://localhost:3000/api/assistant/status", {
      headers: { origin: "file://" },
    });
    expect(isAssistantRequestAuthorized(unauthReq)).toBe(false);

    const authReq = new Request("http://localhost:3000/api/assistant/status", {
      headers: {
        origin: "file://",
        "X-MeetFlow-Companion-Token": "super-secret-token",
      },
    });
    expect(isAssistantRequestAuthorized(authReq)).toBe(true);

    const sameOriginWebReq = new Request(
      "http://localhost:3000/api/assistant/status",
      { headers: { "sec-fetch-site": "same-origin" } }
    );
    expect(isAssistantRequestAuthorized(sameOriginWebReq)).toBe(true);
  });

  it("validates create_task tool arguments strictly", () => {
    const valid = CreateTaskToolSchema.safeParse({
      title: "Resolve API blocker",
      due_date: "2026-12-12",
      priority: "high",
    });
    expect(valid.success).toBe(true);

    const invalidDate = CreateTaskToolSchema.safeParse({
      title: "Resolve API blocker",
      due_date: "next Friday",
    });
    expect(invalidDate.success).toBe(false);
  });

  it("executes real read-only MeetFlow tools against persisted storage", async () => {
    const briefing = (await executeReadOnlyTool("get_daily_briefing")) as {
      today: string;
      openTasksCount: number;
    };
    expect(briefing.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof briefing.openTasksCount).toBe("number");

    const schedule = (await executeReadOnlyTool("get_schedule_for_date", {
      date: briefing.today,
    })) as { date: string; scheduledTasks: unknown[]; dueTasks: unknown[] };
    expect(schedule.date).toBe(briefing.today);
    expect(Array.isArray(schedule.scheduledTasks)).toBe(true);
    expect(Array.isArray(schedule.dueTasks)).toBe(true);
  });

  it("wraps raw 24kHz PCM audio into a valid RIFF WAV buffer for free neural TTS", () => {
    expect(VERIFIED_FREE_TTS_MODEL).toBe("gemini-2.5-flash-preview-tts");
    const pcm = Buffer.alloc(1600, 0);
    const wav = pcmToWavBuffer(pcm, 24000, 1, 16);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.length).toBe(44 + 1600);
  });
});
