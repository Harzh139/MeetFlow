import { GoogleGenAI } from "@google/genai";
import type { AssistantVoicePersona } from "@/types/assistant";

export const VERIFIED_FREE_TTS_MODEL = "gemini-2.5-flash-preview-tts";

/**
 * Wraps raw 16-bit signed little-endian mono PCM (24kHz from Gemini TTS)
 * in a standard 44-byte RIFF WAV header for universal browser/Electron playback.
 */
export function pcmToWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmData]);
}

function parseSampleRate(mimeType?: string): number {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  return match ? Number(match[1]) : 24000;
}

function buildJarvisDirectorPrompt(
  text: string,
  persona: AssistantVoicePersona
): string {
  if (persona === "jarvis_hindi") {
    return `Speak calmly, smoothly, and naturally in polished Hindi like JARVIS from the Hindi-dubbed Iron Man movie — a composed, respectful, slightly deep male AI voice with natural breathing and steady pacing:\n${text}`;
  }
  if (persona === "jarvis_english") {
    return `Speak calmly, smoothly, and articulately like JARVIS from Iron Man — a composed, refined, slightly deep male AI butler voice with warm intelligence and steady pacing:\n${text}`;
  }
  return `Speak calmly, smoothly, and naturally like JARVIS from the Hindi-dubbed Iron Man movie — a composed, refined, slightly deep Indian male AI voice blending natural Hindi and English effortlessly with warm, confident pacing:\n${text}`;
}

declare global {
  var __meetflowTtsCooldownUntilMs: number | undefined;
  var __meetflowTtsCache: Map<string, { wav: Buffer; createdAt: number }> | undefined;
}

function getCache(): Map<string, { wav: Buffer; createdAt: number }> {
  if (!globalThis.__meetflowTtsCache) {
    globalThis.__meetflowTtsCache = new Map();
  }
  return globalThis.__meetflowTtsCache;
}

export async function synthesizeJarvisNeuralAudio(params: {
  text: string;
  persona: AssistantVoicePersona;
}): Promise<
  | { ok: true; wav: Buffer; model: string; cached: boolean }
  | { ok: false; reason: "no_api_key" | "quota_exhausted" | "error"; message: string }
> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      reason: "no_api_key",
      message: "GEMINI_API_KEY is not configured.",
    };
  }

  const now = Date.now();
  if (
    globalThis.__meetflowTtsCooldownUntilMs &&
    now < globalThis.__meetflowTtsCooldownUntilMs
  ) {
    return {
      ok: false,
      reason: "quota_exhausted",
      message: "Free-tier TTS cooldown active; using browser voice fallback.",
    };
  }

  const cleanText = params.text.replace(/[*_`#]/g, "").trim().slice(0, 700);
  if (!cleanText) {
    return { ok: false, reason: "error", message: "Empty text" };
  }

  const cacheKey = `${params.persona}::${cleanText}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && now - cached.createdAt < 10 * 60 * 1000) {
    return {
      ok: true,
      wav: cached.wav,
      model: VERIFIED_FREE_TTS_MODEL,
      cached: true,
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: VERIFIED_FREE_TTS_MODEL,
      contents: buildJarvisDirectorPrompt(cleanText, params.persona),
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              // Charon: deep, calm, informative male voice — ideal for Hindi JARVIS
              voiceName: "Charon",
            },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find(
      (p) => p.inlineData && p.inlineData.mimeType?.startsWith("audio/")
    );

    if (!audioPart?.inlineData?.data) {
      return {
        ok: false,
        reason: "error",
        message: "Gemini TTS returned no audio payload.",
      };
    }

    const rawBuffer = Buffer.from(audioPart.inlineData.data, "base64");
    const mime = audioPart.inlineData.mimeType ?? "";
    const wav = mime.includes("wav")
      ? rawBuffer
      : pcmToWavBuffer(rawBuffer, parseSampleRate(mime));

    // Keep cache bounded to 25 recent clips
    if (cache.size >= 25) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(cacheKey, { wav, createdAt: now });

    return {
      ok: true,
      wav,
      model: VERIFIED_FREE_TTS_MODEL,
      cached: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/429|RESOURCE_EXHAUSTED|QUOTA|RATE[_ ]LIMIT/i.test(msg)) {
      globalThis.__meetflowTtsCooldownUntilMs = Date.now() + 60_000;
      return {
        ok: false,
        reason: "quota_exhausted",
        message: "Free-tier TTS rate limit reached.",
      };
    }
    return { ok: false, reason: "error", message: msg };
  }
}
