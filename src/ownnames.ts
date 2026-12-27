/** What people were called and which colour they had, kept on this device: whoever comes with the same controller or the keyboard has it again. */
import { cleanName } from './names';

export interface Looks { name: string; color: string }
const STORED = 'morituri-people';
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);

function all(): Record<string, Looks> {
  const out: Record<string, Looks> = {};
  try {
    for (const [device, v] of Object.entries(JSON.parse(localStorage.getItem(STORED) ?? '{}') as Record<string, Partial<Looks> | null>)) {
      const name = typeof v?.name === 'string' ? cleanName(v.name) : '';
      if (name && isColor(v?.color)) out[device] = { name, color: v.color };
    }
  } catch { /* nothing is kept here */ }
  return out;
}
export const looksOf = (device: string): Looks | null => all()[device] ?? null;
export function keepLooks(device: string, { name, color }: Looks): void {
  try { localStorage.setItem(STORED, JSON.stringify({ ...all(), [device]: { name, color } })); } catch { /* then only until the page is closed */ }
}
