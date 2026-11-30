// Shared pending-approval predicate for the server mutations and the chat client.

export function isPendingApprovalPart(p: unknown): boolean {
  return (p as { state?: string } | null)?.state === "approval-requested";
}
