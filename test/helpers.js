import { Store } from '../src/store.js';
import { Firebreak } from '../src/core.js';
import * as sim from '../src/sim.js';

export const NOW = sim.DEMO_NOW;
export async function demo(opts = {}) {
  const clock = { t: opts.now ?? NOW };
  const f = await Firebreak.create({ store: new Store({ now: () => clock.t }), now: () => clock.t, publicUrl: 'https://firebreak.example' });
  if (!opts.empty) await sim.demoSetup(f);
  return { f, clock };
}
export const by = (f, name) => f.data.buildings.find((b) => b.name === name);
export const tag = (f, b, t) => f.data.assets.find((a) => a.building === b.id && a.tag === t);
