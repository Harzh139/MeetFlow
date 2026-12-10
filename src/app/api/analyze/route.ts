import { NextResponse } from "next/server";
import { AnalyzeRequestSchema } from "@/lib/schema";
import { analyzeMeetingTranscript, GeminiAnalysisError } from "@/lib/gemini";

export const dynamic = "force-dynamic";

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

    const result = await analyzeMeetingTranscript(parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof GeminiAnalysisError) {
      return NextResponse.json(
        {
          error: err.message,
          retryable: err.retryable,
        },
        { status: err.statusCode }
      );
    }

    const message =
      err instanceof Error
        ? err.message
        : "Unexpected error during meeting analysis.";
    return NextResponse.json(
      {
        error: message,
        retryable: true,
      },
      { status: 500 }
    );
  }
}
