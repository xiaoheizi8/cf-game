import * as T from "three";

const cube = new T.BoxGeometry();
// Emit indexed, flat-shaded boxes directly into the final mesh. Building thousands
// of temporary BufferGeometries here was particularly expensive on entry.
export function bake(boxes, parts) {
  const count =
    boxes.length * 24 +
    parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const nIndex = boxes.length * 36 + count - boxes.length * 24;
  const idx = count > 65535 ? new Uint32Array(nIndex) : new Uint16Array(nIndex);
  const pos = new Float32Array(count * 3),
    norm = new Float32Array(count * 3),
    rgb = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  const euler = new T.Euler(),
    q = new T.Quaternion(),
    v = new T.Vector3(),
    c = new T.Color();
  const src = cube.attributes;
  let j = 0,
    offset = 0;
  for (const [x, y, z, w, h, d, color, rx, ry, rz] of boxes) {
    const rotate = rx || ry || rz;
    if (rotate) q.setFromEuler(euler.set(rx || 0, ry || 0, rz || 0, "ZYX"));
    c.set(color);
    uv.set(src.uv.array, offset * 2);
    for (let k = 0; k < 24; k++) {
      const i = (offset + k) * 3;
      v.fromBufferAttribute(src.position, k);
      v.x *= w;
      v.y *= h;
      v.z *= d;
      if (rotate) v.applyQuaternion(q);
      pos[i] = v.x + x;
      pos[i + 1] = v.y + y;
      pos[i + 2] = v.z + z;
      v.fromBufferAttribute(src.normal, k);
      if (rotate) v.applyQuaternion(q);
      v.toArray(norm, i);
      c.toArray(rgb, i);
    }
    for (let k = 0; k < 36; k++) idx[j++] = offset + cube.index.array[k];
    offset += 24;
  }
  for (const g of parts) {
    const { position, normal, color, uv: tex } = g.attributes;
    pos.set(position.array, offset * 3);
    norm.set(normal.array, offset * 3);
    rgb.set(color.array, offset * 3);
    uv.set(tex.array, offset * 2);
    for (let i = 0; i < position.count; i++) idx[j++] = offset++;
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(idx, 1));
  for (const [key, data, n] of [
    ["position", pos, 3],
    ["normal", norm, 3],
    ["color", rgb, 3],
    ["uv", uv, 2],
  ])
    geometry.setAttribute(key, new T.BufferAttribute(data, n));
  return geometry;
}
