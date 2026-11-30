export function canReadChat(
  chat: { userId: string; shared?: boolean } | null,
  userId: string | undefined,
): boolean {
  if (!chat) return false;
  return chat.shared === true || chat.userId === userId;
}
