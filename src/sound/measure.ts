/**
 * Acoustic measurement utilities for verifying generated sounds without hearing them:
 * effective length, peak dBFS, K-weighted loudness, spectral centroid (brightness),
 * and variation distinctiveness / cohesion across the four takes.
 */

export interface SoundMetrics {
  /** Effective duration in seconds until the tail falls 54 dB below peak. */
  duration: number;
  /** Peak absolute sample in dBFS (target: <= -1.0 dBFS). */
  peakDb: number;
  /** K-weighted loudness in dB (ITU-R BS.1770, loudest 100 ms window). */
  loudnessDb: number;
  /** Energy-weighted spectral centroid in Hz (higher = brighter). */
  centroidHz: number;
  /** Linear peak amplitude (0..1+). */
  peak: number;
  /** Sample index of effective tail end. */
  endSample: number;
}

export interface VariationSummary {
  /** Minimum pairwise spectral/envelope difference across the 4 variations (0 = identical). */
  minDiff: number;
  /** Maximum pairwise difference across the 4 variations. */
  maxDiff: number;
  /** Spread of loudness across the 4 variations in dB. */
  loudnessSpreadDb: number;
  /** Relative spread of spectral centroid across the 4 variations (0..1+). */
  centroidSpread: number;
}

/** ITU-R BS.1770 K-weighting biquad coefficients for a given sample rate. */
function kStage(freq: number, q: number, shelfDb: number, rate: number): [number, number, number, number, number] {
  const k = Math.tan((Math.PI * freq) / rate);
  const a0 = 1 + k / q + k * k;
  const vh = 10 ** (shelfDb / 20);
  const vb = vh ** 0.4996667741545416;
  const b0 = shelfDb ? (vh + (vb * k) / q + k * k) / a0 : 1 / a0;
  const b1 = shelfDb ? (2 * (k * k - vh)) / a0 : -2 / a0;
  const b2 = shelfDb ? (vh - (vb * k) / q + k * k) / a0 : 1 / a0;
  const a1 = (2 * (k * k - 1)) / a0;
  const a2 = (1 - k / q + k * k) / a0;
  return [b0, b1, b2, a1, a2];
}

/** In-place iterative radix-2 Cooley-Tukey FFT on real/imaginary arrays of power-of-2 length. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    const wr = Math.cos(step);
    const wi = Math.sin(step);
    for (let start = 0; start < n; start += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const tr = cr * re[b]! - ci * im[b]!;
        const ti = cr * im[b]! + ci * re[b]!;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const nextR = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nextR;
      }
    }
  }
}

/** Compute energy-weighted spectral centroid in Hz using overlapping Hann-windowed FFT frames. */
export function spectralCentroid(samples: Float32Array, sampleRate: number, endSample = samples.length): number {
  const n = 1024;
  const hop = 512;
  const limit = Math.min(samples.length, Math.max(1, endSample));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const binHz = sampleRate / n;
  let weightedFreq = 0;
  let totalMag = 0;

  for (let offset = 0; offset < limit; offset += hop) {
    re.fill(0);
    im.fill(0);
    const count = Math.min(n, limit - offset);
    for (let i = 0; i < count; i++) {
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      re[i] = samples[offset + i]! * win;
    }
    fft(re, im);
    const half = n >> 1;
    for (let k = 1; k < half; k++) {
      const mag = Math.hypot(re[k]!, im[k]!);
      weightedFreq += k * binHz * mag;
      totalMag += mag;
    }
  }
  return totalMag > 1e-9 ? weightedFreq / totalMag : 0;
}

/** Measure peak, K-weighted loudness, effective length, and spectral centroid of a mono buffer. */
export function measureBuffer(samples: Float32Array, sampleRate: number): SoundMetrics {
  const [a0, a1, a2, a3, a4] = kStage(1681.974450955533, 0.7071752369554196, 3.999843853973347, sampleRate);
  const [b0, b1, b2, b3, b4] = kStage(38.13547087602444, 0.5003270373238773, 0, sampleRate);
  const block = Math.max(1, Math.round(sampleRate / 100));
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  let peak = 0;
  let sum = 0;
  let win = 0;
  let best = 0;
  const blocks: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const y = a0 * x + a1 * x1 + a2 * x2 - a3 * y1 - a4 * y2;
    const z = b0 * y + b1 * y1 + b2 * y2 - b3 * z1 - b4 * z2;
    x2 = x1; x1 = x;
    y2 = y1; y1 = y;
    z2 = z1; z1 = z;
    const ax = Math.abs(x);
    if (ax > peak) peak = ax;
    sum += z * z;
    if (i % block !== block - 1) continue;
    blocks.push(sum);
    win += sum - (blocks[blocks.length - 11] ?? 0);
    if (win > best) best = win;
    sum = 0;
  }
  const tailWin = win + sum;
  if (tailWin > best) best = tailWin;

  let endSample = samples.length;
  const floor = peak * 0.002;
  while (endSample > 0 && Math.abs(samples[endSample - 1]!) < floor) endSample--;

  const denom = Math.min(samples.length, block * 10);
  const loudnessDb = 10 * Math.log10(Math.max(1e-12, best / Math.max(1, denom)));
  const peakDb = 20 * Math.log10(Math.max(1e-12, peak));
  const centroidHz = peak > 1e-6 ? spectralCentroid(samples, sampleRate, endSample) : 0;

  return {
    duration: endSample / sampleRate,
    peakDb,
    loudnessDb,
    centroidHz,
    peak,
    endSample,
  };
}

/** Normalized L2 waveform distance between two mono buffers (0 = identical, ~1.4 = uncorrelated). */
export function waveformDistance(a: Float32Array, b: Float32Array): number {
  const n = Math.max(a.length, b.length);
  let diff = 0;
  let ea = 0;
  let eb = 0;
  for (let i = 0; i < n; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    const d = va - vb;
    diff += d * d;
    ea += va * va;
    eb += vb * vb;
  }
  const scale = Math.sqrt(Math.max(1e-12, ea) + Math.max(1e-12, eb));
  return Math.sqrt(diff) / scale;
}

/** Compare four rendered variations for distinctiveness and family cohesion. */
export function summarizeVariations(
  metrics: readonly SoundMetrics[],
  buffers: readonly Float32Array[],
): VariationSummary {
  let minDiff = Infinity;
  let maxDiff = 0;
  for (let i = 0; i < buffers.length; i++) {
    for (let j = i + 1; j < buffers.length; j++) {
      const d = waveformDistance(buffers[i]!, buffers[j]!);
      if (d < minDiff) minDiff = d;
      if (d > maxDiff) maxDiff = d;
    }
  }
  const louds = metrics.map((m) => m.loudnessDb);
  const cents = metrics.map((m) => m.centroidHz);
  const meanCent = cents.reduce((s, v) => s + v, 0) / Math.max(1, cents.length);
  const loudnessSpreadDb = louds.length ? Math.max(...louds) - Math.min(...louds) : 0;
  const centroidSpread = meanCent > 1 ? (Math.max(...cents) - Math.min(...cents)) / meanCent : 0;
  return {
    minDiff: Number.isFinite(minDiff) ? minDiff : 0,
    maxDiff,
    loudnessSpreadDb,
    centroidSpread,
  };
}
