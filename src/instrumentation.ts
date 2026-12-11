export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBackgroundAutoSync } = await import("@/lib/auto-sync");
    startBackgroundAutoSync();
  }
}
