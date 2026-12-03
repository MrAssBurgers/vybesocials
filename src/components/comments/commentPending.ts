/** What the comment sheet shows when a send fails: 'blocked' hands the text back to edit. */
export function getCommentSendFailure(error: unknown): 'blocked' | string {
  const message = error instanceof Error ? error.message : '';
  if (/blocked/i.test(message)) return 'blocked';
  if (/permission|network|offline|fetch|timeout|unavailable/i.test(message) || !message) return "Couldn't post. Check your connection.";
  return message.length > 80 ? "Couldn't post." : message;
}
