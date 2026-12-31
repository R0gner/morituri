/**
 * Makes a .glb smaller without a change that is seen, and still a usual one: KHR_mesh_quantization, which three.js reads by itself.
 * art/build.mjs does it with every model. By hand: node art/pack.mjs in.glb out.glb
 *
 *   places    steps of a fraction of a millimetre in 16 bits. The node of the shape brings them back, or the matrices of the joints.
 *   normals   8 bits for each number, colours and weights as well. The weights of a corner are together exactly one.
 *   corners   nobody can tell apart are there once
 *   poses     (shape keys) go through the same steps, as the difference to the shape itself.
 *             Without normals: whoever loads them works those out (src/view/models.ts)
 *   pictures  stay as they are, their places take 16 bits
 *   triangles stand beside the last ones: that is quicker to draw, and the file is packed better on its way
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Metres of a place, and how alike two corners at one place are: the cosine between their normals, and the parts of 255 of their colours */
const STEP = 0.0002, SAME = { normal: 0.985, color: 6 };
/** Numbers of 8 bits that are multiples of this are packed better: of a normal, of a weight */
const FINE = { normal: 2, weight: 5 };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, READS = { 5121: ['getUint8', 1, 255], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const PACKED = 'KHR_mesh_quantization';

export function pack(file) {
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength), long = data.getUint32(12, true), json = JSON.parse(file.subarray(20, 20 + long).toString()), start = 28 + long;
  if (json.extensionsUsed?.includes(PACKED)) return { file, before: 0, after: 0 };
  const read = (index) => {
    const { componentType, type, count, normalized, bufferView, byteOffset = 0 } = json.accessors[index], view = json.bufferViews[bufferView], [get, bytes, most] = READS[componentType], n = SIZES[type];
    const from = start + (view.byteOffset ?? 0) + byteOffset, stride = view.byteStride ?? bytes * n;
    return Array.from({ length: count }, (_, i) => Array.from({ length: n }, (_, k) => data[get](from + i * stride + k * bytes, true) / (normalized ? most : 1)));
  };
  const chunks = [], views = [], accessors = [];
  let end = 0, before = 0, after = 0;
  const put = (array, componentType, type, more, view = {}) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), gap = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: end, byteLength: bytes.length, ...view });
    chunks.push(bytes, Buffer.alloc(gap));
    end += bytes.length + gap;
    return accessors.push({ bufferView: views.length - 1, componentType, type, ...more }) - 1;
  };
  // Skin and hair at the same place hang on the same joints in the same way, or there is a gap between them when they move
  const hung = new Map(), hanging = (place, now) => {
    const key = place.join(), there = hung.get(key) ?? [], of = (h, joint) => h.weights.reduce((n, w, k) => n + (h.joints[k] === joint ? w : 0), 0);
    const same = there.find((h) => [...h.joints, ...now.joints].every((joint) => Math.abs(of(h, joint) - of(now, joint)) <= 4 * FINE.weight));
    if (!same) hung.set(key, [...there, now]);
    return same ?? now;
  };
  const lows = json.meshes.map(({ primitives }) => {
    const all = primitives.map((p) => read(p.attributes.POSITION));
    return [0, 1, 2].map((k) => all.reduce((low, at) => at.reduce((m, v) => Math.min(m, v[k]), low), Infinity));
  });
  const meshes = json.meshes.map((mesh, m) => ({ ...mesh, primitives: mesh.primitives.map(({ attributes: a, indices, targets = [], ...rest }) => {
    const at = read(a.POSITION), normal = outwards(at.map((p) => p.map((v, k) => Math.round((v - lows[m][k]) / STEP))), read(a.NORMAL), read(indices).flat()), color = a.COLOR_0 === undefined ? null : read(a.COLOR_0), joints = a.JOINTS_0 === undefined ? null : read(a.JOINTS_0), weights = joints && read(a.WEIGHTS_0), uv = a.TEXCOORD_0 === undefined ? null : read(a.TEXCOORD_0);
    const poses = targets.map((t) => read(t.POSITION));
    const corner = (i) => {
      const place = at[i].map((v, k) => Math.round((v - lows[m][k]) / STEP)), hangs = joints ? hanging(place, whole(joints[i], weights[i])) : { joints: [], weights: [] };
      return { at: place, normal: small(normal[i]), poses: poses.map((p) => p[i].map((v, k) => Math.round((at[i][k] + v - lows[m][k]) / STEP) - place[k])), color: color ? color[i].slice(0, 3).map((v) => Math.round(v * 255)) : [], uv: uv ? uv[i].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 65535)) : [], ...hangs };
    };
    const { corners, order } = fewer(read(indices).flat(), corner), count = corners.length;
    before += at.length;
    after += count;
    const rows = (which, make, wide) => { const out = new make(count * wide); corners.forEach((c, i) => out.set(c[which], i * wide)); return out; };
    const side = (pick) => [0, 1, 2].map((k) => corners.reduce((v, c) => pick(v, c.at[k]), corners[0].at[k])), four = { byteStride: 4, target: 34962 };
    const attributes = { POSITION: put(rows('at', Uint16Array, 4), 5123, 'VEC3', { count, min: side(Math.min), max: side(Math.max) }, { byteStride: 8, target: 34962 }), NORMAL: put(rows('normal', Int8Array, 4), 5120, 'VEC3', { count, normalized: true }, four) };
    if (color) attributes.COLOR_0 = put(rows('color', Uint8Array, 4), 5121, 'VEC3', { count, normalized: true }, four);
    if (uv) attributes.TEXCOORD_0 = put(rows('uv', Uint16Array, 2), 5123, 'VEC2', { count, normalized: true }, four);
    if (joints) attributes.JOINTS_0 = put(rows('joints', Uint8Array, 4), 5121, 'VEC4', { count }, four);
    if (joints) attributes.WEIGHTS_0 = put(rows('weights', Uint8Array, 4), 5121, 'VEC4', { count, normalized: true }, four);
    const moved = targets.map((_, t) => {
      const row = new Int16Array(count * 4), end = (pick) => [0, 1, 2].map((k) => corners.reduce((v, c) => pick(v, c.poses[t][k]), corners[0].poses[t][k]));
      corners.forEach((c, i) => row.set(c.poses[t], i * 4));
      return { POSITION: put(row, 5122, 'VEC3', { count, min: end(Math.min), max: end(Math.max) }, { byteStride: 8, target: 34962 }) };
    });
    return { ...rest, ...(moved.length ? { targets: moved } : {}), attributes, indices: put(Uint16Array.from(order), 5123, 'SCALAR', { count: order.length }, { target: 34963 }) };
  }) }));
  const nodes = json.nodes.map((n) => ({ ...n }));
  // Without joints the shape gets a node of its own below the old one, whose children stay where they are
  for (const n of [...nodes]) if (n.mesh !== undefined && n.skin === undefined) {
    n.children = [...(n.children ?? []), nodes.push({ mesh: n.mesh, translation: lows[n.mesh], scale: [STEP, STEP, STEP] }) - 1];
    delete n.mesh;
  }
  const skins = json.skins?.map((skin, i) => {
    const low = lows[json.nodes.find((n) => n.skin === i).mesh], back = read(skin.inverseBindMatrices).map((m) => m.map((v, k) => (k < 12 ? v * STEP : v + low.reduce((sum, l, c) => sum + m[c * 4 + k - 12] * l, 0))));
    return { ...skin, inverseBindMatrices: put(Float32Array.from(back.flat()), 5126, 'MAT4', { count: back.length }) };
  });
  const images = json.images?.map((image) => {
    const { byteOffset = 0, byteLength } = json.bufferViews[image.bufferView], bytes = file.subarray(start + byteOffset, start + byteOffset + byteLength), gap = (4 - (byteLength % 4)) % 4;
    views.push({ buffer: 0, byteOffset: end, byteLength });
    chunks.push(bytes, Buffer.alloc(gap));
    end += byteLength + gap;
    return { ...image, bufferView: views.length - 1 };
  });
  const made = { ...json, extensionsUsed: [...(json.extensionsUsed ?? []), PACKED], extensionsRequired: [...(json.extensionsRequired ?? []), PACKED], nodes, meshes, ...(images ? { images } : {}), ...(skins ? { skins } : {}), accessors, bufferViews: views, buffers: [{ byteLength: end }] };
  const text = Buffer.from(JSON.stringify(made)), words = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]), body = Buffer.concat(chunks), head = Buffer.alloc(20), next = Buffer.alloc(8);
  [0x46546c67, 2, 28 + words.length + body.length, words.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  [body.length, 0x004e4942].forEach((v, i) => next.writeUInt32LE(v, i * 4));
  return { file: Buffer.concat([head, words, next, body]), before, after };
}

/** A normal in 8 bits. Never 128: that is -128 there, and the face is lit from behind */
const small = (normal) => { const far = Math.hypot(...normal) || 1; return normal.map((v) => Math.max(-126, Math.min(126, Math.round(((v / far) * 127) / FINE.normal) * FINE.normal))); };
/** Where triangles were taken away a corner may be left that looks away from every one it belongs to: it looks as they do together */
function outwards(at, normals, order) {
  const best = new Map();
  for (let i = 0; i < order.length; i += 3) {
    const own = order.slice(i, i + 3), [a, b, c] = own.map((n) => at[n]), u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...out);
    if (!long) continue;
    for (const n of own) {
      const known = best.get(n) ?? { fits: -1, sum: [0, 0, 0] }, normal = normals[n];
      best.set(n, { fits: Math.max(known.fits, normal.reduce((sum, w, k) => sum + w * out[k], 0) / (long * (Math.hypot(...normal) || 1))), sum: known.sum.map((w, k) => w + out[k]) });
    }
  }
  return normals.map((normal, n) => ((best.get(n)?.fits ?? 1) < -0.05 ? best.get(n).sum : normal));
}
/** Nobody sees a difference between two corners at the same place */
const alike = (a, b) => a.normal.reduce((sum, v, k) => sum + v * b.normal[k], 0) >= SAME.normal * Math.hypot(...a.normal) * Math.hypot(...b.normal) && a.color.every((v, k) => Math.abs(v - b.color[k]) <= SAME.color) && a.poses.every((p, t) => p.join() === b.poses[t].join()) && a.uv.every((v, k) => Math.abs(v - b.uv[k]) <= 2) && a.joints.join() === b.joints.join() && a.weights.join() === b.weights.join();
/** The corners that are left, numbered as the triangles need them */
function fewer(indices, corner) {
  const places = new Map(), all = [], known = new Map(), used = indices.map((i) => {
    if (known.has(i)) return known.get(i);
    const c = corner(i), key = c.at.join(), there = places.get(key) ?? [];
    let same = there.find((k) => alike(all[k], c));
    if (same === undefined) { same = all.push(c) - 1; there.push(same); }
    places.set(key, there);
    known.set(i, same);
    return same;
  });
  const corners = [], number = new Map(), order = inOrder(used).map((i) => { if (!number.has(i)) number.set(i, corners.push(all[i]) - 1); return number.get(i); });
  return { corners, order };
}
/** One triangle after the other, always one of those that need the corners of the last ones */
function inOrder(indices) {
  const count = indices.length / 3, uses = new Map(), done = new Uint8Array(count), out = [], recent = [];
  indices.forEach((v, i) => { if (!uses.has(v)) uses.set(v, []); uses.get(v).push(Math.floor(i / 3)); });
  const score = (t) => indices.slice(t * 3, t * 3 + 3).reduce((sum, v) => { const at = recent.lastIndexOf(v); return sum + (at < 0 ? 0 : 1 + at / 100) - uses.get(v).filter((o) => !done[o]).length * 0.02; }, 0);
  for (let next = 0, first = 0; out.length < indices.length; ) {
    const three = indices.slice(next * 3, next * 3 + 3);
    done[next] = 1;
    out.push(...three);
    recent.push(...three);
    recent.splice(0, Math.max(0, recent.length - 24));
    const near = [...new Set(recent.flatMap((v) => uses.get(v)))].filter((t) => !done[t]);
    while (first < count && done[first]) first++;
    next = near.length ? near.map((t) => [score(t), t]).reduce((a, b) => (b[0] > a[0] ? b : a))[1] : first;
  }
  return out;
}
/** In 255 parts, together all of them, the heaviest first. A joint without a part is 0. */
function whole(joints, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1, all = joints.map((joint, i) => ({ joint, part: Math.round(((weights[i] / sum) * 255) / FINE.weight) * FINE.weight })).sort((a, b) => b.part - a.part || a.joint - b.joint);
  all[0].part += 255 - all.reduce((n, { part }) => n + part, 0);
  return { joints: all.map(({ joint, part }) => (part ? joint : 0)), weights: all.map(({ part }) => part) };
}

/** The file takes its own place, or that of another one. What there is to say about it. */
export function packFile(from, to = from) {
  const was = readFileSync(from), { file, before, after } = pack(was);
  // It was packed before
  if (!before) return '';
  writeFileSync(to, file);
  return `MODEL ${to.split(/[\\/]/).pop()}: ${was.length} -> ${file.length} bytes, ${before} -> ${after} corners`;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(packFile(...process.argv.slice(2)));
