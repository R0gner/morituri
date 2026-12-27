/** Where a connection comes from, only to count them. Nobody writes it down. */
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/** Addresses of a home or of containers: many people can be behind one, and strangers from far away are not */
const NEAR = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe[89ab])/i;

/** All that somebody has of their own: with the new addresses the first half, the rest changes all the time. null: not known. */
export function placeOf(address: string): string | null {
  const text = address.trim().replace(/^::ffff:(?=[\d.]+$)/i, '');
  if (!isIP(text) || NEAR.test(text)) return null;
  if (isIP(text) === 4) return text;
  const [front = '', back] = text.split('::'), first = front ? front.split(':') : [], last = back ? back.split(':') : [];
  const all = back === undefined ? first : [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return all.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':');
}
/** The web server in front writes the address it sees as the last one. Whatever stands before that anybody can have made up. */
export const addressOf = ({ headers }: IncomingMessage): string | null => placeOf(String(headers['x-forwarded-for'] ?? '').split(',').pop() ?? '');
