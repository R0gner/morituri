/** The one AudioContext of the page, for the sounds and the music. Whoever asks first creates it, so ask only after an input. */
let context: AudioContext | null = null;
const limiters = new WeakMap<BaseAudioContext, AudioNode>();

export function audioContext(): AudioContext | null {
  if (context && context.state !== 'closed') return context;
  const Maker = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Maker) return null;
  try { context = new Maker(); } catch { return null; }
  return context;
}

/** Everything goes out through this: sounds and music together must not get louder than what a loudspeaker can do */
export function speakers(ctx: BaseAudioContext): AudioNode {
  const known = limiters.get(ctx);
  if (known) return known;
  const limiter = ctx.createDynamicsCompressor(), out = ctx.createGain();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.12;
  // A compressor makes up for what it takes away, by itself
  out.gain.value = 0.87;
  limiter.connect(out).connect(ctx.destination);
  limiters.set(ctx, limiter);
  return limiter;
}
