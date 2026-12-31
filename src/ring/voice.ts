/** The microphone of this device: only open while somebody speaks. */
import { audioContext } from '../audio';
import type { Voice } from './post';

/** What the browser can write, the smallest first. Safari only knows the second one. */
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
/** Below that it is not even a quiet room, but a microphone that is switched off */
const DEAD = 0.0004;
/** Decibels between nothing and all of the bar */
const QUIET = -55, LOUD = -12;

export class Microphone {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private ears: { analyser: AnalyserNode; source: AudioNode; data: Float32Array<ArrayBuffer> } | null = null;
  private parts: readonly Blob[] = [];
  /** Each time is another one: whoever has let go in the meantime does not get the answer of the time before */
  private turn = 0;
  private from = 0;

  /** on: it records. none: there is no microphone. refused: somebody does not want it. gone: end() or drop() came first. */
  async begin(): Promise<'on' | 'none' | 'refused' | 'gone'> {
    const turn = ++this.turn;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return 'none';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) { return ['NotAllowedError', 'SecurityError'].includes((e as DOMException)?.name) ? 'refused' : 'none'; }
    if (turn !== this.turn) { for (const track of stream.getTracks()) track.stop(); return 'gone'; }
    this.stream = stream;
    // Of this recording alone: the one before may still say its last word
    const parts: Blob[] = this.parts = [];
    try {
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      this.recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32_000 });
      this.recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
      this.recorder.start();
    } catch { this.close(); return 'none'; }
    this.from = performance.now();
    this.listen(stream);
    return 'on';
  }
  get seconds(): number { return this.recorder ? (performance.now() - this.from) / 1000 : 0; }
  /** How loud it is now, 0 to 1. null: this browser does not say. dead: nothing at all comes from it. */
  level(): { much: number; dead: boolean } | null {
    if (!this.ears || audioContext()?.state !== 'running') return null;
    const { analyser, data } = this.ears;
    analyser.getFloatTimeDomainData(data);
    const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length), db = 20 * Math.log10(rms + 1e-9);
    return { much: Math.max(0, Math.min(1, (db - QUIET) / (LOUD - QUIET))), dead: rms < DEAD };
  }
  /** What was said. null: nothing. */
  async end(): Promise<Voice | null> {
    const { recorder, parts } = this;
    this.turn++;
    if (!recorder) return null;
    const type = (recorder.mimeType || 'audio/webm').split(';')[0]!;
    if (recorder.state !== 'inactive') await new Promise<void>((done) => { recorder.onstop = () => done(); recorder.stop(); });
    this.close();
    const all = new Blob([...parts], { type });
    return all.size ? { type, data: await all.arrayBuffer() } : null;
  }
  drop(): void {
    this.turn++;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.close();
  }

  private listen(stream: MediaStream): void {
    const ctx = audioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream), analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      this.ears = { analyser, source, data: new Float32Array(analyser.fftSize) };
    } catch { this.ears = null; }
  }
  private close(): void {
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.ears?.source.disconnect();
    this.stream = this.recorder = this.ears = null;
  }
}
