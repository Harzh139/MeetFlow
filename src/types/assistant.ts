import type { ManagerPersonality, TaskPriority, TaskStatus } from "@/types/meetflow";

export type { ManagerPersonality };
export type AssistantVoicePersona = "jarvis_hinglish" | "jarvis_hindi" | "jarvis_english";

export type AssistantConversationState =
  | "idle"
  | "listening"
  | "processing"
  | "speaking"
  | "waiting_confirmation"
  | "disconnected"
  | "quota_exhausted";

export type PendingActionType = "create_task" | "update_task" | "complete_task";

export interface PendingAssistantAction {
  actionId: string;
  type: PendingActionType;
  summary: string;
  payload: {
    // create_task
    title?: string;
    description?: string;
    due_date?: string | null;
    scheduled_date?: string | null;
    priority?: TaskPriority;
    assigned_person?: string | null;
    // update_task / complete_task
    task_id?: string;
    task_title?: string;
    updates?: {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      status?: TaskStatus;
      scheduled_date?: string;
      due_date?: string | null;
      notes?: string;
    };
  };
}

export interface AssistantMessageRecord {
  id: string;
  role: "user" | "assistant";
  content: string;
  spokenText?: string;
  source: "web" | "desktop";
  mode: "text" | "voice";
  toolsUsed?: string[];
  pendingAction?: PendingAssistantAction | null;
  actionStatus?: "pending" | "confirmed" | "denied" | null;
  createdAt: string;
}

export interface FreeTierQuotaStatus {
  provider: "gemini-free-tier" | "local-free-engine";
  activeModel: string;
  verifiedFreeModels: string[];
  isQuotaExhausted: boolean;
  cooldownUntil: string | null;
  requestsThisMinute: number;
  maxRequestsPerMinute: number;
  requestsToday: number;
  maxRequestsPerDay: number;
  hasGeminiApiKey: boolean;
}
