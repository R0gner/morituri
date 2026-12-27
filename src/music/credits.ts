/** Whose pieces are played. CC BY asks for it to be seen in the game, the menus show this list. The same as in CREDITS.md. */
export interface Credit { title: string; author: string; licence: string; licenceUrl: string; url: string; changed: boolean }

const by = ([title, isrc]: readonly [string, string]): Credit => ({
  title, author: 'Kevin MacLeod (incompetech.com)', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: `https://incompetech.com/music/royalty-free/index.html?isrc=${isrc}`, changed: true,
});
export const credits: readonly Credit[] = ([
  ['Drums of the Deep', 'USUAN1400021'],
  ['Big Drumming', 'USUAN2100000'],
  ['The Descent', 'USUAN1200094'],
  ['Mountain Emperor', 'USUAN1700012'],
  ['Movement Proposition', 'USUAN1100778'],
  ['Discovery Hit', 'USUAN1300023'],
] as const).map(by);
