/** What the colours of people need, so that all of them are seen in the arena: on light sand, in the shadow and in the red night outside of the closing edge. */
import { Color } from 'three/webgpu';

/** How light eyes find it, 0 to 1 (OKLab) */
export function lightOf({ r, g, b }: Color): number {
  return 0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) + 0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    - 0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
}
/** Darker than this is as dark as the sand outside of the edge */
const DARK = 0.5;
export const isDark = (color: Color): boolean => lightOf(color) < DARK;

/** The thin rim around what is drawn on the sand for a dark colour: light, with a little of the colour itself. null: it is light enough. */
export function rimOf(color: Color): Color | null {
  if (!isDark(color)) return null;
  const most = Math.max(color.r, color.g, color.b);
  return new Color(...[color.r, color.g, color.b].map((c) => 0.62 + 0.5 * (c / most)) as [number, number, number]);
}

/** Cloth, crest and shield. The light of the arena is warm and makes a dark red as red as a light one, so it gets less red there. */
export function clothOf(color: Color): Color {
  const cloth = color.clone();
  if (isDark(color) && color.r > 1.5 * Math.max(color.g, color.b)) cloth.r *= 0.55;
  return cloth;
}
