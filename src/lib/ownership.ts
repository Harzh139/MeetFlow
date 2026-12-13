import type { TaskCategory } from "@/types/meetflow";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether an extracted task owner string refers to the configured user
 * (e.g. "Harsh" matches "Harsh", "Harsh Sharma", "me", "self", but NOT "Harshita" or "Priya").
 */
export function isOwnerMatchingUser(
  assignedPerson: string | null | undefined,
  userIdentity: string
): boolean {
  const owner = (assignedPerson ?? "").trim().toLowerCase();
  if (!owner) return false;

  if (owner === "me" || owner === "self" || owner === "myself" || owner === "i") {
    return true;
  }

  const identity = userIdentity.trim().toLowerCase();
  if (!identity) return false;
  if (owner === identity) return true;

  // Match whole-word tokens (e.g. userIdentity="Harsh" matches "Harsh Sharma",
  // and userIdentity="Harsh Sharma" matches "Harsh")
  const identityTokens = identity.split(/\s+/).filter((t) => t.length >= 2);
  const ownerTokens = owner.split(/\s+/).filter((t) => t.length >= 2);
  if (identityTokens.length === 0 || ownerTokens.length === 0) return false;

  const firstIdentity = identityTokens[0];
  const firstOwner = ownerTokens[0];

  // Primary match: first name matches as a whole word in the other string
  if (firstIdentity === firstOwner) {
    return true;
  }

  const identityWordRegex = new RegExp(`\\b${escapeRegExp(identity)}\\b`, "i");
  if (identityWordRegex.test(owner)) {
    return true;
  }

  return false;
}

/**
 * Returns true if a persisted TaskRecord belongs to the configured user.
 * Filters out team tasks (`category: "other"`) and suggested tasks owned by others.
 */
export function isMyTask(
  task: { category: TaskCategory; assignedPerson: string | null },
  userIdentity: string
): boolean {
  if (task.category !== "mine") return false;
  if (!task.assignedPerson || !task.assignedPerson.trim()) return true;
  return isOwnerMatchingUser(task.assignedPerson, userIdentity);
}
