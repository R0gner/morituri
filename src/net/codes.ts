/** Codes of rooms that were opened without a lobby. The server makes them, people read them out, type them or scan them. */
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode } from 'couchgames-sdk/net';

export { CODE_ALPHABET, CODE_LENGTH };
const IN_LINK = /[#&?]room=([^&#\s]*)/i;

/** What somebody has typed or pasted, also a whole link: only the letters a code has, never more than one of them */
export const readCode = (text: string): string => normalizeCode(IN_LINK.exec(text)?.[1] ?? text);
export const isCode = (text: string): boolean => text.length === CODE_LENGTH && readCode(text) === text;
