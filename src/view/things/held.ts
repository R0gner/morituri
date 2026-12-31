/**
 * A weapon for a hand. Its origin is the middle of the grip: the point goes along +Y, the edge along +X, the face of a shield along -Z.
 * Shapes and materials are shared by all, so a new one costs nothing. Whoever draws many hands takes the pen instead: slotOf(kind).
 */
import { BufferGeometry, Color, Group, Mesh, type MeshStandardMaterial } from 'three/webgpu';
import type { WeaponKind } from '../../sim';
import { materials } from '../models';
import { slotOf } from './kinds';

const colored = new Map<string, MeshStandardMaterial>(), nothing = new BufferGeometry();

function teamOf(color: string, plain = materials.team): MeshStandardMaterial {
  const key = `${color} ${plain.id}`;
  let m = colored.get(key);
  if (!m) {
    m = plain.clone();
    m.color = new Color(color);
    colored.set(key, m);
  }
  return m;
}

export function heldModel(kind: WeaponKind, color: string): Group {
  const slot = slotOf(kind), group = new Group(), plain = new Mesh(nothing, materials.plain), team = new Mesh(nothing, teamOf(color));
  const take = (): void => {
    plain.material = slot.model.looks?.plain ?? materials.plain;
    team.material = teamOf(color, slot.model.looks?.team);
    for (const [mesh, geometry] of [[plain, slot.model.plain], [team, slot.model.team]] as const) {
      mesh.geometry = geometry ?? nothing;
      mesh.visible = !!geometry;
    }
  };
  take();
  // The simple shape until the file is there
  if (!slot.real) plain.onBeforeRender = () => {
    if (!slot.real) return;
    plain.onBeforeRender = () => {};
    take();
  };
  plain.castShadow = plain.receiveShadow = team.castShadow = team.receiveShadow = true;
  group.name = kind;
  group.add(plain, team);
  return group;
}
