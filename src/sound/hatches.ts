/**
 * Sounds of the lifts that bring the weapons: the leaves tremble, fall open while the winch pulls, and the empty platform goes down.
 * Driven strictly by simulation step and box.opensIn (matching src/view/hatches.ts TIMES),
 * so every phase stays locked to the visual movement in slow motion and plays once online.
 */
import { WEAPONS, liftFree, numbers, type Frame, type World } from '../sim';
import { panOf, type SoundTrigger } from './events';

const { LIFT } = numbers;
/** Exact hatch phase offsets (seconds relative to opening) mirrored from src/view/hatches.ts. */
export const HATCH_TIMES = {
  trembles: LIFT.before + LIFT.opens + LIFT.up,
  /** The leaves fall, and with it the winch begins */
  rises: LIFT.opens + LIFT.up,
  /** Not before, and only when the platform is empty */
  sinks: 1,
} as const;

interface HatchTrack {
  x: number;
  y: number;
  trembledKey: number;
  roseKey: number;
  openedStep: number;
  sankStep: number;
  heavy: boolean;
}

export class HatchSound {
  private hatches: HatchTrack[] = [];

  begin(world: World): void {
    this.hatches = world.arena.boxes.map(({ x, y }) => ({
      x,
      y,
      trembledKey: -1,
      roseKey: -1,
      openedStep: -1,
      sankStep: -1,
      heavy: false,
    }));
  }

  /** Advance hatch sound triggers from the current simulation frame. */
  next(frame: Frame): SoundTrigger[] {
    const { world, events } = frame;
    const triggers: SoundTrigger[] = [];

    // Record exact opening step from confirmed box events
    for (const e of events) {
      if (e.type !== 'box') continue;
      for (const h of this.hatches) {
        if (h.x !== e.x || h.y !== e.y) continue;
        h.openedStep = world.step;
        h.heavy = WEAPONS[e.kind].hands === 2;
      }
    }

    for (let i = 0; i < this.hatches.length; i++) {
      const h = this.hatches[i]!;
      const pan = panOf(h.x, world.arena.width);
      const box = world.boxes.find((b) => b.x === h.x && b.y === h.y);

      if (box) {
        // Constant integer step key across every tick of this box's countdown
        const openKey = Math.round((world.step + box.opensIn * numbers.STEPS_PER_SECOND) / 2);
        const heavy = WEAPONS[box.inside].hands === 2;

        if (box.opensIn <= HATCH_TIMES.trembles && box.opensIn > HATCH_TIMES.rises && h.trembledKey !== openKey) {
          h.trembledKey = openKey;
          triggers.push({
            recipe: 'hatchTremble',
            cacheKey: `hatchTremble:${i % 2}`,
            params: { material: 'wood', secondary: 'sand', weight: heavy ? 0.85 : 0.55, force: heavy ? 1.05 : 0.85, flag: heavy },
            pan,
            gain: 0.9,
          });
        }

        if (box.opensIn <= HATCH_TIMES.rises && box.opensIn > 0 && h.roseKey !== openKey) {
          h.roseKey = openKey;
          triggers.push({
            recipe: 'boxRise',
            cacheKey: `boxRise:${heavy ? 'heavy' : 'light'}:${i % 2}`,
            params: { material: 'wood', secondary: 'iron', weight: heavy ? 0.9 : 0.55, force: heavy ? 1.1 : 0.9, flag: heavy },
            pan,
            gain: 0.95,
          });
        }
      }

      if (h.openedStep >= 0 && h.sankStep !== h.openedStep) {
        const sinceOpen = (world.step - h.openedStep) * numbers.STEP;
        // It only goes down to fetch the next one, that is heard as the winch
        const fetches = !!box && box.opensIn < HATCH_TIMES.trembles;
        if (fetches) h.sankStep = h.openedStep;
        if (!fetches && sinceOpen > HATCH_TIMES.sinks && liftFree(world, h)) {
          h.sankStep = h.openedStep;
          triggers.push({
            recipe: 'boxSink',
            cacheKey: `boxSink:${h.heavy ? 'heavy' : 'light'}:${i % 2}`,
            params: { material: 'wood', secondary: 'stone', weight: h.heavy ? 0.85 : 0.55, force: 0.85, flag: h.heavy },
            pan,
            gain: 0.85,
          });
        }
      }
    }

    return triggers;
  }
}
