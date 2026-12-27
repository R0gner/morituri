/** The music follows the fight. Two kinds of it, see settings.ts: composed by code (own/) and pieces from a free library. */
import { audioContext, speakers } from '../audio';
import type { Part } from '../sim';
import { Deck, type Player } from './deck';
import { LibraryPlayer } from './library';
import { Follow, type Scene } from './mood';
import { OwnPlayer } from './own';
import { musicSettings, type MusicKind } from './settings';

export { credits, type Credit } from './credits';
export { musicSettings, type MusicKind } from './settings';

const PLAYERS: Record<MusicKind, new (ctx: BaseAudioContext, out: AudioNode, seed: number) => Player> = { own: OwnPlayer, library: LibraryPlayer };
const INPUTS = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
/** While somebody has pressed pause */
const PAUSED = 0.4;

/** The same seed plays the same */
export function createDeck(ctx: BaseAudioContext, kind: MusicKind, out: AudioNode, seed = Math.floor(Math.random() * 2 ** 32)): Deck {
  const bus = ctx.createGain();
  return new Deck(ctx, new PLAYERS[kind](ctx, bus, seed), out, bus);
}

/** scene: whether a menu is in front of the fight, or the match has been won */
export function createMusic(scene: () => Scene = () => 'fight'): Part {
  const follow = new Follow();
  let ctx: AudioContext | null = null, volume: GainNode | null = null, deck: Deck | null = null, kind: MusicKind | null = null, loud = -1, still = 0;

  const wake = (): void => {
    ctx = audioContext();
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => undefined);
    if (ctx?.state === 'running') for (const name of INPUTS) removeEventListener(name, wake, true);
  };
  if (typeof document !== 'undefined') for (const name of INPUTS) addEventListener(name, wake, { capture: true, passive: true });

  const choose = (on: AudioContext, out: GainNode): Deck => {
    if (deck && kind === musicSettings.kind) return deck;
    deck?.stop(on.currentTime);
    kind = musicSettings.kind;
    deck = createDeck(on, kind, out);
    // Without music the game goes on as well
    deck.player.load().catch((e: unknown) => console.warn('No music', e));
    return deck;
  };

  return {
    name: 'music',
    begin() { follow.begin(); },
    show(frame) {
      const at = scene(), mood = follow.next(frame, at);
      if (ctx?.state !== 'running') {
        if (navigator.getGamepads?.().some((pad) => pad?.buttons.some((b) => b.pressed))) wake();
        return;
      }
      if (!volume) { volume = ctx.createGain(); volume.gain.value = 0; volume.connect(speakers(ctx)); }
      // Nothing is loaded for somebody who wants no music
      if (musicSettings.volume <= 0 && !deck) return;
      const now = ctx.currentTime, playing = choose(ctx, volume);
      still = frame.seconds > 0 ? now : still;
      const wanted = document.hidden ? 0 : musicSettings.volume * (at === 'fight' && now - still > 0.3 ? PAUSED : 1);
      if (wanted !== loud) { loud = wanted; volume.gain.cancelScheduledValues(now); volume.gain.setTargetAtTime(wanted, now, 0.15); }
      playing.set(mood, now);
      playing.player.advance(now);
    },
  };
}
