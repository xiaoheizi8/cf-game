import * as T from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

// Build the suit directly in skeleton bind space. Every piece is merged into a single skinned draw.
export function surface(bones, parts) {
  function bind(bone, hex, points, indices, smooth = false) {
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geo.setIndex(indices);
    geo = toCreasedNormals(geo, smooth ? 1.35 : 0.47);
    const pos = geo.attributes.position,
      norm = geo.attributes.normal,
      n = pos.count;
    const rgb = new T.Float32BufferAttribute(new Float32Array(n * 3), 3);
    const idx = new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4);
    const wt = new T.Float32BufferAttribute(new Float32Array(n * 4), 4);
    const color = new T.Color(hex);
    const luminous = hex === 0x00ffee || hex === 0xff8e12 || hex === 0xcbff16;
    const index = bones.indexOf(bone);
    for (let j = 0; j < n; j++) {
      const y = pos.getY(j);
      const shade = luminous
        ? 1
        : Math.min(
            1,
            0.85 +
              0.14 * norm.getY(j) -
              0.19 * Math.exp(-Math.abs(y - 1.56) * 27) -
              0.13 * Math.exp(-Math.abs(y - 1.01) * 24),
          );
      rgb.setXYZ(j, color.r * shade, color.g * shade, color.b * shade);
      idx.setX(j, index);
      wt.setX(j, 1);
    }
    geo.setAttribute("color", rgb);
    geo.setAttribute("skinIndex", idx);
    geo.setAttribute("skinWeight", wt);
    parts.push(geo);
  }
  // Horizontal cross sections, bottom to top. Round for undersuits, chamfered for plates.
  function loft(bone, c, x, rows, segments = 8, round = false) {
    const data = [],
      faces = [],
      power = round ? 1 : 0.69;
    const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), power);
    rows.forEach(([y, w, d, z = 0, dx = 0], j) => {
      for (let i = 0; i < segments; i++) {
        const theta = ((i + 0.5) * Math.PI * 2) / segments;
        data.push(
          x + dx + w * curve(Math.sin(theta)),
          y,
          z - d * curve(Math.cos(theta)),
        );
        if (j) {
          const a = (j - 1) * segments + i,
            b = (j - 1) * segments + ((i + 1) % segments);
          faces.push(a, a + segments, b, b, a + segments, b + segments);
        }
      }
    });
    const end = (rows.length - 1) * segments;
    for (let i = 1; i < segments - 1; i++)
      faces.push(0, i, i + 1, end, end + i + 1, end + i);
    bind(bone, c, data, faces, round);
  }
  // Outlines are mirrored for the other side. Signed depth allows front and back plates.
  function plate(bone, c, side, z, depth, path, bevel = 0.12) {
    const n = path.length,
      points = [],
      indices = [];
    const xy = path.map(([x, y]) => [side * x, y]);
    let area = 0,
      cx = 0,
      cy = 0;
    for (let j = 0; j < n; j++) {
      const [x, y] = xy[j],
        [u, v] = xy[(j + 1) % n];
      area += x * v - u * y;
      cx += x / n;
      cy += y / n;
    }
    if (area * depth < 0) xy.reverse();
    const bands = bevel
      ? [
          [0, 1],
          [0.69, 1],
          [1, 1 - bevel],
        ]
      : [
          [0, 1],
          [1, 1],
        ];
    bands.forEach(([dist, f], i) => {
      xy.forEach(([x, y], j) => {
        points.push(cx + (x - cx) * f, cy + (y - cy) * f, z + dist * depth);
        if (i) {
          const a = (i - 1) * n + j,
            b = (i - 1) * n + ((j + 1) % n);
          indices.push(a, b, a + n, b, b + n, a + n);
        }
      });
    });
    const last = (bands.length - 1) * n;
    for (let j = 1; j < n - 1; j++)
      indices.push(0, j + 1, j, last, last + j, last + j + 1);
    bind(bone, c, points, indices);
  }
  function stripe(bone, c, s, z, x1, y1, x2, y2, w, dir = -1) {
    const k = w / (2 * Math.hypot(x2 - x1, y2 - y1)),
      dx = (y1 - y2) * k,
      dy = (x2 - x1) * k;
    plate(
      bone,
      c,
      s,
      z,
      dir * 0.004,
      [
        [x1 + dx, y1 + dy],
        [x2 + dx, y2 + dy],
        [x2 - dx, y2 - dy],
        [x1 - dx, y1 - dy],
      ],
      0,
    );
  }
  return { loft, plate, stripe };
}
