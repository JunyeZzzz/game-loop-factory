// src/act/preview.js
import * as THREE5 from "three";

// src/act/release.js
var entry = new URL(import.meta.url);
var revision = (entry.protocol === "blob:" ? new URLSearchParams(entry.hash.slice(1)) : entry.searchParams).get("v");
function published(path, version = revision) {
  if (!version || !path || /^(?:[a-z]+:|\/\/|#)/i.test(path)) return path;
  const [base, ...hash] = path.split("#");
  return base + (base.includes("?") ? "&" : "?") + "v=" + encodeURIComponent(version) + (hash.length ? "#" + hash.join("#") : "");
}

// src/act/clips.js
function b64i16(s) {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
}
function loadLibrary(data) {
  const B = data.bones.length;
  const clips = {};
  for (const [name, c] of Object.entries(data.clips)) {
    const r = b64i16(c.rot);
    const q2 = new Float32Array(r.length);
    for (let i = 0; i < r.length; i += 4) {
      const x = r[i] / data.rotScale;
      const y = r[i + 1] / data.rotScale;
      const z = r[i + 2] / data.rotScale;
      const w = r[i + 3] / data.rotScale;
      const l = Math.hypot(x, y, z, w) || 1;
      q2[i] = x / l;
      q2[i + 1] = y / l;
      q2[i + 2] = z / l;
      q2[i + 3] = w / l;
    }
    const pi = b64i16(c.pel);
    const p = Float32Array.from(pi, (v) => v / data.posScale);
    const ri = b64i16(c.rm);
    const rm = Float32Array.from(ri, (v) => v / data.rmScale);
    clips[name] = { name, frames: c.frames, dur: c.dur, fps: data.fps, q: q2, p, rm, travel: c.travel, strike: c.strike || null, foot: c.foot ?? 0 };
  }
  const index = Object.fromEntries(data.bones.map((b, i) => [b.name, i]));
  return { bones: data.bones, clips, B, index, source: data.source };
}
function newPose(B) {
  return { q: new Float32Array(B * 4), p: new Float32Array(3) };
}
function copyPose(out, a) {
  out.q.set(a.q);
  out.p.set(a.p);
  return out;
}
function restPose(lib2, out = newPose(lib2.B)) {
  lib2.bones.forEach((b, i) => out.q.set(b.r, i * 4));
  out.p.set(lib2.bones[lib2.index.pelvis].t);
  return out;
}
function nlerpInto(out, o, a, ao, b, bo, u) {
  let bx = b[bo];
  let by = b[bo + 1];
  let bz = b[bo + 2];
  let bw = b[bo + 3];
  if (a[ao] * bx + a[ao + 1] * by + a[ao + 2] * bz + a[ao + 3] * bw < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  const x = a[ao] + (bx - a[ao]) * u;
  const y = a[ao + 1] + (by - a[ao + 1]) * u;
  const z = a[ao + 2] + (bz - a[ao + 2]) * u;
  const w = a[ao + 3] + (bw - a[ao + 3]) * u;
  const l = Math.hypot(x, y, z, w) || 1;
  out[o] = x / l;
  out[o + 1] = y / l;
  out[o + 2] = z / l;
  out[o + 3] = w / l;
}
function sample(clip2, t2, out, loop = false) {
  const last2 = clip2.frames - 1;
  let f;
  if (loop) {
    const d = clip2.dur || 1e-6;
    f = (t2 % d + d) % d * clip2.fps;
  } else f = Math.max(0, Math.min(clip2.dur, t2)) * clip2.fps;
  f = Math.min(f, last2);
  const i = Math.floor(f);
  const j = Math.min(last2, i + 1);
  const u = f - i;
  const n = clip2.q.length / clip2.frames;
  for (let k = 0; k < n; k += 4) nlerpInto(out.q, k, clip2.q, i * n + k, clip2.q, j * n + k, u);
  for (let c = 0; c < 3; c++) out.p[c] = clip2.p[i * 3 + c] + (clip2.p[j * 3 + c] - clip2.p[i * 3 + c]) * u;
  return out;
}
function blend(out, a, b, w, mask = null) {
  const n = a.q.length;
  for (let k = 0, i = 0; k < n; k += 4, i++) {
    const u = mask ? w * mask[i] : w;
    if (u <= 0) {
      if (out !== a) for (let c = 0; c < 4; c++) out.q[k + c] = a.q[k + c];
    } else if (u >= 1) {
      if (out !== b) for (let c = 0; c < 4; c++) out.q[k + c] = b.q[k + c];
    } else nlerpInto(out.q, k, a.q, k, b.q, k, u);
  }
  const pw = mask ? w * mask[1] : w;
  for (let c = 0; c < 3; c++) out.p[c] = a.p[c] + (b.p[c] - a.p[c]) * pw;
  return out;
}
function maskOf(lib2, names) {
  const m = new Float32Array(lib2.B);
  const on2 = new Set(names.map((n) => lib2.index[n]));
  lib2.bones.forEach((b, i) => {
    if (on2.has(i) || b.parent >= 0 && m[b.parent] === 1) m[i] = 1;
  });
  return m;
}

// src/act/figure.js
import * as THREE3 from "three";

// src/act/rig.js
import * as THREE from "three";

// src/act/finery.js
import * as T from "three";

// src/act/field-config.js
var FIELD = { min: 24, max: 240, edge: 1 };
function editableField(spec) {
  const land = (spec.pieces || []).filter((p) => p.kind === "terrain");
  const [t2] = land;
  if (land.length !== 1 || t2.at?.[0] || t2.at?.[2] || !spec.spawnGround || !spec.spawn) return null;
  if (t2.base < 0 || !t2.size?.every((n) => n >= FIELD.min && n <= FIELD.max)) return null;
  return t2;
}
var entries = (ctx) => Object.entries(ctx.levels).flatMap(([lv, spec]) => {
  const t2 = editableField(spec);
  return t2 ? [{ id: lv, lv, obj: t2, spec, name: ctx.label(lv) }] : [];
});
function onLand(size, [x, z]) {
  return Math.abs(x) <= size[0] / 2 - FIELD.edge && Math.abs(z) <= size[1] / 2 - FIELD.edge;
}
function recheck(e, ctx) {
  const { lv, spec } = e;
  for (const p of spec.pieces) if (p.pet || p.catch) ctx.added.critters.push({ lv, id: p.id });
  if (spec.waves) ctx.added.waves.push(lv);
}
var FIELD_CONFIG = {
  id: "field",
  name: "\u5730\u5F62\u4E0E\u51FA\u53D1\u70B9",
  store: { entries },
  about: "\u5355\u4F4D\u7C73\u3002\u5317\u662F +z\uFF0C\u4E1C\u662F -x\u3002\u6539\u53D8\u8FB9\u754C\u4E0D\u79FB\u52A8\u5730\u7269\uFF0C\u53E6\u6539 wild \u7684 x \u548C z \u51B3\u5B9A\u9700\u8981\u8D70\u591A\u8FDC\u3002\u7F29\u5C0F\u524D\u6CE8\u610F\u5404\u5904\u4ECD\u8981\u5728\u5730\u56FE\u5185\u3002",
  note({ obj, spec }) {
    const hills = (obj.features || []).filter((f) => f.type === "plateau").slice(0, 24);
    const routes = spec.line?.lanes || [];
    return [
      hills.length && "\u9AD8\u5730\u4E2D\u5FC3\u3001\u5BBD\u957F\u3001\u9AD8 " + hills.map((h) => `[${h.at}] [${h.size}] ${h.h}`).join("\uFF0C"),
      routes.length && "\u8DEF\u70B9 " + routes.map((r) => r.name + " " + JSON.stringify(r.path)).join("\uFF0C")
    ].filter(Boolean).join("\u3002");
  },
  fields: [
    ...["width", "depth"].map((k, i) => ({
      k,
      name: i ? "\u5357\u5317\u957F\u5EA6" : "\u4E1C\u897F\u5BBD\u5EA6",
      type: "number",
      int: true,
      min: FIELD.min,
      max: FIELD.max,
      unit: " \u7C73",
      get: (e) => e.obj.size[i],
      set(e, v, ctx) {
        e.obj.size[i] = v;
        recheck(e, ctx);
      }
    })),
    ...["startX", "startZ"].map((k, i) => ({
      k,
      name: i ? "\u51FA\u53D1\u70B9 Z" : "\u51FA\u53D1\u70B9 X",
      type: "number",
      min: -FIELD.max / 2,
      max: FIELD.max / 2,
      unit: " \u7C73",
      get: (e) => e.spec.spawn[i * 2],
      set(e, v, ctx) {
        e.spec.spawn[i * 2] = v;
        if (e.spec.views?.start) e.spec.views.start.at = [...e.spec.spawn];
        recheck(e, ctx);
      }
    }))
  ],
  // Validate the completed set of edits. Order must not decide whether a
  // resize and a move can be made together.
  check(ctx) {
    const bad = [];
    for (const { lv, obj, name } of entries(ctx)) {
      const spec = ctx.activeSpec(lv);
      const inBounds = (at, label) => {
        if (!onLand(obj.size, at)) bad.push(name + "\u7684" + label + "\u8D85\u51FA\u5730\u5F62\uFF0C\u8BF7\u79FB\u5230\u754C\u5185\uFF0C\u79BB\u8FB9\u7F18\u81F3\u5C11 " + FIELD.edge + " \u7C73");
      };
      inBounds([spec.spawn[0], spec.spawn[2]], "\u51FA\u53D1\u70B9");
      for (const p of spec.pieces) if ((p.pet || p.kind === "post" || p.kind === "spawner") && p.at) inBounds([p.at[0], p.at[2]], p.name || p.id);
      if (spec.line?.guard?.at) inBounds(spec.line.guard.at, "\u5B88\u70B9");
      for (const l of spec.line?.lanes || []) for (const a of l.path || []) inBounds(a, l.name || l.id);
    }
    return bad;
  }
};

// src/act/bodies.js
var QUAD_STATES = ["idle", "walk", "run", "alert", "sniff", "bark", "pounce", "hurt", "lie", "down"];
var MADE_STATES = ["idle", "move", "attack", "hurt", "down"];
var ARMY = ["standard", "pavise", "lancer", "engine", "shooter", "sapper", "mortar", "king"];
var MOVES = { roll: "\u6EDA\u7740\u8D70", fly: "\u6251\u7740\u7FC5\u8180\u98DE", scuttle: "\u591A\u6761\u817F\u722C" };
var SHAPES = { box: 3, ball: 1, cyl: 2, cone: 2 };
var FRAMES = {
  biped: [
    "idle",
    "walk",
    "jog",
    "run",
    "crouch",
    "crouchWalk",
    "jumpStart",
    "jump",
    "land",
    "landHard",
    "roll",
    "climb",
    "swim",
    "tread",
    "push",
    "slide",
    "hurt",
    "stagger",
    "down",
    "guard",
    "ready",
    "swing",
    "sit",
    "sitTalk",
    "talk",
    "nod",
    "shake",
    "work",
    "carry"
  ],
  quad: QUAD_STATES,
  made: MADE_STATES,
  soldier: MADE_STATES
  // one of the army's, on the man's bones with its own gear (soldier.js): { frame: 'soldier', soldier: 'pavise', collider }
};
var STATE_NAMES = {
  idle: "\u7AD9\u7740",
  walk: "\u8D70",
  jog: "\u5C0F\u8DD1",
  run: "\u8DD1",
  crouch: "\u8E72\u7740",
  crouchWalk: "\u8E72\u7740\u8D70",
  jumpStart: "\u8D77\u8DF3",
  jump: "\u5728\u7A7A\u4E2D",
  land: "\u843D\u5730",
  landHard: "\u91CD\u91CD\u843D\u5730",
  roll: "\u7FFB\u6EDA",
  climb: "\u7FFB\u4E0A\u53BB",
  swim: "\u6E38\u6CF3",
  tread: "\u8E29\u6C34",
  push: "\u63A8\u4E1C\u897F",
  slide: "\u6ED1\u94F2",
  hurt: "\u53D7\u51FB",
  stagger: "\u5931\u53BB\u5E73\u8861",
  down: "\u5012\u5730",
  guard: "\u683C\u6321",
  ready: "\u62D4\u5200\u7AD9\u7740",
  swing: "\u6325\u780D",
  sit: "\u5750\u4E0B",
  sitTalk: "\u5750\u7740\u8BF4\u8BDD",
  talk: "\u8BF4\u8BDD",
  nod: "\u70B9\u5934",
  shake: "\u6447\u5934",
  work: "\u5E72\u6D3B",
  carry: "\u642C\u4E1C\u897F",
  alert: "\u8B66\u89C9",
  sniff: "\u55C5",
  bark: "\u53EB",
  pounce: "\u6251",
  lie: "\u8DB4\u4E0B",
  move: "\u8D70\u52A8",
  attack: "\u51FA\u624B"
};
var BODIES = {
  man: {
    name: "\u4EBA",
    frame: "biped",
    model: null,
    collider: { radius: 0.3, height: 1.8, crouch: 1.1 },
    states: {
      idle: "Idle_Loop",
      walk: "Walk_Loop",
      jog: "Jog_Fwd_Loop",
      run: "Sprint_Loop",
      crouch: "Crouch_Idle_Loop",
      crouchWalk: "Crouch_Fwd_Loop",
      jumpStart: "Jump_Start",
      jump: "Jump_Loop",
      land: "Jump_Land",
      landHard: "NinjaJump_Land",
      roll: "Roll",
      climb: "ClimbUp_1m",
      swim: "Swim_Fwd_Loop",
      tread: "Swim_Idle_Loop",
      push: "Push_Loop",
      slide: "Slide_Loop",
      hurt: "Hit_Chest",
      stagger: "Idle_Shield_Break",
      down: "Hit_Knockback",
      guard: "Sword_Block",
      ready: "Sword_Idle",
      swing: "Sword_Regular_A",
      sit: "Sitting_Idle_Loop",
      sitTalk: "Sitting_Talking_Loop",
      talk: "Idle_Talking_Loop",
      nod: "Yes",
      shake: "Idle_No_Loop",
      work: "Fixing_Kneeling",
      carry: "Walk_Carry_Loop"
    }
  },
  dog: {
    name: "\u72D7",
    frame: "quad",
    model: null,
    size: { shoulder: 0.5, length: 0.8, width: 0.26 },
    // the collider is the one the dog always had (a man's at 0.6): its eyes see over what they saw over
    // before. A real dog's eyes are lower (about 0.5 m); lowering them changes where a crouching hero can
    // hide from it, so that waits for a playtest (SC.6 note).
    collider: { radius: 0.18, height: 1.08, crouch: 0.66 },
    states: Object.fromEntries(QUAD_STATES.map((s) => [s, "proc"]))
  }
};
function checkBodies(list = BODIES, clips = null) {
  const bad = [];
  for (const [id, b] of Object.entries(list)) {
    const need = FRAMES[b.frame];
    if (!need) {
      bad.push(`${id}\uFF1A\u6CA1\u6709\u8FD9\u79CD\u9AA8\u67B6 ${b.frame}`);
      continue;
    }
    if (!b.name) bad.push(`${id}\uFF1A\u6CA1\u5199\u540D\u5B57`);
    for (const k of ["radius", "height", "crouch"]) if (!(b.collider?.[k] > 0)) bad.push(`${id}\uFF1A\u78B0\u649E\u4F53 ${k} \u8981\u662F\u6B63\u6570`);
    if (b.frame === "quad") {
      for (const k of ["shoulder", "length"]) if (!(b.size?.[k] > 0)) bad.push(`${id}\uFF1A\u56DB\u6761\u817F\u7684\u8981\u5199 size.${k}`);
    }
    if (b.frame === "made") bad.push(...checkMade(id, b));
    if (b.frame === "soldier" && !ARMY.includes(b.soldier)) bad.push(`${id}\uFF1A\u6CA1\u6709\u8FD9\u79CD\u5175 ${b.soldier}\uFF08\u53EA\u6709 ${ARMY.join("\u3001")}\uFF09`);
    for (const s of need) {
      const v = b.states?.[s];
      if (v == null) {
        bad.push(`${id}\uFF1A${s} \u6CA1\u5199\u600E\u4E48\u663E\u793A`);
        continue;
      }
      if (v === "proc") {
        if (b.frame === "biped") bad.push(`${id}\uFF1A${s} \u5199\u4E86\u7A0B\u5E8F\u52A8\u4F5C\uFF0C\u4F46\u4E24\u6761\u817F\u7684\u53EA\u8BA4\u52A8\u4F5C\u7247\u6BB5`);
        continue;
      }
      const name = typeof v === "string" ? v : v.standin;
      if (typeof v === "object" && !v.want) bad.push(`${id}\uFF1A${s} \u662F\u66FF\u8EAB\uFF0C\u8981\u5199\u7F3A\u4EC0\u4E48\uFF08want\uFF09`);
      if (clips && name && !clips.includes(name)) bad.push(`${id}\uFF1A${s} \u7528\u7684\u7247\u6BB5 ${name} \u4E0D\u5728\u52A8\u4F5C\u5305\u91CC`);
    }
    for (const s of Object.keys(b.states || {})) if (!need.includes(s)) bad.push(`${id}\uFF1A${s} \u4E0D\u662F ${b.frame} \u80FD\u505A\u7684\u4E8B`);
  }
  return bad;
}
function checkMade(id, b) {
  const bad = [];
  if (!MOVES[b.move]) bad.push(`${id}\uFF1A\u52A8\u6CD5 ${b.move} \u4E0D\u8BA4\u8BC6\uFF08\u53EA\u6709 ${Object.keys(MOVES).join("\u3001")}\uFF09`);
  if (b.move === "fly" && !(b.hover > 0)) bad.push(`${id}\uFF1A\u4F1A\u98DE\u7684\u8981\u5199\u98DE\u591A\u9AD8\uFF08hover\uFF09`);
  if (!Array.isArray(b.parts) || !b.parts.length) {
    bad.push(`${id}\uFF1A\u6CA1\u5199\u7531\u54EA\u4E9B\u96F6\u4EF6\u62FC\u6210\uFF08parts\uFF09`);
    return bad;
  }
  if (b.parts.length > 40) bad.push(`${id}\uFF1A\u96F6\u4EF6\u592A\u591A\uFF08${b.parts.length} \u5757\uFF0C\u6700\u591A 40\uFF09`);
  b.parts.forEach((p, i) => {
    const n = SHAPES[p.shape];
    if (!n) {
      bad.push(`${id}\uFF1A\u7B2C ${i + 1} \u5757\u7684\u5F62\u72B6 ${p.shape} \u4E0D\u8BA4\u8BC6\uFF08box\u3001ball\u3001cyl\u3001cone\uFF09`);
      return;
    }
    if (!Array.isArray(p.size) || p.size.length !== n || !p.size.every((v) => v > 0 && v < 20)) bad.push(`${id}\uFF1A\u7B2C ${i + 1} \u5757 ${p.shape} \u7684\u5927\u5C0F\u8981 ${n} \u4E2A\u6B63\u6570`);
    if (!Array.isArray(p.at) || p.at.length !== 3 || !p.at.every(Number.isFinite)) bad.push(`${id}\uFF1A\u7B2C ${i + 1} \u5757\u8981\u5199\u5728\u54EA\uFF08at: [x,y,z]\uFF09`);
    if (p.role && !["wing", "leg", "keep", "weapon"].includes(p.role)) bad.push(`${id}\uFF1A\u7B2C ${i + 1} \u5757\u7684 role ${p.role} \u4E0D\u8BA4\u8BC6\uFF08wing\u3001leg\u3001keep\u3001weapon\uFF09`);
  });
  if (b.move === "fly" && !b.parts.some((p) => p.role === "wing")) bad.push(`${id}\uFF1A\u4F1A\u98DE\u7684\u8981\u6709\u7FC5\u8180\uFF08role: 'wing'\uFF09`);
  if (b.move === "scuttle" && !b.parts.some((p) => p.role === "leg")) bad.push(`${id}\uFF1A\u722C\u7684\u8981\u6709\u817F\uFF08role: 'leg'\uFF09`);
  return bad;
}
function bodiesOf(own = null, list = BODIES) {
  if (!own) return list;
  const out = { ...list };
  for (const [id, b] of Object.entries(own)) {
    if (list[id]) out[id] = { ...list[id], states: { ...list[id].states, ...b.states || {} } };
    else if (b.frame === "made" || b.frame === "soldier") out[id] = madeBody(b);
  }
  return out;
}
function madeBody(b) {
  return { model: null, ...b, states: Object.fromEntries(MADE_STATES.map((s) => [s, "proc"])) };
}
var clipName = (v) => typeof v === "string" ? v : v?.standin;
var PEOPLE_STATES = ["idle", "walk", "run"];
var CONFIG = {
  id: "body",
  name: "\u4EBA\u7269\u7684\u52A8\u4F5C",
  base: "bodies",
  defaults: BODIES,
  about: "\u6BCF\u79CD\u4EBA\u7269\u505A\u6BCF\u4EF6\u4E8B\u65F6\u653E\u54EA\u6BB5\u52A8\u4F5C\u7247\u6BB5\uFF0C\u4E3B\u89D2\u3001\u654C\u4EBA\u3001\u6E38\u620F\u91CC\u7684\u4EBA\u90FD\u7167\u8FD9\u5F20\u8868\u52A8\uFF1B\u56DB\u6761\u817F\u7684\u662F\u7A0B\u5E8F\u753B\u7684\uFF0C\u6CA1\u6709\u7247\u6BB5\u53EF\u6362\u3002",
  store: { kinds: "bodies", all: true, plain: true },
  note: (e) => `${{ quad: "\u56DB\u6761\u817F", made: "\u96F6\u4EF6\u62FC\u7684", soldier: "\u5175" }[e.base.frame] || "\u4E24\u6761\u817F"}${e.base.model ? "" : "\uFF0C\u767D\u6A21"}`,
  fields: FRAMES.biped.filter((k) => k !== "swing").map((k) => ({
    k,
    name: STATE_NAMES[k] || k,
    type: "clip",
    people: PEOPLE_STATES.includes(k),
    about: "\u8FD9\u4EF6\u4E8B\u653E\u7684\u7247\u6BB5",
    if: (e) => e.base.frame === "biped" && e.base.states[k] !== "proc",
    get: (e) => clipName(e.obj.states?.[k] ?? e.base.states[k]),
    set: (e, v) => {
      const b = e.write();
      b.states = { ...b.states || {}, [k]: v };
    },
    standin: (e) => typeof e.base.states[k] === "object" && !e.obj.states?.[k] ? e.base.states[k].want : null
  })),
  check: (ctx) => checkBodies(bodiesOf(ctx.camp.bodies), ctx.clips).map((x) => `\u4EBA\u7269\u7684\u52A8\u4F5C\uFF1A${x}`)
};

// src/act/surfaces.js
var elements = {
  water: { name: "\u6CFC\u6C34", text: "\u94FA\u6C34\u5BFC\u96F7\uFF0C\u9047\u706B\u5347\u8D77\u84B8\u6C7D", color: "#56cbe3", arrow: "\u6C34\u7BAD", beats: ["\u706B"] },
  ice: { name: "\u51DD\u51B0", text: "\u51CF\u901F\uFF0C\u6C34\u6D3C\u7ED3\u51B0\u540E\u80FD\u77ED\u6682\u51BB\u4F4F\u654C\u4EBA", color: "#b8f8ff", arrow: "\u51B0\u7BAD", beats: ["\u98CE"] },
  fire: { name: "\u5F15\u706B", text: "\u70B9\u71C3\u76F8\u8FDE\u7684\u6CB9\uFF0C\u878D\u51B0\u6210\u6C34", color: "#ff9148", arrow: "\u706B\u7BAD", beats: ["\u51B0", "\u96F7"] },
  thunder: { name: "\u843D\u96F7", text: "\u6253\u65AD\u654C\u4EBA\uFF0C\u6CBF\u76F8\u8FDE\u7684\u6C34\u6D3C\u4F20\u5BFC", color: "#cba0ff", arrow: "\u96F7\u7BAD", beats: ["\u5CA9", "\u51B0"] }
};

// src/act/field.js
var keys = Object.keys(elements);

// src/act/behave.js
var wander = (radius) => ({
  start: "wander",
  states: { wander: { do: "wander", on: { ["near:" + radius]: "flee" } }, flee: { do: "flee", on: { ["far:" + (radius + 4)]: "wander" } } }
});
var BEHAVES = {
  fighter: {
    name: "\u6253\u624B",
    about: "\u7AD9\u5728\u81EA\u5DF1\u7684\u4F4D\u7F6E\uFF0C\u53D1\u73B0\u4E3B\u89D2\u5C31\u8FFD\u4E0A\u53BB\u6253\uFF0C\u8DDF\u4E22\u4E86\u56DE\u53BB",
    start: "home",
    states: { home: { do: "home", on: { aware: "fight" } }, fight: { do: "fight", on: { calm: "home" } } }
  },
  guard: {
    name: "\u5B88\u536B",
    about: "\u5DE1\u903B\u6216\u7AD9\u5C97\uFF0C\u542C\u5230\u770B\u5230\u53EF\u7591\u7684\u53BB\u67E5\uFF1B\u53D1\u73B0\u4E86\u5C31\u6253\u3001\u558A\u4EBA\uFF0C\u770B\u4E22\u4E86\u53BB\u641C",
    start: "rounds",
    states: {
      rounds: { do: "rounds", on: { aware: "fight" } },
      fight: { do: "fight", on: { lost: "hunt", calm: "rounds" } },
      hunt: { do: "hunt", on: { seen: "fight", calm: "rounds" } }
    }
  },
  critter: {
    name: "\u5C0F\u52A8\u7269",
    about: "\u7AD9\u7740\u770B\u4F60\uFF0C\u8D70\u8FD1\u4E86\u5C31\u8DD1\uFF0C\u79BB\u8FDC\u4E86\u505C\u4E0B",
    start: "idle",
    states: { idle: { do: "still", on: { near: "flee" } }, flee: { do: "flee", on: { far: "idle" } } }
  },
  coward: {
    name: "\u80C6\u5C0F\u7684\u6253\u624B",
    about: "\u53D1\u73B0\u4E86\u5C31\u6253\uFF0C\u8840\u5C11\u4E86\u5C31\u9003\uFF0C\u8DD1\u8FDC\u4E86\u56DE\u53BB\u517B\u4F24\uFF0C\u517B\u597D\u4E86\u518D\u6765",
    start: "home",
    states: {
      home: { do: "home", on: { "aware+healed": "fight" } },
      fight: { do: "fight", on: { "hurt:0.4": "flee", calm: "home" } },
      flee: { do: "flee", on: { "far:16": "home" } }
    }
  },
  wanderer: {
    name: "\u95F2\u901B\u7684",
    about: "\u5728\u81EA\u5DF1\u90A3\u4E00\u7247\u968F\u4FBF\u8D70\uFF0C\u4E3B\u89D2\u8D70\u8FD1\u4E86\u5C31\u8DD1\u5F00",
    ...wander(5)
  },
  pet: {
    name: "\u8DDF\u73ED",
    about: "\u8DDF\u5728\u4E3B\u89D2\u8EAB\u8FB9\uFF0C\u4E3B\u89D2\u8D70\u5B83\u4E5F\u8D70",
    start: "follow",
    states: { follow: { do: "follow" } }
  },
  soldier: {
    name: "\u542C\u4EE4\u7684",
    stage: false,
    about: "\u5E73\u65F6\u8DDF\u7740\u4E3B\u89D2\uFF1B\u6307\u7ED9\u5B83\u4E00\u4E2A\u5730\u65B9\uFF0C\u5B83\u5C31\u8FC7\u53BB\u5B88\u5728\u90A3\u91CC",
    start: "follow",
    states: { follow: { do: "follow", on: { ordered: "obey" } }, obey: { do: "obey", on: { free: "follow" } } }
  }
};
var DEG2 = Math.PI / 180;

// src/act/spawns.js
var SPAWN = {
  spread: 1.8,
  // m between foes coming in at one spawn point
  hurt: 0.5,
  // the hero under this share of the hero's health: the lull before the next wave is longer
  lull: 1.6,
  // by this much
  easy: 0.8,
  // the hero over this share of the hero's health when a wave is told: its spare foes come too (a wave's spare)
  seed: 7
  // the table's picks are the same every time (the solver, the replays)
};
var directions = ["\u5317\u8FB9", "\u4E1C\u5317", "\u4E1C\u8FB9", "\u4E1C\u5357", "\u5357\u8FB9", "\u897F\u5357", "\u897F\u8FB9", "\u897F\u5317"];
function dirWord(from, to, previous) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 4) return "\u8FD1\u5904";
  const a = Math.atan2(-dx, dz) * 180 / Math.PI;
  const i = directions.indexOf(previous);
  if (i >= 0 && Math.abs((a - i * 45 + 540) % 360 - 180) <= 30) return previous;
  return directions[Math.round((a + 360) % 360 / 45) % 8];
}

// src/act/ways.js
var WAYS = {
  pounce: { name: "\u6251\u54AC", about: "\u6251\u5230\u8EAB\u4E0A\u54AC\u4E00\u53E3", share: 1.15, knock: 3, poise: 3 },
  charge: { name: "\u51B2\u649E", about: "\u76F4\u7EBF\u51B2\u8FC7\u53BB\uFF0C\u6CBF\u8DEF\u5168\u649E\u5F00", share: 1, knock: 7, poise: 4 },
  slam: { name: "\u9707\u5730", about: "\u8DF3\u8D77\u7838\u5730\uFF0C\u9707\u5F00\u4E00\u5708", share: 1, knock: 4, poise: 5, r: 3 },
  lob: { name: "\u629B\u6295", about: "\u629B\u8FC7\u53BB\uFF0C\u843D\u5730\u70B8\u5F00\u4E00\u7247", share: 1.1, knock: 3, poise: 3, r: 2.2 },
  cone: { name: "\u5410\u606F", about: "\u671D\u524D\u55B7\u4E00\u7247\uFF0C\u8FDE\u4E2D\u4E09\u4E0B", share: 0.38, knock: 0.6, poise: 0.6 },
  chain: { name: "\u8FDE\u9501", about: "\u6253\u4E2D\u4E00\u4E2A\uFF0C\u518D\u8DF3\u5230\u65C1\u8FB9\u4E24\u4E2A", share: 1, knock: 1, poise: 2, jumps: 3, leap: 5.5 },
  orbit: { name: "\u73AF\u5203", about: "\u7ED5\u7740\u81EA\u5DF1\u8F6C\uFF0C\u78B0\u5230\u5C31\u4F24", joined: 1.5, share: 0.28, knock: 1.5, poise: 1, secs: 3.2, r: 2.3 },
  boomerang: { name: "\u56DE\u65CB", about: "\u98DE\u51FA\u53BB\u518D\u98DE\u56DE\u6765\uFF0C\u6765\u56DE\u5404\u6253\u4E00\u6B21", share: 0.55, knock: 1, poise: 1 },
  rain: { name: "\u5929\u964D", about: "\u4ECE\u5929\u4E0A\u8FDE\u7740\u7838\u4E0B\u56DB\u5904", share: 0.35, knock: 1.5, poise: 2, drops: 4, r: 1.4 },
  spikes: { name: "\u5730\u523A", about: "\u8D34\u7740\u5730\u9762\u4E00\u8DEF\u523A\u8FC7\u53BB", share: 1, knock: 2, poise: 3, r: 0.95 }
};

// src/act/pet-config.js
var wild = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) => (s.pieces || []).filter((p) => p.pet).map((obj) => {
  const def = s.foeKinds?.[obj.type] || ctx.camp.foeKinds?.[obj.type] || {};
  return { id: lv + "|" + obj.id, lv, obj, def, name: ctx.label(lv) + "\xB7" + (def.name || obj.type) };
}));
var yesNo = [{ id: "yes", name: "\u7761\u7740", value: true }, { id: "no", name: "\u6E05\u9192", value: false }];
var WILD_BEHAVES = ["fighter", "critter", "coward", "wanderer"].map((id) => ({ id, name: BEHAVES[id].about }));
var encounter = {
  id: "wild",
  name: "\u91CE\u751F\u4E2A\u4F53",
  store: { entries: wild },
  about: "\u53EA\u6539\u5730\u56FE\u91CC\u7684\u8FD9\u4E00\u53EA\uFF0C\u4FDD\u7559\u540C\u79CD\u6765\u654C\u548C\u5165\u961F\u540E\u7684\u8868\u73B0\u3002\u7761\u7740\u53EF\u4EE5\u76F4\u63A5\u6349\uFF0C\u6E05\u9192\u8981\u5148\u6253\u6655\u3002\u8C03\u6574\u5750\u6807\u65F6\u540C\u65F6\u6838\u5BF9\u56FE\u9274\u91CC\u5199\u7684\u6816\u606F\u5730\u3002",
  note({ lv, obj }, ctx) {
    const from = ctx.levels[lv].spawn;
    if (!from || !obj.at) return "";
    const dx = obj.at[0] - from[0];
    const dz = obj.at[2] - from[2];
    return `\u5F53\u524D\u6816\u606F\u5730\u5728\u51FA\u53D1\u70B9\u7684${dirWord(from, obj.at)}\uFF0C\u76F4\u7EBF\u7EA6 ${Math.round(Math.hypot(dx, dz))} \u7C73\u3002\u6539\u4F4D\u7F6E\u540E\u91CD\u65B0\u6838\u5BF9`;
  },
  fields: [
    {
      k: "behave",
      name: "\u91CE\u5916\u884C\u4E3A",
      type: "choice",
      options: WILD_BEHAVES,
      get: (e) => e.obj.behave ?? e.def.behave ?? "fighter"
    },
    {
      k: "resting",
      name: "\u8D77\u521D\u662F\u5426\u7761\u7740",
      type: "choice",
      options: yesNo,
      get: (e) => e.obj.resting ? "yes" : "no",
      set(e, v) {
        e.obj.resting = v === "yes";
      }
    },
    {
      k: "wildSpeed",
      name: "\u8DD1\u52A8\u901F\u5EA6",
      type: "number",
      min: 0.5,
      max: 16,
      step: 0.1,
      unit: " \u7C73/\u79D2",
      get: (e) => e.obj.wildSpeed ?? e.def.speed ?? 4
    },
    {
      k: "notice",
      name: "\u8B66\u6212\u8DDD\u79BB",
      type: "number",
      min: 1,
      max: 40,
      step: 1,
      unit: " \u7C73",
      about: "\u4F1A\u8FCE\u6218\u7684\u5728\u8FD9\u4E2A\u8303\u56F4\u5185\u8B66\u89C9\uFF0C\u4F1A\u8EB2\u907F\u7684\u5728\u8FD9\u4E2A\u8303\u56F4\u5185\u9003\u8DD1",
      get(e) {
        const b = e.obj.behave ?? e.def.behave;
        return e.obj.notice ?? (b === "critter" || b === "wanderer" ? e.def.flee ?? (b === "wanderer" ? 5 : 7) : e.def.notice ?? 3);
      }
    },
    {
      k: "dazed",
      name: "\u660F\u8FF7\u65F6\u95F4",
      type: "number",
      min: 0.5,
      max: 30,
      step: 0.5,
      unit: " \u79D2",
      about: "\u5728\u9192\u6765\u524D\u8D70\u8FD1\u6309\u6349\u4F4F",
      get: (e) => e.obj.dazed ?? e.def.dazed ?? 5
    },
    {
      k: "wakeHpPct",
      name: "\u9519\u8FC7\u6536\u670D\u9192\u6765\u65F6\u7684\u6700\u4F4E\u751F\u547D\u6BD4\u4F8B",
      type: "number",
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      about: "\u53EA\u5728\u8017\u5C3D\u751F\u547D\u3001\u6253\u6655\u540E\u751F\u6548\u30020 \u6CBF\u7528\u539F\u6709\u4F59\u8840\uFF0C100 \u9192\u6765\u65F6\u56DE\u6EE1\u3002",
      get: (e) => e.obj.wakeHpPct ?? 0
    },
    ...["x", "z"].map((k, i) => ({
      k,
      name: "\u6816\u606F\u5730 " + k.toUpperCase(),
      type: "number",
      min: -FIELD.max / 2,
      max: FIELD.max / 2,
      unit: " \u7C73",
      get: (e) => e.obj.at[i * 2],
      set(e, v, ctx) {
        e.obj.at[i * 2] = v;
        ctx.added.critters.push({ lv: e.lv, id: e.obj.id });
      }
    }))
  ]
};
var species = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) => Object.entries(s.pets?.kinds || {}).map(([type, obj]) => ({
  id: `${lv}|${type}`,
  lv,
  obj,
  name: `${ctx.label(lv)}\xB7${s.foeKinds?.[type]?.name || type}`
})));
var moves = (ctx) => species(ctx).flatMap((e) => e.obj.skills.map((obj, i) => ({
  id: `${e.id}|${obj.id}`,
  lv: e.lv,
  name: e.name + "\xB7" + obj.name,
  obj,
  first: i === 0
})));
var PET_COMPONENTS = [
  encounter,
  {
    id: "species",
    name: "\u4F19\u4F34\u79CD\u7C7B",
    store: { entries: species },
    about: "\u6309\u5730\u56FE\u548C\u79CD\u7C7B\u6539\u3002\u51FA\u6218\u8840\u91CF\u548C\u901F\u5EA6\u53EA\u6539\u4F19\u4F34\u3002\u5C5E\u6027\u4E5F\u4F5C\u7528\u4E8E\u540C\u79CD\u6765\u654C\u3002\u6362\u5C5E\u6027\u65F6\u53EF\u4EE5\u4E00\u8D77\u6539\u514B\u5236\u5B83\u7684\u62DB\u5F0F\u3002",
    fields: [
      { k: "home", name: "\u56FE\u9274\u91CC\u7684\u6816\u606F\u5730", type: "text", max: 32, about: "\u53EA\u6539\u63D0\u793A\uFF0C\u4E0D\u79FB\u52A8\u5B9E\u9645\u4F4D\u7F6E\u3002\u7528\u5B9E\u9645\u5730\u6807\u548C\u5730\u5F62\uFF0C\u4E0D\u8981\u731C\u65B9\u4F4D\u6216\u7F16\u9020\u5730\u56FE\u4E0A\u6CA1\u6709\u7684\u666F\u7269\u3002\u6E38\u620F\u4F1A\u6309\u73A9\u5BB6\u4F4D\u7F6E\u53E6\u62A5\u5B9E\u65F6\u65B9\u5411" },
      { k: "element", name: "\u5C5E\u6027", type: "text", max: 12 },
      { k: "hp", name: "\u521D\u59CB\u51FA\u6218\u8840\u91CF", type: "number", min: 1, max: 9999, int: true },
      { k: "speed", name: "\u79FB\u52A8\u901F\u5EA6", type: "number", min: 0.5, max: 16, step: 0.1, unit: " \u7C73/\u79D2" }
    ]
  },
  {
    id: "skill",
    name: "\u4F19\u4F34\u62DB\u5F0F",
    store: { entries: moves },
    about: "\u6BCF\u6761\u5BF9\u5E94\u4E00\u5F20\u56FE\u7684\u4E00\u79CD\u4F19\u4F34\u7684\u4E00\u62DB\u3002\u6539\u6574\u5C40\u65F6\u6BCF\u5F20\u56FE\u5404\u6539\u4E00\u6B21\u3002\u7B2C\u4E00\u62DB\u53CC\u65B9\u5171\u7528\uFF0C\u5B66\u4F1A\u7684\u62DB\u5F0F\u4EC5\u4F9B\u6211\u65B9\u3002\u6280\u80FD\u3001\u4F24\u5BB3\u3001\u8303\u56F4\u548C\u7279\u6548\u9A6C\u4E0A\u5728\u6218\u6597\u4E2D\u751F\u6548\u3002",
    note: (e) => e.first ? "\u5929\u751F\uFF0C\u53CC\u65B9\u90FD\u4F1A\u7528" : "\u53EF\u4EE5\u5728\u56FE\u9274\u5B66\u4F1A\u548C\u5207\u6362",
    fields: [
      { k: "name", name: "\u62DB\u5F0F\u540D", type: "text" },
      { k: "cost", name: "\u5B66\u4E60\u8D39\u7528", type: "number", min: 1, max: 9999, int: true, unit: " \u91D1", if: (e) => !e.first },
      { k: "dmg", name: "\u57FA\u7840\u4F24\u5BB3", type: "number", min: 0.1, max: 9999, step: 0.1 },
      { k: "every", name: "\u51FA\u62DB\u95F4\u9694", type: "number", min: 0.05, max: 60, step: 0.05, unit: " \u79D2" },
      { k: "r", name: "\u5C04\u7A0B", type: "number", min: 0.1, max: 150, step: 0.1, unit: " \u7C73" },
      {
        k: "beats",
        name: "\u514B\u5236\u5C5E\u6027",
        type: "text",
        max: 12,
        about: "\u586B\u5BF9\u65B9\u7684\u5C5E\u6027\u540D\uFF0C\u586B\u65E0\u53D6\u6D88",
        get: (e) => e.now.beats || "\u65E0",
        set(e, v) {
          if (v === "\u65E0") delete e.obj.beats;
          else e.obj.beats = v;
        }
      },
      {
        k: "splash",
        name: "\u6CE2\u53CA\u534A\u5F84",
        type: "number",
        min: 0,
        max: 100,
        step: 0.1,
        unit: " \u7C73",
        about: "0 \u53EA\u6253\u4E00\u4E2A",
        get: (e) => e.now.splash || 0,
        set(e, v) {
          if (!v) delete e.obj.splash;
          else e.obj.splash = v;
        }
      },
      {
        k: "slow",
        name: "\u51CF\u901F\u5E45\u5EA6",
        type: "number",
        min: 0,
        max: 99,
        unit: "%",
        int: true,
        get: (e) => Math.round((1 - (e.now.slow?.by ?? 1)) * 100),
        set(e, v) {
          if (!v) delete e.obj.slow;
          else e.obj.slow = { by: (100 - v) / 100, secs: e.now.slow?.secs || 2 };
        }
      },
      {
        k: "seconds",
        name: "\u51CF\u901F\u65F6\u95F4",
        type: "number",
        min: 0.1,
        max: 60,
        step: 0.1,
        unit: " \u79D2",
        if: (e) => !!e.now.slow,
        get: (e) => e.now.slow.secs,
        set(e, v) {
          e.obj.slow.secs = v;
        }
      },
      {
        k: "way",
        name: "\u6253\u6CD5",
        type: "choice",
        options: [{ id: "none", name: "\u4E00\u95EA\u5373\u4E2D", value: null }, ...Object.entries(WAYS).map(([id, w]) => ({ id, name: w.name, value: id }))],
        about: "\u600E\u4E48\u6253\u51FA\u53BB\uFF1A\u6251\u3001\u649E\u3001\u7838\u3001\u629B\u3001\u55B7\u3001\u8FDE\u9501\u3001\u73AF\u7ED5\u3001\u56DE\u65CB\u3001\u5929\u964D\u3001\u5730\u523A",
        get: (e) => e.now.way || "none",
        set(e, v) {
          if (!v || v === "none") delete e.obj.way;
          else e.obj.way = v;
        }
      },
      {
        k: "pierce",
        name: "\u7A7F\u7532",
        type: "choice",
        options: [{ id: "yes", name: "\u7A7F\u7532", value: true }, { id: "no", name: "\u666E\u901A", value: false }],
        get: (e) => e.now.pierce ? "yes" : "no",
        set(e, v) {
          e.obj.pierce = v === "yes";
        }
      },
      { k: "color", name: "\u62DB\u5F0F\u7279\u6548", type: "color", get: (e) => e.now.color || "#7ceaff" }
    ]
  }
];

// src/act/chains.js
var CHAINS = {
  roll: { name: "\u6EDA\u8EAB\u523A", at: "roll", how: ["\u7FFB\u6EDA", "\u70B9"], about: "\u7FFB\u6EDA\u4E00\u505C\u9A6C\u4E0A\u70B9\uFF0C\u501F\u7740\u6EDA\u52BF\u7A81\u8FDB\u523A\u51FA\uFF0C\u4E5F\u7B97\u4E00\u4E0B\uFF0C\u8FDE\u62DB\u4E0D\u65AD\u3002\u5F13\u5219\u662F\u7FFB\u6EDA\u540E\u62C9\u5F26\u5FEB\u4E00\u500D\u3002" },
  riposte: { name: "\u6321\u53CD", at: "guard", how: ["\u6321\u4F4F", "\u70B9"], about: "\u6321\u4F4F\u4E00\u4E0B\u9A6C\u4E0A\u70B9\uFF0C\u53CD\u624B\u6A2A\u626B\uFF0C\u4E0D\u4F1A\u88AB\u5C0F\u4F24\u6253\u65AD\uFF0C\u4E5F\u7B97\u4E00\u4E0B\uFF0C\u8FDE\u62DB\u4E0D\u65AD\u3002" },
  sweep: { name: "\u56DE\u65CB\u65A9", at: "h2", how: ["\u70B9", "\u6309\u4F4F", "\u677E\u624B"], about: "\u8F6C\u8EAB\u8FDE\u626B\u4E24\u5708\uFF0C\u8EAB\u8FB9\u4E00\u5708\u4EBA\u90FD\u6328\u4E24\u4E0B\uFF0C\u706B\u6EE1\u65F6\u4E09\u5708\u4E09\u4E0B\u3002\u88AB\u56F4\u4F4F\u65F6\u7528\u3002" },
  lift: { name: "\u4E0A\u6311", at: "h3", how: ["\u70B9", "\u70B9", "\u6309\u4F4F", "\u677E\u624B"], about: "\u81EA\u4E0B\u800C\u4E0A\u628A\u4EBA\u6311\u98DE\uFF0C\u4EBA\u5728\u7A7A\u4E2D\u518D\u8865\u4E00\u5200\uFF0C\u6A2A\u7740\u626B\u4E00\u6574\u5708\uFF0C\u5171\u4E24\u4E0B\u3002\u843D\u5730\u524D\u63A5\u7740\u6253\u4F24\u5BB3\u7FFB\u500D\u3002" },
  finish: { name: "\u88C2\u5730\u65A9", at: "h4", how: ["\u70B9", "\u70B9", "\u70B9", "\u6309\u4F4F", "\u677E\u624B"], about: "\u8DC3\u8D77\u91CD\u5288\uFF0C\u5200\u843D\u4E4B\u540E\u5730\u9762\u518D\u70B8\u5F00\u4E00\u6B21\uFF0C\u706B\u6EE1\u65F6\u4E24\u6B21\uFF0C\u4E00\u6B21\u6BD4\u4E00\u6B21\u8FDC\u3002\u6CD5\u6756\u5219\u662F\u7B2C\u56DB\u53D1\u653E\u51FA\u5927\u6CD5\u7403\u3002" },
  execute: { name: "\u5904\u51B3", at: "open", how: ["\u5BF9\u65B9\u8E09\u8DC4", "\u70B9"], about: "\u6536\u62DB\u6253\u51FA\u8E09\u8DC4\uFF0C\u6216\u5F39\u5F00\u5BF9\u65B9\u4E4B\u540E\uFF0C\u4E0A\u524D\u70B9\u4E00\u4E0B\uFF0C\u4E00\u51FB\u91CD\u521B\u3002" }
};
var CHAIN_IDS = Object.keys(CHAINS);
var RUNGS = 4;
var NEEDS = Object.fromEntries(CHAIN_IDS.map((id) => [CHAINS[id].at, id]));
function armed(w) {
  const moves2 = {};
  for (const [id, m] of Object.entries(w.moves)) moves2[id] = { id, step: /^[ah]\d$/.test(id) ? id[1] - 1 : 0, ...NEEDS[id] ? { chain: NEEDS[id] } : {}, .../^h/.test(id) || id === "open" ? { heavyBlow: true } : {}, ...m };
  return { ...w, moves: moves2, combo: Array.from({ length: RUNGS }, (_, i) => moves2["a" + (i + 1)]), heavy: moves2.h1, dash: moves2.run, air: moves2.air };
}

// src/act/attire.js
var OUTFITS = [
  { id: "own", name: "\u65C5\u4EBA", about: "\u7FBD\u6BDB\u5E3D\u3001\u80CC\u5305", head: "\u7FBD\u6BDB\u5E3D", body: "\u80CC\u5305", legs: "\u957F\u9774" },
  { id: "night", name: "\u591C\u884C", about: "\u515C\u5E3D\u3001\u8499\u9762\u3001\u957F\u6597\u7BF7", head: "\u515C\u5E3D", body: "\u6597\u7BF7", legs: "\u7ED1\u817F\u9774" },
  { id: "archer", name: "\u6E38\u4FA0", about: "\u675F\u53D1\u7FBD\u3001\u77ED\u8863\u3001\u7BAD\u888B", head: "\u675F\u53D1\u7FBD", body: "\u7BAD\u888B", legs: "\u7FFB\u53E3\u9774" },
  { id: "mage", name: "\u79D8\u6CD5", about: "\u5C16\u9876\u5E3D\u3001\u5F00\u8869\u957F\u888D", head: "\u5C16\u9876\u5E3D", body: "\u957F\u888D", legs: "\u7FD8\u5934\u9774" },
  { id: "tamer", name: "\u9A6F\u517D", about: "\u517D\u8033\u5E3D\u3001\u6BDB\u9886\u76AE\u7532", head: "\u517D\u8033\u5E3D", body: "\u76AE\u7532", legs: "\u6BDB\u8FB9\u9774" }
];
var IDS = new Set(OUTFITS.map((o) => o.id));

// src/act/actions.js
var BUTTONS = {
  jump: { keys: ["Space"], pad: [0], show: "\u7A7A\u683C", padShow: "A", touch: "\u8DF3\u8DC3" },
  // (C is the one shown: with Ctrl held, a browser takes W for closing the page and nothing can stop it)
  crouch: { keys: ["ControlLeft", "KeyC"], pad: [3], show: "C", padShow: "Y", touch: "\u4E0B\u8E72" },
  sprint: { keys: ["ShiftLeft", "ShiftRight"], pad: [10], show: "Shift", padShow: "L3", touch: "\u63A8\u8FDC\u6447\u6746" },
  walk: { keys: ["AltLeft", "KeyZ"], pad: [], show: "Alt", padShow: null, touch: null },
  // the two hands of the mouse: left strikes, right is what the other hand does (blocks, lifts the shield, raises a
  // bow to the eye). A trigger each on a gamepad, so the right thumb stays on the view while a bow is drawn
  attack: { keys: ["Mouse0", "KeyJ"], pad: [2, 7], show: "\u5DE6\u952E", padShow: "RT", touch: "\u653B\u51FB" },
  guard: { keys: ["Mouse2", "KeyK"], pad: [6], show: "\u53F3\u952E", padShow: "LT", touch: "\u683C\u6321" },
  roll: { keys: ["KeyL", "KeyE"], pad: [1], show: "L", padShow: "B", touch: "\u7FFB\u6EDA" },
  // locks on a foe; with the weapon away, at a person, what can be done to them (SR.3)
  lock: { keys: ["KeyQ", "Mouse1"], pad: [11], show: "Q", padShow: "R3", touch: "\u9501\u5B9A" },
  hook: { keys: ["KeyX"], pad: [5], show: "X", padShow: "RB", touch: "\u94A9\u7D22" },
  use: { keys: ["KeyF"], pad: [12], show: "F", padShow: "\u2191", touch: "\u4E92\u52A8" },
  power: { keys: ["KeyU"], pad: [13], show: "U", padShow: "\u2193", touch: "\u5927\u62DB" },
  bag: { keys: ["KeyB", "KeyI"], pad: [8], show: "B", padShow: "Back", touch: "\u80CC\u5305" },
  // the weapon wheel (SR.4, docs/26 §3): held, a ring to pick a weapon or a thing to use; let go takes it
  wheel: { keys: ["Tab"], pad: [4], show: "Tab", padShow: "LB", touch: "\u6B66\u5668" }
};

// src/act/ui.js
var on = (b, pre = "") => {
  const d = BUTTONS[b];
  return { key: pre + d.show, pad: d.padShow ? pre + d.padShow : null, touch: d.touch ? pre + d.touch : null };
};
var KEYS = {
  talk: { ...on("use"), touch: "\u9EC4\u8272\u6309\u94AE" },
  bag: on("bag"),
  map: { key: "M", pad: null, touch: "\u5C0F\u5730\u56FE" },
  jump: on("jump"),
  attack: on("attack"),
  guard: on("guard"),
  roll: on("roll"),
  crouch: on("crouch"),
  lock: on("lock"),
  hook: on("hook"),
  sprint: on("sprint"),
  swap: on("bag", "\u957F\u6309 "),
  wheel: on("wheel"),
  thunder: on("power"),
  slow: on("power", "\u957F\u6309 "),
  close: { key: "Esc", pad: "B", touch: "\u5173" },
  menu: { key: "Esc", pad: "Start", touch: "\u83DC\u5355" }
};
var BY_KEY = Object.fromEntries(Object.entries(KEYS).map(([a, k]) => [k.key, a]));

// src/act/battle.js
var step = 1.95;
var files = [0, 0.65, -0.65, 1.25, -1.25, 2, -2, 3, -3, 4, -4].map((d) => [d, 0]);
var openFiles = [...files, ...[0, -1, 1, -2, 2, -3, 3, -4, -5].flatMap((d) => [[d, step], [d, -step]])];

// src/act/mods/waves.js
var WAVES = { r: 12, gap: 4, prep: 0, early: 1, notice: 12, lull: SPAWN.lull, hurt: SPAWN.hurt, easy: SPAWN.easy };

// src/act/level.js
var DEG = Math.PI / 180;

// src/act/nav.js
import { init, NavMeshQuery, Crowd, exportTileCache, importTileCache, Raw } from "recast-navigation";
import { generateTileCache, createDefaultTileCacheMeshProcess } from "recast-navigation/generators";
await init();

// src/act/combat.js
var C4 = (from, at, to) => ({ anim: "Sword_Heavy_Combo", animFrom: from, animAt: at, animTo: to });
var ROUND = 0.16;
var spins = (...shares) => shares.map((share, i) => ({ at: i * ROUND, span: ROUND, share, knock: 1, round: 100 }));
var spun = (n, after) => [[0, 0.385], [ROUND, 0.53], [n * ROUND, 0.55, (n - 1) * 360], [n * ROUND + after, 0.62, (n - 1) * 360]];
var BLADE = {
  a1: { name: "\u6A2A\u65A9", dmg: 2, knock: 1.8, poise: 1, windup: 0.18, active: 0.1, recover: 0.26, lunge: 0, swing: "r2l", anim: "Sword_Regular_A" },
  a2: { name: "\u53CD\u624B\u65A9", dmg: 2, knock: 1.8, poise: 1, windup: 0.17, active: 0.1, recover: 0.28, lunge: 0, swing: "l2r", anim: "Sword_Regular_B" },
  a3: { name: "\u62D6\u5200", dmg: 2, knock: 1.8, poise: 1.5, windup: 0.18, active: 0.12, recover: 0.3, lunge: 0, swing: "r2l", arc: 150, ...C4(1.6, 1.82, 2.2) },
  a4: { name: "\u8F6C\u8EAB\u5288", cuts: [{ at: 0.05, span: 0.07 }], dmg: 3, knock: 5, poise: 2, windup: 0.32, active: 0.12, recover: 0.42, lunge: 0, swing: "spin", anim: "Sword_Regular_C" },
  h1: { name: "\u91CD\u5288", cuts: [{ at: 0.07, span: 0.07 }], dmg: 5, knock: 7, poise: 5, windup: 0.14, active: 0.14, recover: 0.5, lunge: 0, swing: "down", reach: 2.4, arc: 140, anim: "Sword_Attack", animFrom: 0.23, animTo: 0.74 },
  h2: {
    name: "\u56DE\u65CB\u65A9",
    cost: 20,
    dmg: 4,
    knock: 8,
    poise: 4,
    windup: 0.14,
    active: 0.32,
    recover: 0.34,
    lunge: 1.5,
    swing: "spin",
    reach: 3,
    arc: 360,
    ...C4(0.2, 0.435, 0.95),
    cuts: spins(0.4, 0.6),
    track: spun(2, 0.34),
    hot: { active: 0.48, cuts: spins(0.25, 0.25, 0.5), track: spun(3, 0.34) }
  },
  h3: {
    name: "\u4E0A\u6311",
    cost: 20,
    dmg: 3,
    knock: 1,
    poise: 7,
    lift: 8,
    windup: 0.16,
    active: 0.34,
    recover: 0.32,
    lunge: 2.5,
    swing: "l2r",
    reach: 2.7,
    arc: 100,
    ...C4(0.88, 1.14, 1.6),
    cuts: [{ at: 0.02, span: 0.07, share: 0.5, force: true }, { at: 0.23, span: 0.11, share: 0.5, knock: 0.6, arc: 360, far: 1.15, round: 100, back: true }],
    track: [[0, 1.09], [0.1, 1.2], [0.13, 1.26, 0, 0.2], [0.19, 1.68, 0, 0.75], [0.25, 1.78, 0, 0.95], [0.34, 1.91, 0, 0.85], [0.48, 2.02, 0, 0], [0.66, 2.15]]
  },
  h4: {
    name: "\u88C2\u5730\u65A9",
    cost: 30,
    armor: true,
    dmg: 7,
    knock: 9,
    poise: 8,
    windup: 0.3,
    active: 0.26,
    recover: 0.45,
    lunge: 5.5,
    swing: "down",
    reach: 2.8,
    arc: 150,
    ...C4(2.22, 2.57, 3.3),
    cuts: [{ at: 0.06, span: 0.05, share: 0.7, force: true }, { at: 0.2, span: 0.06, share: 0.3, knock: 3, quake: true, reach: 3.7 }],
    track: [[0, 2.52], [0.1, 2.64], [0.26, 2.75], [0.71, 3.3]],
    hot: {
      active: 0.4,
      cuts: [{ at: 0.06, span: 0.05, share: 0.6, force: true }, { at: 0.2, span: 0.06, share: 0.2, knock: 3, quake: true, reach: 3.7 }, { at: 0.34, span: 0.06, share: 0.2, knock: 4, quake: true, reach: 4.8 }],
      track: [[0, 2.52], [0.1, 2.64], [0.4, 2.8], [0.8, 3.3]]
    }
  },
  // Running selects a stronger opener. Grounded blade swings plant through recovery.
  run: { name: "\u51B2\u523A\u65A9", cuts: [{ at: 0.03, span: 0.11 }], dmg: 3, knock: 3, poise: 2, windup: 0.14, active: 0.14, recover: 0.36, lunge: 0, swing: "thrust", reach: 2.4, arc: 120, dash: true, anim: "Sword_Dash" },
  roll: { name: "\u6EDA\u8EAB\u523A", cuts: [{ at: 0.03, span: 0.11 }], dmg: 3, knock: 3, poise: 3, windup: 0.14, active: 0.14, recover: 0.32, lunge: 8, swing: "thrust", reach: 2.6, arc: 80, anim: "Sword_Dash" },
  guard: { name: "\u6321\u53CD", armor: true, dmg: 4, knock: 3, poise: 7, windup: 0.16, active: 0.13, recover: 0.36, lunge: 2.5, swing: "r2l", reach: 2.4, arc: 170, ...C4(1.6, 1.82, 2.2) },
  // on a foe that reels (what it takes then is doubled: COMBAT.riposte), once each time it does
  open: { name: "\u5904\u51B3", armor: true, dmg: 5, knock: 5, poise: 0, windup: 0.24, active: 0.12, recover: 0.42, lunge: 8, swing: "thrust", form: "thrust", reach: 2.6 },
  // in the air: straight down, onto a foe below as well
  air: { name: "\u8DF3\u5288", cuts: [{ at: 0.09, span: 0.09 }], dmg: 3, knock: 3, poise: 2.5, windup: 0.12, active: 0.18, recover: 0.3, lunge: 0, swing: "down", reach: 2, arc: 140, air: true, anim: "Sword_Attack", animFrom: 0.2, animTo: 0.74 }
};
var clip = (anim) => ({ anim, animFrom: void 0, animAt: void 0, animTo: void 0, cuts: void 0, track: void 0, hot: void 0 });
var thrust = (m) => ({ swing: "thrust", form: "thrust", ...clip(void 0), arc: void 0, ...m });
var like = (from, more) => Object.fromEntries(Object.keys(from).map((id) => [id, { ...from[id], ...more[id]?.anim ? clip(more[id].anim) : {}, ...more[id] }]));
var WEAPON = armed({
  name: "\u5200",
  reach: 2.1,
  arc: 110,
  planted: true,
  moves: BLADE,
  // struck with the guard button (chains.js TURN): what differs from the finisher held for
  turns: { h1: { recover: 0.4 }, h2: { dmg: 4.5 }, h3: { dmg: 4 }, h4: { windup: 0.26, recover: 0.4 } },
  stopsArrows: false,
  // a blade's guard does not stop an arrow (a shield does: SHIELDS)
  // how it feels in the hand (SC.8): stop scales the pause when a blow lands; move changes the hero's
  // movement while it is held (modifiers.js applies it, the same changes as gear: 'x0.9', '+1', '=2')
  feel: { stop: 1 }
});
var BASH = { dmg: 1.5, knock: 6, poise: 2, windup: 0.13, active: 0.09, recover: 0.26, lunge: 1.8, swing: "thrust", anim: "Punch_Cross" };
var WEAPONS = {
  blade: WEAPON,
  // light: quicker blows (a shorter windup and recovery), quick to turn, a short pause on a hit
  cutlass: armed({
    ...WEAPON,
    name: "\u5F2F\u5200",
    feel: { stop: 0.85, move: { turnRun: "x1.1" } },
    moves: Object.fromEntries(Object.entries(BLADE).map(([id, m]) => [id, /^[ag]/.test(id) && id !== "air" ? { ...m, windup: +(m.windup * 0.85).toFixed(3), recover: +(m.recover * 0.9).toFixed(3) } : m]))
  }),
  // a spear (SC.16): every blow is a thrust (form 'thrust': two hands drive it along a line and draw it back; no
  // clip, figure.js poses it), hitting along that line out to the tip; the heavy one ends lifting the tip (挑);
  // in the air it stabs down
  spear: armed({
    name: "\u957F\u77DB",
    reach: 3.1,
    arc: 50,
    stopsArrows: false,
    hands: 2,
    feel: { stop: 1.15, move: { run: "x0.95", turnRun: "x0.85", turnStill: "x0.85" } },
    // long: slower to turn, it bites
    moves: like(BLADE, {
      a1: thrust({ name: "\u76F4\u523A", dmg: 2, knock: 2, poise: 1.5, windup: 0.2, active: 0.1, recover: 0.3, lunge: 2.2 }),
      a2: thrust({ name: "\u8FDE\u523A", dmg: 2, knock: 2, poise: 1.5, windup: 0.2, active: 0.1, recover: 0.32, lunge: 2.2 }),
      a3: thrust({ name: "\u538B\u4F4E\u523A", dmg: 2, knock: 2, poise: 1.5, windup: 0.18, active: 0.1, recover: 0.32, lunge: 2.2, pitch: -12 }),
      a4: thrust({ name: "\u8FDB\u6B65\u957F\u523A", dmg: 3, knock: 6, poise: 3, windup: 0.3, active: 0.14, recover: 0.45, lunge: 3.4, reach: 3.4 }),
      h1: thrust({ name: "\u91CD\u6311", dmg: 6, knock: 7, poise: 9, lift: 9, windup: 0.16, active: 0.14, recover: 0.55, lunge: 5, reach: 3.6 }),
      h2: { name: "\u6A2A\u626B\u5343\u519B", dmg: 3.5, knock: 9, reach: 3.3 },
      h3: { name: "\u6311\u77DB", dmg: 4, lift: 9.5, reach: 3 },
      h4: { name: "\u5288\u77DB", reach: 3.4, arc: 70 },
      run: thrust({ name: "\u51B2\u523A\u523A", dmg: 4, knock: 4, poise: 3, windup: 0.14, active: 0.16, recover: 0.4, lunge: 0, reach: 3.3 }),
      roll: thrust({ name: "\u6EDA\u8EAB\u7A81\u523A", dmg: 4, knock: 4, poise: 3, windup: 0.13, active: 0.16, recover: 0.36, lunge: 9, reach: 3.6 }),
      guard: thrust({ name: "\u6321\u53CD\u523A", dmg: 5, knock: 4, poise: 7, windup: 0.14, active: 0.12, recover: 0.4, lunge: 3, reach: 3.5 }),
      open: thrust({ name: "\u8D2F\u7A7F", dmg: 6, reach: 3.5 }),
      air: thrust({ name: "\u4E0B\u523A", dmg: 3, knock: 3, poise: 2.5, windup: 0.12, active: 0.18, recover: 0.3, lunge: 0, pitch: -50, reach: 2.6, arc: 70 })
    }),
    // a weapon with throw (SC.7): a held attack with no foe within the heavy blow's reach raises it, and let go it
    // flies: at the foe locked on, else at what the crosshair is on (or the nearest foe in front within range, or just
    // ahead, where there is no crosshair); with a foe near, it is the heavy blow; it leaves the hand
    // (the hand is bare after: combat.bare) and lies where it lands, to be picked up again (mods/things.js)
    throw: { dmg: 7, knock: 8, poise: 6, speed: 27, grav: 7, range: 14, far: 34 }
  }),
  // What must be aimed (aim): the other hand's button held raises it to the eye, the view over the shoulder and the
  // crosshair on, the feet slow (on the ground, crouched, or in the air, where time slows: timeScaleOf); attack,
  // pressed and let go, looses it. With draw it is a bow: the longer held (draw: seconds to the full), the
  // faster and harder the arrow, and it flies where it points (shot.free) and falls on the way, nothing worked out
  // for the player. A gun has no draw: it fires where the crosshair is, then reloads (a press meanwhile clicks).
  // Not raised, neither ever shoots: attack is a knock with whatever is in the hand (bash).
  pistol: {
    name: "\u71E7\u53D1\u624B\u67AA",
    reach: 1.5,
    arc: 100,
    stopsArrows: false,
    reload: 1.67,
    aim: { speed: 2.2, range: 40 },
    bash: BASH,
    // m/s on the feet while aiming; how far the crosshair's line reaches
    feel: { stop: 1.15 },
    // a hit lands hard
    combo: [{
      dmg: 0,
      knock: 0,
      poise: 0,
      windup: 0.04,
      active: 0.05,
      recover: 0.45,
      lunge: 0,
      swing: "thrust",
      form: "pistol",
      shot: { dmg: 6, knock: 5, poise: 4, speed: 60 }
    }]
  },
  bow: {
    name: "\u730E\u5F13",
    reach: 1.5,
    arc: 100,
    stopsArrows: false,
    reload: 0.3,
    draw: 0.95,
    hands: 2,
    aim: { speed: 2.8, range: 60, lock: 46 },
    bash: BASH,
    arts: { roll: { name: "\u6EDA\u8EAB\u901F\u5C04", quick: 2 } },
    // quick: the string comes back so much faster
    combo: [{
      dmg: 0,
      knock: 0,
      poise: 0,
      windup: 0.03,
      active: 0.05,
      recover: 0.24,
      lunge: 0,
      swing: "thrust",
      form: "bow",
      shot: { bolt: true, free: true, dmg: 5, knock: 4, poise: 2.5, speed: 48, grav: 18, stay: 7 }
    }]
  },
  crossbow: {
    name: "\u730E\u624B\u5F29",
    reach: 1.5,
    arc: 100,
    stopsArrows: false,
    reload: 0.74,
    aim: { speed: 2.8, range: 46, lock: 46 },
    bash: BASH,
    combo: [{
      dmg: 0,
      knock: 0,
      poise: 0,
      windup: 0.05,
      active: 0.05,
      recover: 0.23,
      lunge: 0,
      swing: "thrust",
      form: "pistol",
      shot: { bolt: true, lead: true, dmg: 4, knock: 4, poise: 2, speed: 37, grav: 22 }
    }]
  },
  // A staff casts the element it is set to (field.js: infuse), at once and with no aiming: at the foe locked on, or the
  // one the view is on, or else where it looks (cast.arc: how far off the middle still counts). Held, it goes on casting.
  // It needs no scrolls, it draws on the wind instead (cost: stamina a cast), reaches less far than a bow, and its bolt
  // bursts (splash) on whoever stands close by.
  staff: {
    name: "\u6CD5\u6756",
    reach: 1.5,
    arc: 100,
    stopsArrows: false,
    reload: 0.5,
    casts: true,
    cost: 15,
    hands: 2,
    cast: { speed: 4, range: 20, arc: 32 },
    arts: { finish: { name: "\u5927\u6CD5\u7403", after: 3, within: 1.4, shot: { orb: true, lead: true, big: 1.9, dmg: 5, knock: 6, poise: 5, speed: 22, splash: { r: 3.4, dmg: 4 } } } },
    // the cast after so many, each within so long of the last
    combo: [{
      dmg: 0,
      knock: 0,
      poise: 0,
      windup: 0.09,
      active: 0.05,
      recover: 0.24,
      lunge: 0,
      swing: "thrust",
      form: "pistol",
      shot: { orb: true, lead: true, dmg: 3, knock: 3, poise: 2, speed: 27, splash: { r: 2.1, dmg: 1.5 } }
    }]
  },
  // nothing in the hand: fists. Where a level has weapons to wear, this is what the hero fights with until one is on
  // (world.js setBare): short, light, quick: a jab, a cross, a hook; held, a big hook
  fists: armed({
    name: "\u7A7A\u624B",
    bare: true,
    reach: 1.5,
    arc: 100,
    stopsArrows: false,
    feel: { stop: 0.8 },
    moves: like(BLADE, {
      a1: { name: "\u523A\u62F3", dmg: 1, knock: 1.5, poise: 0.7, windup: 0.12, active: 0.08, recover: 0.2, lunge: 1.8, swing: "thrust", anim: "Punch_Jab" },
      a2: { name: "\u76F4\u62F3", dmg: 1, knock: 1.5, poise: 0.7, windup: 0.15, active: 0.08, recover: 0.22, lunge: 1.8, swing: "thrust", anim: "Punch_Cross" },
      a3: { name: "\u523A\u62F3", dmg: 1, knock: 1.5, poise: 0.7, windup: 0.12, active: 0.08, recover: 0.2, lunge: 1.8, swing: "thrust", arc: 100, ...clip("Punch_Jab") },
      a4: { name: "\u6446\u62F3", dmg: 1.5, knock: 4, poise: 1.5, windup: 0.22, active: 0.1, recover: 0.34, lunge: 2.4, swing: "l2r", anim: "Melee_Hook" },
      h1: { name: "\u91CD\u6446\u62F3", dmg: 2.5, knock: 8, poise: 4, windup: 0.2, active: 0.12, recover: 0.45, lunge: 3.4, swing: "l2r", reach: 1.7, arc: 90, ...clip("Melee_Hook") },
      h2: { name: "\u56DE\u65CB\u626B", dmg: 2, reach: 1.9 },
      h3: { name: "\u4E0A\u52FE\u62F3", dmg: 1.5, reach: 1.7 },
      h4: { name: "\u7838\u5730\u62F3", dmg: 3.5, reach: 1.9 },
      run: { name: "\u51B2\u62F3", dmg: 1.5, knock: 3, poise: 1.5, windup: 0.12, active: 0.12, recover: 0.32, reach: 1.7, arc: 100 },
      roll: { name: "\u6EDA\u8EAB\u76F4\u62F3", dmg: 2, knock: 3, poise: 2, windup: 0.16, active: 0.1, recover: 0.26, lunge: 7, reach: 1.8, arc: 90, anim: "Punch_Cross" },
      guard: { name: "\u683C\u6321\u53CD\u62F3", dmg: 2.5, knock: 3, poise: 6, windup: 0.2, active: 0.1, recover: 0.3, lunge: 3, swing: "l2r", reach: 1.8, arc: 110, ...clip("Melee_Hook") },
      open: { name: "\u91CD\u62F3", dmg: 3, windup: 0.2, active: 0.12, recover: 0.4, reach: 1.9, arc: 90, form: void 0, ...clip("Punch_Cross") },
      air: { name: "\u4E0B\u7838", dmg: 1.5, knock: 3, poise: 1.5, windup: 0.1, active: 0.16, recover: 0.28, reach: 1.5 }
    })
  })
};
var FOES = {
  dummy: { name: "\u6728\u6869", hp: 20, poise: 3, speed: 0, scale: 1, rooted: true, notice: 0 },
  brute: {
    name: "\u83BD\u6C49",
    hp: 14,
    poise: 8,
    speed: 2.6,
    scale: 1.25,
    notice: 13,
    armor: true,
    cooldown: [1.2, 2.2],
    attacks: [{ dmg: 3, knock: 8, poise: 4, windup: 0.8, active: 0.14, recover: 0.85, lunge: 2.4, reach: 2.6, arc: 120, swing: "down", anim: "Sword_Attack" }]
  },
  skirmisher: {
    name: "\u6E38\u51FB",
    hp: 6,
    poise: 1.5,
    speed: 4.6,
    scale: 0.95,
    notice: 15,
    cooldown: [0.8, 1.6],
    retreat: 0.7,
    attacks: [
      { dmg: 1, knock: 3, poise: 1, windup: 0.38, active: 0.1, recover: 0.3, lunge: 3.2, reach: 1.9, arc: 100, swing: "r2l", anim: "Sword_Regular_A" },
      { dmg: 1, knock: 4, poise: 1, windup: 0.22, active: 0.1, recover: 0.55, lunge: 3.2, reach: 1.9, arc: 100, swing: "l2r", anim: "Sword_Regular_B" }
    ]
  },
  // the watchdog (样板关 SP.7): small, quick, weak; it hears and smells more than a man (a crouching hero
  // close by too), and once sure it barks: the alarm is up at once, not after a shout (bark)
  dog: {
    name: "\u770B\u95E8\u72D7",
    body: "dog",
    hp: 3,
    poise: 0.5,
    speed: 6.2,
    notice: 14,
    cooldown: [0.5, 1.1],
    bark: true,
    hear: 1.6,
    smell: 3.5,
    attacks: [{ dmg: 1, knock: 2, poise: 1, windup: 0.22, active: 0.1, recover: 0.4, lunge: 3.6, reach: 1.3, arc: 90, swing: "r2l", anim: "Sword_Regular_A" }]
  },
  // the boss: a bigger, tougher brute; at half its health it rages: quicker on its feet, a quick
  // sweep into the downswing, shorter rests (a foe's `rage` is laid over it once, then off when it heals)
  boss: {
    name: "\u9996\u9886",
    hp: 40,
    poise: 14,
    speed: 2.4,
    scale: 1.55,
    notice: 16,
    armor: true,
    cooldown: [1.5, 2.5],
    boss: true,
    attacks: [{ dmg: 3, knock: 9, poise: 5, windup: 0.9, active: 0.16, recover: 0.8, lunge: 2.8, reach: 3.2, arc: 140, swing: "down", anim: "Sword_Attack" }],
    rage: {
      at: 0.5,
      text: "\u9996\u9886\u53D1\u6012\u4E86\uFF1A\u66F4\u5FEB\uFF0C\u8FDE\u7740\u780D",
      speed: 3.6,
      cooldown: [0.7, 1.3],
      attacks: [
        { dmg: 2, knock: 6, poise: 3, windup: 0.55, active: 0.14, recover: 0.3, lunge: 3.2, reach: 3, arc: 150, swing: "r2l", anim: "Sword_Regular_A" },
        { dmg: 3, knock: 9, poise: 5, windup: 0.45, active: 0.16, recover: 0.9, lunge: 2.8, reach: 3.2, arc: 140, swing: "down", anim: "Sword_Attack" }
      ]
    }
  },
  // the dock foreman (样板关 SP.11, the first night's boss): three phases. At two thirds of its health it
  // whistles up its men (foes put with wake: 'foreman-call'), at a third it sweeps its iron hook round wide
  foreman: {
    name: "\u7801\u5934\u76D1\u5DE5",
    hp: 48,
    poise: 12,
    speed: 2.5,
    scale: 1.5,
    notice: 16,
    armor: true,
    cooldown: [1.4, 2.3],
    boss: true,
    attacks: [{ dmg: 3, knock: 9, poise: 5, windup: 0.85, active: 0.16, recover: 0.8, lunge: 2.6, reach: 3.1, arc: 130, swing: "down", anim: "Sword_Attack" }],
    phases: [
      { at: 0.66, text: "\u7801\u5934\u76D1\u5DE5\u5439\u54E8\uFF1A\u6253\u624B\u4ECE\u8D27\u5806\u540E\u9762\u51B2\u51FA\u6765\u4E86", wake: "foreman-call", speed: 2.9, cooldown: [1.1, 1.9] },
      {
        at: 0.33,
        text: "\u7801\u5934\u76D1\u5DE5\u6025\u4E86\uFF1A\u94C1\u94A9\u6A2A\u7740\u626B\uFF0C\u5F80\u540E\u6EDA\u5F00",
        speed: 3.3,
        cooldown: [0.8, 1.4],
        attacks: [
          { dmg: 3, knock: 10, poise: 5, windup: 0.6, active: 0.2, recover: 0.5, lunge: 1.5, reach: 3.8, arc: 220, swing: "r2l", anim: "Sword_Regular_A" },
          { dmg: 3, knock: 9, poise: 5, windup: 0.45, active: 0.16, recover: 0.9, lunge: 2.8, reach: 3.1, arc: 130, swing: "down", anim: "Sword_Attack" }
        ]
      }
    ]
  },
  archer: {
    name: "\u5C04\u624B",
    hp: 4,
    poise: 1,
    speed: 3.6,
    scale: 0.95,
    notice: 22,
    keep: 9,
    cooldown: [1.4, 2.4],
    shot: { dmg: 1, knock: 3, poise: 1, windup: 0.85, recover: 0.9, speed: 24, grav: 18, bolt: true }
  },
  // the fort's men (样板关 SP.16, act 2). The musketeer: a long aim, then one heavy ball, then a long reload
  // (the time to close in); it hits hard and far but is soft up close
  musketeer: {
    name: "\u706B\u67AA\u624B",
    hp: 5,
    poise: 1.5,
    speed: 3.2,
    scale: 1,
    notice: 24,
    keep: 12,
    cooldown: [2.6, 3.6],
    // its body: the hero's pistol clips (SR.2: up and aimed, the shot, the reload through the recovery)
    shot: { dmg: 3, knock: 6, poise: 3, windup: 1.25, recover: 1.4, speed: 40, form: "pistol" }
  },
  // the shield bearer: its shield stops every blow and ball from the front (shield, combat land());
  // a heavy blow, the spear's lift, the hook's yank or a blade from behind gets past it
  shield: {
    name: "\u76FE\u5175",
    hp: 10,
    poise: 6,
    speed: 2.4,
    scale: 1.1,
    notice: 14,
    cooldown: [1.3, 2.2],
    shield: true,
    attacks: [{ dmg: 2, knock: 7, poise: 3, windup: 0.6, active: 0.14, recover: 0.7, lunge: 1.8, reach: 2.2, arc: 110, swing: "r2l", anim: "Sword_Regular_A" }]
  },
  // the elite captain: a quick two-cut fencer in armour, the fort's sergeant
  captain: {
    name: "\u7CBE\u82F1\u961F\u957F",
    hp: 22,
    poise: 9,
    speed: 3.4,
    scale: 1.2,
    notice: 18,
    armor: true,
    cooldown: [0.9, 1.6],
    elite: true,
    attacks: [
      { dmg: 2, knock: 5, poise: 3, windup: 0.42, active: 0.12, recover: 0.25, lunge: 3, reach: 2.2, arc: 120, swing: "r2l", anim: "Sword_Regular_A" },
      { dmg: 3, knock: 8, poise: 4, windup: 0.5, active: 0.14, recover: 0.8, lunge: 2.6, reach: 2.4, arc: 120, swing: "down", anim: "Sword_Attack" }
    ]
  },
  // the fort commander (act 2's boss): sabre and pistol. At two thirds it calls the guard (wake:
  // 'commander-call'); at a third it raises its shield and only a heavy blow or the hook opens it
  commander: {
    name: "\u8981\u585E\u53F8\u4EE4",
    hp: 70,
    poise: 14,
    speed: 2.7,
    scale: 1.5,
    notice: 18,
    armor: true,
    cooldown: [1.2, 2],
    boss: true,
    attacks: [
      { dmg: 3, knock: 8, poise: 5, windup: 0.7, active: 0.16, recover: 0.6, lunge: 2.8, reach: 3, arc: 130, swing: "down", anim: "Sword_Attack" },
      { dmg: 2, knock: 5, poise: 3, windup: 0.45, active: 0.14, recover: 0.5, lunge: 3, reach: 2.8, arc: 140, swing: "r2l", anim: "Sword_Regular_A" }
    ],
    phases: [
      { at: 0.66, text: "\u8981\u585E\u53F8\u4EE4\u62C9\u54CD\u94DC\u94C3\uFF1A\u536B\u5175\u4ECE\u4E24\u8FB9\u7684\u95E8\u91CC\u51B2\u51FA\u6765", wake: "commander-call", speed: 3, cooldown: [1, 1.7] },
      {
        at: 0.33,
        text: "\u8981\u585E\u53F8\u4EE4\u4E3E\u8D77\u94C1\u76FE\uFF1A\u6B63\u9762\u6253\u4E0D\u52A8\uFF0C\u7528\u91CD\u51FB\u3001\u957F\u67AA\u6311\u6216\u94A9\u7D22",
        shield: true,
        speed: 3.2,
        cooldown: [0.8, 1.4],
        attacks: [
          { dmg: 3, knock: 10, poise: 5, windup: 0.55, active: 0.2, recover: 0.5, lunge: 3.4, reach: 3.4, arc: 200, swing: "r2l", anim: "Sword_Regular_A" },
          { dmg: 4, knock: 10, poise: 6, windup: 0.6, active: 0.16, recover: 0.9, lunge: 2.6, reach: 3.1, arc: 130, swing: "down", anim: "Sword_Attack" }
        ]
      }
    ]
  }
};
FOES.boarder = {
  name: "\u767B\u8239\u6C34\u624B",
  hp: 7,
  poise: 2,
  speed: 4.4,
  scale: 1,
  notice: 15,
  cooldown: [0.9, 1.6],
  retreat: 0.5,
  flank: true,
  attacks: FOES.skirmisher.attacks
};
FOES.bodyguard = {
  name: "\u8239\u957F\u4EB2\u536B",
  hp: 16,
  poise: 7,
  speed: 3.6,
  scale: 1.15,
  notice: 18,
  armor: true,
  cooldown: [1.1, 1.8],
  flank: true,
  attacks: FOES.captain.attacks
};
FOES.kraken = {
  name: "\u6D77\u602A",
  hp: 36,
  poise: 20,
  speed: 0,
  scale: 1.6,
  notice: 9,
  fixed: true,
  cooldown: [1.6, 2.6],
  attacks: [
    { dmg: 3, knock: 10, poise: 5, windup: 0.9, active: 0.2, recover: 0.7, lunge: 0, reach: 4.6, arc: 170, swing: "r2l", anim: "Sword_Regular_A" },
    { dmg: 4, knock: 8, poise: 6, windup: 0.7, active: 0.16, recover: 1, lunge: 0, reach: 5.2, arc: 40, swing: "down", anim: "Sword_Attack" }
  ]
};
FOES.blacksail = {
  name: "\u9ED1\u5E06\u8239\u957F",
  hp: 90,
  poise: 16,
  speed: 2.9,
  scale: 1.55,
  notice: 20,
  armor: true,
  cooldown: [1.1, 1.8],
  boss: true,
  attacks: [
    { dmg: 3, knock: 7, poise: 4, windup: 0.55, active: 0.14, recover: 0.3, lunge: 3, reach: 2.9, arc: 140, swing: "r2l", anim: "Sword_Regular_A" },
    { dmg: 4, knock: 9, poise: 5, windup: 0.5, active: 0.16, recover: 0.8, lunge: 2.8, reach: 3, arc: 130, swing: "down", anim: "Sword_Attack" }
  ],
  phases: [
    {
      at: 0.66,
      text: "\u9ED1\u5E06\u8239\u957F\u5439\u54CD\u6D77\u87BA\uFF1A\u4EB2\u536B\u4ECE\u8239\u8231\u91CC\u51B2\u4E0A\u6765\uFF1B\u4ED6\u62D4\u51FA\u4E86\u624B\u67AA",
      wake: "blacksail-call-1",
      speed: 3.1,
      cooldown: [1, 1.6],
      keep: 7,
      shot: { dmg: 3, knock: 6, poise: 3, windup: 0.9, recover: 0.8, speed: 40 }
    },
    {
      at: 0.33,
      text: "\u9ED1\u5E06\u8239\u957F\u4E3E\u5200\u5F15\u96F7\uFF1A\u7532\u677F\u4E0A\u4EAE\u8D77\u5149\u5708\u5C31\u5FEB\u8DD1\u5F00",
      wake: "blacksail-call-2",
      speed: 3.3,
      cooldown: [0.8, 1.4],
      keep: 7,
      shot: { dmg: 3, knock: 6, poise: 3, windup: 0.8, recover: 0.8, speed: 40 },
      bolt: { every: [3.2, 4.6], r: 2.4, delay: 1.1, dmg: 4, knock: 6, poise: 5 }
    }
  ]
};
var blowOf = (x, b) => x && b && b.dmg ? x.dmg / b.dmg : null;
var CONFIG2 = {
  id: "foe",
  name: "\u654C\u4EBA\u79CD\u7C7B",
  base: "foes",
  defaults: FOES,
  about: "\u6BCF\u79CD\u654C\u4EBA\u6709\u591A\u786C\u3001\u591A\u5FEB\u3001\u591A\u8FDC\u770B\u5F97\u89C1\u4F60\u3001\u6253\u4EBA\u591A\u75BC\u3002\u5E95\u5EA7\u7ED9\u6BCF\u79CD\u654C\u4EBA\u4E00\u5957\u6570\uFF0C\u8FD9\u4E00\u5C40\u6539\u4E86\u54EA\u9879\u5C31\u8BB0\u54EA\u9879\uFF0C\u522B\u7684\u6E38\u620F\u4E0D\u53D7\u5F71\u54CD\u3002",
  store: { kinds: "foeKinds", piece: "foe", perLevel: true, skip: ["dummy"] },
  note: (e, ctx) => [e.now.critter ? "\u80FD\u6349" : "", !FOES[e.id] ? `\u4ECE${FOES[e.obj.base]?.name || e.obj.base}\u6539\u6765` : "", e.now.boss ? "\u5934\u76EE" : ""].filter(Boolean).join("\uFF0C"),
  fields: [
    { k: "name", name: "\u540D\u5B57", type: "text", max: 12, people: true },
    { k: "hp", name: "\u8840", type: "number", min: 1, max: 400, step: 1, int: true, people: true, about: "\u6253\u5012\u5B83\u8981\u6253\u6389\u7684\u8840\uFF1B\u4E3B\u89D2\u7684\u5200\u4E00\u4E0B 2\uFF5E3 \u70B9" },
    { k: "speed", name: "\u901F\u5EA6", type: "number", min: 0, max: 9, step: 0.2, unit: " \u7C73/\u79D2", people: true, about: "\u8D70\u52A8\u3001\u8FFD\u4EBA\u7684\u901F\u5EA6\uFF1B\u4E3B\u89D2\u8D70 2.2\u3001\u8DD1 5.5\u3001\u51B2\u523A 8 \u7C73/\u79D2" },
    { k: "notice", name: "\u770B\u5F97\u89C1", type: "number", min: 2, max: 40, step: 1, unit: " \u7C73", about: "\u79BB\u4E3B\u89D2\u591A\u8FDC\u5F00\u59CB\u53D1\u73B0\u4ED6\uFF1B\u8D8A\u5927\u8D8A\u96BE\u7ED5\u5F00\u6216\u5077\u88AD", if: (e) => !e.now.rooted },
    {
      k: "dmg",
      name: "\u4F24\u5BB3\u500D\u6570",
      type: "number",
      min: 0.1,
      max: 4,
      step: 0.1,
      unit: "\xD7",
      people: true,
      about: "\u5B83\u6BCF\u6B21\u51FA\u624B\u7684\u4F24\u5BB3\u4E58\u8FD9\u4E2A\u6570\uFF08\u8FD1\u6218\u548C\u5C04\u51FB\u4E00\u8D77\uFF09",
      if: (e) => !!(e.base.attacks || e.base.shot),
      get: (e) => blowOf(e.now.attacks?.[0], e.base.attacks?.[0]) ?? blowOf(e.now.shot, e.base.shot) ?? 1,
      set: (e, v) => {
        const k = e.write();
        const b = e.base;
        if (b.attacks) k.attacks = b.attacks.map((a) => ({ ...a, dmg: +(a.dmg * v).toFixed(2) }));
        if (b.shot) k.shot = { ...b.shot, dmg: +(b.shot.dmg * v).toFixed(2) };
      }
    },
    { k: "scale", name: "\u4E2A\u5B50", type: "number", min: 0.3, max: 2.5, step: 0.05, unit: "\xD7", about: "\u770B\u8D77\u6765\u591A\u5927\uFF08\u500D\u6570\uFF09", get: (e) => e.now.scale ?? 1 },
    { k: "behave", name: "\u884C\u4E3A", type: "choice", options: Object.entries(BEHAVES).map(([id, b]) => ({ id, name: b.name })), about: "\u5B83\u5E73\u65F6\u505A\u4EC0\u4E48\u3001\u53D1\u73B0\u4E3B\u89D2\u4EE5\u540E\u505A\u4EC0\u4E48\uFF08behave.js\uFF09\uFF1B\u7A7A\u7740\u662F\u539F\u6765\u7684\uFF1A\u80FD\u6349\u7684\u4F1A\u8DD1\uFF0C\u5B88\u591C\u7684\u5B88\u7740\uFF0C\u522B\u7684\u7AD9\u7740\u7B49\u4F60\u6765\u6253", if: (e) => !e.now.rooted, get: (e) => typeof e.now.behave === "string" ? e.now.behave : "" },
    { k: "flee", name: "\u79BB\u591A\u8FDC\u5C31\u8DD1", type: "number", min: 2, max: 20, step: 1, unit: " \u7C73", about: "\u80FD\u6349\u7684\u5C0F\u52A8\u7269\uFF1A\u4E3B\u89D2\u8D70\u5230\u591A\u8FD1\u5B83\u5C31\u9003", if: (e) => !!e.now.critter },
    { k: "dazed", name: "\u6655\u591A\u4E45", type: "number", min: 1, max: 20, step: 1, unit: " \u79D2", about: "\u80FD\u6349\u7684\u5C0F\u52A8\u7269\u88AB\u6253\u6655\u540E\u591A\u4E45\u9192\uFF0C\u6309 F \u6349\u8981\u8D76\u5728\u8FD9\u4E4B\u524D", if: (e) => !!e.now.critter },
    { k: "color", name: "\u989C\u8272", type: "color", about: "\u8EAB\u4E0A\u7684\u989C\u8272\uFF0C\u7A7A\u7740\u662F\u5E95\u5EA7\u7684", get: (e) => e.obj.look?.color || "", set: (e, v) => {
      const k = e.write();
      k.look = { ...k.look || {}, color: v };
    } }
  ]
};

// src/act/looks.js
var SOCKETS = {
  biped: { hand: "hand_r", fist: "hand_l", back: "spine_03", chest: "spine_03", hip: "pelvis" }
};
var STEEL = "#8d969e";
var DARK = "#3a3f45";
var WOOD = "#6b4a2f";
var BRASS = "#b08d3c";
var part = (size, at, color) => ({ size, at, color });
var LOOKS = {
  blade: { name: "\u5200", socket: "hand", sheath: "back", parts: [
    part([0.035, 0.9, 0.08], [0, 0.57, 0], STEEL),
    part([0.16, 0.035, 0.035], [0, 0.1, 0], DARK),
    part([0.035, 0.16, 0.035], [0, 0, 0], DARK)
  ] },
  cutlass: { name: "\u5F2F\u5200", socket: "hand", sheath: "back", parts: [
    part([0.04, 0.62, 0.11], [0, 0.45, 0.01], STEEL),
    part([0.04, 0.2, 0.13], [0, 0.84, 0.04], STEEL),
    part([0.12, 0.06, 0.1], [0, 0.11, 0.02], BRASS),
    part([0.035, 0.16, 0.035], [0, 0, 0], DARK)
  ] },
  // hold: how it is carried when no blow is on (figure.js); lie: how it lies across the back, turned (radians about x, z)
  // and moved in the back's own space (gear.js): a long shaft with its head up, a bow flat against the back
  spear: { name: "\u957F\u67AA", socket: "hand", sheath: "back", grip2: 0.55, hold: "spear", lie: { turn: [0, Math.PI], at: [0, 1.05, 0] }, parts: [
    part([0.04, 2.4, 0.04], [0, 0.75, 0], WOOD),
    part([0.07, 0.26, 0.025], [0, 2.07, 0], STEEL),
    part([0.09, 0.05, 0.05], [0, 1.92, 0], DARK)
  ] },
  // a flintlock pistol (SR.2): held in one fist, the grip through it (+y), the barrel out over the knuckles
  // (the hand bone's length, -z here) the way the forearm points; holstered at the hip
  // a bow, in the left fist: the limbs along the thumb's line, the string on the wrist's side (gear.js strings it and lays
  // the arrow on; figure.js draws it)
  bow: { name: "\u730E\u5F13", socket: "fist", sheath: "back", string: [0.66, -0.2], hold: "bow", lie: { turn: [Math.PI / 2, 0], at: [0, 0.38, 0.14] }, parts: [
    part([0.05, 0.06, 0.24], [0, 0, 0], DARK),
    part([0.045, 0.05, 0.3], [0, -0.03, 0.26], WOOD),
    part([0.045, 0.05, 0.3], [0, -0.03, -0.26], WOOD),
    part([0.035, 0.05, 0.28], [0, -0.12, 0.52], WOOD),
    part([0.035, 0.05, 0.28], [0, -0.12, -0.52], WOOD)
  ] },
  shield: { name: "\u76FE", socket: "fist", sheath: "back", parts: [
    part([0.05, 0.56, 0.56], [-0.07, -0.04, 0], WOOD),
    part([0.055, 0.62, 0.1], [-0.075, -0.04, 0], STEEL),
    part([0.09, 0.16, 0.16], [-0.1, -0.04, 0], BRASS)
  ] },
  crossbow: { name: "\u730E\u624B\u5F29", socket: "hand", sheath: "hip", parts: [
    part([0.076, 0.09, 0.61], [0, 0.06, -0.13], WOOD),
    part([0.062, 0.18, 0.065], [0, -0.023, 0.023], DARK),
    part([0.64, 0.051, 0.05], [0, 0.09, -0.32], WOOD),
    part([0.04, 0.034, 0.58], [0, 0.117, -0.19], BRASS),
    part([0.68, 0.018, 0.016], [0, 0.09, -0.27], STEEL)
  ] },
  // a staff: held upright in one fist, a stone set in a ring at its head
  staff: { name: "\u6CD5\u6756", socket: "hand", sheath: "back", grip2: 0.3, hold: "staff", lie: { turn: [0, Math.PI], at: [0, 0.72, 0] }, parts: [
    part([0.045, 1.42, 0.045], [0, 0.22, 0], WOOD),
    part([0.2, 0.04, 0.05], [0, 0.93, 0], BRASS),
    part([0.04, 0.24, 0.05], [-0.1, 1.05, 0], BRASS),
    part([0.04, 0.24, 0.05], [0.1, 1.05, 0], BRASS),
    part([0.11, 0.17, 0.11], [0, 1.07, 0], "#7fe6ff")
  ] },
  pistol: { name: "\u71E7\u53D1\u624B\u67AA", socket: "hand", sheath: "hip", parts: [
    part([0.032, 0.032, 0.3], [0, 0.055, -0.13], "#4a4f55"),
    part([0.04, 0.13, 0.05], [0, -0.02, 0.02], WOOD),
    part([0.03, 0.045, 0.07], [0, 0.06, 0.03], BRASS)
  ] },
  vest: { name: "\u80CC\u5FC3", socket: "chest", parts: [
    part([0.42, 0.44, 0.27], [0, 0, 0], WOOD),
    part([0.07, 0.42, 0.01], [0, 0, 0.14], DARK)
  ] },
  charm: { name: "\u6302\u4EF6", socket: "hip", parts: [part([0.07, 0.1, 0.04], [0, 0, 0], BRASS), part([0.01, 0.08, 0.01], [0, 0.08, 0], DARK)] }
};
var BY_SLOT = { off: "shield", body: "vest", charm: "charm" };
function looksOf(own = null, looks = LOOKS) {
  if (!own) return looks;
  const out = { ...looks };
  for (const [id, L] of Object.entries(own)) if (looks[id]) out[id] = { ...looks[id], ...L };
  return out;
}
function lookOf(item, looks = LOOKS) {
  if (!item || item.kind !== "gear") return null;
  const own = typeof item.look === "string" ? { base: item.look } : item.look || {};
  const base = own.base || (item.slot === "weapon" ? item.fight?.weapon || "blade" : BY_SLOT[item.slot]);
  const L = looks[base];
  if (!L) return null;
  return { id: base, ...L, ...own.tint ? { tint: own.tint, ...base === "vest" ? { trim: "copper" } : {} } : {}, parts: own.color ? L.parts.map((p, i) => i === 0 ? { ...p, color: own.color } : p) : L.parts };
}
function checkLooks(items = [], weapons = {}, looks = LOOKS, sockets = SOCKETS.biped) {
  const bad = [];
  for (const [id, L] of Object.entries(looks)) {
    if (!sockets[L.socket]) bad.push(`${id}\uFF1A\u6CA1\u6709 ${L.socket} \u8FD9\u4E2A\u6302\u70B9`);
    if (L.sheath && !sockets[L.sheath]) bad.push(`${id}\uFF1A\u6536\u8D77\u6765\u6302\u7684 ${L.sheath} \u6CA1\u6709\u8FD9\u4E2A\u6302\u70B9`);
    if (!L.parts?.length) bad.push(`${id}\uFF1A\u4E00\u5757\u4E5F\u6CA1\u6709`);
    for (const p of L.parts || []) if (p.size?.length !== 3 || p.at?.length !== 3 || p.size.some((v) => !(v > 0))) bad.push(`${id}\uFF1A\u6709\u4E00\u5757\u7684\u5927\u5C0F\u6216\u4F4D\u7F6E\u4E0D\u5BF9`);
  }
  for (const [w, d] of Object.entries(weapons)) if (w !== "blade" && !d?.bare && !looks[w]) bad.push(`\u6B66\u5668 ${w} \u6CA1\u6709\u6837\u5B50`);
  for (const [id, L] of Object.entries(looks)) if (["hand", "fist"].includes(L.socket) && L.sheath && !["back", "hip"].includes(L.sheath)) bad.push(`${id}\uFF1A\u62FF\u5728\u624B\u91CC\u7684\u6536\u8D77\u6765\u53EA\u80FD\u6302\u80CC\u4E0A\u6216\u8170\u4E0A`);
  for (const it of items) if (it.kind === "gear" && !lookOf(it, looks)) bad.push(`${it.id}\uFF08${it.name}\uFF09\u7A7F\u4E0A\u770B\u4E0D\u89C1\uFF1A\u6CA1\u6709\u6837\u5B50`);
  return bad;
}
var SOCKET_NAMES = [{ id: "back", name: "\u80CC\u4E0A" }, { id: "hip", name: "\u8170\u4E0A" }, { id: "chest", name: "\u80F8\u524D" }];
var CONFIG3 = {
  id: "look",
  name: "\u88C5\u5907\u7684\u6837\u5B50",
  base: "looks",
  defaults: LOOKS,
  about: "\u6B66\u5668\u548C\u8863\u670D\u7A7F\u5728\u8EAB\u4E0A\u4EC0\u4E48\u6837\uFF1A\u51E0\u5757\u65B9\u5757\u5404\u591A\u5927\u3001\u5728\u54EA\u3001\u4EC0\u4E48\u989C\u8272\uFF1B\u6B66\u5668\u6536\u8D77\u6765\u6302\u80CC\u4E0A\u8FD8\u662F\u8170\u4E0A\u3002\u4E3B\u89D2\u7A7F\u4E0A\u5C31\u662F\u8FD9\u6837\u3002",
  store: { kinds: "looks", all: true, plain: true },
  note: (e) => ["hand", "fist"].includes(e.base.socket) ? "\u62FF\u5728\u624B\u91CC" : `\u6302\u5728${SOCKET_NAMES.find((x) => x.id === e.now.socket)?.name || e.now.socket}`,
  fields: [
    { k: "name", name: "\u540D\u5B57", type: "text", max: 10, people: true },
    { k: "sheath", name: "\u6536\u8D77\u6765\u6302", type: "choice", options: SOCKET_NAMES.slice(0, 2), people: true, about: "\u6B66\u5668\u6536\u8D77\u6765\u6302\u5728\u54EA", if: (e) => ["hand", "fist"].includes(e.base.socket) },
    { k: "socket", name: "\u6302\u5728", type: "choice", options: SOCKET_NAMES, about: "\u8FD9\u4EF6\u88C5\u5907\u7A7F\u5728\u54EA", if: (e) => !["hand", "fist"].includes(e.base.socket) },
    { k: "grip2", name: "\u5DE6\u624B\u63E1\u5728", type: "number", min: 0.1, max: 1.5, step: 0.05, unit: " \u7C73", about: "\u957F\u5175\u5668\u5DE6\u624B\u63E1\u5728\u79BB\u53F3\u624B\u591A\u8FDC", if: (e) => !!e.base.grip2 },
    { k: "parts", name: "\u65B9\u5757", type: "boxes", min: 5e-3, max: 3, reach: 3, most: 12, about: "\u51E0\u5757\u65B9\u5757\u62FC\u6210\u7684\u6837\u5B50\uFF1Asize \u957F\u5BBD\u9AD8\u3001at \u79BB\u6302\u70B9\u7684\u4F4D\u7F6E\uFF08\u7C73\uFF1B\u6B66\u5668\u7684 y \u662F\u6CBF\u7740\u5200\u8EAB\u5411\u524D\uFF09\uFF0Ccolor \u989C\u8272" }
  ],
  // what the studio's preview needs to draw an entry (act/preview.html): the whole look, the draft laid over it
  view: (e) => ({ kind: "look", look: { id: e.id, name: e.now.name, socket: e.now.socket, sheath: e.now.sheath, grip2: e.now.grip2, parts: e.now.parts } }),
  check: (ctx) => checkLooks(Object.values(ctx.levels).flatMap((s) => s.items || []), {}, looksOf(ctx.camp.looks)).map((x) => `\u88C5\u5907\u7684\u6837\u5B50\uFF1A${x}`)
};

// src/act/art-set.js
var ART_SETS = {
  cel: { crest: "plumes", strike: "petal", voice: "glass", plate: "orchard", dark: "#25355a", metal: "#ffbd49", light: "#fff7cf", gem: "#22e8cc", cloth: "#e54355" },
  ink: { crest: "bolts", strike: "slash", voice: "reed", plate: "print", dark: "#1d1329", metal: "#ffa52c", light: "#fff4d3", gem: "#ffdc3e", cloth: "#e33728" },
  pixel: { crest: "antler", strike: "gem", voice: "musicbox", plate: "grove", dark: "#272048", metal: "#ef9046", light: "#fff0be", gem: "#62f4c9", cloth: "#0c7c79" },
  retro: { crest: "crown", strike: "cross", voice: "pulse", plate: "dusk", dark: "#241a48", metal: "#ffb027", light: "#fff0c1", gem: "#7dfaff", cloth: "#5f4cba" },
  badlands: { crest: "spurs", strike: "shard", voice: "twang", plate: "canyon", dark: "#261831", metal: "#f69132", light: "#fff5cf", gem: "#54efed", cloth: "#db3d22" }
};
var artSet = (drawing) => Object.hasOwn(ART_SETS, drawing) ? ART_SETS[drawing] : null;

// src/act/finery.js
function craft() {
  const positions = [], colors = [];
  function part2(geometry, color, x, y, z, w, h, d, angle = 0, tilt = 0) {
    geometry.scale(w, h, d).rotateX(tilt).rotateZ(angle).translate(x, y, z);
    const rgb = new T.Color(color), p = geometry.attributes.position;
    for (let i = 0; i < (geometry.index?.count ?? p.count); i++) {
      const v = geometry.index ? geometry.index.getX(i) : i;
      positions.push(p.getX(v), p.getY(v), p.getZ(v));
      colors.push(rgb.r, rgb.g, rgb.b);
    }
  }
  return {
    part: part2,
    // Fold an accessory from dressPart into a static display.
    append(g) {
      const { position, color } = g.attributes;
      positions.push(...position.array);
      colors.push(...color.array);
    },
    box: (...args) => part2(new T.BoxGeometry(), ...args),
    gem: (...args) => part2(new T.OctahedronGeometry(0.5), ...args),
    petal: (...args) => part2(new T.SphereGeometry(0.5, 8, 5), ...args),
    finish() {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      return g;
    }
  };
}
function dressPart(drawing, look) {
  const set = artSet(drawing), id = look?.id, base = LOOKS[id];
  if (!set || !base || JSON.stringify(look.parts) !== JSON.stringify(base.parts) || look.socket !== base.socket || look.sheath !== base.sheath || look.grip2 !== base.grip2) return null;
  if (id === "blade" && (drawing === "pixel" || drawing === "retro")) return null;
  const { box: box2, gem, petal, part: part2, finish } = craft();
  const { dark, metal, light, gem: stone, cloth } = set;
  const mark = drawing === "retro" ? box2 : drawing === "cel" ? petal : gem;
  if (look.trim === "copper" && id === "vest") {
    const [leather, copper] = look.tint || ["#793642", "#d76b32"];
    const band = (color, y, top, bottom, h, d) => part2(
      new T.CylinderGeometry(top, bottom, 1, 10),
      color,
      0,
      y,
      0,
      1,
      h,
      d
    );
    band(dark, 0, 0.237, 0.2, 0.439, 0.75);
    for (let i = 0; i < 3; i++) {
      const w = 0.242 - 0.011 * i, y = 0.106 - i * 0.101;
      band(i === 0 ? leather : copper, y, w, w + 8e-3, 0.113, 0.745);
      band(metal, y - 0.047, w + 9e-3, w + 9e-3, 0.014, 0.745);
    }
    band(leather, -0.166, 0.23, 0.224, 0.074, 0.77);
    for (const s of [-1, 1]) {
      petal(dark, s * 0.213, 0.121, 0, 0.157, 0.15, 0.286);
      petal(copper, s * 0.215, 0.152, 0, 0.167, 0.123, 0.302);
      petal(metal, s * 0.216, 0.14, 0, 0.172, 0.05, 0.313);
      for (const t2 of [-1, 1]) {
        box2(leather, s * 0.106, 0.065, t2 * 0.159, 0.052, 0.333, 0.034, -s * 0.57);
        box2(metal, s * 0.106, 0.065, t2 * 0.178, 0.011, 0.336, 0.012, -s * 0.57);
        gem(metal, s * 0.145, 0.146, t2 * 0.179, 0.044, 0.044, 0.024);
      }
    }
    gem(metal, 0, -0.012, 0.191, 0.152, 0.189, 0.073);
    gem(stone, 0, -0.012, 0.221, 0.091, 0.115, 0.051);
    box2(metal, 0, -0.166, 0.179, 0.121, 0.071, 0.038);
    box2(dark, 0, -0.166, 0.204, 0.084, 0.046, 0.017);
    return finish();
  }
  if (look.trim === "copper" && id === "cutlass") {
    const profile = [[0.108, 0, 0.051], [0.42, -0.016, 0.05], [0.677, -0.017, 0.064], [0.817, 4e-3, 0.064], [0.94, 0.04, 0]];
    for (let i = 1; i < profile.length; i++) {
      const [a, b, w] = profile[i - 1], [y, z, r] = profile[i];
      for (const [color, l, h] of [[dark, -1, -0.5], ["#df7138", -0.5, 0.54], [light, 0.54, 1], [metal, -0.1, 0.06]]) {
        const x = l === -0.1 ? 0.023 : 0.019;
        const g = new T.BufferGeometry();
        const pts = [];
        const edge = [[a, b + w * l], [y, z + r * l], [y, z + r * h], [a, b + w * h]];
        for (const [u, v] of edge) pts.push(x, u, v);
        for (const [u, v] of edge) pts.push(-x, u, v);
        g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
        g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3]);
        part2(g, color, 0, 0, 0, 1, 1, 1);
      }
    }
    box2(dark, 0, -4e-3, 0, 0.048, 0.212, 0.046);
    for (let i = 0; i < 4; i++) box2(metal, 0, -0.092 + i * 0.052, 0, 0.052, 0.018, 0.052);
    box2(metal, 0, 0.103, 0, 0.063, 0.043, 0.299);
    box2(metal, 0, 0.021, -0.114, 0.042, 0.207, 0.031, 0, -0.41);
    gem(metal, 0, 0.107, 0, 0.134, 0.159, 0.146);
    gem(stone, 0, 0.107, 0, 0.156, 0.102, 0.105);
    for (const s of [-1, 1]) gem(cloth, 0, 0.126, s * 0.144, 0.07, 0.117, 0.06);
    return finish();
  }
  if (id === "crossbow") {
    box2(dark, 0, 0.06, -0.13, 0.084, 0.084, 0.61);
    box2(cloth, 0, -0.023, 0.023, 0.062, 0.18, 0.065, 0, 0.19);
    box2(metal, 0, 0.098, -0.166, 0.089, 0.029, 0.53);
    for (const s of [-1, 1]) {
      part2(new T.BoxGeometry().rotateY(s * 0.32), dark, s * 0.156, 0.084, -0.3, 0.352, 0.062, 0.131);
      box2(metal, s * 0.312, 0.084, -0.25, 0.039, 0.067, 0.07);
      part2(new T.BoxGeometry().rotateY(s * 0.65), light, s * 0.151, 0.104, -0.134, 0.396, 0.014, 0.022);
      box2(metal, s * 0.033, 0.133, -0.028, 0.018, 0.068, 0.044);
    }
    box2(cloth, 0, 0.119, -0.19, 0.022, 0.024, 0.58);
    mark(stone, 0, 0.121, -0.47, 0.065, 0.059, 0.142);
    for (let i = 0; i < 3; i++) box2(metal, 0, 0.059, 0.066 + i * 0.036, 0.091, 0.089, 0.014);
  } else if (id === "bow") {
    box2(cloth, 0, 0, 0, 0.062, 0.074, 0.25);
    for (const s of [-1, 1]) {
      box2(metal, 0, -2e-3, s * 0.145, 0.07, 0.086, 0.04);
      box2(dark, 0, -0.028, s * 0.29, 0.05, 0.062, 0.3, 0, s * 0.18);
      box2(light, 0, -0.012, s * 0.29, 0.018, 0.05, 0.28, 0, s * 0.18);
      box2(dark, 0, -0.122, s * 0.53, 0.042, 0.05, 0.27, 0, s * 0.56);
      box2(metal, 0, -0.17, s * 0.62, 0.05, 0.05, 0.07, 0, s * 0.3);
      gem(stone, 0, -0.075, s * 0.425, 0.085, 0.1, 0.075);
    }
    mark(stone, 0, 0.055, 0, 0.075, 0.07, 0.11);
  } else if (id === "shield") {
    const n = 9;
    part2(new T.CylinderGeometry(0.5, 0.5, 1, n).rotateZ(Math.PI / 2), dark, -0.055, -0.04, 0, 0.05, 0.74, 0.74);
    part2(new T.CylinderGeometry(0.5, 0.5, 1, n).rotateZ(Math.PI / 2), metal, -0.068, -0.04, 0, 0.042, 0.69, 0.69);
    part2(new T.CylinderGeometry(0.5, 0.5, 1, n).rotateZ(Math.PI / 2), cloth, -0.08, -0.04, 0, 0.042, 0.58, 0.58);
    box2(light, -0.1, -0.04, 0, 0.022, 0.56, 0.07);
    box2(light, -0.1, -0.04, 0, 0.022, 0.07, 0.56);
    gem(metal, -0.115, -0.04, 0, 0.12, 0.25, 0.25);
    mark(stone, -0.15, -0.04, 0, 0.12, 0.13, 0.13);
  } else if (id === "staff") {
    box2(dark, 0, 0.2, 0, 0.052, 1.46, 0.052);
    for (let i = 0; i < 4; i++) box2(metal, 0, -0.42 + i * 0.3, 0, 0.066, 0.03, 0.066);
    box2(cloth, 0, 0.02, 0, 0.064, 0.2, 0.064);
    gem(metal, 0, -0.55, 0, 0.09, 0.13, 0.09);
    box2(metal, 0, 0.92, 0, 0.24, 0.05, 0.07);
    for (const s of [-1, 1]) {
      box2(metal, s * 0.135, 1.03, 0, 0.042, 0.24, 0.05, 0, s * -0.22);
      gem(cloth, s * 0.115, 1.2, 0, 0.07, 0.15, 0.06);
    }
    gem(light, 0, 1.08, 0, 0.15, 0.26, 0.15);
    gem(stone, 0, 1.08, 0, 0.18, 0.17, 0.18);
  } else if (id === "pistol") {
    box2(dark, 0, 0.051, -0.12, 0.063, 0.064, 0.308);
    box2(metal, 0, 0.076, -0.126, 0.064, 0.025, 0.3);
    box2(cloth, 0, -0.02, 0.02, 0.05, 0.15, 0.064, 0, 0.2);
    for (let i = 0; i < 3; i++) box2(metal, 0, 0.053, -0.25 + i * 0.095, 0.076, 0.081, 0.021);
    mark(stone, 0, 0.084, 0.018, 0.091, 0.068, 0.055);
    box2(light, 0, 0.113, -0.23, 0.02, 0.04, 0.018);
  } else if (id === "charm") {
    box2(dark, 0, 0.075, 0, 0.019, 0.12, 0.022);
    mark(metal, 0, 0, 0, 0.15, 0.18, 0.13);
    mark(stone, 0, 0.01, 0.048, 0.131, 0.12, 0.09);
    for (const s of [-1, 1]) box2(cloth, s * 0.027, -0.105, 0, 0.029, 0.123, 0.04, s * 0.19);
  } else if (id === "vest") {
    box2(dark, 0, 0, 0, 0.44, 0.44, 0.29);
    for (const s of [-1, 1]) {
      box2(cloth, s * 0.126, 0, 0, 0.215, 0.411, 0.313);
      box2(metal, s * 0.126, 0.064, 0, 0.047, 0.35, 0.326, s * -0.55);
    }
    box2(metal, 0, -0.152, 0, 0.482, 0.059, 0.33);
    mark(stone, 0, -0.06, 0.18, 0.103, 0.127, 0.053);
  } else {
    const spear = id === "spear", curve = id === "cutlass", cut = drawing === "ink";
    const guard = spear ? 1.92 : 0.105, start = spear ? -0.45 : -0.11, end = spear ? 2.2 : curve ? 0.94 : 1.02;
    const body = end - guard, z = curve ? 0.04 : 0;
    box2(dark, 0, (start + guard) / 2, 0, 0.048, guard - start, 0.048);
    for (let i = 0; i < (spear ? 10 : 4); i++) box2(i % 2 ? cloth : metal, 0, start + 0.022 + i * (spear ? 0.23 : 0.052), 0, 0.052, 0.023, 0.052);
    const width = spear ? 0.121 : cut ? 0.143 : 0.107;
    box2(dark, 0, guard + body * 0.43, z * 0.55, 0.048, body * 0.86, width);
    box2(light, 0, guard + body * 0.46, z * 0.6 + 8e-3, 0.052, body * 0.82, width * 0.67);
    box2(stone, 0, guard + body * 0.35, z * 0.6, 0.055, body * 0.63, 0.017);
    mark(light, 0, end - body * 0.135, z, 0.061, body * 0.27, width * 0.86);
    for (const s of [-1, 1]) {
      box2(metal, 0, guard, s * 0.073, 0.072, 0.047, 0.174, 0, s * (cut ? 0.12 : 0.44));
      mark(cloth, 0, guard + 0.035, s * 0.158, 0.082, 0.094, 0.091);
    }
    mark(stone, 0, guard, 0, 0.109, 0.17, 0.146);
    if (curve) box2(metal, 0, 0.014, -0.116, 0.048, 0.2, 0.042, 0, -0.26);
    if (spear) for (let i = 0; i < 3; i++) box2(cloth, 0, 1.78 - i * 0.033, 0.082 + i * 0.059, 0.049, 0.26, 0.069, 0, -0.35);
  }
  return finish();
}

// src/act/rig.js
var BODY = "#eeeeee";
var DARK2 = "#3a3f45";
var LIMB = "#d9dde2";
var GRIP = { axis: [0, 0, 1], along: 0.085, length: 0.9 };
function createRig(lib2, { color = BODY, scale = 1, weapon = null, shield = false } = {}) {
  const root = new THREE.Group();
  const bones = lib2.bones.map((b) => {
    const o = new THREE.Object3D();
    o.name = b.name;
    o.position.fromArray(b.t);
    o.quaternion.fromArray(b.r);
    return o;
  });
  lib2.bones.forEach((b, i) => (b.parent >= 0 ? bones[b.parent] : root).add(bones[i]));
  root.updateMatrixWorld(true);
  const B = (n) => bones[lib2.index[n]];
  const at = (n) => B(n).getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1);
  const mats = [];
  const material = (c) => {
    const m = new THREE.MeshLambertMaterial({ color: c });
    mats.push(m);
    return m;
  };
  function seg(bone, a, b, w, d, c, { grow0 = 0, grow1 = 0, front = fwd } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    dir.normalize();
    const z = front.clone().addScaledVector(dir, -front.dot(dir));
    if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(dir, -dir.y);
    z.normalize();
    const x = new THREE.Vector3().crossVectors(dir, z);
    const m = new THREE.Matrix4().makeBasis(x, dir, z);
    const mid = a.clone().addScaledVector(dir, (len + grow1 - grow0) / 2);
    m.setPosition(mid);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len + grow0 + grow1, d), material(c));
    attach(bone, mesh, m);
    return mesh;
  }
  function attach(bone, obj, m) {
    const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(m);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    bone.add(obj);
  }
  const box2 = (bone, center, size, c) => {
    const m = new THREE.Matrix4().setPosition(center);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(c));
    attach(bone, mesh, m);
    return mesh;
  };
  const P = {};
  for (const b of lib2.bones) P[b.name] = at(b.name);
  box2(B("pelvis"), new THREE.Vector3(0, P.thigh_l.y - 0.01, -0.01), [0.32, 0.17, 0.21], LIMB);
  seg(B("spine_01"), P.spine_01, P.spine_02, 0.33, 0.2, color, { grow0: 0.04 });
  seg(B("spine_03"), P.spine_02, P.neck_01, 0.38, 0.23, color, { grow1: 0.02 });
  seg(B("neck_01"), P.neck_01, P.Head, 0.09, 0.09, LIMB);
  const head = P.Head.clone().add(new THREE.Vector3(0, 0.12, 0.01));
  box2(B("Head"), head, [0.22, 0.25, 0.24], color);
  box2(B("Head"), head.clone().add(new THREE.Vector3(0, 0.02, 0.125)), [0.17, 0.06, 0.03], DARK2);
  for (const s of ["l", "r"]) {
    seg(B(`upperarm_${s}`), P[`upperarm_${s}`], P[`lowerarm_${s}`], 0.1, 0.1, LIMB, { grow0: 0.04 });
    seg(B(`lowerarm_${s}`), P[`lowerarm_${s}`], P[`hand_${s}`], 0.09, 0.09, LIMB);
    const h = P[`hand_${s}`];
    const out = h.clone().sub(P[`lowerarm_${s}`]).normalize();
    seg(B(`hand_${s}`), h, h.clone().addScaledVector(out, 0.15), 0.05, 0.09, DARK2, { front: new THREE.Vector3(0, 1, 0) });
  }
  for (const s of ["l", "r"]) {
    seg(B(`thigh_${s}`), P[`thigh_${s}`], P[`calf_${s}`], 0.14, 0.14, LIMB, { grow0: 0.03 });
    seg(B(`calf_${s}`), P[`calf_${s}`], P[`foot_${s}`], 0.12, 0.12, LIMB);
    const heel = new THREE.Vector3(P[`foot_${s}`].x, 0.035, P[`foot_${s}`].z - 0.06);
    const ball = new THREE.Vector3(P[`ball_${s}`].x, 0.035, P[`ball_${s}`].z);
    const toe = new THREE.Vector3(P[`ball_${s}`].x, 0.03, P[`ball_${s}`].z + 0.07);
    box2(B(`foot_${s}`), heel.clone().lerp(ball, 0.5), [0.11, 0.07, ball.z - heel.z], DARK2);
    box2(B(`ball_${s}`), ball.clone().lerp(toe, 0.5).setY(0.03), [0.105, 0.06, toe.z - ball.z], DARK2);
  }
  const bodyMeshes = [];
  root.traverse((o) => {
    if (o.isMesh) bodyMeshes.push(o);
  });
  let inHand = null;
  let onBack = null;
  if (weapon === "blade") {
    inHand = bladeGroup(material);
    const g = new THREE.Vector3(0, GRIP.along, 0);
    const ax = new THREE.Vector3(...GRIP.axis);
    inHand.position.copy(g);
    inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
    B("hand_r").add(inHand);
    onBack = bladeGroup(material);
    const y = new THREE.Vector3(0.45, -0.89, 0).normalize();
    const z = new THREE.Vector3(0, 0, -1);
    const back = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(-0.2, 1.56, -0.17);
    attach(B("spine_03"), onBack, back);
  } else if (weapon === "bow") {
    const batch = (art) => {
      const mat = material("#ffffff");
      mat.vertexColors = true;
      return new THREE.Mesh(art.finish(), mat);
    };
    const wood = "#673523", brass = "#efac4e", hide = "#553134", scarf = "#95392a";
    const arc = craft();
    arc.box(hide, 0, 0, 0, 0.062, 0.08, 0.34);
    for (const s of [-1, 1]) {
      arc.box(wood, 0, -0.034, s * 0.26, 0.056, 0.065, 0.31, 0, s * 0.26);
      arc.box(brass, 0, -9e-3, s * 0.149, 0.065, 0.085, 0.049);
      arc.box(wood, 0, -0.135, s * 0.495, 0.047, 0.054, 0.266, 0, s * 0.57);
      arc.box(brass, 0, -0.19, s * 0.62, 0.046, 0.046, 0.091, 0, -s * 0.25);
    }
    arc.box("#ffdcb0", 0, -0.183, 0, 0.013, 0.013, 1.25);
    const bow = batch(arc);
    bow.position.set(0, GRIP.along, 0);
    B("hand_l").add(bow);
    const hood = craft();
    hood.petal(hide, 0, 0.123, -0.025, 0.366, 0.373, 0.361);
    hood.petal(color, 0, 0.224, 0.018, 0.398, 0.206, 0.412);
    hood.box(scarf, 0, 0.069, 0.118, 0.263, 0.125, 0.153);
    hood.box(brass, 0, 0.225, 0.202, 0.053, 0.059, 0.04, 0.76);
    hood.gem(brass, 0.125, 0.308, -0.098, 0.092, 0.295, 0.12, -0.27, 0.35);
    attach(B("Head"), batch(hood), new THREE.Matrix4().setPosition(P.Head));
    const pack = craft();
    pack.box(hide, 0.13, 0.02, -0.19, 0.149, 0.53, 0.12, -0.44);
    for (let i = 0; i < 3; i++) {
      pack.box(wood, 0.215 + i * 0.048, 0.265, -0.192, 0.024, 0.273, 0.023, -0.44);
      pack.gem("#ffd882", 0.263 + i * 0.048, 0.363, -0.192, 0.05, 0.127, 0.044, -0.44);
    }
    pack.box(wood, 0, 0.032, 0.124, 0.069, 0.483, 0.049, 0.76);
    pack.box(brass, 0, 0.038, 0.157, 0.068, 0.069, 0.034, 0.74);
    pack.box(scarf, 0, 0.162, 0, 0.407, 0.075, 0.276);
    attach(B("spine_03"), batch(pack), new THREE.Matrix4().setPosition(P.spine_03));
  } else if (weapon === "pistol") {
    inHand = new THREE.Group();
    for (const p of LOOKS.pistol.parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), material(p.color));
      m.position.fromArray(p.at);
      inHand.add(m);
    }
    inHand.position.set(0, GRIP.along, 0);
    inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GRIP.axis));
    B("hand_r").add(inHand);
  } else if (weapon === "gun") {
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.25), material("#4a4f55")));
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.35), material("#6b4a2f"));
    stock.position.set(0, -0.03, -0.5);
    gun.add(stock);
    gun.position.set(0, GRIP.along, 0.25);
    B("hand_r").add(gun);
  }
  if (shield) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.06), material("#7d6a4c"));
    sh.position.set(0.08, GRIP.along, 0.12);
    B("hand_l").add(sh);
  }
  root.scale.setScalar(scale);
  const edge = weapon === "blade" ? [[0, 0.12, 0], [0, 0.12 + GRIP.length, 0]] : null;
  return { root, bones, B, mats, bodyMeshes, inHand, onBack, rest: P, edge };
}
function bladeGroup(material) {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, GRIP.length, 0.08), material("#8d969e"));
  blade.position.y = 0.12 + GRIP.length / 2;
  g.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), material(DARK2));
  guard.position.y = 0.1;
  g.add(guard);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), material(DARK2));
  grip.position.y = 0;
  g.add(grip);
  return g;
}

// src/act/mannequin.js
import * as THREE2 from "three";
var BODY2 = "#eeeeee";
var DARK3 = "#3a3f45";
var LIMB2 = "#d9dde2";
function box(w, h, d, color, y = 0, z = 0) {
  const m = new THREE2.Mesh(new THREE2.BoxGeometry(w, h, d), new THREE2.MeshLambertMaterial({ color }));
  m.position.set(0, y, z);
  return m;
}
var FIGHT_FAST = /* @__PURE__ */ new Set(["swing", "heavy", "roll", "hurt", "stagger", "parried", "block"]);
function joint(parent2, x, y, z) {
  const g = new THREE2.Group();
  g.position.set(x, y, z);
  parent2.add(g);
  return g;
}
var HIPS = 0.95;
var THIGH = 0.42;
var SHIN = 0.42;
var FOOT = 0.07;
var FIT_POSES = /* @__PURE__ */ new Set(["idle", "walk", "run", "sprint", "skid", "push", "land", "landHard", "crouch", "crouchWalk", "slide"]);
function createMannequin({ color = BODY2, scale = 1, weapon = null } = {}) {
  const root = new THREE2.Group();
  root.scale.setScalar(scale);
  const body = joint(root, 0, HIPS, 0);
  const pelvis = joint(body, 0, 0, 0);
  pelvis.add(box(0.32, 0.16, 0.2, LIMB2));
  const spine = joint(pelvis, 0, 0.08, 0);
  spine.add(box(0.38, 0.5, 0.22, color, 0.25));
  const neck = joint(spine, 0, 0.52, 0);
  neck.add(box(0.22, 0.24, 0.24, color, 0.14));
  neck.add(box(0.17, 0.06, 0.03, DARK3, 0.16, 0.125));
  const arm = (side) => {
    const sh = joint(spine, side * 0.25, 0.45, 0);
    sh.add(box(0.1, 0.3, 0.1, LIMB2, -0.15));
    const el = joint(sh, 0, -0.3, 0);
    el.add(box(0.09, 0.27, 0.09, LIMB2, -0.135));
    el.add(box(0.08, 0.08, 0.1, DARK3, -0.31));
    const wr = joint(el, 0, -0.31, 0);
    return { sh, el, wr };
  };
  const leg = (side) => {
    const hip = joint(pelvis, side * 0.1, -0.05, 0);
    hip.add(box(0.14, 0.42, 0.14, LIMB2, -0.21));
    const knee = joint(hip, 0, -0.42, 0);
    knee.add(box(0.12, 0.42, 0.12, LIMB2, -0.21));
    const ankle = joint(knee, 0, -0.42, 0);
    ankle.add(box(0.11, 0.07, 0.25, DARK3, -0.035, 0.06));
    return { hip, knee, ankle };
  };
  const L = { ...arm(1), ...leg(1) };
  const Rt = { ...arm(-1), ...leg(-1) };
  let inHand = null;
  let onBack = null;
  if (weapon === "blade") {
    inHand = new THREE2.Group();
    Rt.wr.add(inHand);
    inHand.add(box(0.035, 0.9, 0.08, "#8d969e", -0.5));
    inHand.add(box(0.16, 0.035, 0.035, DARK3, -0.05));
    onBack = new THREE2.Group();
    onBack.position.set(0, 0.3, -0.15);
    onBack.rotation.z = 0.5;
    spine.add(onBack);
    onBack.add(box(0.05, 0.92, 0.1, "#6f777e", -0.05));
    onBack.add(box(0.16, 0.035, 0.035, DARK3, 0.42));
    onBack.add(box(0.035, 0.14, 0.035, DARK3, 0.51));
  } else if (weapon === "bow") {
    L.wr.add(box(0.035, 0.05, 1.15, "#7a5a3a", 0, 0.02));
  }
  const mats = [];
  root.traverse((o) => {
    if (o.material) mats.push(o.material);
  });
  function fitLegs(anim, dt, env) {
    const fp = anim.fight?.pose;
    const on2 = env?.ground && FIT_POSES.has(anim.pose) && fp !== "roll" && fp !== "down";
    const k = 1 - Math.exp(-dt * 20);
    const [px, py, pz] = env?.pos || [0, 0, 0];
    const yaw = env?.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const f = [sy, cy];
    const hipY = HIPS + cur.hipY - 0.05;
    const legs = [["l", L, 1], ["r", Rt, -1]].map(([s, P, side]) => {
      const h = cur[`${s}Hip`];
      const kn = cur[`${s}Knee`];
      const z = THIGH * Math.sin(h) + SHIN * Math.sin(h - kn);
      const y = -THIGH * Math.cos(h) - SHIN * Math.cos(h - kn);
      let off = 0;
      let slope = 0;
      if (on2) {
        const lx = side * 0.1;
        const lz = cur.hipZ + z;
        const g = env.ground(px + lx * cy + lz * sy, pz - lx * sy + lz * cy, py + 0.7);
        if (g) {
          off = Math.max(-0.6, Math.min(0.6, g.y - py));
          slope = Math.atan2(-(g.n[0] * f[0] + g.n[2] * f[1]), Math.max(0.2, g.n[1]));
        }
      }
      fit[s] += (off - fit[s]) * k;
      return { s, P, h, kn, z, y, slope, sole: hipY + y - FOOT };
    });
    const drop = on2 ? Math.max(anim.pose === "slide" ? -0.6 : -0.45, Math.min(0, fit.l, fit.r)) : 0;
    fit.drop += (drop - fit.drop) * (1 - Math.exp(-dt * 14));
    body.position.y += fit.drop;
    if (Math.abs(fit.l) + Math.abs(fit.r) + Math.abs(fit.drop) < 1e-3) return;
    for (const { s, P, z, y, slope, sole } of legs) {
      const yt = y + fit[s] - fit.drop;
      const d = Math.min(THIGH + SHIN - 1e-3, Math.max(0.2, Math.hypot(z, yt)));
      const kn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
      const a = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
      const h = Math.atan2(z, -yt) + a;
      P.hip.rotation.x = -h;
      P.knee.rotation.x = kn;
      const contact2 = Math.max(0, Math.min(1, 1 - sole / 0.12));
      const flat = -slope + h - kn;
      P.ankle.rotation.x = P.ankle.rotation.x * (1 - contact2) + flat * contact2;
    }
  }
  const cur = neutral();
  const vel = Object.fromEntries(Object.keys(cur).map((k) => [k, 0]));
  const gaitState = { phase: 0 };
  const fit = { l: 0, r: 0, drop: 0 };
  let tintK = 0;
  let tintColor = new THREE2.Color(0, 0, 0);
  return {
    root,
    // the joints, for copying the pose onto another skeleton (figure.js)
    joints: { body, pelvis, spine, neck, L, R: Rt },
    /** Back to standing still, the springs at rest. */
    reset() {
      Object.assign(cur, neutral());
      for (const k of Object.keys(vel)) vel[k] = 0;
      gaitState.phase = 0;
      Object.assign(fit, { l: 0, r: 0, drop: 0 });
    },
    /** Glows the whole figure toward `hex` by k (0 none .. 1 strong). */
    tint(hex, k) {
      if (k === tintK && (k === 0 || tintColor.getHex() === new THREE2.Color(hex).getHex())) return;
      tintK = k;
      tintColor = new THREE2.Color(hex);
      for (const m of mats) m.emissive?.copy(tintColor).multiplyScalar(k);
    },
    /**
     * Poses the mannequin for the controller's anim and facing. env (optional): { pos, yaw,
     * ground(x, z, fromY) -> { y, n } | null } to fit the legs to the ground.
     */
    update(anim, dt, env = null) {
      if (anim.freeze) dt = 0;
      const want = poseFor(anim, gaitState, dt, weapon);
      const hard = anim.pose === "landHard" || anim.pose === "land" || anim.pose === "skid";
      const fast = anim.fight && FIGHT_FAST.has(anim.fight.pose);
      const n = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / n;
      for (const key of Object.keys(cur)) {
        const [w0, z0] = SPRING[springOf(key)];
        const w = fast ? w0 * (springOf(key) === "legs" ? 1.4 : 2.6) : hard ? w0 * 1.5 : w0;
        const z = fast ? Math.max(z0, 0.75) : z0;
        for (let i = 0; i < n; i++) {
          vel[key] += (w * w * (want[key] - cur[key]) - 2 * z * w * vel[key]) * h;
          cur[key] += vel[key] * h;
        }
      }
      if (anim.fight?.pose === "roll") {
        cur.pitch = want.pitch;
        vel.pitch = 0;
      } else if (cur.pitch > Math.PI) cur.pitch -= Math.PI * 2;
      root.visible = anim.fight?.pose !== "gone";
      if (inHand) {
        const held = anim.armed !== false && !(anim.fight?.drawing > 0 && anim.fight.drawing < 0.85);
        inHand.visible = held;
        onBack.visible = !held;
      }
      body.position.y = HIPS + cur.hipY;
      body.position.z = cur.hipZ;
      body.rotation.x = cur.pitch;
      body.rotation.z = cur.roll;
      spine.rotation.x = cur.lean;
      spine.rotation.y = cur.twist;
      neck.rotation.x = cur.head - 0.7 * cur.lean;
      neck.rotation.y = -0.5 * cur.twist;
      L.wr.rotation.x = 0;
      Rt.wr.rotation.x = -cur.wr;
      for (const [s, P] of [["l", L], ["r", Rt]]) {
        const side = s === "l" ? 1 : -1;
        P.sh.rotation.x = -cur[`${s}Sh`];
        P.sh.rotation.z = side * cur[`${s}ShOut`];
        P.el.rotation.x = -cur[`${s}El`];
        P.hip.rotation.x = -cur[`${s}Hip`];
        P.hip.rotation.z = side * cur[`${s}HipOut`];
        P.knee.rotation.x = cur[`${s}Knee`];
        P.ankle.rotation.x = -cur[`${s}Ank`];
      }
      fitLegs(anim, dt, env);
    }
  };
}
function neutral() {
  return {
    hipY: 0,
    hipZ: 0,
    pitch: 0,
    roll: 0,
    lean: 0,
    head: 0,
    twist: 0,
    wr: 0.35,
    lSh: 0,
    lShOut: 0.08,
    lEl: 0.15,
    rSh: 0,
    rShOut: 0.08,
    rEl: 0.15,
    lHip: 0,
    lHipOut: 0,
    lKnee: 0.05,
    lAnk: 0,
    rHip: 0,
    rHipOut: 0,
    rKnee: 0.05,
    rAnk: 0
  };
}
var SPRING = { legs: [24, 0.85], arms: [13, 0.5], hips: [15, 0.5], body: [12, 0.65] };
var springOf = (key) => /Hip|Knee|Ank/.test(key) ? "legs" : /Sh|El/.test(key) || key === "wr" ? "arms" : key === "hipY" || key === "hipZ" ? "hips" : "body";
var GAIT = [
  // speed m/s, stride m per cycle (two steps), hip swing, knee, arm swing, elbow, lean, bob
  [0, 1.1, 0.25, 0.4, 0.15, 0.2, 0.02, 0.01],
  [2.2, 1.6, 0.45, 0.7, 0.35, 0.25, 0.05, 0.03],
  [5.5, 3, 0.85, 1.5, 0.85, 1.3, 0.16, 0.06],
  [8, 3.8, 1.05, 1.8, 1.1, 1.5, 0.28, 0.075]
];
function gaitAt(speed) {
  let i = 0;
  while (i < GAIT.length - 2 && speed > GAIT[i + 1][0]) i++;
  const a = GAIT[i];
  const b = GAIT[i + 1];
  const u = Math.max(0, Math.min(1, (speed - a[0]) / (b[0] - a[0])));
  const m = a.map((v, j) => v + (b[j] - v) * u);
  return { stride: m[1], A: m[2], K: m[3], arm: m[4], el: m[5], lean: m[6], bob: m[7] };
}
function gait(p, phase, { A, K, arm, el, lean, bob }, fr = 1, lr = 0) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  p.lHip = A * s * fr;
  p.rHip = -A * s * fr;
  if (lr) {
    const o = A * 0.55 * lr;
    p.lHipOut = Math.max(0, o * s);
    p.rHipOut = Math.max(0, -o * s);
  }
  p.lKnee = 0.08 + K * Math.max(0, c);
  p.rKnee = 0.08 + K * Math.max(0, -c);
  p.lAnk = 0.2 * c;
  p.rAnk = -0.2 * c;
  p.lSh = -arm * s;
  p.rSh = arm * s;
  p.lEl = el;
  p.rEl = el;
  p.lean = lean;
  p.hipY = -bob * Math.abs(c);
  return p;
}
function poseFor(a, g, dt, weapon) {
  const p = neutral();
  const t2 = a.t;
  const moving = ["walk", "run", "sprint"].includes(a.pose);
  if (moving) {
    const G = gaitAt(a.speed);
    g.phase += a.speed / G.stride * Math.PI * 2 * dt;
  }
  switch (a.pose) {
    case "idle":
      p.lean = 0.02 + 0.015 * Math.sin(t2 * 1.8);
      p.lShOut = p.rShOut = 0.1;
      p.roll = 0.025 * Math.sin(t2 * 0.7);
      p.hipY = -8e-3 * (1 + Math.sin(t2 * 1.8));
      p.lKnee = 0.05 + 0.06 * Math.max(0, Math.sin(t2 * 0.7));
      p.rKnee = 0.05 + 0.06 * Math.max(0, -Math.sin(t2 * 0.7));
      break;
    case "walk":
    case "run":
    case "sprint": {
      const sp = Math.max(0.2, a.speed);
      gait(p, g.phase, gaitAt(a.speed), a.fight ? clamp1((a.fwd ?? sp) / sp) : 1, a.fight ? clamp1((a.lat ?? 0) / sp) : 0);
      break;
    }
    case "skid":
      p.hipY = -0.16;
      p.lean = -0.25;
      p.lHip = 0.75;
      p.lKnee = 0.35;
      p.lAnk = 0.25;
      p.rHip = -0.1;
      p.rKnee = 1;
      p.rAnk = -0.3;
      p.lSh = 0.6;
      p.rSh = -0.2;
      p.lShOut = p.rShOut = 0.55;
      p.lEl = p.rEl = 0.5;
      break;
    case "carry": {
      const stride = Math.min(1, a.speed * 0.45) * Math.sin(a.dist * 4.2);
      p.lean = -0.09;
      p.hipY = -0.055 + 0.02 * Math.cos(t2 * 3);
      p.lHip = 0.14 + stride * 0.52;
      p.rHip = 0.14 - stride * 0.52;
      p.lKnee = 0.21 + Math.max(0, stride) * 0.53;
      p.rKnee = 0.21 + Math.max(0, -stride) * 0.53;
      p.lSh = p.rSh = 0.64;
      p.lShOut = p.rShOut = 0.52;
      p.lEl = p.rEl = 1.14;
      break;
    }
    case "push": {
      const w = Math.sin(t2 * 5);
      p.lean = 0.38;
      p.hipY = -0.05;
      p.head = 0.1;
      p.lHip = 0.5 + 0.12 * w;
      p.lKnee = 0.7 + 0.15 * Math.max(0, w);
      p.rHip = -0.4 - 0.08 * w;
      p.rKnee = 0.2 + 0.1 * Math.max(0, -w);
      p.lSh = p.rSh = 1.3;
      p.lShOut = p.rShOut = 0.18;
      p.lEl = p.rEl = 0.75;
      break;
    }
    case "crouch":
    case "crouchWalk": {
      const ph = a.dist / 1 * Math.PI * 2;
      const m = a.pose === "crouchWalk" ? 1 : 0;
      p.hipY = -0.42;
      p.lean = 0.45;
      p.lHip = 1.25 + 0.3 * m * Math.sin(ph);
      p.rHip = 1.25 - 0.3 * m * Math.sin(ph);
      p.lKnee = 2 - 0.2 * m * Math.sin(ph);
      p.rKnee = 2 + 0.2 * m * Math.sin(ph);
      p.lAnk = p.rAnk = -0.7;
      p.lSh = p.rSh = 0.4;
      p.lEl = p.rEl = 0.9;
      break;
    }
    case "jump":
      if (a.jumpT < 0.1) {
        p.lHip = 0.25;
        p.lKnee = 0.15;
        p.lAnk = -0.6;
        p.rHip = -0.3;
        p.rKnee = 0.2;
        p.rAnk = -0.7;
        p.lSh = 1.4;
        p.rSh = 1.1;
        p.lEl = p.rEl = 0.5;
        p.lean = 0.12;
        p.hipY = 0.03;
      } else {
        p.lHip = 1.1;
        p.lKnee = 1.5;
        p.rHip = -0.15;
        p.rKnee = 0.5;
        p.rAnk = -0.4;
        p.lSh = 2.3;
        p.rSh = 1.6;
        p.lEl = p.rEl = 0.4;
        p.lean = 0.05;
      }
      break;
    case "fall": {
      const w = Math.sin(t2 * 9) * 0.12;
      const reach = Math.max(0, Math.min(1, (1.5 - a.below) / 1.2));
      p.lHip = 0.45 - 0.25 * reach;
      p.lKnee = 0.7 - 0.4 * reach;
      p.rHip = 0.1 + 0.15 * reach;
      p.rKnee = 0.4 - 0.1 * reach;
      p.lAnk = p.rAnk = -0.2 * reach;
      p.lSh = 0.4 + w;
      p.rSh = 0.4 - w;
      p.lShOut = p.rShOut = 1.15;
      p.lEl = p.rEl = 0.35;
      break;
    }
    case "land": {
      const d = Math.max(0.35, Math.min(1, (a.impact - 3) / 9));
      p.hipY = -0.26 * d;
      p.lean = 0.32 * d;
      p.lHip = p.rHip = 0.8 * d;
      p.lKnee = p.rKnee = 1.4 * d;
      p.lAnk = p.rAnk = -0.55 * d;
      p.lSh = p.rSh = 0.5 * d;
      p.lEl = p.rEl = 0.4;
      break;
    }
    case "landHard":
      p.hipY = -0.48;
      p.lean = 0.7;
      p.lHip = p.rHip = 1.35;
      p.lKnee = p.rKnee = 2.2;
      p.lAnk = p.rAnk = -0.8;
      p.lSh = 1;
      p.rSh = 0.7;
      p.lEl = p.rEl = 0.2;
      p.head = -0.3;
      break;
    case "slide":
      p.lean = -0.2;
      p.roll = 0.06;
      p.hipY = -0.12;
      p.lHip = 0.45;
      p.lKnee = 0.45;
      p.rHip = -0.05;
      p.rKnee = 0.9;
      p.lShOut = p.rShOut = 1;
      p.lSh = 0.45;
      p.rSh = 0.15;
      p.lEl = p.rEl = 0.4;
      break;
    case "pull":
      p.lSh = p.rSh = 2.85;
      p.lEl = p.rEl = 0.35;
      p.lShOut = 0.05;
      p.rShOut = 0.05;
      p.lHip = 0.35;
      p.rHip = -0.1;
      p.lKnee = 0.7;
      p.rKnee = 0.25;
      p.lAnk = p.rAnk = -0.4;
      p.head = -0.35;
      p.lean = 0.1;
      break;
    case "hang":
    case "shimmy": {
      const sw = a.pose === "shimmy" ? Math.sin(a.dist / 0.5 * Math.PI * 2) : 0;
      p.lSh = p.rSh = 2.95;
      p.lEl = p.rEl = 0.12;
      p.lShOut = 0.15 + 0.2 * sw;
      p.rShOut = 0.15 - 0.2 * sw;
      p.lHip = 0.2 + 0.1 * sw;
      p.rHip = 0.2 - 0.1 * sw;
      p.lKnee = p.rKnee = 0.3;
      p.lAnk = p.rAnk = -0.5;
      p.head = -0.25;
      break;
    }
    case "climbUp": {
      const k = a.k;
      if (k < 0.62) {
        const u = k / 0.62;
        p.lSh = p.rSh = 2.95 - 3.1 * u;
        p.lEl = p.rEl = 0.2 + 1 * Math.sin(u * Math.PI);
        p.lHip = 1.5 * u;
        p.lKnee = 1.9 * u;
        p.rHip = 0.2;
        p.rKnee = 0.4 + 0.6 * u;
        p.lean = 0.5 * u;
        p.hipY = -0.1 * u;
      } else {
        const u = (k - 0.62) / 0.38;
        p.lSh = p.rSh = -0.15 + 0.15 * u;
        p.lEl = p.rEl = 0.2;
        p.lean = 0.5 * (1 - u);
        p.lHip = 1.5 * (1 - u);
        p.lKnee = 1.9 * (1 - u);
        p.rHip = 0.2 * (1 - u);
        p.rKnee = 0.6 * (1 - u);
        p.hipY = -0.1 * (1 - u);
      }
      break;
    }
    case "vault":
      p.lHip = p.rHip = 1.1;
      p.lKnee = p.rKnee = 1.6;
      p.lean = 0.4;
      p.lSh = 0.9;
      p.rSh = 0.5;
      p.lEl = p.rEl = 0.2;
      p.lShOut = 0.3;
      break;
    case "climb":
    case "climbIdle": {
      const ph = a.dist / 0.9 * Math.PI * 2;
      const s = Math.sin(ph);
      p.lSh = 2.5 + 0.45 * s;
      p.rSh = 2.5 - 0.45 * s;
      p.lEl = 0.7 - 0.45 * s;
      p.rEl = 0.7 + 0.45 * s;
      p.lShOut = p.rShOut = 0.3;
      p.lHip = 0.8 - 0.45 * s;
      p.rHip = 0.8 + 0.45 * s;
      p.lKnee = 1.3 - 0.4 * s;
      p.rKnee = 1.3 + 0.4 * s;
      p.lHipOut = p.rHipOut = 0.2;
      p.lAnk = p.rAnk = -0.3;
      p.lean = 0.12;
      p.head = -0.3;
      break;
    }
    case "swim":
    case "dive": {
      const ph = t2 * 4.5;
      const s = Math.sin(ph);
      const f = Math.sin(ph * 3) * 0.3;
      p.pitch = 1.25;
      p.hipY = 0.35;
      p.head = -0.9;
      p.lSh = 1.7 + 1.5 * s;
      p.rSh = 1.7 - 1.5 * s;
      p.lEl = p.rEl = 0.3;
      p.lHip = f;
      p.rHip = -f;
      p.lKnee = p.rKnee = 0.2;
      p.lAnk = p.rAnk = -1;
      break;
    }
    case "tread": {
      const s = Math.sin(t2 * 3);
      p.hipY = 0.1;
      p.lShOut = p.rShOut = 1.1;
      p.lSh = 0.4 + 0.35 * s;
      p.rSh = 0.4 - 0.35 * s;
      p.lEl = p.rEl = 0.5;
      p.lHip = 0.25 + 0.3 * s;
      p.rHip = 0.25 - 0.3 * s;
      p.lKnee = 0.6 - 0.3 * s;
      p.rKnee = 0.6 + 0.3 * s;
      p.lAnk = p.rAnk = -0.6;
      break;
    }
    default:
      break;
  }
  const clamp2 = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (moving || a.pose === "idle" || a.pose === "crouchWalk") {
    p.lean += clamp2(a.acc * 0.022, -0.3, 0.28);
    if (a.acc < -10) {
      p.lKnee += 0.25;
      p.rKnee += 0.25;
      p.hipY -= 0.04;
    }
  }
  if (moving || a.pose === "crouchWalk") p.lean += clamp2((a.slopeAlong || 0) * 0.6, -0.12, 0.4);
  if (moving) p.roll = clamp2(-a.speed * a.turn * 0.012, -0.3, 0.3);
  if (weapon === "blade" && a.armed !== false && !["hang", "shimmy", "climb", "climbIdle", "climbUp", "swim", "pull"].includes(a.pose)) {
    p.rEl = Math.max(p.rEl, 0.45);
    p.rSh = p.rSh * 0.6 + 0.1;
  }
  if (a.fight) fightPose(p, a.fight, a, weapon);
  return p;
}
var clamp1 = (v) => Math.max(-1, Math.min(1, v));
var mix = (a, b, u) => a + (b - a) * u;
var ease = (u) => u * u * (3 - 2 * u);
function blend2(p, from, to, u) {
  for (const k of /* @__PURE__ */ new Set([...Object.keys(from), ...Object.keys(to)])) p[k] = mix(from[k] ?? p[k], to[k] ?? p[k], u);
}
var BLOWS = {
  // right to left, flat: chest turned right with the blade out to the side, then swept across
  r2l: {
    wind: { twist: -0.95, rSh: 1, rShOut: 1.35, rEl: 0.5, wr: 0.5, lSh: 0.5, lShOut: 0.5, lean: 0.05, lHip: 0.2, rHip: -0.2, lKnee: 0.3, rKnee: 0.3, hipY: -0.06 },
    hit: { twist: 0.85, rSh: 1.5, rShOut: 0.15, rEl: 0.1, wr: 0.2, lSh: -0.3, lShOut: 0.6, lean: 0.25, lHip: 0.55, lKnee: 0.6, rHip: -0.35, rKnee: 0.25, hipY: -0.1 }
  },
  // back-handed, left to right
  l2r: {
    wind: { twist: 0.85, rSh: 1.25, rShOut: -0.35, rEl: 1.5, wr: 0.5, lSh: 0.3, lShOut: 0.4, lean: 0.05, lHip: -0.2, rHip: 0.25, lKnee: 0.3, rKnee: 0.4, hipY: -0.06 },
    hit: { twist: -0.85, rSh: 1.4, rShOut: 1.25, rEl: 0.12, wr: 0.2, lSh: 0.5, lShOut: 0.7, lean: 0.22, lHip: -0.3, lKnee: 0.25, rHip: 0.55, rKnee: 0.6, hipY: -0.1 }
  },
  // overhead, straight down
  down: {
    wind: { twist: -0.2, rSh: 2.9, rShOut: 0.1, rEl: 0.6, wr: 0.5, lSh: 2.2, lEl: 0.9, lean: -0.18, lHip: 0.15, rHip: -0.15, lKnee: 0.2, rKnee: 0.25 },
    hit: { twist: 0.05, rSh: 0.65, rShOut: 0.05, rEl: 0.05, wr: 0.3, lSh: 0.6, lEl: 0.3, lean: 0.5, lHip: 0.7, lKnee: 0.8, rHip: -0.4, rKnee: 0.3, hipY: -0.16, head: -0.1 }
  }
};
var READY = { rSh: 0.35, rEl: 0.9, wr: 1 };
var REACH_BACK = { rSh: 2.75, rShOut: 0.15, rEl: 2.3, wr: 0.2, twist: -0.25 };
function fightPose(p, f, a, weapon) {
  const u = Math.max(0, Math.min(1, f.u ?? 0));
  switch (f.pose) {
    case "ready":
      if (weapon === "blade" && a.pose === "idle") {
        blend2(p, {}, READY, 1);
        p.lHip = 0.12;
        p.rHip = -0.12;
        p.lKnee = p.rKnee = 0.18;
        p.hipY = -0.03;
      }
      break;
    case "swing":
    case "heavy": {
      const B = BLOWS[f.swing] || BLOWS.r2l;
      if (f.phase === "windup" && f.drawing > 0) blend2(p, REACH_BACK, B.wind, ease(Math.max(0, (f.drawing - 0.6) / 0.4)));
      else if (f.phase === "windup") blend2(p, READY, B.wind, ease(Math.min(1, u * 1.4)));
      else if (f.phase === "active") blend2(p, B.wind, B.hit, ease(u));
      else blend2(p, B.hit, READY, ease(Math.max(0, (u - 0.25) / 0.75)));
      if (f.pose === "heavy") {
        p.lSh = p.rSh;
        p.lShOut = -0.1;
        p.lEl = p.rEl + 0.3;
        p.lean *= 1.3;
        p.hipY -= 0.06;
      }
      if (f.dash && f.phase !== "recover") {
        p.lean += 0.18;
        p.lHip = 0.9;
        p.lKnee = 0.7;
        p.rHip = -0.6;
        p.rKnee = 0.35;
      }
      if (f.air && a.pose !== "land" && a.pose !== "landHard" && a.pose !== "idle" && a.pose !== "walk") {
        p.lHip = 1;
        p.lKnee = 1.5;
        p.rHip = 0.35;
        p.rKnee = 1.1;
        p.hipY = 0;
      }
      break;
    }
    case "charge": {
      const k = f.k ?? 0;
      const shake = k >= 1 ? Math.sin(a.t * 60) * 0.03 : Math.sin(a.t * 30) * 0.012 * k;
      blend2(p, {}, { twist: -0.55 - 0.15 * k, rSh: 2.5, rShOut: 0.35, rEl: 0.9, wr: 0.7, lSh: 1, lShOut: 0.3, lean: -0.08 + shake, hipY: -0.1 - 0.05 * k }, 1);
      p.lKnee += 0.25;
      p.rKnee += 0.25;
      break;
    }
    case "roll": {
      const e = ease(u);
      blend2(p, {}, { pitch: Math.PI * 2 * e, hipY: -0.45 * Math.sin(Math.PI * Math.min(1, u * 1.15)), lHip: 1.7, rHip: 1.7, lKnee: 2.3, rKnee: 2.3, lAnk: -0.6, rAnk: -0.6, lSh: 0.9, rSh: 0.9, lEl: 1.9, rEl: 1.9, lean: 0.6, head: 0.5, wr: 1.4 }, 1);
      break;
    }
    case "guard":
    case "block": {
      blend2(p, {}, { rSh: 0.95, rShOut: -0.15, rEl: 1.55, wr: 0.05, lSh: 1.15, lShOut: -0.2, lEl: 1.7, twist: 0.15, head: 0.05 }, 1);
      p.hipY -= 0.05;
      p.lKnee += 0.15;
      p.rKnee += 0.15;
      if (f.pose === "block") {
        p.lean -= 0.22 * (1 - u);
        p.hipY -= 0.05 * (1 - u);
      } else p.lean += 0.08;
      break;
    }
    case "hurt": {
      const k = 1 - ease(u);
      blend2(p, {}, { lean: -0.4 * k, head: -0.35 * k, lShOut: 0.6 * k, rShOut: 0.5 * k, lSh: -0.3 * k, rSh: 0.1, lKnee: 0.35, rKnee: 0.35, hipY: -0.06 * k, twist: 0.2 * k }, 1);
      break;
    }
    case "stagger": {
      const w = Math.sin(a.t * 9) * 0.12 * (1 - u);
      blend2(p, {}, { lean: -0.5 + 0.35 * u, pitch: -0.12 * (1 - u), head: -0.35 * (1 - u), lSh: 1.6 + w, rSh: 0.6 - w, lShOut: 0.8, rShOut: 0.9, lEl: 0.4, rEl: 0.5, lHip: 0.35, lKnee: 0.5, rHip: -0.5, rKnee: 0.6, hipY: -0.12, twist: w }, 1);
      break;
    }
    case "parried": {
      const w = Math.sin(a.t * 7) * 0.1;
      blend2(p, {}, { rSh: 2.7, rShOut: 0.6, rEl: 0.3, wr: 0.2, lSh: 1.9, lShOut: 0.9, lean: -0.45 + w, head: -0.4, lHip: 0.3, lKnee: 0.45, rHip: -0.45, rKnee: 0.5, hipY: -0.1, twist: -0.3 }, 1);
      break;
    }
    case "down": {
      const e = ease(Math.min(1, u / 0.35 || 0));
      blend2(p, {}, { pitch: -1.45 * e, hipY: -0.8 * e, lean: 0, head: 0.3 * e, lSh: 1.8, rSh: 1.4, lShOut: 1.2, rShOut: 1.1, lEl: 0.3, rEl: 0.4, lHip: 0.25, rHip: 0.05, lKnee: 0.35, rKnee: 0.15, lAnk: 0.4, rAnk: 0.4, twist: 0 }, 1);
      break;
    }
    case "draw": {
      const k = f.fired ? 0.4 : ease(Math.min(1, u * 1.3));
      blend2(p, {}, { lSh: 1.5, lShOut: 0.05, lEl: 0.05, rSh: 1.35, rShOut: 0.3, rEl: mix(0.6, 2.5, k), twist: 0.45 * k, head: 0.05, lean: 0.05 }, 1);
      break;
    }
    default:
      break;
  }
}

// src/act/figure.js
function clipsOf(lib2, states = null) {
  const out = {};
  const pick = (v) => typeof v === "string" ? v : v?.standin;
  for (const [k, v] of Object.entries(BODIES.man.states)) {
    const own = pick(states?.[k]);
    out[k] = own && own !== "proc" && lib2.clips[own] ? own : pick(v);
  }
  return out;
}
var FIT = /* @__PURE__ */ new Set(["idle", "walk", "run", "sprint", "skid", "push", "land", "landHard", "crouch", "crouchWalk"]);
var BLOW_CLIPS = {
  Sword_Regular_A: { start: 0, rec: "Sword_Regular_A_Rec" },
  Sword_Regular_B: { start: 0, rec: "Sword_Regular_B_Rec" },
  Sword_Regular_C: { start: 0.2 },
  Sword_Attack: { start: 0 },
  Sword_Dash: { start: 0.1 },
  Sword_Heavy_Combo: { start: 0.2 },
  // four blows in one clip: a blow of it says which (animFrom, animAt, animTo)
  // bare fists (12-14): the jab is the left hand, the cross and the hook the right (act-anims.mjs strike.hand)
  Punch_Jab: { start: 0 },
  Punch_Cross: { start: 0 },
  Melee_Hook: { start: 0, rec: "Melee_Hook_Rec" }
};
var HALF = 0.05;
function blowTimes(lib2, name, from = null, at = null, to = null) {
  const c = lib2.clips[name];
  const b = BLOW_CLIPS[name];
  const peak = at ?? c.strike.peak;
  const rec = b.rec ? lib2.clips[b.rec].dur : 0;
  return { start: from ?? b.start, t1: peak - HALF, t2: peak + HALF, end: to ?? c.dur + rec };
}
var clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
var ease2 = (u) => u * u * (3 - 2 * u);
var UP = new THREE3.Vector3(0, 1, 0);
var WATERLINE = 1.3;
function createFigure(lib2, opts = {}) {
  const rig = createRig(lib2, opts);
  const scale = opts.scale || 1;
  const n = lib2.B;
  const I = lib2.index;
  const PEL = I.pelvis;
  const clip2 = (name) => lib2.clips[name];
  const ST = clipsOf(lib2, opts.states);
  const LOCO = [ST.idle, ST.walk, ST.jog, ST.run];
  const CROUCH = [ST.crouch, ST.crouchWalk];
  const UPPER = maskOf(lib2, ["spine_01"]);
  UPPER[PEL] = 0;
  const ARMS = maskOf(lib2, ["clavicle_l", "clavicle_r", "neck_01"]);
  const ARM = { l: maskOf(lib2, ["clavicle_l"]), r: maskOf(lib2, ["clavicle_r"]) };
  const T3 = lib2.bones.map((b) => new THREE3.Vector3().fromArray(b.t));
  const parent2 = lib2.bones.map((b) => b.parent);
  const Wq = Array.from({ length: n }, () => new THREE3.Quaternion());
  const Wp = Array.from({ length: n }, () => new THREE3.Vector3());
  const q1 = new THREE3.Quaternion();
  const q2 = new THREE3.Quaternion();
  const v1 = new THREE3.Vector3();
  const v2 = new THREE3.Vector3();
  const v3 = new THREE3.Vector3();
  const fq = new THREE3.Quaternion();
  const fv = new THREE3.Vector3();
  const tq1 = new THREE3.Quaternion();
  const tq2 = new THREE3.Quaternion();
  function fk(pose) {
    for (let i = 0; i < n; i++) {
      fq.fromArray(pose.q, i * 4);
      const t2 = i === PEL ? fv.fromArray(pose.p) : T3[i];
      const p = parent2[i];
      if (p < 0) {
        Wq[i].copy(fq);
        Wp[i].copy(t2);
      } else {
        Wq[i].copy(Wq[p]).multiply(fq);
        Wp[i].copy(t2).applyQuaternion(Wq[p]).add(Wp[p]);
      }
    }
  }
  function turn(pose, i, q3) {
    const p = parent2[i];
    tq1.fromArray(pose.q, i * 4);
    tq2.copy(Wq[p]).invert().multiply(q3).multiply(Wq[p]).multiply(tq1).normalize();
    tq2.toArray(pose.q, i * 4);
  }
  const rootQ = new THREE3.Quaternion().fromArray(lib2.bones[0].r);
  const rootInv = rootQ.clone().invert();
  const man = createMannequin({ weapon: opts.weapon });
  const MJ = man.joints;
  const rest = restPose(lib2);
  fk(rest);
  const restW = Wq.map((q3) => q3.clone());
  const SRC = {
    pelvis: [MJ.pelvis],
    spine_01: [MJ.pelvis, MJ.spine, 0.35],
    spine_02: [MJ.pelvis, MJ.spine, 0.7],
    spine_03: [MJ.spine],
    neck_01: [MJ.spine, MJ.neck, 0.5],
    Head: [MJ.neck],
    upperarm_l: [MJ.L.sh],
    lowerarm_l: [MJ.L.el],
    hand_l: [MJ.L.wr],
    upperarm_r: [MJ.R.sh],
    lowerarm_r: [MJ.R.el],
    hand_r: [MJ.R.wr],
    thigh_l: [MJ.L.hip],
    calf_l: [MJ.L.knee],
    foot_l: [MJ.L.ankle],
    thigh_r: [MJ.R.hip],
    calf_r: [MJ.R.knee],
    foot_r: [MJ.R.ankle]
  };
  const off = {};
  for (const name of Object.keys(SRC)) {
    const i = I[name];
    const q3 = restW[i].clone();
    if (/arm|hand/.test(name)) {
      const dir2 = new THREE3.Vector3(0, 1, 0).applyQuaternion(restW[i]);
      q3.premultiply(new THREE3.Quaternion().setFromUnitVectors(dir2, new THREE3.Vector3(0, -1, 0)));
    }
    off[name] = q3;
  }
  const order = lib2.bones.map((b, i) => i);
  const srcW = Array.from({ length: n }, () => new THREE3.Quaternion());
  const mq = new THREE3.Quaternion();
  const mq2 = new THREE3.Quaternion();
  function fromMannequin(out2) {
    man.root.updateMatrixWorld(true);
    for (const i of order) {
      const name = lib2.bones[i].name;
      const s = SRC[name];
      const p = parent2[i];
      if (s) {
        s[0].getWorldQuaternion(mq);
        if (s[1]) {
          s[1].getWorldQuaternion(mq2);
          mq.slerp(mq2, s[2]);
        }
        srcW[i].copy(mq).multiply(off[name]);
      } else srcW[i].copy(p < 0 ? restW[i] : q1.copy(srcW[p]).multiply(q2.fromArray(lib2.bones[i].r)));
      if (p < 0) q1.copy(srcW[i]);
      else q1.copy(srcW[p]).invert().multiply(srcW[i]);
      q1.normalize().toArray(out2.q, i * 4);
    }
    MJ.body.getWorldPosition(v1);
    v1.set(v1.x, v1.y - 0.95 + 0.917, v1.z - 0.05).applyQuaternion(rootInv);
    v1.toArray(out2.p);
    return out2;
  }
  const footPhase = {};
  const tmp = newPose(n);
  for (const name of /* @__PURE__ */ new Set([...LOCO.slice(1), ...CROUCH.slice(1)])) {
    const c = clip2(name);
    let best = -1e9;
    let at = 0;
    for (let k = 0; k < c.frames - 1; k++) {
      sample(c, k / c.fps, tmp, true);
      fk(tmp);
      const d = Wp[I.foot_l].z - Wp[I.foot_r].z;
      if (d > best) {
        best = d;
        at = k / (c.frames - 1);
      }
    }
    footPhase[name] = at;
  }
  const speedOf = (name) => clip2(name).travel > 0.05 ? clip2(name).travel / clip2(name).dur : 0;
  const LOCO_SPEED = [0, ...LOCO.slice(1).map(speedOf)];
  const CROUCH_SPEED = [0, speedOf(ST.crouchWalk)];
  fk(rest);
  const FOOT_REST_H = Wp[I.foot_l].y;
  const BALL_REST_H = Wp[I.ball_l].y;
  const st = {
    phase: 0,
    crouchPhase: 0,
    key: "",
    keyT: 0,
    fade: null,
    fadeFrom: newPose(n),
    last: newPose(n),
    tail: null,
    blowEnd: null,
    lastFight: null,
    fit: { l: 0, r: 0, drop: 0 },
    swim: 0,
    strafe: 0,
    pitch: 0,
    hurtSide: 1
  };
  const out = newPose(n);
  const a1 = newPose(n);
  const a2 = newPose(n);
  const a3 = newPose(n);
  const a4 = newPose(n);
  const procPose = newPose(n);
  copyPose(st.last, rest);
  function loops(p, names, speeds, speed, phase) {
    let i = 0;
    while (i < names.length - 2 && speed > speeds[i + 1]) i++;
    const u = clamp((speed - speeds[i]) / (speeds[i + 1] - speeds[i]), 0, 1);
    const at = (k, pose) => {
      const c = clip2(names[k]);
      const t2 = k === 0 ? st.time : ((phase + footPhase[names[k]]) % 1 + 1) % 1 * c.dur;
      return sample(c, t2, pose, true);
    };
    if (u <= 0) return at(i, p);
    if (u >= 1) return at(i + 1, p);
    at(i, a2);
    at(i + 1, a3);
    return blend(p, a2, a3, u);
  }
  function stride(names, speeds, speed) {
    let i = 0;
    while (i < names.length - 2 && speed > speeds[i + 1]) i++;
    const u = clamp((speed - speeds[i]) / (speeds[i + 1] - speeds[i]), 0, 1);
    const s = (k) => Math.max(0.6, clip2(names[k]).travel || 0);
    return s(i) + (s(i + 1) - s(i)) * u;
  }
  function blowTime(f) {
    const Tm = blowTimes(lib2, f.anim, f.animFrom, f.animAt, f.animTo);
    const [W, R] = [f.w[0], f.w[2]];
    const u = clamp(f.u ?? 0, 0, 1);
    if (f.phase === "windup") {
      const N = Tm.t1 - Tm.start;
      const tw = u * W;
      if (N / W >= 0.75) return Tm.start + u * N;
      const last2 = Math.min(0.12, N * 0.4);
      const pre = N - last2;
      if (tw < pre) return Tm.start + tw;
      if (tw < W - last2) return Tm.start + pre;
      return Tm.start + pre + (tw - (W - last2));
    }
    if (f.phase === "active") return Tm.t1 + u * (Tm.t2 - Tm.t1);
    return Tm.t2 + u * Math.min(Tm.end - Tm.t2, R * 1.2);
  }
  function tracked(f) {
    if (!f.track || f.phase === "windup") return null;
    const t2 = f.phase === "active" ? (f.u ?? 0) * f.w[1] : f.w[1] + (f.u ?? 0) * f.w[2], K2 = f.track;
    let i = 0;
    while (i < K2.length - 2 && t2 >= K2[i + 1][0]) i++;
    const [[t0, c0, r0 = 0, h0 = 0], [t1, c1, r1 = 0, h1 = 0]] = [K2[i], K2[i + 1]], k = clamp((t2 - t0) / (t1 - t0), 0, 1);
    return { t: c0 + (c1 - c0) * k, spin: (r0 + (r1 - r0) * k) * Math.PI / 180, up: h0 + (h1 - h0) * ease2(k) };
  }
  function spinBody(p, rad) {
    const c = Math.cos(rad / 2), s = Math.sin(rad / 2), [x, y, z, w] = p.q;
    p.q[0] = c * x + s * z;
    p.q[1] = c * y + s * w;
    p.q[2] = c * z - s * x;
    p.q[3] = c * w - s * y;
  }
  function blowPose(name, t2, p) {
    const c = clip2(name);
    const r = BLOW_CLIPS[name].rec;
    if (t2 > c.dur && r) return sample(clip2(r), t2 - c.dur, p);
    return sample(c, t2, p);
  }
  function base(anim, dt, p) {
    const pose = anim.pose;
    const sp = anim.speed || 0;
    const f = anim.fight;
    switch (pose) {
      case "idle":
      case "walk":
      case "run":
      case "sprint": {
        let dir2 = 1;
        if (f && sp > 0.3 && anim.fwd != null) {
          const th = Math.atan2(anim.lat || 0, anim.fwd);
          if (Math.abs(th) > 1.95) dir2 = -1;
        }
        st.phase += dir2 * dt * sp / stride(LOCO, LOCO_SPEED, sp);
        loops(p, LOCO, LOCO_SPEED, sp, st.phase);
        if (f?.pose === "ready" && opts.weapon === "blade" && sp < 0.5) {
          sample(clip2(ST.ready), st.keyT, a1, true);
          blend(p, p, a1, clamp(1 - sp / 0.5, 0, 1));
        }
        return "loco";
      }
      case "crouch":
      case "crouchWalk":
        st.crouchPhase += dt * sp / stride(CROUCH, CROUCH_SPEED, sp);
        loops(p, CROUCH, CROUCH_SPEED, sp, st.crouchPhase);
        return "crouch";
      case "push":
        sample(clip2(ST.push), st.keyT, p, true);
        return "push";
      case "powerSlide":
        sample(clip2(ST.slide), st.keyT, p, true);
        return "powerSlide";
      case "jump": {
        const c = clip2(ST.jumpStart);
        sample(c, Math.min(c.dur, 0.3 + st.keyT * 1.4), p);
        return "jump";
      }
      case "fall":
        sample(clip2(ST.jump), st.keyT, p, true);
        return "fall";
      case "land": {
        const d = clamp(((anim.impact || 0) - 3) / 9, 0.3, 1);
        loops(a4, LOCO, LOCO_SPEED, sp, st.phase);
        sample(clip2(ST.land), 0.08 + st.keyT * 1.6, p);
        blend(p, a4, p, d);
        return "land";
      }
      case "landHard":
        sample(clip2(ST.landHard), 0.05 + st.keyT * 1.2, p);
        return "landHard";
      case "vault": {
        const c = clip2(ST.climb);
        sample(c, clamp(anim.k, 0, 1) * c.dur, p);
        return "vault";
      }
      case "swim": {
        const c = clip2(ST.swim);
        st.swim += dt * Math.max(0.6, sp / Math.max(0.5, speedOf(ST.swim)));
        sample(c, st.swim * c.dur, p, true);
        p.p[2] += WATERLINE;
        return "swim";
      }
      case "tread":
        sample(clip2(ST.tread), st.keyT, p, true);
        p.p[2] += WATERLINE;
        return "tread";
      // the townsfolk (SC.6, bodies.js): sitting, sitting and talking, talking on its feet, at work, carrying
      case "sit":
        sample(clip2(ST.sit), st.keyT, p, true);
        return "sit";
      case "sitTalk":
        sample(clip2(ST.sitTalk), st.keyT, p, true);
        return "sitTalk";
      case "talk":
        sample(clip2(ST.talk), st.keyT, p, true);
        return "talk";
      // answering the hero (SR.3): a nod (打招呼), a shake of the head
      case "nod": {
        const c = clip2(ST.nod);
        sample(c, Math.min(c.dur, st.keyT), p);
        return "nod";
      }
      case "shake":
        sample(clip2(ST.shake), st.keyT, p, true);
        return "shake";
      case "work":
        sample(clip2(ST.work), st.keyT, p, true);
        return "work";
      case "calm":
        seated(p);
        return "calm";
      case "carry": {
        const c = clip2(ST.carry);
        st.carry = (st.carry || 0) + dt * Math.max(0.3, sp / Math.max(0.5, speedOf(ST.carry)));
        sample(c, st.carry * c.dur, p, true);
        return "carry";
      }
      case "dive": {
        const c = clip2(ST.swim);
        const v = Math.hypot(sp, anim.vy || 0);
        st.swim += dt * Math.max(0.45, v / Math.max(0.5, speedOf(ST.swim)));
        sample(c, st.swim * c.dur, p, true);
        p.p[2] += WATERLINE * 0.6;
        return "dive";
      }
      default:
        copyPose(p, procPose);
        return `proc:${pose}`;
    }
  }
  function fight(anim, p, dt) {
    const f = anim.fight;
    if (!f) return "";
    const air = ["jump", "fall"].includes(anim.pose);
    switch (f.pose) {
      case "swing":
      case "heavy": {
        if (f.form === "thrust") return thrust2(f, p);
        if (f.form === "throw") return throwing(f, p);
        if (f.form === "pistol") return pistolShot(f, p);
        if (f.form === "bow") return bowShot(f, p);
        if (!f.anim || !lib2.clips[f.anim]) return "";
        const run = tracked(f), t2 = run?.t ?? blowTime(f);
        st.blowEnd = f.animTo != null || f.track ? null : { name: f.anim, t: t2 };
        blowPose(f.anim, t2, a1);
        if (run?.spin) spinBody(a1, run.spin);
        if (run?.up) a1.p[2] += run.up;
        if (f.phase === "windup" && f.w[0] > 0.4) shake(a1, f.u);
        if (f.strafe && !air && !f.air && (anim.speed || 0) > 0.3) {
          blend(p, p, a1, 1, UPPER);
          return `blow:${f.anim}:${f.step}:moving`;
        }
        if (air || f.air) {
          blend(p, p, a1, 1, UPPER);
          return `blow:${f.anim}:${f.step}:air`;
        }
        copyPose(p, a1);
        if (f.drawing > 0 && f.drawing < 0.85) blend(p, p, procPose, f.drawing < 0.6 ? 1 : (0.85 - f.drawing) / 0.25, ARMS);
        return `blow:${f.anim}:${f.step}`;
      }
      case "charge": {
        if (f.form === "throw") return throwing(f, p);
        if (f.form === "thrust") {
          const key = thrust2({ phase: "windup", u: 1, step: 0 }, p);
          shake(p, f.k ?? 0, f.k >= 1 ? 2.5 : 1);
          return `charge:${key}`;
        }
        const name = f.anim && lib2.clips[f.anim]?.strike ? f.anim : "Sword_Attack";
        sample(clip2(name), f.animFrom ?? blowTimes(lib2, name).t1 - 0.1, a1);
        shake(a1, f.k ?? 0, f.k >= 1 ? 2.5 : 1);
        copyPose(p, a1);
        return "charge";
      }
      case "roll": {
        const c = clip2(ST.roll);
        sample(c, 0.25 + clamp(f.u, 0, 1) * 0.85, p);
        return "roll";
      }
      case "guard":
      case "block": {
        if (f.board) return shieldUp(f, p);
        const c = clip2(ST.guard);
        sample(c, 0.45, a1);
        blend(p, p, a1, 1, UPPER);
        return f.pose;
      }
      case "hurt": {
        const front = Math.abs(f.dir ?? 0) < 1.2;
        if (front) {
          const c = clip2(ST.hurt);
          sample(c, clamp(f.u, 0, 1) * c.dur, a1);
          blend(p, p, a1, 1);
        }
        return `hurt:${front ? "front" : "side"}`;
      }
      case "stagger":
      case "parried": {
        const c = clip2(ST.stagger);
        sample(c, clamp(f.u, 0, 1) * c.dur, p);
        return f.pose;
      }
      case "down": {
        const c = clip2(ST.down);
        sample(c, Math.min(c.dur, f.u * 1.1), p);
        return "down";
      }
      case "draw":
        copyPose(p, procPose);
        return "draw";
      case "aim":
        return f.form === "bow" ? bowAim(f, p) : pistolAim(f, p);
      case "reload":
        return pistolReload(f, p);
      // a spear is held ready as it strikes: low at the side, both hands on it
      case "ready":
        return rig.hold === "spear" && anim.armed !== false && !BUSY.has(anim.pose) ? thrust2({ phase: "recover", u: 1, step: 0 }, p) : "";
      default:
        return "";
    }
  }
  const dir = new THREE3.Vector3();
  const hand = new THREE3.Vector3();
  function thrustAt(f) {
    const u = clamp(f.u ?? 0, 0, 1);
    const k = f.phase === "windup" ? -0.35 * ease2(u) : f.phase === "active" ? -0.35 + 1.35 * (1 - (1 - u) ** 2) : 1 - ease2(u);
    let pitch = (f.pitch || 0) * Math.PI / 180;
    if (f.lift) pitch += (f.phase === "recover" ? ease2(u) : f.phase === "active" ? 0.25 * u : 0) * 0.95;
    return { k, pitch };
  }
  function thrust2(f, p) {
    const { k, pitch } = thrustAt(f);
    const out2 = Math.max(0, k);
    if (f.deep > 0) lungeLegs(f, p);
    fk(p);
    for (const b of ["spine_01", "spine_02"]) {
      turn(p, I[b], ry.setFromAxisAngle(UP, -0.3 + 0.42 * k));
      fk(p);
    }
    turn(p, I.neck_01, ry.setFromAxisAngle(UP, 0.5 - 0.5 * k));
    fk(p);
    if (out2 > 0) {
      turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), 0.14 * out2));
      fk(p);
    }
    dir.set(0.07, Math.sin(pitch), Math.cos(pitch)).normalize();
    hand.copy(Wp[I.upperarm_r]);
    hand.x = -SIDE + 0.16 * out2;
    hand.y += -0.32 + 0.16 * out2;
    hand.z += 0.14 + 0.1 * out2;
    hand.addScaledVector(dir, 0.4 * k);
    holdLine(p, hand, dir);
    return `thrust:${f.step}`;
  }
  const LEGS = maskOf(lib2, ["thigh_l", "thigh_r"]);
  LEGS[PEL] = 1;
  const trunk = new THREE3.Quaternion();
  function lungeLegs(f, p) {
    const T22 = blowTimes(lib2, "Sword_Dash");
    const u = clamp(f.u ?? 0, 0, 1);
    const t2 = f.phase === "windup" ? T22.start + ease2(u) * (T22.t1 - T22.start) : f.phase === "active" ? T22.t1 + u * (T22.t2 - T22.t1) : T22.t2 + Math.min(0.25, u * f.w[2]);
    const w = f.deep * (f.phase === "windup" ? ease2(Math.min(1, u * 1.6)) : f.phase === "active" ? 1 : 1 - ease2(clamp((u - 0.35) / 0.65, 0, 1)));
    fk(p);
    trunk.copy(Wq[I.spine_01]);
    sample(clip2("Sword_Dash"), t2, a2);
    blend(p, p, a2, w, LEGS);
    fk(p);
    p.p[2] -= Math.min(...["l", "r"].map((s) => Math.min(Wp[I["foot_" + s]].y - FOOT_REST_H, Wp[I["ball_" + s]].y - BALL_REST_H)));
    q1.copy(Wq[PEL]).invert().multiply(trunk).normalize().toArray(p.q, I.spine_01 * 4);
  }
  const SIDE = 0.3;
  function throwing(f, p) {
    const u = clamp(f.u ?? 0, 0, 1), k = f.phase === "active" ? 1 - (1 - u) ** 2 : f.phase === "recover" ? 1 : 0;
    const low = f.phase === "recover" ? ease2(u) : 0, pitch = (f.pitch || 0) * Math.PI / 180;
    fk(p);
    for (const b of ["spine_01", "spine_02", "spine_03"]) {
      turn(p, I[b], ry.setFromAxisAngle(UP, (-0.3 + 0.52 * k) * (1 - low)));
      fk(p);
    }
    turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), (-0.1 + 0.3 * k) * (1 - low)));
    fk(p);
    turn(p, I.neck_01, ry.setFromAxisAngle(UP, (0.75 - 1.1 * k) * (1 - low)));
    fk(p);
    dir.set(0.05, Math.sin(pitch), Math.cos(pitch)).normalize();
    spot.copy(Wp[I.upperarm_l]).add(v1.set(0.06, 0.05 - 0.4 * k, 0.42 - 0.4 * k));
    twoBone(p, I.upperarm_l, I.lowerarm_l, I.hand_l, spot);
    fk(p);
    hand.copy(Wp[I.upperarm_r]);
    hand.x = Math.min(hand.x, -0.26) - 0.06 * (1 - k);
    hand.y += 0.26 - 0.1 * k - 0.6 * low;
    hand.z += -0.1 + 0.5 * k - 0.3 * low;
    holdLine(p, hand, dir);
    if (f.pose === "charge") shake(p, f.k ?? 0, f.k >= 1 ? 1.5 : 0.6);
    return `throw:${f.phase || "raised"}`;
  }
  function holdLine(p, at, along) {
    twoBone(p, I.upperarm_r, I.lowerarm_r, I.hand_r, at);
    fk(p);
    v1.copy(GRIP_AX).applyQuaternion(Wq[I.hand_r]);
    turn(p, I.hand_r, q1.setFromUnitVectors(v1, along));
    fk(p);
  }
  function tiltChest(p, pitch) {
    for (const b of ["spine_02", "spine_03"]) {
      fk(p);
      turn(p, I[b], rx.setFromAxisAngle(v2.set(1, 0, 0), -pitch / 2));
    }
    fk(p);
  }
  const PISTOL_HIGH = 0.18;
  const qClip = new THREE3.Quaternion();
  const qFix = new THREE3.Quaternion();
  const qInv = new THREE3.Quaternion();
  const qNone = new THREE3.Quaternion();
  function upperOver(p, c, k) {
    fk(c);
    qClip.copy(Wq[PEL]);
    blend(p, p, c, k, UPPER);
    fk(p);
    qFix.copy(qClip).multiply(qInv.copy(Wq[PEL]).invert());
    turn(p, I.spine_01, qFix.slerp(qNone, 1 - k));
    fk(p);
  }
  function pistolAim(f, p) {
    sample(clip2("Pistol_Aim_Neutral"), 0, a1);
    tiltChest(a1, (f.pitch || 0) * Math.PI / 180 - PISTOL_HIGH);
    upperOver(p, a1, ease2(clamp(f.k ?? 1, 0, 1)));
    return "pistol:aim";
  }
  function pistolShot(f, p) {
    const [W, A2, R] = f.w;
    const u = clamp(f.u ?? 0, 0, 1);
    const t2 = f.phase === "windup" ? u * W : f.phase === "active" ? W + u * A2 : W + A2 + u * R;
    const c = clip2("Pistol_Shoot");
    sample(c, Math.min(c.dur, t2 * c.dur / (W + A2 + R)), a1);
    tiltChest(a1, (f.pitch || 0) * Math.PI / 180 - PISTOL_HIGH);
    upperOver(p, a1, 1);
    return "pistol:shot";
  }
  function pistolReload(f, p) {
    const c = clip2("Pistol_Reload");
    sample(c, clamp(f.u ?? 0, 0, 1) * c.dur, a1);
    upperOver(p, a1, 1);
    return "pistol:reload";
  }
  const mx = new THREE3.Matrix4();
  const vx = new THREE3.Vector3();
  const vz = new THREE3.Vector3();
  const spot = new THREE3.Vector3();
  const qh = new THREE3.Quaternion();
  function handAlong(p, i, cant) {
    fk(p);
    vz.set(Math.sin(cant), Math.cos(cant), 0).addScaledVector(dir, -dir.y * Math.cos(cant)).normalize();
    vx.crossVectors(dir, vz);
    mx.makeBasis(vx, dir, vz);
    turn(p, i, qh.setFromRotationMatrix(mx).multiply(q2.copy(Wq[i]).invert()));
    fk(p);
  }
  function archer(p, pitch, back, k) {
    sample(clip2("Pistol_Aim_Neutral"), 0, a1);
    for (const b of ["spine_01", "spine_02", "spine_03"]) {
      fk(a1);
      turn(a1, I[b], ry.setFromAxisAngle(UP, -0.24));
    }
    fk(a1);
    turn(a1, I.neck_01, ry.setFromAxisAngle(UP, 0.6));
    tiltChest(a1, pitch * 0.55 - PISTOL_HIGH);
    dir.set(0, Math.sin(pitch), Math.cos(pitch));
    spot.copy(Wp[I.upperarm_l]).addScaledVector(dir, ARM_L * 0.96);
    spot.x *= 0.45;
    spot.y += 0.04;
    twoBone(a1, I.upperarm_l, I.lowerarm_l, I.hand_l, spot);
    handAlong(a1, I.hand_l, 0.16);
    spot.copy(Wp[I.hand_l]).addScaledVector(dir, GRIP.along - back - GRIP.along * 1.1);
    twoBone(a1, I.upperarm_r, I.lowerarm_r, I.hand_r, spot);
    handAlong(a1, I.hand_r, 0.16);
    upperOver(p, a1, k);
  }
  function bowAim(f, p) {
    const pull = clamp(f.draw || 0, 0, 1);
    archer(p, (f.pitch || 0) * Math.PI / 180, rig.bow ? rig.bow(pull, true) : 0.2 + 0.4 * pull, ease2(clamp(f.k ?? 1, 0, 1)));
    if (pull >= 1) shake(p, 1, 0.5);
    return "bow:aim";
  }
  function bowShot(f, p) {
    const u = clamp(f.u ?? 0, 0, 1);
    rig.bow?.(f.phase === "windup" ? 0.9 : 0, f.phase === "windup");
    archer(p, (f.pitch || 0) * Math.PI / 180, 0.62 - (f.phase === "recover" ? 0.3 * ease2(u) : 0), 1);
    return "bow:shot";
  }
  function shieldUp(f, p) {
    sample(clip2("Idle_Shield_Loop"), 0.3, a1);
    fk(a1);
    const kick = f.pose === "block" ? 0.1 * (1 - clamp(f.u ?? 1, 0, 1)) : 0;
    spot.copy(Wp[I.spine_03]).add(v1.set(0.12, 0.06, 0.42 - kick));
    twoBone(a1, I.upperarm_l, I.lowerarm_l, I.hand_l, spot);
    dir.set(-0.95, 0.3, 0.1).normalize();
    handAlong(a1, I.hand_l, 0);
    upperOver(p, a1, 1);
    return f.pose === "block" ? "block" : "guard";
  }
  function shake(p, k, amp = 1) {
    const w = Math.sin(st.time * 55) * 0.02 * amp * clamp(k, 0, 1);
    for (const name of ["upperarm_r", "lowerarm_r"]) {
      const i = I[name];
      q1.fromArray(p.q, i * 4).multiply(q2.setFromAxisAngle(v1.set(1, 0, 0), w)).toArray(p.q, i * 4);
    }
  }
  const fadeOf = (key, prev) => {
    if (key.startsWith("blow:")) return prev.startsWith("blow:") ? 0.09 : 0.07;
    if (key.startsWith("thrust:")) return prev.startsWith("thrust:") ? 0.02 : 0.07;
    if (key === "pistol:shot" || key === "pistol:aim") return 0.08;
    if (key === "bow:shot") return 0.02;
    if (key === "bow:aim") return 0.1;
    if (key === "pistol:reload") return 0.15;
    if (key.startsWith("hurt") || key === "block") return 0.05;
    if (key.startsWith("throw:")) return key === "throw:active" ? 0.03 : 0.12;
    if (key === "roll") return 0.06;
    if (key === "land" || key === "landHard") return 0.06;
    if (key === "jump") return 0.1;
    if (key === "guard") return 0.1;
    if (key === "charge") return 0.12;
    if (prev.startsWith("tail:")) return 0.3;
    if (prev.startsWith("blow:") && key === "loco") return st.blowEnd ? 0.32 : 0.55;
    if (prev.startsWith("blow:") || prev === "roll") return 0.16;
    return 0.2;
  };
  const ry = new THREE3.Quaternion();
  const rx = new THREE3.Quaternion();
  function additive(anim, p, key, dt) {
    const sp = anim.speed || 0;
    fk(p);
    if (key === "loco" || key === "crouch") {
      const lean = clamp((anim.acc || 0) * 0.018, -0.25, 0.22) + clamp((anim.slopeAlong || 0) * 0.5, -0.1, 0.3);
      const bank = clamp(-sp * (anim.turn || 0) * 0.01, -0.25, 0.25);
      let hip = 0;
      if (anim.fight && sp > 0.3 && anim.fwd != null) {
        const th = Math.atan2(anim.lat || 0, anim.fwd);
        hip = Math.abs(th) > 1.95 ? th - Math.sign(th) * Math.PI : th;
        hip = clamp(hip, -1.2, 1.2);
      }
      st.strafe += (hip - st.strafe) * (1 - Math.exp(-dt * 10));
      if (Math.abs(st.strafe) > 1e-3) {
        turn(p, PEL, ry.setFromAxisAngle(UP, st.strafe));
        fk(p);
        for (const b of ["spine_01", "spine_02", "spine_03"]) {
          turn(p, I[b], ry.setFromAxisAngle(UP, -st.strafe / 3));
          fk(p);
        }
      }
      if (Math.abs(bank) > 1e-3) {
        turn(p, PEL, rx.setFromAxisAngle(v2.set(0, 0, 1), bank));
        fk(p);
      }
      if (Math.abs(lean) > 1e-3) {
        turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), lean));
        fk(p);
      }
    } else st.strafe *= Math.exp(-dt * 10);
    st.pitch += ((key === "dive" ? anim.pitch || 0 : 0) - st.pitch) * (1 - Math.exp(-dt * 6));
    if (Math.abs(st.pitch) > 1e-3) {
      turn(p, PEL, rx.setFromAxisAngle(v2.set(1, 0, 0), st.pitch));
      fk(p);
    }
    const f = anim.fight;
    if (f && (f.pose === "hurt" || f.pose === "block") && f.dir != null) {
      const k = Math.sin(Math.PI * clamp(f.u, 0, 1)) * (f.pose === "block" ? 0.18 : Math.abs(f.dir) < 1.2 ? 0.12 : 0.42);
      const to = v2.set(Math.sin(f.dir), 0, Math.cos(f.dir));
      const axis = v3.crossVectors(UP, to).normalize();
      turn(p, I.spine_01, rx.setFromAxisAngle(axis, -k));
      fk(p);
      turn(p, I.neck_01, rx.setFromAxisAngle(axis, -k * 0.6));
      fk(p);
    }
  }
  const H = new THREE3.Vector3();
  const K = new THREE3.Vector3();
  const A = new THREE3.Vector3();
  const Tg = new THREE3.Vector3();
  const footW = new THREE3.Quaternion();
  function fitLegs(anim, p, env, dt) {
    const fp = anim.fight?.pose;
    const on2 = env?.ground && FIT.has(anim.pose) && fp !== "roll" && fp !== "down" && fp !== "stagger" && fp !== "parried";
    const [px, py, pz] = env?.pos || [0, 0, 0];
    const yaw = env?.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    fk(p);
    const legs = [];
    for (const s of ["l", "r"]) {
      const fi = I[`foot_${s}`];
      let off2 = 0;
      let n2 = null;
      const sole = Math.min(Wp[fi].y - FOOT_REST_H, Wp[I[`ball_${s}`]].y - BALL_REST_H);
      const contact2 = clamp(1 - sole / 0.1, 0, 1);
      if (on2) {
        const fx = Wp[fi].x * scale;
        const fz = Wp[fi].z * scale;
        const g = env.ground(px + fx * cy + fz * sy, pz - fx * sy + fz * cy, py + 0.7 * scale);
        if (g) {
          n2 = [g.n[0] * cy - g.n[2] * sy, g.n[1], g.n[0] * sy + g.n[2] * cy];
          off2 = (g.y - py) / scale + FOOT_REST_H * (1 / Math.max(0.5, n2[1]) - 1) * contact2;
          if (contact2 < 1) {
            const bx = Wp[I[`ball_${s}`]].x * scale;
            const bz = (Wp[I[`ball_${s}`]].z + 0.07) * scale;
            const gb = env.ground(px + bx * cy + bz * sy, pz - bx * sy + bz * cy, py + 0.7 * scale);
            if (gb && gb.y > g.y) off2 += (gb.y - g.y) / scale * (1 - contact2);
          }
          off2 = clamp(off2, -0.6, 0.6);
        }
      }
      st.fit[s] += (off2 - st.fit[s]) * (1 - Math.exp(-dt * (20 + 60 * contact2)));
      legs.push({ s, n: n2, contact: contact2 });
    }
    const drop = on2 ? clamp(Math.min(st.fit.l, st.fit.r, 0), -0.45, 0) : 0;
    st.fit.drop += (drop - st.fit.drop) * (1 - Math.exp(-dt * 14));
    if (Math.abs(st.fit.l) + Math.abs(st.fit.r) + Math.abs(st.fit.drop) < 1e-3) return;
    v1.set(0, st.fit.drop, 0).applyQuaternion(rootInv);
    p.p[0] += v1.x;
    p.p[1] += v1.y;
    p.p[2] += v1.z;
    fk(p);
    for (const { s, n: gn, contact: contact2 } of legs) {
      const ti = I[`thigh_${s}`];
      const ci = I[`calf_${s}`];
      const fi = I[`foot_${s}`];
      H.copy(Wp[ti]);
      K.copy(Wp[ci]);
      A.copy(Wp[fi]);
      Tg.copy(A);
      Tg.y += st.fit[s] - st.fit.drop;
      footW.copy(Wq[fi]);
      twoBone(p, ti, ci, fi, Tg);
      fk(p);
      q2.identity();
      if (gn && contact2 > 0) {
        v2.set(0, 1, 0);
        v3.set(gn[0], gn[1], gn[2]).normalize();
        q1.setFromUnitVectors(v2, v3);
        q2.slerp(q1, contact2 * 0.9);
      }
      q1.copy(q2).multiply(footW);
      q2.copy(Wq[ci]).invert().multiply(q1).normalize().toArray(p.q, fi * 4);
    }
  }
  const point = (p, from, to, at) => {
    fk(p);
    v1.copy(Wp[to]).sub(Wp[from]).normalize();
    v2.copy(at).sub(Wp[from]).normalize();
    turn(p, from, q1.setFromUnitVectors(v1, v2));
  };
  function seated(p) {
    sample(clip2(LOCO[0]), 0, p);
    fk(p);
    const breath = Math.sin(st.keyT * 1.5) * 0.5 + 0.5;
    v1.set(0, 0.13 - (Wp[I.thigh_l].y + Wp[I.thigh_r].y) / 2, 0).applyQuaternion(rootInv);
    p.p[0] += v1.x;
    p.p[1] += v1.y;
    p.p[2] += v1.z;
    for (const [s, x] of [["l", 1], ["r", -1]]) {
      const [th, ca, fo] = [I[`thigh_${s}`], I[`calf_${s}`], I[`foot_${s}`]];
      fk(p);
      point(p, th, ca, spot.set(Wp[th].x + x * 0.3, 0.17, Wp[th].z + 0.34));
      fk(p);
      point(p, ca, fo, spot.set(-x * 0.1, 0.09, Wp[th].z + (s === "l" ? 0.36 : 0.27)));
      fk(p);
      point(p, fo, I[`ball_${s}`], spot.set(Wp[fo].x - x * 0.12, 0.06, Wp[fo].z + 0.03));
    }
    fk(p);
    turn(p, I.spine_02, q1.setFromAxisAngle(v3.set(1, 0, 0), 0.05 + breath * 0.03));
    fk(p);
    turn(p, I.neck_01, q1.setFromAxisAngle(v3.set(1, 0, 0), 0.14));
    for (const s of ["l", "r"]) {
      fk(p);
      spot.copy(Wp[I[`calf_${s}`]]);
      spot.y += 0.09;
      spot.z -= 0.03;
      twoBone(p, I[`upperarm_${s}`], I[`lowerarm_${s}`], I[`hand_${s}`], spot);
    }
    fk(p);
  }
  function twoBone(p, ti, ci, fi, target) {
    fk(p);
    const l1 = Wp[ci].distanceTo(Wp[ti]);
    const l2 = Wp[fi].distanceTo(Wp[ci]);
    const d = clamp(target.distanceTo(Wp[ti]), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const hk = v1.copy(Wp[ti]).sub(Wp[ci]);
    const ak = v2.copy(Wp[fi]).sub(Wp[ci]);
    const cur = hk.angleTo(ak);
    const want = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    let axis = v3.crossVectors(hk, ak);
    if (axis.lengthSq() < 1e-8) axis.set(-1, 0, 0).applyQuaternion(Wq[ti]);
    axis.normalize();
    turn(p, ci, q1.setFromAxisAngle(axis, want - cur));
    fk(p);
    v1.copy(Wp[fi]).sub(Wp[ti]).normalize();
    v2.copy(target).sub(Wp[ti]).normalize();
    turn(p, ti, q1.setFromUnitVectors(v1, v2));
  }
  const CARRY = {
    bow: { hand: "l", x: 0.36, y: 0.93, z: 0.05, tilt: [0.42, 0.3], swing: 0.3 },
    spear: { hand: "r", x: 0.36, y: 0.98, z: 0.1, tilt: [1.12, 0.32], swing: 0.3 },
    staff: { hand: "r", x: 0.4, y: 1, z: 0.16, tilt: [1.4, 0.62], swing: 0.35 }
  };
  const thumb = new THREE3.Vector3(), aim3 = new THREE3.Vector3();
  function handTo(p, i, along, up) {
    fk(p);
    vz.copy(up).normalize();
    aim3.copy(along).addScaledVector(vz, -along.dot(vz)).normalize();
    vx.crossVectors(aim3, vz);
    mx.makeBasis(vx, aim3, vz);
    turn(p, i, qh.setFromRotationMatrix(mx).multiply(q2.copy(Wq[i]).invert()));
    fk(p);
  }
  function carrying(anim, p, dt, busy) {
    const C = CARRY[rig.hold], want = C && anim.armed !== false && !busy && !BUSY.has(anim.pose) && anim.pose !== "calm" ? 1 : 0;
    st.hold = (st.hold || 0) + (want - (st.hold || 0)) * (1 - Math.exp(-dt * 14));
    if (!C || st.hold < 0.02) return;
    fk(p);
    copyPose(a4, p);
    const s = C.hand === "l" ? 1 : -1, i = I["hand_" + C.hand], low = Wp[PEL].y - 0.92, fast = clamp((anim.speed || 0) / 4.5, 0, 1);
    const sway = clamp(Wp[i].z, -0.4, 0.4) * C.swing;
    spot.set(s * C.x, C.y + low, C.z + sway);
    twoBone(a4, I["upperarm_" + C.hand], I["lowerarm_" + C.hand], i, spot);
    const t2 = C.tilt[0] + (C.tilt[1] - C.tilt[0]) * fast;
    thumb.set(s * 0.06, Math.sin(t2), Math.cos(t2));
    v1.set(s * 0.25, -0.6, 0.5);
    handTo(a4, i, v1, thumb);
    blend(p, p, a4, st.hold, C.hand === "l" ? ARM.l : ARM.r);
  }
  const GRIP_AX = new THREE3.Vector3(...GRIP.axis);
  const grip = new THREE3.Vector3();
  fk(rest);
  const ARM_L = Wp[I.lowerarm_l].distanceTo(Wp[I.upperarm_l]) + Wp[I.hand_l].distanceTo(Wp[I.lowerarm_l]);
  const BUSY = /* @__PURE__ */ new Set(["hang", "shimmy", "climb", "climbIdle", "climbUp", "swim", "dive", "pull", "push", "ledge"]);
  function twoHands(anim, p, dt) {
    const fp = anim.fight?.pose;
    const both = rig.hold ? !!fp && anim.fight.form !== "throw" : true;
    const want = rig.grip2 > 0 && both && anim.armed !== false && !BUSY.has(anim.pose) && !["roll", "down", "stagger", "gone"].includes(fp) ? 1 : 0;
    st.two = (st.two || 0) + (want - (st.two || 0)) * (1 - Math.exp(-dt * (rig.hold ? 20 : 12)));
    if (st.two < 0.02) return;
    fk(p);
    const hr = I.hand_r;
    const hl = I.hand_l;
    const ax = v2.copy(GRIP_AX).applyQuaternion(Wq[hr]);
    const sh = Wp[I.upperarm_l];
    const fg = anim.fight;
    let along = rig.grip2;
    if (fg?.form) {
      for (; along > 0.08; along -= 0.02) if (grip.copy(ax).multiplyScalar(along).add(Wp[hr]).distanceTo(sh) <= ARM_L * 0.97) break;
    }
    grip.copy(ax).multiplyScalar(along).add(Wp[hr]);
    Tg.copy(Wp[hl]).lerp(grip, st.two);
    twoBone(p, I.upperarm_l, I.lowerarm_l, hl, Tg);
    fk(p);
  }
  let tintK = 0;
  let tintColor = new THREE3.Color(0, 0, 0);
  function tint(hex, k) {
    if (k === tintK && (k === 0 || tintColor.getHex() === new THREE3.Color(hex).getHex())) return;
    tintK = k;
    tintColor = new THREE3.Color(hex);
    for (const m of rig.mats) m.emissive?.copy(tintColor).multiplyScalar(k);
  }
  st.time = 0;
  const fresh = { ...st, fit: { ...st.fit } };
  function writeBones(p) {
    for (let i = 0; i < n; i++) rig.bones[i].quaternion.fromArray(p.q, i * 4);
    rig.bones[PEL].position.fromArray(p.p);
  }
  return {
    root: rig.root,
    rig,
    tint,
    /** Back to the start: standing still, no fade, no blow running on (the move bench replays from here). */
    reset() {
      Object.assign(st, { ...fresh, two: 0, fit: { ...fresh.fit }, fade: null, tail: null, blowEnd: null, lastFight: null, key: "", keyT: 0, time: 0 });
      copyPose(st.last, rest);
      man.reset();
    },
    /** A clip as it was recorded, at t seconds (looped), on the bones; nothing else. */
    showClip(name, t2) {
      const c = clip2(name);
      sample(c, t2, out, true);
      writeBones(out);
      fk(out);
      if (rig.inHand) {
        rig.inHand.visible = true;
        rig.onBack.visible = false;
        if (rig.onHip) rig.onHip.visible = false;
      }
    },
    /** The pose in figure space (after update): joint positions by bone name. */
    joint: (name) => Wp[I[name]].clone(),
    update(anim, dt, env = null) {
      if (anim.freeze) dt = 0;
      st.time += dt;
      st.keyT += dt;
      man.update(anim, dt, null);
      fromMannequin(procPose);
      let key = base(anim, dt, a1);
      copyPose(out, a1);
      if (rig.bow && anim.fight?.form !== "bow") rig.bow(0, false);
      const fk2 = fight(anim, out, dt);
      const f = anim.fight;
      if (fk2) st.tail = null;
      else if (st.lastFight?.startsWith("blow:") && st.blowEnd && key === "loco" && (anim.speed || 0) < 0.5 && !st.lastFight.endsWith(":air")) {
        st.tail = { name: st.blowEnd.name, t: st.blowEnd.t };
      }
      if (st.tail) {
        if (key !== "loco" || (anim.speed || 0) > 0.5 || f?.pose === "guard") st.tail = null;
        else {
          st.tail.t += dt;
          const Tm = blowTimes(lib2, st.tail.name);
          if (st.tail.t >= Tm.end) st.tail = null;
          else {
            blowPose(st.tail.name, st.tail.t, out);
            key = `tail:${st.tail.name}`;
          }
        }
      }
      const full = fk2 ? `${key}|${fk2}` : key;
      st.lastFight = fk2;
      if (full !== st.key) {
        const prevKey = st.key;
        const dur = f?.planted && !prevKey.includes("|blow:") ? Math.min(0.12, f.w[0]) : fadeOf(fk2 || key, prevKey.split("|")[1] || prevKey.split("|")[0] || "");
        st.fade = prevKey ? { t: 0, dur } : null;
        copyPose(st.fadeFrom, st.last);
        if (key !== prevKey.split("|")[0]) st.keyT = 0;
        st.key = full;
      }
      if (st.fade) {
        st.fade.t += dt;
        const u = st.fade.t / st.fade.dur;
        if (u >= 1) st.fade = null;
        else blend(out, st.fadeFrom, out, ease2(u));
      }
      additive(anim, out, f?.planted ? fk2 : key, dt);
      carrying(anim, out, dt, !!fk2 || !!st.tail);
      copyPose(st.last, out);
      fitLegs(anim, out, env, dt);
      twoHands(anim, out, dt);
      opts.layer?.({ p: out, I, Wp, Wq, restW, fk, turn, twoBone, handTo, copyPose, blend }, anim, dt);
      writeBones(out);
      rig.root.visible = f?.pose !== "gone";
      if (rig.inHand) {
        const held = anim.armed !== false && !(f?.drawing > 0 && f.drawing < 0.5);
        rig.inHand.visible = held;
        if (rig.inFist) rig.inFist.visible = held;
        if (rig.onArm) {
          const on2 = held && !anim.slung;
          rig.onArm.visible = on2;
          rig.slung.visible = !on2;
        }
        if (rig.onBack) rig.onBack.visible = !held;
        if (rig.onHip) rig.onHip.visible = !held;
      }
      fk(out);
    }
  };
}

// src/act/gear.js
import * as THREE4 from "three";

// src/act/blade-track.js
import { Vector3 as Vector33 } from "three";
function bladeEnds(parts) {
  let tip, base = Infinity;
  for (const { at, size } of parts) {
    const y = at[1] + size[1] / 2;
    if (y < 0.22) continue;
    if (!tip || y > tip[1]) tip = [at[0], y, at[2]];
    base = Math.min(base, Math.max(0.1, at[1] - size[1] / 2));
  }
  return tip ? [[0, base, 0], tip] : null;
}

// src/act/temper.js
import * as T2 from "three";
var METALS = [
  { name: "\u94C1", edge: ["#434a57", "#7b8692", "#b4bdc5"], trim: ["#3f332f", "#86684c"], shine: null },
  { name: "\u4EAE\u94A2", edge: ["#5c6f82", "#b7c8d3", "#f6fcff"], trim: ["#6d431f", "#dc9f48"], shine: null },
  { name: "\u84DD\u94A2", edge: ["#1b4672", "#3f97cc", "#c4f0ff"], trim: ["#41506a", "#c0d0df"], shine: "#6fe0ff", inlay: "line" },
  { name: "\u661F\u94C1", edge: ["#251d58", "#5746b2", "#b3a2ff"], trim: ["#7a5820", "#f2cf74"], shine: "#efe4ff", inlay: "stars" },
  { name: "\u96F7\u94C1", edge: ["#181c3a", "#38417a", "#93a1ea"], trim: ["#7f5e0f", "#ffd640"], shine: "#fff27c", inlay: "bolt" },
  { name: "\u66DC\u91D1", edge: ["#8c2712", "#f0772a", "#ffd873"], trim: ["#742218", "#ffc13c"], shine: "#fff6bf", inlay: "sun" },
  { name: "\u5929\u7389", edge: ["#237a74", "#86eed8", "#ffffff"], trim: ["#b28431", "#ffe7a0"], shine: "#a5ffe6", inlay: "wings" }
];
var SPOTS = {
  blade: { zone: (x, y) => y > 0.15 ? "edge" : y > 0.06 || y < -0.075 ? "trim" : null, lines: [{ a: [0, 0.2, 0], b: [0, 0.97, 0], wide: [0, 0, 1], w: 0.034 }] },
  cutlass: { zone: (x, y) => y > 0.15 ? "edge" : y > 0.06 || y < -0.075 ? "trim" : null, lines: [{ a: [0, 0.2, 0], b: [0, 0.88, 0.02], wide: [0, 0, 1], w: 0.036 }] },
  spear: { zone: (x, y) => y > 1.87 ? "edge" : null, lines: [{ a: [0, 1.97, 0], b: [0, 2.17, 0], wide: [0, 0, 1], w: 0.03 }], rings: [0.55, 1.05, 1.5] },
  staff: { zone: (x, y) => y > 0.97 && Math.abs(x) < 0.1 ? "edge" : y > 0.86 || y < -0.47 ? "trim" : null, lines: [{ a: [0, 0.34, 0], b: [0, 0.82, 0], wide: [0, 0, 1], w: 0.022 }], rings: [0.86] },
  bow: { zone: (x, y, z) => Math.abs(z) > 0.17 ? "edge" : Math.abs(z) > 0.11 ? "trim" : null, lines: [1, -1].map((s) => ({ a: [0, -0.03, s * 0.2], b: [0, -0.12, s * 0.52], wide: [0, 1, 0], w: 0.02 })) },
  crossbow: { zone: (x, y, z) => z < -0.2 ? "edge" : y > 0.07 ? "trim" : null, lines: [{ a: [0, 0.13, -0.05], b: [0, 0.13, -0.4], wide: [1, 0, 0], w: 0.02 }] },
  pistol: { zone: (x, y) => y > 0.03 ? "edge" : null, lines: [] }
};
var tierable = (id) => Object.hasOwn(SPOTS, id);
var lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
function loose(geometry, matrix = null) {
  const src = geometry.index ? geometry.toNonIndexed() : geometry, g = new T2.BufferGeometry();
  for (const k of ["position", "normal", "color"]) {
    const a = src.attributes[k];
    if (!a) continue;
    const v = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      v[i * 3] = a.getX(i);
      v[i * 3 + 1] = a.getY(i);
      v[i * 3 + 2] = a.getZ(i);
    }
    g.setAttribute(k, new T2.BufferAttribute(v, 3));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return matrix ? g.applyMatrix4(matrix) : g;
}
function tempered(geometry, id, tier, matrix = null) {
  const spot = SPOTS[id], metal = METALS[Math.max(0, Math.min(METALS.length - 1, tier | 0))];
  const g = loose(geometry, matrix);
  if (!spot || !g.attributes.color) return g;
  const p = g.attributes.position, src = g.attributes.color, col = new Float32Array(p.count * 3);
  const face = [], range = { edge: [9, -9], trim: [9, -9] }, c = new T2.Color();
  for (let i = 0; i < p.count; i += 3) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) {
      x += p.getX(i + k) / 3;
      y += p.getY(i + k) / 3;
      z += p.getZ(i + k) / 3;
    }
    const zone = spot.zone(x, y, z), l = Math.sqrt(lum(src.getX(i), src.getY(i), src.getZ(i)));
    face.push([zone, l]);
    if (zone) {
      const r = range[zone];
      r[0] = Math.min(r[0], l);
      r[1] = Math.max(r[1], l);
    }
  }
  const ramps = { edge: metal.edge.map((h) => new T2.Color(h)), trim: metal.trim.map((h) => new T2.Color(h)) };
  face.forEach(([zone, l], f) => {
    for (let k = 0; k < 3; k++) {
      const i = f * 3 + k;
      if (!zone) c.setRGB(src.getX(i), src.getY(i), src.getZ(i));
      else {
        const [lo, hi] = range[zone], ramp = ramps[zone], u = hi - lo < 0.04 ? 0.5 : (l - lo) / (hi - lo), at = u * (ramp.length - 1), n = Math.min(ramp.length - 2, Math.floor(at));
        c.copy(ramp[n]).lerp(ramp[n + 1], at - n);
      }
      c.toArray(col, i * 3);
    }
  });
  g.setAttribute("color", new T2.BufferAttribute(col, 3));
  return g;
}
function inlay(id, tier, t2 = 0.036) {
  const metal = METALS[Math.max(0, Math.min(METALS.length - 1, tier | 0))], spot = SPOTS[id];
  if (!metal.shine || !spot) return null;
  const { box: box2, gem, finish } = craft(), white = "#ffffff", c = metal.shine;
  for (const L of spot.lines) {
    const at = (u, side = 0) => L.a.map((v, i) => v + (L.b[i] - v) * u + L.wide[i] * side * L.w);
    const along = L.b.map((v, i) => v - L.a[i]), len = Math.hypot(...along), dir = along.map((v) => v / len);
    const plate = (u, s, u2, s2, w, color, thick = 2 * t2) => {
      const a = at(u, s), b = at(u2, s2), d = b.map((v, i) => v - a[i]), n = Math.hypot(...d) || 1e-3;
      const tilt = dir[1] > 0.5 ? Math.atan2(d[2], d[1]) : Math.atan2(d[2], d[1] || 1e-6);
      box2(color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, thick, n, w, 0, tilt);
    };
    const star = (u, s, r) => {
      const p = at(u, s);
      gem(white, ...p, 2 * t2 + 6e-3, r * 2.2, r * 0.7);
      gem(c, ...p, 2 * t2 + 4e-3, r * 0.7, r * 2.2);
    };
    if (metal.inlay === "line") plate(0.04, 0, 0.8, 0, L.w * 0.3, c);
    if (metal.inlay === "stars") {
      plate(0.03, 0, 0.3, 0, L.w * 0.22, c);
      [[0.2, 0.5], [0.36, -0.45], [0.52, 0.35], [0.68, -0.3], [0.84, 0.1]].forEach(([u, s], i) => star(u, s, Math.max(0.02, L.w * (i % 2 ? 0.75 : 1.05))));
    }
    if (metal.inlay === "bolt") {
      const n = Math.max(3, Math.round(len / 0.11));
      for (let i = 0; i < n; i++) plate(0.04 + i / n * 0.86, i % 2 ? 0.72 : -0.72, 0.04 + (i + 1) / n * 0.86, i % 2 ? -0.72 : 0.72, L.w * 0.42, i % 3 ? c : white);
    }
    if (metal.inlay === "sun") {
      plate(0.02, 0, 0.88, 0, L.w * 0.62, c);
      plate(0.02, 0, 0.6, 0, L.w * 0.26, white, 2 * t2 + 6e-3);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) plate(0.03 + i * 0.13, s * 0.9, 0.1 + i * 0.13, s * 2.1, L.w * 0.32, i ? c : white, 0.02);
    }
    if (metal.inlay === "wings") {
      plate(0.03, 0, 0.82, 0, L.w * 0.34, white);
      star(0.5, 0, L.w * 0.8);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) plate(0.01 + i * 0.035, s * 1.1, 0.13 + i * 0.07, s * (3.6 - i * 0.65), L.w * (0.62 - i * 0.1), i % 2 ? white : c, 0.022);
      for (const [u, s] of [[0.42, 2.3], [0.62, -2.2], [0.8, 2]]) gem(c, ...at(u, s), 0.02, L.w * 1.5, L.w * 0.6);
    }
  }
  for (const y of spot.rings || []) box2(c, 0, y, 0, 0.062, 0.022, 0.062);
  return finish();
}
var glass = new T2.MeshBasicMaterial({ vertexColors: true });
function shineOf(id, tier, body) {
  let t2 = 0.03;
  if (body) {
    const p = body.attributes.position, spot = SPOTS[id];
    t2 = 0;
    for (let i = 0; i < p.count; i++) if (spot?.zone(p.getX(i), p.getY(i), p.getZ(i)) === "edge") t2 = Math.max(t2, Math.abs(p.getX(i)));
    t2 = Math.min(0.05, t2 || 0.03) + 3e-3;
  }
  const g = inlay(id, tier, id === "staff" ? 0.03 : t2);
  if (!g) return null;
  const m = new T2.Mesh(g, glass);
  m.name = "shine";
  return m;
}
function boxed(parts) {
  const { box: box2, finish } = craft();
  for (const p of parts) box2(p.color, ...p.at, ...p.size);
  return finish();
}

// src/act/gear.js
function dressFigure(rig, sockets = SOCKETS.biped) {
  const P = rig.rest;
  const place = (bone, m) => {
    const g = new THREE4.Group();
    const b = rig.B(bone);
    const local = new THREE4.Matrix4().copy(b.matrixWorld).invert().multiply(m);
    local.decompose(g.position, g.quaternion, g.scale);
    b.add(g);
    return g;
  };
  rig.root.updateMatrixWorld(true);
  const at = {};
  at.hand = new THREE4.Group();
  at.hand.position.set(0, GRIP.along, 0);
  at.hand.quaternion.setFromUnitVectors(new THREE4.Vector3(0, 1, 0), new THREE4.Vector3(...GRIP.axis));
  rig.B(sockets.hand).add(at.hand);
  const y = new THREE4.Vector3(0.45, -0.89, 0).normalize();
  const z = new THREE4.Vector3(0, 0, -1);
  at.back = place(sockets.back, new THREE4.Matrix4().makeBasis(new THREE4.Vector3().crossVectors(y, z), y, z).setPosition(-0.2, 1.56, -0.17));
  at.chest = place(sockets.chest, new THREE4.Matrix4().setPosition(P.spine_02.clone().lerp(P.neck_01, 0.5)));
  at.hip = place(sockets.hip, new THREE4.Matrix4().setPosition(P.thigh_l.clone().add(new THREE4.Vector3(0.08, 0.1, 0.06))));
  for (const o of [rig.inHand, rig.onBack]) o?.parent?.remove(o);
  const hand = new THREE4.Group();
  at.hand.add(hand);
  const back = new THREE4.Group();
  at.back.add(back);
  const holster = place(sockets.hip, new THREE4.Matrix4().makeRotationX(-Math.PI / 2).setPosition(P.thigh_r.clone().add(new THREE4.Vector3(-0.1, 0.02, 0.02))));
  const hip = new THREE4.Group();
  holster.add(hip);
  at.fist = new THREE4.Group();
  at.fist.position.set(0, GRIP.along, 0);
  rig.B(sockets.fist).add(at.fist);
  const fist = new THREE4.Group(), arm = new THREE4.Group(), slung = new THREE4.Group();
  at.fist.add(fist, arm);
  const sling = place(sockets.back, new THREE4.Matrix4().makeBasis(new THREE4.Vector3(0, 0, 1), new THREE4.Vector3(1, 0, 0), new THREE4.Vector3(0, 1, 0)).setPosition(P.spine_03.clone().add(new THREE4.Vector3(0, 0.02, -0.2))));
  sling.add(slung);
  rig.edge = null;
  rig.inHand = hand;
  rig.onBack = back;
  rig.onHip = hip;
  rig.inFist = fist;
  rig.onArm = arm;
  rig.slung = slung;
  rig.bow = null;
  const mats = /* @__PURE__ */ new Map();
  const mat = (c) => {
    if (!mats.has(c)) {
      const m = new THREE4.MeshLambertMaterial({ color: c });
      mats.set(c, m);
      rig.mats.push(m);
    }
    return mats.get(c);
  };
  let enamel;
  const build = (L, drawing) => {
    let skin = drawing && dressPart(drawing, L);
    const worked = L.tier != null && tierable(L.id);
    if (worked) {
      const plain = skin || boxed(L.parts);
      skin = tempered(plain, L.id, L.tier);
      plain.dispose();
    }
    if (skin) {
      if (!enamel) {
        enamel = new THREE4.MeshLambertMaterial({ vertexColors: true });
        rig.mats.push(enamel);
      }
      const mesh = new THREE4.Mesh(skin, enamel);
      mesh.name = L.id;
      if (drawing) mesh.userData.finish = drawing;
      const shine = worked && shineOf(L.id, L.tier, skin);
      if (shine) mesh.add(shine);
      return mesh;
    }
    const g = new THREE4.Group();
    g.name = L.id;
    for (const p of L.parts) {
      const m = new THREE4.Mesh(new THREE4.BoxGeometry(...p.size), mat(p.color));
      m.position.fromArray(p.at);
      g.add(m);
    }
    return g;
  };
  const lay = (m, lie) => {
    if (!lie) return m;
    const g = new THREE4.Group();
    g.name = m.name;
    g.userData.finish = m.userData.finish;
    m.rotation.set(lie.turn[0], 0, lie.turn[1]);
    m.position.fromArray(lie.at);
    g.add(m);
    return g;
  };
  const on2 = {};
  function stringed(bow, [tip, back2]) {
    const cord = mat("#f2dfb8"), wood = mat("#c98b4a"), iron = mat("#dfe9ee");
    const thin = () => {
      const m = new THREE4.Mesh(new THREE4.BoxGeometry(0.012, 0.012, 1), cord);
      bow.add(m);
      return m;
    };
    const up = thin(), low = thin(), arrow = new THREE4.Group();
    bow.add(arrow);
    const shaft = new THREE4.Mesh(new THREE4.BoxGeometry(0.018, 0.74, 0.018), wood);
    shaft.position.y = 0.37;
    const head = new THREE4.Mesh(new THREE4.OctahedronGeometry(0.045).scale(0.7, 1.6, 0.7), iron);
    head.position.y = 0.77;
    const vane = new THREE4.Mesh(new THREE4.BoxGeometry(0.07, 0.13, 0.012), cord);
    vane.position.y = 0.1;
    arrow.add(shaft, head, vane);
    const a = new THREE4.Vector3(), b = new THREE4.Vector3();
    const lay2 = (m, z2, y2) => {
      a.set(0, back2, z2);
      b.set(0, y2, 0);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.z = a.distanceTo(b);
      m.rotation.x = Math.atan2(a.y - b.y, b.z - a.z);
    };
    const set = (pull, laid) => {
      const y2 = back2 - 0.4 * pull;
      lay2(up, tip, y2);
      lay2(low, -tip, y2);
      arrow.visible = laid;
      arrow.position.y = y2;
      return -y2;
    };
    set(0, false);
    return set;
  }
  const clear2 = (slot) => {
    for (const g of on2[slot]?.groups || []) {
      g.parent?.remove(g);
      g.traverse((o) => o.geometry?.dispose());
    }
    delete on2[slot];
  };
  return {
    sockets: at,
    /** What each slot shows now: { slot: look id } (for the tests and the page check). */
    shown: () => Object.fromEntries(Object.entries(on2).map(([k, v]) => [k, v.show])),
    /** Puts on what is worn ({ weapon, body?, charm? }: looks from looks.js wornLooks); what did not change stays. */
    wear(worn, drawing, fit) {
      for (const slot of /* @__PURE__ */ new Set([...Object.keys(on2), ...Object.keys(worn)])) {
        const L = worn[slot];
        const key = L ? `${drawing || ""}:${L.id}:${L.grip2 || 0}:${L.sheath || ""}:${L.socket}:${L.trim || ""}:${L.tint || ""}:${L.tier ?? ""}:${JSON.stringify(L.parts)}` : null;
        if (on2[slot]?.key === key && on2[slot].fit === fit) continue;
        const sameEdge = slot === "weapon" && L && on2[slot]?.parts === JSON.stringify(L.parts) ? rig.edge : null;
        clear2(slot);
        if (slot === "weapon") {
          rig.grip2 = 0;
          rig.edge = null;
          rig.bow = null;
          rig.hold = null;
        }
        if (!L) continue;
        if (slot === "weapon") {
          rig.edge = sameEdge || bladeEnds(L.parts);
          const a = build(L, drawing), b = lay(build(L, drawing), L.lie);
          rig.hold = L.hold || null;
          (L.socket === "fist" ? fist : hand).add(a);
          if (L.string) rig.bow = stringed(a, L.string);
          if (L.sheath === "hip") hip.add(b);
          else {
            fit?.(b, "back");
            back.add(b);
          }
          on2[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, parts: JSON.stringify(L.parts), groups: [a, b] };
          rig.grip2 = L.grip2 || 0;
        } else if (slot === "off") {
          const a = build(L, drawing), b = build(L, drawing);
          arm.add(a);
          fit?.(b, "back");
          slung.add(b);
          on2[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, groups: [a, b] };
        } else {
          const g = build(L, drawing);
          fit?.(g, L.socket);
          at[L.socket].add(g);
          on2[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, groups: [g] };
        }
      }
    }
  };
}

// src/act/preview.js
var canvas = document.getElementById("view");
var say = document.getElementById("say");
var tags = document.getElementById("tags");
var renderer = new THREE5.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
var scene = new THREE5.Scene();
scene.background = new THREE5.Color("#eef0f4");
scene.add(new THREE5.HemisphereLight("#ffffff", "#b9bcc6", 2.2));
var sun = new THREE5.DirectionalLight("#ffffff", 1.6);
sun.position.set(2, 4, 3);
scene.add(sun);
var floor = new THREE5.Mesh(new THREE5.CircleGeometry(3, 48), new THREE5.MeshLambertMaterial({ color: "#dfe2e8" }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
var grid = new THREE5.GridHelper(6, 12, "#c4c8d2", "#d3d6de");
grid.position.y = 2e-3;
scene.add(grid);
var camera = new THREE5.PerspectiveCamera(32, 1, 0.05, 50);
var view = { yaw: -0.6, pitch: 0.12, dist: 4.2 };
var lib = loadLibrary(await (await fetch(published("anim/ual.json"))).json());
var figs = [];
var now = null;
var t = 0;
function clear() {
  for (const f of figs) {
    scene.remove(f.root);
    f.root.traverse((o) => {
      o.geometry?.dispose();
    });
  }
  figs = [];
  tags.textContent = "";
}
var tag = (text) => {
  const s = document.createElement("span");
  s.textContent = text;
  tags.append(s);
};
function show(s) {
  clear();
  now = s;
  t = 0;
  if (!s) {
    say.textContent = "\u9009\u4E00\u9879\u52A8\u4F5C\u6216\u8005\u88C5\u5907\uFF0C\u8FD9\u91CC\u7ED9\u4F60\u770B";
    return;
  }
  if (s.kind === "clip") {
    if (!lib.clips[s.clip]) {
      say.innerHTML = `<b>\u52A8\u4F5C\u5E93\u91CC\u6CA1\u6709\u300C${s.clip}\u300D</b>`;
      return;
    }
    figs.push(createFigure(lib, { weapon: null }));
    scene.add(figs[0].root);
    say.innerHTML = `<b>${s.name || s.clip}</b><span>${s.clip} \xB7 ${lib.clips[s.clip].dur.toFixed(2)} \u79D2\uFF0C\u5FAA\u73AF\u653E</span>`;
  } else if (s.kind === "look") {
    const L = s.look;
    const hand = L.socket === "hand";
    for (const held of hand ? [true, false] : [true]) {
      const f = createFigure(lib, { weapon: null });
      dressFigure(f.rig).wear(hand ? { weapon: L } : { body: L });
      f.held = held;
      f.root.position.x = hand ? held ? -0.55 : 0.55 : 0;
      scene.add(f.root);
      figs.push(f);
    }
    if (hand) {
      tag("\u62FF\u5728\u624B\u91CC");
      tag(L.sheath === "hip" ? "\u6536\u8D77\u6765\uFF1A\u8170\u4E0A" : "\u6536\u8D77\u6765\uFF1A\u80CC\u4E0A");
    }
    say.innerHTML = `<b>${L.name || L.id}</b><span>${L.parts.length} \u5757\u65B9\u5757${hand ? "" : `\uFF0C\u6302\u5728${{ chest: "\u80F8\u524D", hip: "\u8170\u4E0A", back: "\u80CC\u4E0A" }[L.socket] || L.socket}`}</span>`;
  }
}
function frame(dt) {
  t += dt;
  for (const f of figs) {
    if (now?.kind === "clip") f.showClip(now.clip, t % lib.clips[now.clip].dur);
    else {
      f.showClip(f.held ? "Sword_Idle" : "Idle_Loop", t % 2);
      if (!f.held && f.rig.inHand) {
        f.rig.inHand.visible = false;
        const hip = now.look.sheath === "hip";
        f.rig.onBack.visible = !hip;
        if (f.rig.onHip) f.rig.onHip.visible = hip;
      }
    }
  }
  const tx = 0;
  const ty = 0.95;
  camera.position.set(tx + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, ty + Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
  camera.lookAt(tx, ty, 0);
}
function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  view.dist = camera.aspect < 0.8 ? 5.4 : 4.2;
}
addEventListener("resize", resize);
resize();
var drag = null;
canvas.addEventListener("pointerdown", (e) => {
  drag = [e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  view.yaw -= (e.clientX - drag[0]) * 0.01;
  view.pitch = Math.max(-0.2, Math.min(0.9, view.pitch + (e.clientY - drag[1]) * 6e-3));
  drag = [e.clientX, e.clientY];
});
canvas.addEventListener("pointerup", () => {
  drag = null;
});
addEventListener("message", (e) => {
  if (e.data?.glf === "preview") show(e.data.show || null);
});
var q = new URLSearchParams(location.hash.slice(1));
if (q.get("clip")) show({ kind: "clip", clip: q.get("clip") });
else if (q.get("look") && LOOKS[q.get("look")]) show({ kind: "look", look: { id: q.get("look"), ...LOOKS[q.get("look")] } });
else show(null);
var last = performance.now();
renderer.setAnimationLoop((ms) => {
  frame(Math.min(0.05, (ms - last) / 1e3));
  last = ms;
  renderer.render(scene, camera);
});
window.__preview = { show, shown: () => ({ figs: figs.length, now, inHand: figs.map((f) => !!f.rig.inHand?.visible) }) };
parent?.postMessage({ glf: "preview-ready" }, "*");
