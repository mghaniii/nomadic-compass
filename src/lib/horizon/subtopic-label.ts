/** Shared by the quiz bank and browser-side recall filter. */
export function normalizeSubtopicLabel(subtopic: string): string {
  return subtopic.replace(/\s+/g, ' ').trim();
}

export function normalizeSubtopicKey(subtopic: string): string {
  return normalizeSubtopicLabel(subtopic).toLowerCase();
}
