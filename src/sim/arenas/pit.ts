/** The Pit: small and closed on all sides. Nothing comes back, but nobody gets away. The broken columns stop only feet. */
import { above, beside, plan, rows } from './build';

export const pit = plan('pit', { width: 15, height: 8.4375 }, { width: 20, height: 11.25 },
  (f) => ({ walls: [...above(f, 0), ...beside(f, 0)], broken: [f.at(1.9, 0)], ...rows(f, 4) }),
  (f) => ({ walls: [...above(f, 0), ...beside(f, 0)], broken: [f.at(5, 0), f.at(0, -2.6)], ...rows(f, 8) }));
