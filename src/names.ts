/** Names people type themselves. Used by the page and by the server, so it knows neither. */
export const LONGEST = 12;
/** One short line without anything that cannot be seen. '': nothing is left. */
export function cleanName(text: string): string {
  // Not normalize('NFKC'): a name stays as it was written. More than two marks on one letter grow over what stands next to them.
  const plain = text.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
  return Array.from(plain).slice(0, LONGEST).join('').trim();
}
