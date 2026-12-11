import { NextResponse } from "next/server";
import { z } from "zod";
import { executeConfirmedAction } from "@/lib/assistant/tools";
import {
  appendAssistantMessage,
  findPendingActionMessage,
  updateAssistantMessageActionStatus,
} from "@/lib/storage";
import {
  buildAssistantCorsHeaders,
  isAssistantRequestAuthorized,
  unauthorizedAssistantResponse,
} from "@/lib/assistant/http";

export const dynamic = "force-dynamic";

const ConfirmActionSchema = z.object({
  actionId: z.string().trim().min(1),
  decision: z.enum(["confirm", "deny"]),
  source: z.enum(["web", "desktop"]).optional().default("web"),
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
    const parsed = ConfirmActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid confirmation payload." },
        { status: 400, headers: buildAssistantCorsHeaders(request) }
      );
    }

    const pendingMsg = await findPendingActionMessage(parsed.data.actionId);
    if (!pendingMsg || !pendingMsg.pendingAction) {
      return NextResponse.json(
        { error: "Pending action not found or already resolved." },
        { status: 404, headers: buildAssistantCorsHeaders(request) }
      );
    }

    if (parsed.data.decision === "deny") {
      await updateAssistantMessageActionStatus(pendingMsg.id, "denied");
      const cancelMsg = await appendAssistantMessage({
        role: "assistant",
        content:
          "Bilkul Sir, maine woh action cancel kar diya hai. Koi badlav nahi kiya gaya.",
        spokenText:
          "Bilkul Sir, maine woh action cancel kar diya hai. Koi badlav nahi kiya gaya.",
        source: parsed.data.source,
        mode: "text",
      });
      return NextResponse.json(
        { ok: true, mutated: false, assistantMessage: cancelMsg },
        { status: 200, headers: buildAssistantCorsHeaders(request) }
      );
    }

    const exec = await executeConfirmedAction(pendingMsg.pendingAction);
    await updateAssistantMessageActionStatus(pendingMsg.id, "confirmed");
    const confirmMsg = await appendAssistantMessage({
      role: "assistant",
      content: exec.message,
      spokenText: exec.message,
      source: parsed.data.source,
      mode: "text",
      toolsUsed: [pendingMsg.pendingAction.type],
    });

    return NextResponse.json(
      {
        ok: exec.ok,
        mutated: exec.ok,
        result: exec.result ?? null,
        assistantMessage: confirmMsg,
      },
      { status: 200, headers: buildAssistantCorsHeaders(request) }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to execute action.";
    return NextResponse.json(
      { error: msg },
      { status: 500, headers: buildAssistantCorsHeaders(request) }
    );
  }
}
