// Optional detail on the same seeded scatter. No gameplay objects or extra shadow pass.
import * as T from 'three';

import { FLOWERS } from './direction.js';
const stride = 7;
const size = 5;

// Keep one draw for the cards. Batch their sites into coarse cells once, then only
// stream visible cells to the existing buffer. Keep trees beyond the grass horizon.
function grid({ items, geo, map, shade }) {
  const all = items.array.slice(), cells = new Map();
  for (let i = 0; i < all.length; i += stride) {
    const x = all[i], y = all[i + 1], z = all[i + 2], tile = all[i + 3];
    const tree = tile === 4, key = [Math.floor(x / size), Math.floor(z / size), tree].join();
    if (!cells.has(key)) cells.set(key, { tree, bounds: new T.Box3(), flowers: [], sites: [] });
    const cell = cells.get(key);
    cell.bounds.expandByPoint(new T.Vector3(x, y, z));
    if (tile === 1 || tile === 2) cell.flowers.push({ x, y, z, at: cell.sites.length });
    for (let j = 0; j < stride; j++) cell.sites.push(all[i + j]);
  }
  for (const cell of cells.values()) {
    cell.bounds.expandByScalar(cell.tree ? 9 : 1.3);
    cell.sites = new Float32Array(cell.sites);
  }
  // Bake small contact shadows into the terrain's existing shade channel.
  const pixels = map.image.data, original = pixels.filter((_, i) => i % 4 === 0);
  for (const { flowers, sites } of cells.values()) for (const { x, z, at } of flowers) {
    const h = sites[at + 5];
    shade(x, z, h * 1.16, h, .59);
    shade(x - h * .4, z - h * .2, h * 1.33, h * 1.25, .3);
  }
  const stamped = pixels.filter((_, i) => i % 4 === 0);
  function apply(values) {
    for (let i = 0; i < values.length; i++) pixels[4 * i] = values[i];
    map.needsUpdate = true;
  }
  function upload(n) {
    geo.instanceCount = n / stride;
    items.clearUpdateRanges();
    if (n) { items.addUpdateRange(0, n); items.needsUpdate = true; }
  }
  const sphere = new T.Sphere(new T.Vector3(), 0.92);
  return {
    show() { apply(stamped); },
    reset() { apply(original); items.array.set(all); upload(all.length); },
    collect(camera, frustum, radius, candidates) {
      let n = 0;
      for (const cell of cells.values()) {
        if (!frustum.intersectsBox(cell.bounds)) continue;
        const distance = cell.bounds.distanceToPoint(camera.position);
        if (!cell.tree && distance >= 28) continue;
        items.array.set(cell.sites, n);
        if (distance < radius) for (const site of cell.flowers) {
          sphere.center.set(site.x, site.y + 0.26, site.z);
          site.d = camera.position.distanceTo(sphere.center);
          if (site.d >= radius || !frustum.intersectsSphere(sphere)) continue;
          site.offset = n + site.at;
          site.data = items.array;
          candidates.push(site);
        }
        n += cell.sites.length;
      }
      upload(n);
    },
  };
}

function batch(root, source, max, time, feet, meadow) {
  // gltfpack encodes positions with a per-mesh transform. Decode once before instancing.
  const geometry = new T.InstancedBufferGeometry().copy(source.geometry);
  const points = geometry.attributes.position;
  const pos = new T.Float32BufferAttribute(points.count * 3, 3);
  for (let i = 0; i < points.count; i++) pos.setXYZ(i, points.getX(i), points.getY(i), points.getZ(i));
  geometry.setAttribute('position', pos);
  pos.applyMatrix4(source.matrixWorld);
  geometry.computeBoundingBox();
  const mid = geometry.boundingBox.getCenter(new T.Vector3());
  const span = geometry.boundingBox.getSize(new T.Vector3());
  const unit = Math.max(span.y, span.x * 0.73, span.z * 0.73);
  geometry.translate(-mid.x, -geometry.boundingBox.min.y, -mid.z);
  geometry.scale(1 / unit, 1 / unit, 1 / unit);
  geometry.deleteAttribute('normal');
  geometry.computeVertexNormals();
  const site = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('plant', site);
  geometry.instanceCount = 0;
  const map = source.material.map;
  map?.updateMatrix(); // gltfpack quantizes UVs with KHR_texture_transform
  if (!map && !geometry.attributes.color) throw Error('缺少花草颜色');
  const material = new T.ShaderMaterial({
    uniforms: { time, feet, meadow, diffuseMap: { value: map }, uvTransform: { value: map?.matrix } },
    defines: map ? { PETALS: 1 } : {},
    vertexColors: !map, side: T.DoubleSide,
    vertexShader: `
      uniform float time;
      uniform mat3 uvTransform;
      uniform vec3 feet;
      attribute vec4 plant;
      varying float clusterTone;
      varying vec2 vUv;
      varying vec3 tint;
      void main(){
        float a=plant.x*13.67+plant.z*7.79;
        clusterTone=sin(plant.z*2.+plant.x*.95);
        mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
        vec3 p=position*plant.w;
        p.xz=rot*p.xz;
        vec3 n=normal;
        n.xz=rot*n.xz;
        vec3 fromHero=plant.xyz-feet;
        float touch=1.-smoothstep(.18,.84,length(fromHero));
        float wind=sin(time*1.44+plant.x*.91+plant.z*1.08);
        p.xz+=(vec2(.105,.038)*wind+fromHero.xz*touch*.95)*plant.w*position.y*position.y;
        float sun=.77+.48*max(dot(n,vec3(.57,.67,.46)),0.);
        tint=vec3(sun*(.66+.59*position.y));
        #ifdef PETALS
          vUv=(uvTransform*vec3(uv,1.)).xy;
        #else
          tint*=color.rgb;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(plant.xyz+p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D diffuseMap;
      uniform float meadow;
      varying float clusterTone;
      varying vec2 vUv;
      varying vec3 tint;
      void main(){
        vec3 col=tint;
        #ifdef PETALS
          vec4 texel=texture2D(diffuseMap,vUv);
          if(texel.a<.46) discard;
          vec3 ink=texel.rgb;
          float petals=smoothstep(.04,.21,ink.r-ink.g*.82);
          vec3 green=ink*vec3(1.62,2.18,.95)+vec3(.012,.039,.004);
          vec3 bloom=ink*2.25;
          if(meadow>.5){
            vec3 hue=clusterTone<-.28?vec3(.97,.19,.32):vec3(1.,.93,.72);
            float edge=smoothstep(.02,.15,ink.g);
            bloom=mix(bloom,ink.r*1.95*hue,edge*step(clusterTone,.38));
          }
          col*=mix(green,bloom,petals);
        #endif
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  root.add(mesh);
  return { mesh, geometry, site, faces: geometry.index.count / 3 };
}

export function flowerField(entry, low, load) {
  const max = low ? 44 : 108, radius = low ? 8 : 12;
  const cache = new Map(), batches = [], meadow = { value: 0 };
  const previous = new T.Matrix4();
  const frustum = new T.Frustum(), projection = new T.Matrix4(), candidates = [];
  let beds, current = [], serial = 0;
  const state = { id: 'classic', status: 'ready', plants: 0, triangles: 0, calls: 0 };
  function reset() {
    for (const b of batches) b.mesh.visible = false;
    if (current.length) for (const bed of beds) bed.reset();
    current = [];
    previous.identity();
    Object.assign(state, { id: 'classic', plants: 0, triangles: 0, calls: 0 });
  }
  function prepare(id) {
    if (!cache.has(id)) cache.set(id, load('assets/flowers-' + id + '.glb').then(({ scene }) => {
      const models = [];
      scene.updateMatrixWorld(true);
      scene.traverse(child => { if (child.isMesh) models.push(child); });
      if (models.length !== 3) throw Error('花草包不完整');
      const shapes = models.map(m => batch(entry.root, m, max, entry.time, entry.feet, meadow));
      batches.push(...shapes);
      return shapes;
    }).catch(error => { cache.delete(id); throw error; }));
    return cache.get(id);
  }
  return {
    state,
    async select(id) {
      const token = ++serial;
      state.status = 'loading';
      try {
        const packs = FLOWERS.find(o => o.id === id)?.packs ?? [];
        const next = await Promise.all(packs.map(prepare));
        if (token !== serial) return;
        reset();
        if (next.length) {
          beds ??= entry.flowerBeds.map(grid);
          for (const bed of beds) bed.show();
          current = next;
          meadow.value = id === 'mixed' ? 1 : 0;
          state.id = id;
        }
        state.status = 'ready';
      } catch (error) {
        if (token !== serial) return;
        reset();
        state.status = 'fallback';
        console.warn('花草素材不可用，已恢复手绘花地', error);
      }
    },
    frame(camera) {
      if (!current.length) return;
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (projection.equals(previous)) return;
      previous.copy(projection);
      frustum.setFromProjectionMatrix(projection);
      candidates.length = 0;
      for (const bed of beds) bed.collect(camera, frustum, radius, candidates);
      candidates.sort((a, b) => a.d - b.d);
      const limit = candidates[max]?.d ?? radius;
      for (const b of batches) b.geometry.instanceCount = 0;
      state.plants = state.triangles = state.calls = 0;
      for (let i = 0; i < Math.min(max, candidates.length); i++) {
        const { x, y, z, d, data, offset } = candidates[i];
        const amount = 1 - T.MathUtils.smoothstep(d, limit * .72, limit);
        if (amount < .02) continue;
        const h = data[offset + 5], seed = data[offset + 6];
        const style = current.length > 1 && Math.sin(1.72 * z + x) + seed > 1.1 ? 1 : 0;
        const group = current[style];
        const shape = group[Math.floor(seed * group.length) % group.length];
        const height = h * (shape.geometry.attributes.color ? 1.02 : 1.93);
        shape.site.setXYZW(shape.geometry.instanceCount++, x, y + h * .11, z, height * amount);
        data[offset + 3] = -data[offset + 3] - .5 * amount;
      }
      for (const { mesh, geometry, faces, site } of batches) {
        const count = geometry.instanceCount;
        mesh.visible = count > 0;
        if (!count) continue;
        site.needsUpdate = true;
        state.calls++;
        state.triangles += count * faces;
        state.plants += count;
      }
    },
  };
}
