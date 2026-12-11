"use client";

import type { AssistantVoicePersona } from "@/types/assistant";

/**
 * Selects the closest Hindi / Indian-English JARVIS-style male voice
 * available via the free OS/Browser SpeechSynthesis API.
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
            // Signature Hindi-Iron-Man JARVIS Hinglish voice order:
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

  // Fallback by locale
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
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakAsJarvis(params: {
  text: string;
  persona: AssistantVoicePersona;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  window.speechSynthesis.cancel();
  const clean = params.text.replace(/[*_`#]/g, "").trim();
  if (!clean) return false;

  const utterance = new SpeechSynthesisUtterance(clean);
  const voices = window.speechSynthesis.getVoices();
  const chosen = selectJarvisHindiVoice(voices, params.persona);

  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  } else {
    utterance.lang = params.persona === "jarvis_hindi" ? "hi-IN" : "en-IN";
  }

  // Composed, calm, slightly deep JARVIS delivery cadence
  utterance.rate = 0.97;
  utterance.pitch = 0.86;
  utterance.volume = 1.0;

  utterance.onstart = () => params.onStart?.();
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = () => params.onError?.();

  window.speechSynthesis.speak(utterance);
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
