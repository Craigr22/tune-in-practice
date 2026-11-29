/** Meta permits free-form replies for 24 hours after an incoming message. */
export function replyWindowOpen(incomingAt: string | null | undefined, now = Date.now()): boolean {
  if (!incomingAt) return false;
  const age = now - Date.parse(incomingAt);
  return Number.isFinite(age) && age >= 0 && age < 24 * 60 * 60 * 1000;
}