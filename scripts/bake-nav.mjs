// Publish navigation with a work, without embedding native bytes in its save.
import { bakeNav, navStamp, navProfile, trianglesOf } from '../src/act/nav.js';
import { MOVE } from '../src/act/controller.js';
import { foeKind } from '../src/act/combat.js';
import { propsOfFoe } from '../src/act/react.js';
import { bodiesOf, colliderOf } from '../src/act/bodies.js';
import { buildLevel } from '../src/act/level.js';
import { withParts } from '../src/act/parts.js';
import { startMeta } from '../src/act/world.js';
import { writePack } from './pack-data.mjs';

export function publishRoutes(dir, spec) {
  const base = withParts(spec);
  const count = base.waves?.watch?.chapters?.length || 0;
  const known = new Map(), packs = [], chapters = [];
  // Include the first replay too. The landscape itself may change then.
  for (let cycle = 0; cycle <= count; cycle++) {
    const meta = startMeta(base);
    meta.stats.cycle = cycle;
    const level = buildLevel(base,{meta});
    const tris = trianglesOf(level), bodies = bodiesOf(level.bodies);
    const stamp = navStamp(tris);
    const routes = new Map(), chunks = [];
    let offset = 0;
    function include(body, overBodies) {
      const {key,size} = navProfile(body);
      const id = stamp + '/' + key;
      if (!known.has(id)) {
        const bytes = Buffer.from(bakeNav(tris,size));
        known.set(id,{pack:packs.length,offset,length:bytes.length});
        chunks.push(bytes);
        offset += bytes.length;
      }
      routes.set(key+'/'+overBodies,{size,overBodies,...known.get(id)});
    }
    include(MOVE,false);
    for (const s of level.foes || []) {
      const kind = foeKind(s.type,level);
      const def = s.pet ? {...kind,...s.wild} : kind;
      include({...MOVE,...colliderOf(def,bodies)},propsOfFoe({def}).has('flies'));
    }
    // Only fetch a new shape when its chapter opens. Ground and air
    // movement can share source bytes but always have separate live meshes.
    if (chunks.length) packs.push(writePack(dir,spec.name+'-nav-'+cycle+'.bin',Buffer.concat(chunks)));
    chapters.push({stamp, routes:[...routes.values()]});
  }
  return {packs,chapters};
}
