import { NextResponse } from "next/server";
import { UpdateSettingsSchema } from "@/lib/schema";
import { getUserSettings, updateUserSettings } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getUserSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "settings"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid settings payload: ${details}` },
        { status: 400 }
      );
    }

    const updated = await updateUserSettings(parsed.data);
    return NextResponse.json({ settings: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
