"use client";

import type { AssistantVoicePersona } from "@/types/assistant";

let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeTtsAbort: AbortController | null = null;

/**
 * Selects the closest Hindi / Indian-English JARVIS-style male voice
 * as an offline fallback when neural TTS is unavailable.
 */
export function selectJarvisHindiVoice(
  voices: SpeechSynthesisVoice[],
  persona: AssistantVoicePersona
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const preferredNames =
    persona === "jarvis_hindi"
      ? [
          "microsoft madhur",
          "microsoft hemant",
          "google हिन्दी",
          "hindi",
          "microsoft prabhat",
          "microsoft ravi",
        ]
      : persona === "jarvis_english"
        ? [
            "microsoft george",
            "microsoft ryan",
            "google uk english male",
            "microsoft prabhat",
            "microsoft ravi",
            "microsoft david",
          ]
        : [
            "microsoft prabhat",
            "microsoft madhur",
            "microsoft hemant",
            "microsoft ravi",
            "google हिन्दी",
            "google uk english male",
            "microsoft george",
            "microsoft david",
          ];

  for (const target of preferredNames) {
    const match = voices.find((v) => v.name.toLowerCase().includes(target));
    if (match) return match;
  }

  const targetLang = persona === "jarvis_hindi" ? "hi-in" : "en-in";
  const byLocale = voices.find((v) =>
    v.lang.toLowerCase().startsWith(targetLang)
  );
  if (byLocale) return byLocale;

  const hiOrIn = voices.find(
    (v) =>
      v.lang.toLowerCase().startsWith("hi") ||
      v.lang.toLowerCase().includes("-in")
  );
  if (hiOrIn) return hiOrIn;

  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) ?? voices[0];
}

export function cancelJarvisSpeech(): void {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.src = "";
    } catch {
      // Ignore
    }
    activeAudioEl = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function speakWithBrowserFallback(params: {
  clean: string;
  persona: AssistantVoicePersona;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onEnd?.();
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(params.clean);
  const voices = window.speechSynthesis.getVoices();
  const chosen = selectJarvisHindiVoice(voices, params.persona);

  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  } else {
    utterance.lang = params.persona === "jarvis_hindi" ? "hi-IN" : "en-IN";
  }

  utterance.rate = 0.97;
  utterance.pitch = 0.86;
  utterance.volume = 1.0;

  utterance.onstart = () => params.onStart?.();
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = () => params.onError?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

/**
 * Plays natural neural Hindi JARVIS voice via Gemini 2.5 Flash Free-Tier TTS
 * (`/api/assistant/tts`), with seamless fallback to browser SpeechSynthesis if offline/429.
 */
export function speakAsJarvis(params: {
  text: string;
  persona: AssistantVoicePersona;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): boolean {
  if (typeof window === "undefined") return false;

  cancelJarvisSpeech();
  const clean = params.text.replace(/[*_`#]/g, "").trim();
  if (!clean) return false;

  const controller = new AbortController();
  activeTtsAbort = controller;

  void (async () => {
    try {
      const res = await fetch("/api/assistant/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, persona: params.persona }),
        signal: controller.signal,
      });

      if (!res.ok) {
        if (!controller.signal.aborted) {
          speakWithBrowserFallback({ ...params, clean });
        }
        return;
      }

      const blob = await res.blob();
      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(blob);
      activeAudioUrl = url;
      const audio = new Audio(url);
      activeAudioEl = audio;

      audio.onplay = () => params.onStart?.();
      audio.onended = () => {
        cancelJarvisSpeech();
        params.onEnd?.();
      };
      audio.onerror = () => {
        cancelJarvisSpeech();
        speakWithBrowserFallback({ ...params, clean });
      };

      await audio.play();
    } catch {
      if (!controller.signal.aborted) {
        speakWithBrowserFallback({ ...params, clean });
      }
    }
  })();

  return true;
}

export interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: {
    results: ArrayLike<{
      isFinal: boolean;
      0: { transcript: string };
    }>;
  }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export function createSpeechRecognition(
  persona: AssistantVoicePersona
): BrowserSpeechRecognitionLike | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = persona === "jarvis_hindi" ? "hi-IN" : "en-IN";
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  return rec;
}
