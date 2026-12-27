/** #lab=music: every state of both kinds, and a whole round. The same deck as in the game, only told by buttons what to do. */
import { audioContext, speakers } from '../audio';
import { t } from '../i18n';
import type { LabItem, LabView } from '../labitem';
import { credits } from './credits';
import type { Deck } from './deck';
import { createDeck, musicSettings, type MusicKind } from './index';
import type { Mood } from './mood';

const KINDS: readonly MusicKind[] = ['own', 'library'];
const MOODS: readonly Mood[] = ['menu', 'calm', 'fight', 'last', 'silent', 'victory'];
type Script = readonly (readonly [second: number, mood: Mood])[];
/** Forty seconds, and the victory */
export const ROUND: Script = [[0, 'calm'], [3, 'fight'], [26, 'last'], [40, 'silent'], [42.6, 'victory']];

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

function open(place: HTMLElement): LabView {
  const words = t().music, says = make('p'), buttons = new Map<string, HTMLButtonElement>();
  let deck: Deck | null = null, kind: MusicKind | null = null, out: GainNode | null = null, began = 0, script: Script = [], ctx: AudioContext | null = null;

  const stop = (): void => { if (ctx) deck?.stop(ctx.currentTime); deck = null; kind = null; script = []; };
  const mark = (id: string): void => { for (const [k, b] of buttons) b.setAttribute('aria-pressed', String(k === id)); };
  const play = async (which: MusicKind, what: Script): Promise<void> => {
    ctx = audioContext();
    if (!ctx) return;
    void ctx.resume();
    if (!out) { out = ctx.createGain(); out.gain.value = musicSettings.volume; out.connect(speakers(ctx)); }
    if (kind !== which || what.length > 1) { stop(); deck = createDeck(ctx, which, out); kind = which; }
    const mine = deck!;
    says.textContent = words.loading;
    await mine.player.load().catch(() => undefined);
    if (mine !== deck) return;
    script = what;
    began = ctx.currentTime;
  };
  const button = (id: string, text: string, onclick: () => void): HTMLButtonElement => {
    const b = make('button', { type: 'button', textContent: text, onclick: () => { mark(id); onclick(); } });
    buttons.set(id, b);
    return b;
  };
  const loud = make('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(musicSettings.volume), ariaLabel: words.volume });
  loud.oninput = () => { musicSettings.volume = Number(loud.value); if (out && ctx) out.gain.setTargetAtTime(musicSettings.volume, ctx.currentTime, 0.05); };
  const board = make('div', {},
    ...KINDS.flatMap((k) => [
      make('h2', { textContent: words.kinds[k] }),
      make('p', {}, ...MOODS.map((m) => button(`${k}-${m}`, words.moods[m], () => void play(k, [[0, m]])))),
      make('p', {}, button(`${k}-round`, words.round, () => void play(k, ROUND))),
    ]),
    make('p', {}, button('stop', words.stop, () => { stop(); says.textContent = ''; }), make('label', {}, ` ${words.volume} `, loud)), says,
    make('p', { textContent: `${words.pieces}: ${credits.map((c) => `"${c.title}" ${c.author}, ${c.licence}`).join('. ')}` }));
  Object.assign(board.style, { padding: '24px', overflow: 'auto', height: '100%', boxSizing: 'border-box' });
  place.replaceChildren(board);

  return {
    at() {
      if (!ctx || !deck || !script.length) return;
      const now = ctx.currentTime, since = now - began, mood = moodAt(script, since);
      deck.set(mood, now);
      deck.player.advance(now);
      says.textContent = `${words.moods[mood]} ${since.toFixed(1)} s`;
    },
    close() { stop(); place.replaceChildren(); },
  };
}
const moodAt = (script: Script, second: number): Mood => script.reduce((mood, [from, next]) => (second >= from ? next : mood), script[0]![1]);

/** The same without a loudspeaker and as fast as it goes, for measuring. work: seconds of one core for each second of music. */
export async function render(kind: MusicKind, script: Script, seconds: number, rate: number, seed: number): Promise<{ buffer: AudioBuffer; work: number }> {
  const ctx = new OfflineAudioContext(2, Math.floor(seconds * rate), rate), deck = createDeck(ctx, kind, ctx.destination, seed);
  await deck.player.load();
  const tell = (): void => { deck.set(moodAt(script, ctx.currentTime), ctx.currentTime); deck.player.advance(ctx.currentTime); };
  tell();
  for (let at = 0.1; at < seconds; at += 0.1) void ctx.suspend(at).then(() => { tell(); void ctx.resume(); });
  const began = performance.now(), buffer = await ctx.startRendering();
  return { buffer, work: (performance.now() - began) / 1000 / seconds };
}
if (import.meta.env.DEV || import.meta.env.MODE === 'test') Object.assign(globalThis, { morituriMusicLab: { render, ROUND } });

export const items: LabItem[] = [{ id: 'music', group: 'music', length: 0, open }];
