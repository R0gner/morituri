/**
 * Arenas are written down in metres from the middle, and only one half of them: the other half is the same, turned around
 * the middle by half a turn. So nobody ever has the better side.
 *
 * They are written for 16:9. In another shape, with the same area, places and distances are stretched with it (`at`, `wide`, `high`),
 * and what people know by its size stays: how thick a wall and a column is, how wide a gate, and that a way is 2 m wide.
 */
import { SHAPE } from '../numbers';
import type { Arena, ArenaPlan, Column, Point, Rect } from '../types';

type At = readonly [x: number, y: number];
type Size = { width: number; height: number };
/** How large the field is, and by how much it is wider and higher than at 16:9. There both are exactly 1, so nothing changes there. */
export interface Field extends Size { wide: number; high: number; at(x: number, y: number): At }
export interface Half {
  /** x, y of the middle of the wall, how wide and how high */
  walls?: readonly (readonly [x: number, y: number, width: number, height: number])[];
  columns?: readonly At[];
  /** They stop feet, but nothing flies against them */
  broken?: readonly At[];
  places: readonly At[];
  /** The boxes that open first, and those that open next. The heavy one is always in the middle. */
  first: readonly At[];
  second: readonly At[];
}

/** How thick walls are, and how wide a gate is */
export const THICK = 0.5;
export const GATE = 3;
const COLUMN = 0.45;

function build(id: string, { width, height }: Size, { walls = [], columns = [], broken = [], places, first, second }: Half): Arena {
  const point = ([x, y]: At): Point => ({ x: width / 2 + x, y: height / 2 + y });
  const both = (half: readonly At[]): Point[] => [...half, ...half.map(([x, y]): At => [-x, -y])].map(point);
  const column = (low: boolean) => (p: Point): Column => ({ ...p, radius: COLUMN, low });
  const a = both(first), b = both(second);
  return {
    id, width, height,
    walls: walls.flatMap(([x, y, w, h]): Rect[] => both([[x, y]]).map((p) => ({ x: p.x - w / 2, y: p.y - h / 2, width: w, height: h }))),
    columns: [...both(columns).map(column(false)), ...both(broken).map(column(true))],
    places: both(places),
    boxes: [point([0, 0]), ...a.flatMap((p, i) => [p, b[i]!])],
  };
}

/** The same area in another shape */
function fieldOf(usual: Size, shape: number): Field {
  const width = shape === SHAPE.usual ? usual.width : Math.sqrt(usual.width * usual.height * shape), height = shape === SHAPE.usual ? usual.height : width / shape;
  const wide = width / usual.width, high = height / usual.height;
  return { width, height, wide, high, at: (x, y) => [x * wide, y * high] };
}
/** small, large: how large it is at 16:9, and what stands in it */
export function plan(id: string, small: Size, large: Size, inSmall: (field: Field) => Half, inLarge: (field: Field) => Half): ArenaPlan {
  const make = (people: 'small' | 'large', shape: number): Arena => {
    const field = fieldOf(people === 'small' ? small : large, shape), arena = build(id, field, (people === 'small' ? inSmall : inLarge)(field));
    return shape === SHAPE.usual ? arena : { ...arena, shape };
  };
  return { id, small: make('small', SHAPE.usual), large: make('large', SHAPE.usual), make };
}

/** Four people or eight in rows: everybody is equally far from the next one and from the next box, also through an edge. */
export function rows({ width, height }: Size, people: 4 | 8): Pick<Half, 'places' | 'first' | 'second'> {
  const y = height / 4, x = width / people;
  if (people === 4) return { places: [[-x, -y], [x, -y]], first: [[x, 0]], second: [[0, -y]] };
  return { places: [[-3 * x, -y], [-x, -y], [x, -y], [3 * x, -y]], first: [[3 * x, 0], [x, 0]], second: [[-2 * x, -y], [2 * x, -y]] };
}

/** Walls along the upper edge (the lower one is the other half), with or without a gate */
export function above({ width, height }: Size, gate: number): NonNullable<Half['walls']> {
  const y = THICK / 2 - height / 2, long = (width - gate) / 2;
  return gate ? [[-(gate + long) / 2, y, long, THICK], [(gate + long) / 2, y, long, THICK]] : [[0, y, width, THICK]];
}
/** The same along the left edge */
export function beside({ width, height }: Size, gate: number): NonNullable<Half['walls']> {
  const x = THICK / 2 - width / 2, long = (height - gate) / 2;
  return gate ? [[x, -(gate + long) / 2, THICK, long], [x, (gate + long) / 2, THICK, long]] : [[x, 0, THICK, height]];
}
