/** Where something stands in #lab: first what is in the hands, then what is done with it. The ids are those of the lab.ts files. */
export const THINGS = ['body', 'fists', 'sword', 'left', 'swords', 'axe', 'spear', 'stone', 'roundShield', 'largeShield', 'greatsword', 'halberd', 'longSpear', 'arena', 'sand', 'ear'] as const;
export type Thing = (typeof THINGS)[number];

const HELD = [...THINGS].filter((name) => !['body', 'arena', 'sand', 'ear'].includes(name)).sort((a, b) => b.length - a.length);
/** left is a side here, not a sword in the left hand */
const SIDED = /^(stagger|fall|die)-/;
const GROUPS: Readonly<Record<string, Thing>> = { things: 'sand', sound: 'ear', music: 'ear', arena: 'arena' };

export function sorted({ id, group }: { id: string; group: string }): { thing: Thing; move: string } {
  const place = GROUPS[group];
  if (place) return { thing: place, move: id };
  if (group === 'weapons') { const thing = HELD.find((name) => id.startsWith(name))!; return { thing, move: id === thing ? 'model' : 'colors' }; }
  const shield = /^throw-(\w+)-left$/.exec(id);
  if (shield) return { thing: shield[1] as Thing, move: 'throw-left' };
  const thing = SIDED.test(id) ? undefined : HELD.find((name) => id.endsWith(`-${name}`));
  return thing ? { thing, move: id.slice(0, -thing.length - 1) } : { thing: 'body', move: id };
}
