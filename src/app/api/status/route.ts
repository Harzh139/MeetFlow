import { NextResponse } from "next/server";
import {
  getConfiguredGeminiModel,
  isGeminiConfigured,
  isMockModeForced,
} from "@/lib/gemini";
import { getStorageBackend } from "@/lib/storage";
import { getTodayDateString } from "@/lib/rollover";
import type { SystemStatus } from "@/types/meetflow";

export const dynamic = "force-dynamic";

export async function GET() {
  const hasGeminiApiKey = isGeminiConfigured();
  const status: SystemStatus = {
    configuredModel: getConfiguredGeminiModel(),
    hasGeminiApiKey,
    mockModeEnabled: isMockModeForced() || !hasGeminiApiKey,
    storageBackend: getStorageBackend(),
    today: getTodayDateString(),
  };

  return NextResponse.json(status);
}
