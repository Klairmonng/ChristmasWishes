/** Text written by organizers, ending with a full stop unless it already has closing punctuation. */
export function asSentence(text: string): string {
  const t = text.trim();
  return !t || /[.!?…]$/.test(t) ? t : `${t}.`;
}
