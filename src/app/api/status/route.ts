import { NextResponse } from "next/server";
import {
  getConfiguredFallbackModel,
  getConfiguredGeminiModel,
  isGeminiConfigured,
  isMockModeForced,
} from "@/lib/gemini";
import {
  getStorageBackend,
  getUserSettings,
  getWisprTokens,
} from "@/lib/storage";
import { getTodayDateString } from "@/lib/rollover";
import type { SystemStatus } from "@/types/meetflow";

export const dynamic = "force-dynamic";

export async function GET() {
  const [settings, wisprTokens] = await Promise.all([
    getUserSettings(),
    getWisprTokens(),
  ]);
  const hasGeminiApiKey = isGeminiConfigured();
  const status: SystemStatus = {
    configuredModel: settings.primaryModel || getConfiguredGeminiModel(),
    fallbackModel:
      settings.fallbackModel !== undefined
        ? settings.fallbackModel || null
        : getConfiguredFallbackModel(),
    hasGeminiApiKey,
    mockModeEnabled: isMockModeForced() || !hasGeminiApiKey,
    storageBackend: getStorageBackend(),
    today: getTodayDateString(new Date(), settings.timezone),
    timezone: settings.timezone,
    wisprConnected: Boolean(wisprTokens),
  };

  return NextResponse.json(status);
}
