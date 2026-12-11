import { NextResponse } from "next/server";
import { z } from "zod";
import { synthesizeJarvisNeuralAudio } from "@/lib/assistant/tts";
import {
  buildAssistantCorsHeaders,
  isAssistantRequestAuthorized,
  unauthorizedAssistantResponse,
} from "@/lib/assistant/http";

export const dynamic = "force-dynamic";

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(700),
  persona: z
    .enum(["jarvis_hinglish", "jarvis_hindi", "jarvis_english"])
    .optional()
    .default("jarvis_hinglish"),
});

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildAssistantCorsHeaders(request),
  });
}

export async function POST(request: Request) {
  if (!isAssistantRequestAuthorized(request)) {
    return unauthorizedAssistantResponse(request);
  }
  try {
    const body = await request.json();
    const parsed = TtsRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid TTS payload." },
        { status: 400, headers: buildAssistantCorsHeaders(request) }
      );
    }

    const res = await synthesizeJarvisNeuralAudio(parsed.data);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.message, reason: res.reason },
        {
          status: res.reason === "quota_exhausted" ? 429 : 503,
          headers: buildAssistantCorsHeaders(request),
        }
      );
    }

    return new NextResponse(new Uint8Array(res.wav), {
      status: 200,
      headers: {
        ...buildAssistantCorsHeaders(request),
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
        "X-MeetFlow-TTS-Model": res.model,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "TTS synthesis failed.";
    return NextResponse.json(
      { error: msg },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}
