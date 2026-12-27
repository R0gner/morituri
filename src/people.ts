/** People who do not come from the lobby, and bots. */
import { t } from './i18n';
import type { Person } from './sim';

const COLORS = ['#d8402f', '#2f6fd8', '#e5b52c', '#3da35a', '#9a4fd0', '#ef7f2d', '#35b8b8', '#e86aa6'];

export const isBot = (id: string): boolean => id.startsWith('bot-');
/** Bots in the first colours that nobody else has */
export function withBots(people: readonly Person[], count: number): Person[] {
  const free = COLORS.filter((c) => !people.some((p) => p.color.toLowerCase() === c));
  return [...people, ...Array.from({ length: count }, (_, i): Person => ({ id: `bot-${i + 1}`, name: `${t().bot} ${i + 1}`, color: free[i % free.length]!, bot: true }))];
}
export const somebody = (id: string, place: number): Person => ({ id, name: `${place + 1}`, color: COLORS[place % COLORS.length]!, bot: false });
