/** Codes of rooms that were opened without a lobby. The server makes them, people read them out, type them or scan them. */

/** Without I and O, which look like digits */
export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 8;
const IN_LINK = /[#&?]room=([^&#\s]*)/i;

/** What somebody has typed or pasted, also a whole link: only the letters a code has, never more than one of them */
export function readCode(text: string): string {
  const inside = IN_LINK.exec(text)?.[1] ?? text;
  return Array.from(inside.toUpperCase()).filter((c) => CODE_LETTERS.includes(c)).slice(0, CODE_LENGTH).join('');
}
export const isCode = (text: string): boolean => text.length === CODE_LENGTH && readCode(text) === text;
/** For eyes: in two halves */
export const spaced = (code: string): string => `${code.slice(0, CODE_LENGTH / 2)} ${code.slice(CODE_LENGTH / 2)}`.trim();
