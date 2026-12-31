/**
 * The people in the stands. Each one has a place, a body out of eight, colours and a mind of their own: they murmur, look at their
 * neighbours, lean forward when it gets close, and jump up at a kill, first those who are near it.
 *
 * No skeletons: a body comes with a few poses (POSES in models.ts), and everybody mixes them by four numbers of their own that the shader
 * reads from a small picture. All with one body are drawn at once, twice: what takes the colour of their clothes, and the rest.
 * Only who is in the picture is moved and drawn, and whoever is far away gets a light body.
 */
import { Color, DataTexture, FloatType, Frustum, InstancedMesh, Matrix4, RedFormat, Sphere, Vector3, type BufferGeometry, type PerspectiveCamera } from 'three/webgpu';
import { mood as shared, type Mood } from '../../mood';
import { inPicture } from '../camera';
import { materials, POSES, type Model, type Slot } from '../models';
import { dice } from '../noise';

/** Somebody's place: their feet are there, and they look along `turn`. stands: all the time, behind the last row. */
export interface Seat { x: number; y: number; z: number; turn: number; stands: boolean; /** Which row it is: 0 right behind the wall, 1 the next one, 2 all others */ row: 0 | 1 | 2; /** Radians: how far to one side whoever they talk to sits, 0: alone */ friend: number; /** Only for the lab: this body */ kind?: Kind }

/** Muted, as wool and linen are, and none of them close to the full colour of a player. The first ones are seen more often. */
const CLOTHES = ['#b7a78c', '#a99372', '#8d7a5c', '#c4b594', '#7c4a36', '#6f5a41', '#8f6a3a', '#666a55', '#6a6672', '#8b5f4c', '#59606a', '#9a8a5e'].map((c) => new Color(c));
/** Skin, hair and what is not dyed: from light to dark */
const TONES = ['#ffffff', '#f6ece2', '#e6d3c2', '#c9ab95', '#a07d66', '#f3e6d8'].map((c) => new Color(c));

const KINDS = ['youth', 'veiled', 'elder', 'drinker', 'farmer', 'waver', 'hooded', 'father'] as const;
export type Kind = (typeof KINDS)[number];
/** How often, and which light body stands for it */
const FOLK: Readonly<Record<Kind, { often: number; light: 0 | 1 }>> = {
  youth: { often: 5, light: 0 }, veiled: { often: 3.5, light: 1 }, elder: { often: 2.5, light: 0 }, drinker: { often: 2.5, light: 0 }, farmer: { often: 2, light: 0 },
  waver: { often: 3, light: 1 }, hooded: { often: 1.6, light: 1 }, father: { often: 0, light: 0 },
};
/** The two rows that are seen from above during the whole fight have only these, so that less is drawn one after the other. Their heads differ most from up there. */
const FIRST: readonly Kind[] = ['veiled', 'elder', 'farmer', 'waver'];
/** From above a light body does for a head, a veil and shoulders. Only the straw hat needs the detailed one, in the first row. */
const SPECIAL: readonly Kind[] = ['farmer'];
/** How they cheer: both arms and jump, clap, a fist or whatever is in the hand again and again */
type Way = 'jump' | 'clap' | 'pump';
const WAYS: Readonly<Record<Kind, readonly Way[]>> = {
  youth: ['jump', 'pump', 'jump'], veiled: ['clap', 'jump'], elder: ['pump', 'clap'], drinker: ['pump'], farmer: ['jump', 'pump'], waver: ['pump', 'jump'], hooded: ['clap', 'pump'], father: ['jump'],
};

/** Metres per second: so quickly a cry runs around, and seconds: how much later than that somebody may be */
const WAVE = 17, LATE = 0.45;
/** Whoever was not in the picture for so long, in seconds, is at once what they want to be */
const AWAY = 0.3;
/** How far around their middle somebody reaches, and metres to and fro before a body becomes a light one or back */
const REACH = 1.3, SWAP = 0.8;

interface Person extends Seat {
  kind: Kind; color: Color; tone: Color; size: number; wide: number; way: Way;
  /** Chance of their own from 0 to 1: when they do something, how lively they are, how easily excited */
  beat: number; lively: number; calm: number;
  up: number; arms: number; clap: number; lean: number; turned: number;
  from: number; until: number; loud: number; shown: number; near: boolean;
}

/** All with one body */
class Bodies {
  readonly meshes: InstancedMesh[];
  count = 0;
  private readonly poses: DataTexture | null;
  /** Who was drawn at which place, and whether that is different now: only then colours are written and sent */
  private readonly who: (Person | undefined)[] = [];
  private others = false;
  constructor(model: Model, private readonly most: number) {
    const both = [model.plain, model.team].filter((g): g is BufferGeometry => !!g), size = Math.max(2, most), width = POSES.length + 1;
    this.poses = both.some((g) => g.morphAttributes['position']) ? new DataTexture(new Float32Array(width * size), width, size, RedFormat, FloatType) : null;
    this.meshes = both.map((geometry) => {
      const mesh = new InstancedMesh(geometry, this.poses ? materials.posed : materials.team, size);
      mesh.setColorAt(0, TONES[0]!);
      if (geometry.morphAttributes['position']) mesh.morphTexture = this.poses;
      mesh.name = geometry === model.team ? 'cloth' : 'body';
      mesh.matrixAutoUpdate = mesh.castShadow = mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      return mesh;
    });
    // Both are at the same place, so it is written and sent once
    for (const mesh of this.meshes) mesh.instanceMatrix = this.meshes[0]!.instanceMatrix;
  }
  put(p: Person, x: number, y: number, z: number, turn: number, roll: number): void {
    const n = this.count++, m = this.meshes[0]!.instanceMatrix.array, i = n * 16, c = Math.cos(turn), s = Math.sin(turn), { size, wide } = p, w = size * wide;
    // Turned, and tilted a little to one side
    m[i] = c * w; m[i + 1] = roll * w; m[i + 2] = -s * w;
    m[i + 4] = -c * roll * size; m[i + 5] = size; m[i + 6] = s * roll * size;
    m[i + 8] = s * w; m[i + 10] = c * w;
    m[i + 12] = x; m[i + 13] = y; m[i + 14] = z; m[i + 15] = 1;
    const mix = this.poses?.image.data as Float32Array | undefined, k = n * (POSES.length + 1);
    if (mix) { mix[k] = 1; mix[k + 1] = p.up; mix[k + 2] = p.lean; mix[k + 3] = p.clap; mix[k + 4] = p.arms; }
    if (this.who[n] === p) return;
    this.who[n] = p;
    this.others = true;
    for (const mesh of this.meshes) mesh.setColorAt(n, mesh.name === 'cloth' ? p.color : p.tone);
  }
  end(): void {
    const { count, meshes, poses } = this, at = meshes[0]!.instanceMatrix;
    // For a single one the new renderer would make another shader: then the second one has no size
    const drawn = count === 1 ? 2 : count;
    if (count === 1) at.array.fill(0, 16, 32);
    for (const mesh of meshes) {
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.count = drawn;
      if (this.others) send(mesh.instanceColor!, drawn);
    }
    if (!count) return;
    this.others = false;
    send(at, drawn);
    if (poses) poses.needsUpdate = true;
  }
  get full(): number { return this.most; }
}
function send(a: InstancedMesh['instanceMatrix'], count: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}
const towards = (from: number, to: number, much: number): number => from + (to - from) * much;

export class Crowd {
  readonly meshes: InstancedMesh[];
  readonly people: Person[];
  private readonly near: Bodies[];
  private readonly light: Bodies[];
  /** Those who are seen from above */
  private few: Person[];
  private time = 0;
  /** All are told to stand, and until when anybody still does something because of a cry */
  private risen = 0;
  private busy = 1;
  private readonly view = new Frustum();
  private readonly ball = new Sphere(new Vector3(), REACH);
  private readonly seen = new Matrix4();

  /** far: whoever is closer than so many metres to the camera has a detailed body. 0: nobody, Infinity: always everybody. */
  constructor(seats: readonly Seat[], bodyOf: (kind: Kind) => Slot, lightOf: (n: 0 | 1) => Slot, public far: number, private readonly mood: Pick<Mood, 'level' | 'cheering'> = shared) {
    this.people = settle(seats);
    this.few = this.people;
    const of = (which: (p: Person) => boolean): number => this.people.filter(which).length;
    this.near = far ? KINDS.map((kind) => new Bodies(bodyOf(kind).model, of((p) => p.kind === kind))) : [];
    this.light = ([0, 1] as const).map((n) => new Bodies(lightOf(n).model, of((p) => FOLK[p.kind].light === n)));
    this.meshes = [...this.near, ...this.light].filter((b) => b.full).flatMap((b) => b.meshes);
    this.next(0, null, false);
  }

  /** From above only the first rows are in the picture, if any */
  seenFrom(high: number, aspect: number, beside: number): void { this.few = this.people.filter((p) => inPicture(high, aspect, p.x, p.y + 1, p.z, beside)); }
  /** Something happened at this place. share: how many of them it moves. lasts: seconds. */
  cry(x: number, z: number, share: number, lasts: number): void {
    for (const p of this.people) {
      if ((p.calm * 7.3 + this.time * 3.1) % 1 > share) continue;
      const from = this.time + Math.hypot(p.x - x, p.z - z) / WAVE + LATE * ((p.beat * 5.7 + this.time * 1.7) % 1);
      // Somebody who still shouts goes on
      if (p.until < this.time) p.from = from;
      p.until = Math.max(p.until, from + lasts * (0.6 + 0.8 * p.lively));
      p.loud = 0.55 + 0.45 * p.lively;
      this.busy = Math.max(this.busy, p.until + 1);
    }
  }
  /** Until the next picture all stand who can bear it no longer */
  rise(): void { this.risen = 1; this.busy = this.time + 1; }
  /** Nobody does anything that has to be seen */
  get quiet(): boolean { return this.time > this.busy && !this.mood.cheering; }

  /** camera: only who is in its picture. null: all of them. above: seen from high up, there are few and most of them are light. */
  next(seconds: number, camera: PerspectiveCamera | null, above: boolean): void {
    this.time += seconds;
    for (const b of this.near) b.count = 0;
    for (const b of this.light) b.count = 0;
    if (camera && !above) {
      camera.updateMatrixWorld();
      this.view.setFromProjectionMatrix(this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    }
    const { far, time, ball } = this, eye = camera?.position;
    for (const p of above ? this.few : this.people) {
      if (eye && !above) {
        ball.center.set(p.x, p.y + 1, p.z);
        if (!this.view.intersectsSphere(ball)) continue;
        const away = Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z);
        p.near = away < far + (p.near ? SWAP : -SWAP);
      } else p.near = far === Infinity || far > 0 && (above ? !p.row && SPECIAL.includes(p.kind) : p.beat < 0.8);   // all of them only before anybody looks, so that both kinds of bodies are ready
      this.live(p, time - p.shown > AWAY ? 1 : 0, Math.min(0.1, time - p.shown));
    }
    this.risen = 0;
    for (const b of this.near) b.end();
    for (const b of this.light) b.end();
  }

  /** What somebody does now. at: at once and not little by little. */
  private live(p: Person, at: 0 | 1, seconds: number): void {
    const { time, mood } = this, { beat, lively, calm } = p, phase = beat * 6.283, soon = (rate: number): number => (at ? 1 : 1 - Math.exp(-seconds * rate));
    p.shown = time;
    const crying = time >= p.from && time < p.until, much = crying ? p.loud : 0;
    // At the end they come up again and again, with short rests, each when they like
    const again = mood.cheering > 0.4 * beat && time >= p.from ? Math.min(1, Math.max(0, 1.9 + 1.9 * Math.sin(time * (0.9 + 0.8 * lively) + phase * 3))) * (0.7 + 0.3 * lively) : 0;
    const wild = Math.max(much, again), waits = this.risen && calm < 0.8 ? 1 : 0;
    // Whoever stands up in the first row hides the others, and from down there the edge of the picture cuts off their head
    const stands = p.stands ? 1 : wild > 0.35 ? (lively > (p.row ? 0.2 : 0.8) ? 1 : 0) : waits;
    let arms = 0, clap = 0, hop = 0;
    switch (p.way) {
      case 'jump': arms = wild * (0.88 + 0.12 * Math.sin(time * 9 + phase)); hop = wild; break;
      case 'clap': clap = wild; arms = wild * 0.13 * (1 + Math.sin(time * (17 + 5 * beat) + phase)); break;
      case 'pump': arms = wild * (0.62 + 0.38 * Math.sin(time * (7.5 + 2.5 * beat) + phase)); clap = wild * 0.25; break;
    }
    // What is close pulls them forward, some sooner than others. Now and then one says something to the next one.
    const tense = Math.min(1, Math.max(0, mood.level * 1.5 - 0.15 - calm * 0.65)), talk = Math.max(0, Math.sin(time * (0.35 + 0.2 * lively) + phase * 5) - 0.35) * (1 - tense) * (1 - wild);
    const stirs = Math.sin(time * (1.1 + 0.7 * lively) + phase), lean = (tense * 0.9 + 0.1 * stirs * lively) * (1 - wild) * (p.stands ? 0.25 : 1);
    if (!wild && talk > 0.3 && lively > 0.5) clap = 0.22 * talk * (1 + Math.sin(time * 5 + phase));
    p.up = towards(p.up, stands, soon(wild ? 11 : 3.5 + 2 * lively));
    p.arms = towards(p.arms, arms, soon(arms > p.arms ? 13 : 6));
    p.clap = towards(p.clap, clap, soon(14));
    p.lean = towards(p.lean, Math.max(-0.12, lean), soon(3));
    p.turned = towards(p.turned, p.friend * talk * 1.3 + 0.12 * Math.sin(time * 0.43 + phase * 2) * (1 - wild), soon(3));
    const jump = hop * Math.max(0, p.up - 0.6) * 2.5 * 0.13 * Math.abs(Math.sin(time * (5.2 + 1.4 * beat) + phase));
    const roll = 0.012 * stirs + wild * 0.06 * Math.sin(time * (4.2 + 2 * beat) + phase * 2);
    const bodies = p.near ? this.near[KINDS.indexOf(p.kind)]! : this.light[FOLK[p.kind].light]!;
    bodies.put(p, p.x, p.y + jump, p.z, p.turn + p.turned, roll);
  }
}

/** Who sits where. Nobody sits next to somebody with the same body or clothes. */
function settle(seats: readonly Seat[]): Person[] {
  const roll = dice(4711), last: { kind: Kind; color: number }[] = [];
  const any = <T>(all: readonly T[]): T => all[Math.floor(roll() * all.length)]!;
  const kindFor = ({ stands, row }: Seat): Kind => {
    if (stands && roll() < 0.22) return 'father';
    const free = (row < 2 ? FIRST : KINDS).filter((k) => !last.slice(row < 2 ? -2 : -3).some((l) => l.kind === k)), sum = free.reduce((n, k) => n + FOLK[k].often, 0);
    let at = roll() * sum;
    return free.find((k) => (at -= FOLK[k].often) <= 0) ?? free[0]!;
  };
  return seats.map((seat) => {
    const kind = seat.kind ?? kindFor(seat);
    let color = 0;
    do color = Math.floor(roll() ** 1.35 * CLOTHES.length); while (last.slice(-3).some((l) => l.color === color));
    last.push({ kind, color });
    if (last.length > 3) last.shift();
    const tone = any(TONES).clone().multiplyScalar(0.9 + 0.14 * roll()), size = 0.93 + 0.14 * roll();
    return {
      ...seat, kind, tone, size, color: CLOTHES[color]!.clone().multiplyScalar(0.85 + 0.35 * roll()), wide: 0.95 + 0.13 * roll(), way: any(WAYS[kind]), beat: roll(), lively: roll(), calm: roll(),
      up: seat.stands ? 1 : 0, arms: 0, clap: 0, lean: 0, turned: 0, from: -99, until: -99, loud: 0, shown: -99, near: false,
    };
  });
}

/** People along a row from `from` to `to`, in groups who talk to each other, with gaps in between. share: how full it is. */
export function row(from: number, to: number, share: number, roll: () => number): { at: number; back: number; lean: number; friend: number }[] {
  const out: { at: number; back: number; lean: number; friend: number }[] = [];
  let at = from + roll() * 0.5;
  while (at < to) {
    const many = 1 + Math.floor(roll() ** 1.4 * 4);
    for (let i = 0; i < many && at < to; i++) {
      // The first one has their friend on one side, the last one on the other
      const side = many === 1 ? 0 : i === 0 ? 1 : i === many - 1 ? -1 : roll() < 0.5 ? 1 : -1;
      out.push({ at, back: (roll() - 0.5) * 0.14, lean: side * roll() * 0.3 + (roll() - 0.5) * 0.35, friend: side * (0.5 + 0.4 * roll()) });
      at += 0.6 + roll() * 0.12;
    }
    at += (roll() < 0.35 ? 0.55 + roll() * 0.7 : 0.08) + (1 - share) * 1.6;
  }
  return out;
}
