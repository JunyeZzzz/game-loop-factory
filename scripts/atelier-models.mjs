// Original summer expedition kit. Rest coordinates in metres, +Z faces forward.
// Each named node is a rigid part. Merge the inlays, seams and fittings into its vertex colours.
import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function expedition(edition = null) {
  let seed = 97;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const scene = new T.Scene(), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  const sides = [-1, 1], tau = Math.PI * 2;
  const parts = [];
  function finish(name) {
    const m = new T.Mesh(mergeVertices(mergeGeometries(parts.splice(0)), 0.00001), mat);
    m.name = name; scene.add(m);
  }
  function paint(g, hex, x, y, z, rx = 0, ry = 0, rz = 0) {
    g.deleteAttribute('uv');
    if (g.index) g = g.toNonIndexed();
    const rgb = [], c = new T.Color(edition?.palette[hex] ?? hex);
    g.computeBoundingBox();
    const p = g.attributes.position, lo = g.boundingBox.min.y, h = g.boundingBox.max.y - lo || 1;
    for (let i = 0; i < p.count; i++) {
      const k = 0.69 + 0.42 * (p.getY(i) - lo) / h;
      rgb.push(k * c.r, k * c.g, (k * 0.82 + 0.18) * c.b);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
    parts.push(g);
  }
  const oval = (c, x, y, z, a, b, d, ...r) => paint(new T.SphereGeometry(1, 10, 7).scale(a, b, d), c, x, y, z, ...r);
  const block = (c, x, y, z, a, b, d, ...r) => paint(new T.BoxGeometry(a, b, d), c, x, y, z, ...r);
  const soft = (c, x, y, z, a, b, d, ...r) => paint(new RoundedBoxGeometry(a, b, d, 1, 0.04), c, x, y, z, ...r);
  const band = (c, x, y, z, top, bottom, h, depth = 1, ...r) =>
    paint(new T.CylinderGeometry(top, bottom, h, 14).scale(1, 1, depth), c, x, y, z, ...r);
  const build = { paint, block, oval, soft, band, sides, finish };
  const gold = '#ffbf4c', ink = '#23263c', leather = '#813c27', edge = '#4e2330', wool = '#fff2c4';
  const red = '#fc4022', sea = '#108b88', teal = '#135364', yellow = '#ffae26';
  // A little hiking cap, layered locks, stitched brim, a two-leaf sprout and a feather brooch.
  oval('#f8ad76', 0, 0.105, 0.036, 0.2, 0.183, 0.19);
  oval(edge, 0, 0.104, -0.052, 0.222, 0.224, 0.195);
  for (const s of sides) {
    oval(ink, s * 0.079, 0.104, 0.207, 0.023, 0.038, 0.013);
    oval(wool, s * 0.079 - 0.004, 0.121, 0.219, 0.008, 0.01, 0.006);
    oval('#f18162', s * 0.124, 0.061, 0.173, 0.036, 0.016, 0.012, 0, s * 0.68);
    oval(leather, s * 0.172, 0.124, 0.107, 0.052, 0.134, 0.067, 0.1, 0, s * 0.22);
    oval('#743126', s * 0.072, 0.223, 0.169, 0.128, 0.069, 0.063, 0, 0, -s * 0.45);
  }
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.39;
    oval(i % 2 ? '#68262a' : '#793126', Math.sin(a) * 0.168, 0.066, -0.046 - Math.cos(a) * 0.135,
      0.074, 0.143 - 0.026 * (i % 2), 0.084, 0.22, -a, -0.2);
  }
  if (edition) edition.hat(build);
  else {
    oval('#094b55', 0, 0.254, 0.061, 0.317, 0.039, 0.324, 0.06, 0, -0.09);
    oval(gold, 0, 0.268, 0.061, 0.319, 0.032, 0.321, 0.06, 0, -0.09);
    oval(sea, 0.015, 0.308, -0.018, 0.289, 0.142, 0.304, -0.18, 0, -0.12);
    band(teal, 0, 0.267, -0.009, 0.269, 0.259, 0.066, 1.04, 0.03, 0, -0.09);
    oval(gold, 0.043, 0.446, -0.028, 0.04, 0.023, 0.04);
    oval('#73bf3f', 0.126, 0.512, -0.03, 0.107, 0.044, 0.057, 0, 0, 0.55);
    oval('#c7ee64', -0.014, 0.533, -0.027, 0.099, 0.041, 0.04, 0, 0, -0.92);
    for (const i of [0, 1]) oval(i ? gold : wool, -0.255 - i * 0.049, 0.411 - i * 0.05, -0.083, 0.04, 0.138, 0.018, -0.3, 0, 0.47 + i * 0.34);
    for (const [r, col] of [[0.059, edge], [0.05, gold], [0.031, red]]) {
      oval(col, -0.214, 0.301, -0.172 + r * 0.53, r, r, 0.025, 0, 0.44);
    }
  }
  finish('Head');

  band('#ab2822', 0, -0.028, 0, 0.259, 0.271, 0.127, 0.91);
  oval(red, 0, 0.013, -0.016, 0.285, 0.094, 0.274, -0.075, 0, 0.15);
  oval('#ff6234', 0.181, -0.044, -0.18, 0.096, 0.075, 0.091);
  for (const i of [0, 1]) {
    const a = 0.54 + 0.41 * i;
    soft(i ? '#c82926' : red, 0.298 + 0.035 * i, -0.195 + 0.052 * i, -0.238, 0.104, 0.419, 0.054, 0.26, 0, a);
    block(gold, 0.378 + i * 0.079, -0.328 + i * 0.094, -0.278, 0.106, 0.024, 0.061, 0.26, 0, a);
  }
  finish('neck_01');
  band(yellow, 0, 0, 0.003, 0.211, 0.215, 0.37, 0.75);
  oval('#f78825', 0, 0.04, -0.075, 0.289, 0.128, 0.204);
  // Frame, rolled blanket, lid, leather strips and diamond clasp.
  soft(edge, 0, -0.031, -0.205, 0.361, 0.364, 0.192);
  soft('#b9612d', 0, -0.035, -0.219, 0.35, 0.328, 0.189);
  soft('#d47c32', 0, -0.089, -0.313, 0.273, 0.153, 0.063);
  soft(leather, 0, 0.038, -0.301, 0.357, 0.132, 0.093);
  band('#66c4b4', 0, 0.142, -0.226, 0.072, 0.072, 0.452, 1, 0, 0, Math.PI / 2);
  for (const s of sides) {
    band(edge, s * 0.12, 0.142, -0.226, 0.076, 0.076, 0.039, 1, 0, 0, Math.PI / 2);
    block(edge, s * 0.12, 0.01, -0.348, 0.036, 0.149, 0.019);
    block(gold, s * 0.12, 0.015, -0.358, 0.044, 0.035, 0.011);
    block(leather, s * 0.13, 0.036, 0.114, 0.045, 0.302, 0.028, 0.03, 0, s * -0.18);
  }
  block(gold, 0, 0.009, -0.363, 0.072, 0.072, 0.017, 0, 0, 0.785);
  block(teal, 0, 0.009, -0.375, 0.038, 0.038, 0.012, 0, 0, 0.785);
  edition?.pack(build);
  finish('spine_03');
  band(yellow, 0, -0.038, 0.01, 0.197, 0.248, 0.349, 0.746);
  band(edge, 0, 0.018, 0.009, 0.222, 0.226, 0.062, 0.78);
  band('#f37b1c', 0, -0.191, 0.01, 0.252, 0.26, 0.04, 0.75);
  soft(leather, -0.218, -0.034, 0, 0.096, 0.124, 0.153);
  finish('spine_01');
  oval(ink, 0, 0, 0.042, 0.2, 0.141, 0.141); finish('pelvis');
  for (const s of sides) {
    const side = s > 0 ? 'l' : 'r';
    oval(yellow, s * 0.139, 0, 0, 0.225, 0.111, 0.105); finish('upperarm_' + side);
    oval('#f89028', s * 0.086, 0, 0, 0.154, 0.087, 0.091);
    for (const [p, r, w, c] of [[0.19, 0.085, 0.112, teal], [0.218, 0.09, 0.025, gold], [0.259, 0.071, 0.07, edge]])
      band(c, p * s, 0, 0, r, r, w, 1, 0, 0, Math.PI / 2);
    finish('lowerarm_' + side);
    oval(leather, s * 0.068, 0, 0, 0.107, 0.069, 0.08); oval(edge, s * 0.042, 0, 0.067, 0.048, 0.041, 0.039);
    finish('hand_' + side);
    band('#254565', 0, -0.183, 0, 0.106, 0.08, 0.446);
    oval(ink, 0, -0.29, 0, 0.102, 0.121, 0.106); finish('thigh_' + side);
    band(ink, 0, -0.093, 0, 0.079, 0.071, 0.27);
    for (const [y, a, b, h, c] of [[-0.27, 0.097, 0.077, 0.303, leather], [-0.123, 0.111, 0.106, 0.08, edge],
      [-0.08, 0.1, 0.113, 0.032, wool], [-0.321, 0.09, 0.095, 0.045, edge], [-0.155, 0.11, 0.113, 0.014, gold]])
      band(c, 0, y, 0, a, b, h);
    finish('calf_' + side);
    oval('#723123', 0, 0, 0.047, 0.098, 0.087, 0.153);
    soft(ink, 0, -0.075, 0.034, 0.191, 0.056, 0.234); finish('foot_' + side);
    oval(leather, 0, 0.058, 0.015, 0.099, 0.065, 0.1);
    soft(ink, 0, 0.016, 0.043, 0.184, 0.058, 0.112); finish('ball_' + side);
  }

  // Tiled eaves with an attic, timber bracing and a little stove pipe, for a 6 x 4 house.
  const beam = '#552a2a';
  block(beam, 0, 0.08, 0, 6.9, 0.28, 4.94);
  for (let j = 0; j < 6; j++) {
    const z = (j + 0.5) * 0.43;
    block(beam, 0, 1.51 - z * 0.52, 0, 6.3, 0.38, z * 2);
    for (const s of sides) {
      for (let i = 0; i < 12; i++) {
        const x = (i - 5.5) * 0.59;
        block(['#a53226', '#bf3824', '#dc4b2b', '#e35324'][Math.floor(rand() * 4)],
          x, 1.64 - z * 0.58 + 0.013 * x * x, s * z, 0.589, 0.22, 0.576, s * 0.49);
      }
      block('#763424', s * 3.55, 1.79 - z * 0.58, 0, 0.18, 0.28, z * 2);
    }
  }
  block('#78252a', 0, 1.867, 0, 7.42, 0.26, 0.34);
  for (const s of sides) {
    for (const a of sides) block(gold, s * 3.52, 0.96, a * 1.32, 0.29, 0.095, 3.16, a * 0.55);
    band('#663f39', s * 3.55, 0.82, 0, 0.613, 0.613, 0.31, 1, 0, 0, 1.571);
    band('#ffd37b', s * 3.56, 0.82, 0, 0.448, 0.448, 0.332, 1, 0, 0, 1.571);
    for (const ang of [0, 1.571]) block(beam, s * 3.74, 0.82, 0, 0.09, 1, 0.093, ang);
  }
  if (edition) edition.roof(build);
  else {
    block('#764038', 1.86, 1.71, 0.78, 0.65, 2, 0.68);
    for (let n = 0; n < 3; n++) block(n ? '#c06238' : beam, 1.86, 2.62 - n * 0.29, 0.78, 0.86, 0.16, 0.86);
  }
  finish('eaves');
  edition?.spinner(build);

  // A panel fits an individual wall segment. No piece bridges an opening.
  block('#ffdeb0', 0, 0, 0, 2, 3.95, 0.36);
  for (const s of sides) {
    for (const b of sides) {
      block(beam, s * 0.926, 0, b * 0.152, 0.151, 4.02, 0.135);
      block(beam, 0, s * 1.6, b * 0.16, 2.04, 0.235, 0.127);
    }
    block(beam, 0, 0.05, s * 0.183, 1.25, 1.64, 0.14);
    block('#ffb44b', 0, 0.05, s * 0.257, 1.005, 1.36, 0.031);
    block(beam, 0, 0.07, s * 0.296, 0.111, 1.54, 0.085);
    block(beam, 0, 0.07, s * 0.296, 1.27, 0.109, 0.085);
    block('#ac4830', 0, 0.97, s * 0.323, 1.46, 0.16, 0.47, s * 0.34);
    block(leather, 0, -0.767, s * 0.262, 1.48, 0.18, 0.31);
  }
  edition?.shutters(build);
  finish('panel');

  // A wind chime with a knotted streamer.
  band(beam, 0, -0.19, 0, 0.21, 0.182, 0.59);
  band(gold, 0, -0.33, 0, 0.235, 0.244, 0.105);
  band(teal, 0, 0.02, 0, 0.34, 0.4, 0.124);
  oval('#ff5b2c', 0, 0.354, 0, 0.428, 0.388, 0.428);
  for (let i = 0; i < 8; i++) {
    const a = tau * i / 8;
    oval('#ffe882', 0.386 * Math.cos(a), 0.355, 0.386 * Math.sin(a), 0.056, 0.219, 0.054);
  }
  for (const y of [0.103, 0.615]) band(gold, 0, y, 0, 0.359, 0.359, 0.064);
  band(ink, 0, 0.719, 0, 0.59, 0.6, 0.093);
  band(sea, 0, 0.841, 0, 0.255, 0.624, 0.185);
  band(teal, 0, 1.021, 0, 0.077, 0.313, 0.224);
  oval(gold, 0, 1.17, 0, 0.111, 0.153, 0.111);
  for (const s of sides) {
    band(gold, 0.516 * s, 0.173, 0, 0.023, 0.022, 1.052);
    oval(yellow, s * 0.516, -0.231, 0, 0.074, 0.103, 0.074);
    band(red, 0.516 * s, -0.573, 0, 0.043, 0.083, 0.493);
  }
  finish('lantern');

  // Two independent pivots for the box and its moving lid. Unit frame, hinge on the back edge.
  soft(edge, 0, 0.34, 0, 1, 0.68, 0.98);
  for (let i = 0; i < 4; i++) soft(i % 2 ? '#aa4c1e' : '#bc562b', 0, 0.119 + i * 0.148, 0, 0.98, 0.143, 1.019);
  for (const s of sides) {
    block(ink, s * 0.374, 0.341, 0, 0.144, 0.663, 1.03);
    block(gold, s * 0.374, 0.342, 0, 0.068, 0.682, 1.046);
  }
  for (const y of [0.08, 0.651]) block(gold, 0, y, 0, 1.04, 0.069, 1.05);
  for (const z of [-0.538, 0.538]) {
    block(gold, 0, 0.531, z, 0.205, 0.218, 0.058, 0, 0, 0.785);
    block(sea, 0, 0.531, z * 1.057, 0.117, 0.132, 0.039, 0, 0, 0.785);
  }
  finish('trunk');
  const arch = (x, width, r, c) => {
    const g = new T.CylinderGeometry(r, r, width, 10, 1, false, 0, Math.PI);
    paint(g.scale(0.64, 1, 1), c, x, 0, 0.5, 0, 0, Math.PI / 2);
  };
  arch(0, 1.01, 0.508, '#ab4323');
  for (const s of sides) {
    arch(s * 0.374, 0.145, 0.519, ink);
    arch(s * 0.374, 0.069, 0.529, gold);
  }
  block('#ffdf84', 0, 0.04, 0.5, 1.05, 0.068, 1.063);
  finish('lid');

  // Residents share the movement library. A fitted bonnet and apron distinguish them from travellers.
  oval('#ffbc83', 0, 0.103, 0.04, 0.196, 0.182, 0.196);
  oval('#462334', 0, 0.12, -0.042, 0.215, 0.218, 0.204);
  for (const s of sides) {
    oval(ink, s * 0.084, 0.102, 0.217, 0.021, 0.034, 0.014);
    oval(wool, s * 0.084 - 0.004, 0.116, 0.23, 0.009, 0.009, 0.005);
    oval('#ec6b55', s * 0.128, 0.052, 0.174, 0.036, 0.014, 0.013, 0, s * 0.65);
    oval('#492338', s * 0.181, 0.111, 0.115, 0.052, 0.136, 0.084, 0, 0, s * 0.25);
    oval('#713632', s * 0.083, 0.22, 0.179, 0.123, 0.053, 0.056, 0, 0, -s * 0.37);
    oval(gold, s * 0.206, 0.002, 0.056, 0.022, 0.038, 0.025);
  }
  oval(wool, 0, 0.263, -0.06, 0.259, 0.151, 0.275, -0.32);
  oval('#fff7e2', 0, 0.247, 0.008, 0.252, 0.059, 0.257);
  oval(ink, 0, 0.118, -0.246, 0.125, 0.121, 0.11);
  finish('resident_Head');
  band('#eef1df', 0, -0.017, 0, 0.226, 0.214, 0.393, 0.81);
  soft(teal, 0, -0.061, 0.141, 0.262, 0.268, 0.076);
  for (const s of sides) block(sea, s * 0.104, 0.035, 0.136, 0.055, 0.255, 0.046);
  block(gold, 0, 0.024, 0.193, 0.06, 0.07, 0.016, 0, 0, 0.79);
  finish('resident_spine_03');
  band(teal, 0, -0.068, 0.01, 0.2, 0.32, 0.491, 0.809);
  band(sea, 0, -0.297, 0.01, 0.319, 0.329, 0.06, 0.816);
  band(gold, 0, -0.26, 0.01, 0.312, 0.316, 0.019, 0.815);
  finish('resident_spine_01');
  band(wool, 0, -0.017, 0.01, 0.145, 0.237, 0.138, 0.88);
  finish('resident_neck_01');

  // Unit-sized individual props. A stack is still placed from its original part transforms.
  band('#a25027', 0, 0.25, 0, 0.497, 0.428, 0.5);
  band('#b65f2c', 0, 0.75, 0, 0.428, 0.497, 0.5);
  for (const y of [0.08, 0.265, 0.736, 0.928]) {
    const r = 0.51 - Math.abs(0.5 - y) * 0.132;
    band(ink, 0, y, 0, r, r, 0.087);
    band('#a28f73', 0, y + 0.029, 0, r + 0.008, r + 0.008, 0.016);
  }
  band('#e0904a', 0, 1, 0, 0.389, 0.387, 0.027);
  finish('cask');
  block('#a45728', 0, 0.5, 0, 0.953, 0.951, 0.953);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    block('#d18742', Math.sin(a) * 0.477, 0.5, Math.cos(a) * 0.477, 0.131, 1.22, 0.062, 0, a, Math.PI / 4);
    for (const s of sides) {
      block('#e49b4e', Math.sin(a) * 0.47, 0.5 + s * 0.438, Math.cos(a) * 0.47, 1.027, 0.121, 0.094, 0, a);
      if (i < 2) block('#854326', (i ? 1 : -1) * 0.441, 0.5, s * 0.439, 0.118, 1, 0.118);
    }
  }
  finish('crate');
  band('#713221', 0, 1.23, 0, 0.094, 0.129, 2.46);
  for (const y of [0.16, 0.36, 1.98, 2.23]) band(y < 0.2 ? ink : gold, 0, y, 0, 0.145, 0.166, y < 0.2 ? 0.32 : 0.085);
  finish('post');
  for (const y of [0.28, 0.755]) block('#a55e31', 0, y, 0, 4, 0.209, 0.124);
  for (const x of [-1.85, 0, 1.85]) {
    block('#683822', x, 0.49, -0.08, 0.22, 1.012, 0.226);
    block('#d69642', x, 0.954, -0.08, 0.276, 0.097, 0.267);
  }
  finish('rail');
  block('#542b25', 0, 0.452, 0, 1.634, 0.16, 2.615);
  for (const s of sides) {
    for (const y of [0.625, 0.856, 1.086]) {
      block('#ad672e', 0.762 * s, y, 0, 0.09, 0.204, 2.61);
      block('#bc7934', 0, y, 1.27 * s, 1.433, 0.204, 0.076);
    }
    for (const j of sides) block(beam, 0.791 * s, 0.781, j * 1.107, 0.125, 0.956, 0.146);
    band(ink, s * 0.901, 0.403, 0, 0.398, 0.398, 0.144, 1, 0, 0, 1.571);
    band(leather, s * 0.901, 0.403, 0, 0.317, 0.317, 0.158, 1, 0, 0, 1.571);
    band(gold, s * 0.901, 0.403, 0, 0.109, 0.109, 0.222, 1, 0, 0, 1.571);
  }
  finish('wagon');
  paint(new RoundedBoxGeometry(1, 1.1, 1, 1, 0.22), '#6b8090', 0, 0.409, 0);
  for (let j = 0; j < 9; j++) {
    const x = 0.318 * Math.cos(j * 2.4), z = 0.327 * Math.sin(j * 2.4);
    paint(new T.DodecahedronGeometry(1).scale(0.178, 0.114, 0.17), j % 3 ? '#678b52' : '#83ab42', x, 0.881, z);
  }
  finish('boulder');
  for (let j = 0; j < 12; j++) {
    const a = j * 2.4, x = 0.307 * Math.cos(a), z = 0.316 * Math.sin(a);
    const r = 0.17 + 0.057 * (j % 2);
    paint(new T.DodecahedronGeometry(1).scale(r, 0.381, r), j % 2 ? '#36833b' : '#65a52a', x, 0.352 + j * 0.014, z);
    paint(new T.OctahedronGeometry(1).scale(0.139, 0.218, 0.084), '#bcde32', x, 0.72, z, 0, -a, -0.59);
  }
  paint(new T.DodecahedronGeometry(1).scale(0.35, 0.436, 0.366), '#88c739', 0, 0.568, 0);
  finish('thicket');

  // Branches and overlapping fans in a single mesh, billowing contour against the sky.
  band(beam, 0, 0.24, 0, 0.036, 0.071, 0.55);
  for (let i = 0; i < 7; i++) {
    const a = 2.4 * i;
    band(leather, 0.09 * Math.cos(a), 0.367 + i * 0.033, -0.09 * Math.sin(a), 0.019, 0.034, 0.345, 1, 0, a, -0.824);
  }
  function crown(palette, y) {
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4, h = i / 24, r = 0.298 * Math.sqrt(1 - h) * (0.72 + 0.35 * rand());
      const size = 0.128 + rand() * 0.107;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      const c = palette[Math.floor(h * 4)];
      paint(new T.DodecahedronGeometry(1).scale(size, size * 0.83, size * 0.96), c, x, y + h * 0.435, z, 0, a, -0.266);
      for (let j = 0; j < 2; j++) {
        const dx = Math.cos(a + j * 0.5), dz = Math.sin(a + j * 0.5);
        paint(new T.OctahedronGeometry(1).scale(0.084, 0.034, 0.038), palette[Math.floor(h * 4) + 1],
          x + size * dx, y + h * 0.435 + 0.063 * j, z + size * dz, 0, -a - j * 0.5, 0.48);
      }
    }
  }
  crown(['#0f5e57', '#198254', '#58a937', '#94cd3a', '#cde256'], 0.423);
  finish('broadleaf');
  crown(['#aa2922', '#e9461b', '#ff772a', '#ffa627', '#ffe052'], 0.11);
  finish('maple');
  return scene;
}
