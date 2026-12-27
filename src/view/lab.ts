/** What the picture shows in #lab. The simple gladiator until the real one is there. */
import { CylinderGeometry, Mesh, MeshStandardMaterial } from 'three/webgpu';
import type { LabItem } from '../labitem';
import { numbers } from '../sim';
import { onStage } from './labstage';

export const items: LabItem[] = [
  onStage({
    id: 'placeholder', group: 'figures', length: 2,
    make() {
      const object = new Mesh(new CylinderGeometry(numbers.RADIUS * 0.8, numbers.RADIUS, 1.8, 24), new MeshStandardMaterial({ color: '#d8402f' }));
      object.castShadow = true;
      return { object, at: (time) => object.position.set(0, 0.9 + Math.abs(Math.sin(time * Math.PI)) * 0.3, 0) };
    },
  }),
];
