import { NextResponse } from "next/server";
import { AnalyzeRequestSchema } from "@/lib/schema";
import { analyzeMeetingTranscript, GeminiAnalysisError } from "@/lib/gemini";
import { getUserSettings } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = AnalyzeRequestSchema.safeParse(body);

    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; ");
      return NextResponse.json(
        {
          error: `Invalid request payload: ${details}`,
          retryable: false,
        },
        { status: 400 }
      );
    }

    const settings = await getUserSettings();
    const result = await analyzeMeetingTranscript({
      ...parsed.data,
      primaryModel: settings.primaryModel,
      fallbackModel: settings.fallbackModel || null,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof GeminiAnalysisError) {
      return NextResponse.json(
        {
          error: err.message,
          retryable: err.retryable,
          attempts: err.attempts,
        },
        { status: err.statusCode }
      );
    }

    return NextResponse.json(
      {
        error:
          "An unexpected server error occurred while analyzing the meeting. Your transcript has been preserved — please retry.",
        retryable: true,
      },
      { status: 500 }
    );
  }
}
