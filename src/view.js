import { transit } from "./transit.js";
import { routeView } from "./routeView.js";
import { relayView } from "./relayView.js";
import { debris } from "./debris.js";
import { swingTrail } from "./swingTrail.js";
import {
  detailRank,
  transition,
  covered,
  opaqueWalls,
  delivery,
} from "./stage.js";
import { PREP } from "./rules.js";
import { observe } from "./echo";
import { orbital } from "./orbital";
import { horizon } from "./horizon.js";
import { contactShadows, practicals } from "./scenery.js";
import { FrameBudget } from "./playback.js";
import { advance } from "./stride.js";
import { streaks } from "./trails";
import { preload, pose, gloves } from "./rig";
import { district } from "./districts";
import { height } from "./world";
import { encounter } from "./encounter";
import { level, hidden, meteor, torrent, title } from "./mutation";
import { landmarks } from "./landmarks";
import { supplies, claw, barrett } from "./game";
import { paired, meleePose, swing, motionStats } from "./melee.js";

import { bladeView } from "./bladeView.js";
import { edge } from "./combat";
import * as T from "three";
import { bake } from "./bake.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { gear } from "./game";

// Local-space modeling primitives. Bake each rigid part into one draw call.

function model() {
  const parts = [],
    boxes = [];
  function part(g, x, y, z, c, rx, ry, rz) {
    g = g.index ? g.toNonIndexed() : g;
    const color = new T.Color(c),
      n = g.attributes.position.count;
    const attr = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) attr.setXYZ(i, color.r, color.g, color.b);
    g.setAttribute("color", attr);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(g);
  }
  return {
    box: (x, y, z, w, h, d, c, rx, ry, rz, r = 0) => {
      if (!r) boxes.push([x, y, z, w, h, d, c, rx, ry, rz]);
      else part(new RoundedBoxGeometry(w, h, d, 1, r), x, y, z, c, rx, ry, rz);
    },
    // Closed, tapered profile swept along the local depth axis.
    sweep: (rows, color) => {
      const points = [],
        uv = [],
        indices = [],
        sides = 8;
      rows.forEach(([x, y, z, rx, ry], i) => {
        for (let k = 0; k < sides; k++) {
          const angle = ((k + 0.5) * Math.PI * 2) / sides;
          points.push(x + rx * Math.cos(angle), y + ry * Math.sin(angle), z);
          uv.push(k / sides, i / (rows.length - 1));
          if (i) {
            const a = (i - 1) * sides + k,
              b = (i - 1) * sides + ((k + 1) % sides);
            indices.push(a, a + sides, b, b, a + sides, b + sides);
          }
        }
      });
      const last = (rows.length - 1) * sides;
      for (let i = 1; i < sides - 1; i++)
        indices.push(0, i, i + 1, last, last + i + 1, last + i);
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      part(g, 0, 0, 0, color);
    },
    contour: (points, thickness, color) => {
      const outline = new T.Shape(points.map(([z, y]) => new T.Vector2(-z, y)));
      const g = new T.ExtrudeGeometry(outline, {
        depth: thickness,
        bevelThickness: 0.006,
        bevelSize: 0.008,
        bevelSegments: 2,
      });
      part(g, -thickness / 2, 0, 0, color, 0, Math.PI / 2);
    },
    ball: (x, y, z, rx, ry, rz, c) =>
      part(new T.SphereGeometry(1, 12, 8).scale(rx, ry, rz), x, y, z, c),
    peak: (x, y, z, r, h, c, angle) => {
      const g = new T.ConeGeometry(r, h, 6).toNonIndexed();
      g.computeVertexNormals();
      part(g, x, y, z, c, 0, angle, 0);
    },
    tube: (x, y, z, r, h, c, rx = 0, rz = 0) =>
      part(new T.CylinderGeometry(r, r, h, 12), x, y, z, c, rx, 0, rz),
    build: () =>
      new T.Mesh(
        bake(boxes, parts),
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.65,
          metalness: 0.18,
        }),
      ),
  };
}
const dark = 0x16232e,
  steel = 0x435769,
  light = 0x91a7b5,
  gold = 0xf7b035;
export function weapon(w, compact = false, hand = 0) {
  const { box: b, tube: t, build, contour, sweep } = model(),
    a = w.color;
  const block = (x, y, z, width, h, d, c, rx = 0) =>
    b(x, y, z, width, h, d, c, rx, 0, 0, compact ? 0 : 0.012);
  if (w === edge) {
    for (const s of hand ? [hand] : [-1, 1]) {
      block(s * 0.31, -0.09, 0.01, 0.105, 0.12, 0.35, dark);
      const arc = Array.from({ length: 17 }, (_, j) => {
        const u = j / 16,
          size = Math.max(0.025, 1 - Math.pow(u, 4));
        return [
          s * (0.31 + 0.043 * Math.sin(u * Math.PI) - 0.125 * u ** 3),
          0.037 * Math.sin(Math.PI * u),
          -0.057 - 0.638 * u,
          0.051 * size,
          0.061 * size,
        ];
      });
      sweep(arc, 0x154576);
      sweep(
        arc.map(([x, y, z, w, h]) => [
          x + s * w * 0.77,
          y + h * 0.24,
          z,
          w * 0.32,
          h * 0.62,
        ]),
        a,
      );
      sweep(
        arc.map(([x, y, z, w, h]) => [
          x - s * w * 0.28,
          y + h * 0.88,
          z,
          w * 0.52,
          h * 0.18,
        ]),
        0xd5ffff,
      );
      for (let i = 1; i < 6; i++) {
        const [x, y, z] = arc[i];
        b(x, y + 0.058, z, 0.094, 0.014, 0.019, 0xe0ba6f, 0, 0, -s * 0.13);
      }
      block(s * 0.31, 0, -0.12, 0.139, 0.12, 0.12, 0x2b8abc);
      block(s * 0.31, 0.065, -0.12, 0.085, 0.02, 0.07, a);
    }
  } else if (w === barrett) {
    // Split red ceramic hull, illuminated core and floating emitter rings.
    const red = 0x991b24,
      ceramic = 0xeee6da,
      glow = 0xffb255;
    block(0, 0, -0.34, 0.17, 0.186, 1.05, dark);
    block(0, -0.13, 0.03, 0.115, 0.28, 0.13, steel, 0.3);
    block(0, -0.13, -0.25, 0.14, 0.235, 0.2, dark, -0.25);
    block(0, -0.22, -0.27, 0.155, 0.055, 0.22, red, -0.25);
    block(0, 0, 0.28, 0.145, 0.149, 0.37, red);
    block(0, -0.04, 0.45, 0.155, 0.25, 0.07, dark);
    block(0, 0.015, -1.05, 0.1, 0.105, 0.54, steel);
    for (const s of [-1, 1]) {
      block(s * 0.09, 0.04, -0.45, 0.044, 0.114, 0.85, red);
      block(s * 0.095, 0.084, -0.39, 0.048, 0.046, 0.68, ceramic);
      block(s * 0.1, -0.039, -0.5, 0.044, 0.03, 0.72, a);
      for (let i = 0; i < 6; i++)
        block(
          s * 0.113,
          0.046,
          -0.47 - i * 0.057,
          0.013,
          0.075,
          0.027,
          dark,
          -0.37,
        );
      block(s * 0.11, -0.038, -1.04, 0.046, 0.1, 0.43, red, -0.07);
      block(s * 0.107, -0.099, -0.78, 0.05, 0.18, 0.075, steel, 0.64);
      block(s * 0.113, 0.043, -0.235, 0.02, 0.07, 0.2, a);
      for (let i = 0; i < 3; i++)
        block(
          s * 0.125,
          0.046,
          -0.19 - i * 0.046,
          0.012,
          0.047,
          0.022,
          ceramic,
          0.43,
        );
    }
    for (const z of [-0.91, -1.09, -1.24])
      t(0, 0.016, z, 0.083, 0.038, a, Math.PI / 2);
    block(0, 0.016, -1.345, 0.2, 0.165, 0.21, dark);
    block(0, 0.016, -1.39, 0.206, 0.17, 0.036, a);
    block(0, 0.104, -0.18, 0.13, 0.068, 0.33, steel);
    t(0, 0.19, -0.155, 0.079, 0.5, dark, Math.PI / 2);
    for (const z of [-0.393, 0.07]) {
      t(0, 0.19, z, 0.105, 0.13, steel, Math.PI / 2);
      t(0, 0.19, z, 0.108, 0.032, red, Math.PI / 2);
    }
    t(0, 0.19, 0.14, 0.093, 0.012, dark, Math.PI / 2);
    t(0, 0.19, 0.148, 0.074, 0.01, a, Math.PI / 2);
    t(0, 0.19, 0.155, 0.057, 0.01, 0x451526, Math.PI / 2);
    t(-0.025, 0.218, 0.161, 0.014, 0.01, glow, Math.PI / 2);
  } else if (w === meteor || w === torrent) {
    block(0, -0.105, 0, 0.12, 0.25, 0.12, steel, 0.17);
    block(0, 0.008, -0.18, 0.238, 0.22, 0.55, dark);
    block(0, 0.08, -0.166, 0.25, 0.055, 0.54, a);
    block(0, 0.14, -0.18, 0.15, 0.052, 0.18, steel);
    block(0, 0.14, -0.08, 0.11, 0.022, 0.02, a);
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const radius = w === meteor ? 0.134 : 0.097;
      t(
        radius * Math.cos(angle),
        radius * Math.sin(angle),
        -0.64,
        w === meteor ? 0.061 : 0.043,
        0.55,
        steel,
        Math.PI / 2,
      );
    }
    for (let i = 0; i < 4; i++)
      t(
        0,
        0,
        -0.43 - i * 0.14,
        w === meteor ? 0.202 : 0.15,
        0.043,
        i % 2 ? a : dark,
        Math.PI / 2,
      );
    t(0, 0, -0.92, 0.055, 0.08, a, Math.PI / 2);
  } else if (w.id === 12 || w.id === 13) {
    const big = w.id === 13;
    block(0, 0, 0, 0.24, 0.23, 0.46, dark);
    block(0, -0.14, 0.07, 0.12, 0.21, 0.14, steel);
    for (const side of [-1, 1]) {
      block(
        side * 0.12,
        0.032,
        0,
        0.054,
        0.19,
        0.35,
        big ? 0x257fc4 : 0xb95514,
      );
      block(side * 0.15, 0.023, 0, 0.014, 0.035, 0.26, a);
    }
    for (let j = 0; j < 6; j++) {
      const theta = (j * Math.PI) / 3;
      const x = 0.11 * Math.cos(theta),
        y = 0.11 * Math.sin(theta);
      t(x, y, -0.64, big ? 0.038 : 0.05, 0.86, steel, Math.PI / 2);
      t(x, y, -1.075, 0.033, 0.054, a, Math.PI / 2);
    }
    for (let i = 0; i < 5; i++)
      t(
        0,
        0,
        -0.24 - i * 0.175,
        big ? 0.24 - i * 0.018 : 0.175,
        i % 2 ? 0.034 : 0.075,
        i % 2 ? a : dark,
        Math.PI / 2,
      );
    if (big) t(0, 0, -1, 0.074, 0.22, a, Math.PI / 2);
  } else if (w.id >= 14) {
    const dual = w.id === 14 || w.id === 17;
    for (const side of dual ? (hand ? [hand] : [-1, 1]) : [0]) {
      const x = hand ? 0 : side * 0.27;
      block(x, 0, 0.08, 0.079, 0.077, 0.32, dark);
      if (w.id === 17) {
        block(x, 0, 0, 0.18, 0.135, 0.22, steel);
        for (let i = -1.5; i <= 1.5; i++)
          block(x + 0.048 * i, 0.02, -0.128, 0.04, 0.108, 0.084, a);
      } else if (w.id === 16) {
        block(x, 0, -0.31, 0.068, 0.07, 0.76, steel);
        for (const j of [-1, 1]) {
          const shape = (points, h, color) =>
            contour(
              points.map(([x, y]) => [x, j * y]),
              h,
              color,
            );
          shape(
            [
              [-0.79, 0],
              [-0.72, 0.1],
              [-0.64, 0.22],
              [-0.53, 0.29],
              [-0.29, 0.32],
              [-0.42, 0.21],
              [-0.46, 0.095],
              [-0.39, 0],
            ],
            0.075,
            steel,
          );
          shape(
            [
              [-0.72, 0.052],
              [-0.66, 0.148],
              [-0.57, 0.235],
              [-0.34, 0.297],
              [-0.48, 0.219],
              [-0.57, 0.115],
            ],
            0.088,
            a,
          );
          shape(
            [
              [-0.64, 0.02],
              [-0.54, 0.09],
              [-0.44, 0.053],
              [-0.44, 0],
            ],
            0.107,
            dark,
          );
        }
        block(0, 0, -0.55, 0.135, 0.105, 0.11, a, 0.785);
        for (let i = 0; i < 7; i++)
          block(0, 0, 0.12 - i * 0.052, 0.084, 0.084, 0.024, i % 3 ? a : steel);
      } else {
        const len = dual ? 0.5 : 0.87;
        block(x, 0, -0.06, 0.085, dual ? 0.24 : 0.35, 0.05, a);
        block(x, 0, -len / 2 - 0.07, 0.063, dual ? 0.08 : 0.158, len, steel);
        for (let i of [-1, 1])
          block(
            x,
            i * (dual ? 0.04 : 0.079),
            -len * 0.5 - 0.09,
            0.04,
            0.024,
            len,
            a,
          );
        for (let j = 0; j < 5; j++)
          block(x, 0, -0.15 - j * 0.067, 0.068, 0.055, 0.017, a, 0.5);
      }
    }
  } else if (w === claw) {
    sweep(
      [
        [0, 0, 0.1, 0.094, 0.05],
        [0, 0, 0, 0.143, 0.085],
        [0, 0.018, -0.104, 0.122, 0.054],
      ],
      0x382d50,
    );
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.078;
      const arc = Array.from({ length: 12 }, (_, j) => {
        const f = j / 11,
          scale = 0.035 * (1.1 - f ** 2);
        return [
          x * (1 + f * 0.69),
          0.032 + 0.074 * Math.sin(Math.PI * f) - 0.075 * f ** 3,
          -0.053 - (0.448 - 0.054 * Math.abs(i)) * f,
          scale,
          scale * 1.36,
        ];
      });
      sweep(arc, 0x70558f);
      sweep(
        arc.map(([x, y, z, w, h]) => [x, y + h * 0.77, z, w * 0.53, h * 0.37]),
        a,
      );
      sweep(
        arc.slice(6).map(([x, y, z, w, h]) => [x, y, z, w * 1.12, h * 1.12]),
        a,
      );
      for (let j = 0; j < 3; j++)
        b(
          x,
          0.066 - j * 0.009,
          -0.046 + j * 0.046,
          0.061,
          0.018,
          0.042,
          0x945dae,
          0.24,
          0,
          0,
          0.007,
        );
    }
  } else if (w.id === 10) {
    for (let j = 0; j < 24; j++) {
      const alpha = (j * Math.PI) / 12;
      b(
        0,
        Math.cos(alpha) * 0.21,
        -0.22 + Math.sin(alpha) * 0.21,
        0.044,
        0.055,
        0.062,
        j % 3 ? a : light,
        alpha,
        0,
        0,
      );
    }
    block(0, 0, -0.22, 0.06, 0.043, 0.44, steel);
    block(0, 0, 0.09, 0.069, 0.083, 0.2, dark);
  } else if (!w.cap) {
    const len = [0.36, 0.69, 0.29][w.id - 5];
    const blades = w.id === 7 && !hand ? [-1, 1] : [0];
    for (const side of blades) {
      const x = side * 0.032;
      const path = [
        [x, 0.012, 0, 0.023, 0.053],
        [x, 0.007, -len * 0.38, 0.025, 0.067],
        [x, 0.012, -len * 0.81, 0.022, 0.059],
        [x, 0.033, -len, 0.018, 0.041],
        [x, 0.078, -len - 0.1, 0.001, 0.002],
      ];
      sweep(path, steel);
      sweep(
        path.map(([x, y, z, w, h]) => [x, y - 0.76 * h, z, w * 0.73, h * 0.29]),
        a,
      );
      sweep(
        path.map(([x, y, z, w, h]) => [x, y + 0.77 * h, z, w * 0.82, h * 0.26]),
        0xd4e5f1,
      );
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++)
          b(
            x + 0.024 * s,
            0.01,
            -0.054 - j * 0.029,
            0.004,
            0.046,
            0.009,
            j === 0 ? a : dark,
            -0.48,
          );
    }
    block(0, 0, 0.02, 0.11, 0.21, 0.036, a);
    block(0, 0, 0.145, 0.074, 0.072, 0.24, dark);
    for (let i = 0; i < 6; i++)
      block(0, 0, 0.07 + i * 0.037, 0.08, 0.08, 0.018, steel);
    block(0, 0, 0.281, 0.078, 0.077, 0.033, a);
  } else {
    const long = !w.slot,
      sniper = w.id === 1,
      len = [0.69, 0.88, 0.46, 0.28, 0.375, 0, 0, 0, 0.61, 0.38][w.id];
    const width = long ? 0.142 : 0.104;
    block(0, 0, -len * 0.42, width, 0.15, len, dark);
    block(0, 0.048, -len * 0.42, width + 0.012, 0.081, len + 0.01, steel);
    block(0, 0.008, -len * 0.56, width + 0.018, 0.018, len * 0.73, a);
    block(0, -0.12, 0.012, 0.098, 0.27, 0.117, dark, 0.25);
    block(0, -0.235, 0.042, 0.108, 0.045, 0.128, steel, 0.25);
    for (let i = 0; i < 5; i++)
      block(
        0,
        -0.12 - i * 0.021,
        0.015 + i * 0.005,
        0.101,
        0.009,
        0.121,
        steel,
        0.25,
      );
    const front = -len * 0.92;
    if (w.id === 8)
      for (let i = 0; i < 5; i++)
        t(0, 0.02, -0.27 - i * 0.064, 0.126, 0.031, a, Math.PI / 2);
    if (w.id === 9)
      for (const s of [-1, 1])
        block(0.066 * s, 0.054, -0.24, 0.048, 0.122, 0.29, a, -0.17);
    t(0, 0.017, front - 0.087, 0.045, 0.21, steel, Math.PI / 2);
    t(0, 0.017, front - 0.17, 0.057, 0.135, dark, Math.PI / 2);
    t(0, 0.017, front - 0.15, 0.059, 0.02, a, Math.PI / 2);
    for (let i = 0; i < 7; i++)
      block(
        0,
        0.041,
        front + 0.04 + i * 0.022,
        width + 0.017,
        0.046,
        0.012,
        dark,
        -0.23,
      );
    if (long) {
      block(0, -0.128, -0.18, 0.11, 0.216, 0.124, steel, -0.18);
      block(0, -0.19, -0.19, 0.117, 0.032, 0.13, a, -0.18);
      block(0, -0.023, 0.189, 0.114, 0.119, 0.32, dark);
      block(0, 0.03, 0.221, 0.134, 0.076, 0.235, steel);
      block(0, -0.047, 0.35, 0.146, 0.206, 0.058, dark);
      block(0, 0.025, 0.326, 0.14, 0.038, 0.028, a);
      for (let i = 0; i < 12; i++)
        block(0, 0.096, -0.03 - i * 0.031, 0.104, 0.022, 0.018, dark);
      if (sniper) {
        t(0, 0.165, -0.135, 0.065, 0.32, dark, Math.PI / 2);
        for (let z of [-0.29, 0.02])
          t(0, 0.165, z, 0.08, 0.093, steel, Math.PI / 2);
        t(0, 0.165, 0.069, 0.059, 0.006, a, Math.PI / 2);
      } else {
        block(0, 0.135, -0.074, 0.125, 0.039, 0.16, dark);
        block(0, 0.152, -0.01, 0.091, 0.026, 0.011, a);
      }
    } else block(0, 0.098, 0, 0.078, 0.026, 0.049, a);
  }
  if (w.cap) {
    const ice = 0xcae6f4,
      black = 0x0b1726;
    const stripe = (x, y, z, width, height, length, color, tilt = 0) =>
      b(x, y, z, width, height, length, color, tilt, 0, 0);
    for (const s of [-1, 1]) {
      if ([0, 1, 2, 8].includes(w.id)) {
        const c = [0xc7d2df, 0xe9f6ff, 0xc9513a, 0x6756ab][
          w.id === 8 ? 3 : w.id
        ];
        const len = w.id === 2 ? 0.205 : w.id === 1 ? 0.48 : 0.35;
        block(0.083 * s, 0.048, -len * 0.5 - 0.036, 0.029, 0.089, len, c);
        stripe(
          0.1 * s,
          0.04,
          -len * 0.5 - 0.033,
          0.008,
          0.025,
          len * 0.81,
          black,
        );
        for (let i = 0; i < 3; i++)
          stripe(
            0.106 * s,
            0.046,
            -0.078 - i * 0.034,
            0.007,
            0.056,
            0.012,
            a,
            -0.41,
          );
        block(0.073 * s, -0.029, 0.147, 0.029, 0.095, 0.28, steel, 0.14);
        stripe(0.089 * s, -0.025, 0.13, 0.01, 0.014, 0.216, a, 0.14);
        if (!compact)
          for (const z of [-0.057, -len + 0.024])
            t(0.097 * s, 0.066, z, 0.011, 0.015, black, 0, Math.PI / 2);
        if (w.id === 2) {
          block(0.066 * s, 0.006, -0.398, 0.046, 0.137, 0.183, c, 0.14);
          block(0.075 * s, -0.078, -0.358, 0.033, 0.063, 0.167, black, -0.24);
        }
        if (w.id === 8) {
          block(0.118 * s, 0.055, -0.335, 0.04, 0.048, 0.38, ice, 0.06);
          stripe(0.143 * s, 0.053, -0.335, 0.008, 0.018, 0.29, a, 0.06);
        }
        if (w.id === 1) {
          block(0.067 * s, 0.197, -0.136, 0.035, 0.109, 0.226, ice, -0.15);
          block(0.085 * s, 0.197, -0.136, 0.015, 0.021, 0.182, a, -0.15);
        }
      } else if (w.slot === 1) {
        const c = w.id === 4 ? 0x9379cf : w.id === 9 ? 0xb6f2f4 : 0x67889b;
        block(0.064 * s, 0.04, -0.07, 0.029, 0.092, 0.206, c);
        for (let j = 0; j < 4; j++)
          stripe(
            0.081 * s,
            0.043,
            -0.014 - 0.028 * j,
            0.009,
            0.054,
            0.011,
            black,
            0.3,
          );
        if (w.id === 4)
          block(0.071 * s, -0.021, -0.286, 0.038, 0.114, 0.186, steel, -0.16);
        if (w.id === 9)
          for (let i = 0; i < 3; i++)
            block(
              0.102 * s,
              0.026,
              -0.2 - i * 0.05,
              0.027,
              0.127,
              0.022,
              ice,
              -0.48,
            );
      } else if (w === barrett) {
        block(0.083 * s, 0.021, 0.2, 0.034, 0.11, 0.328, 0xa72032);
        for (let i = 0; i < 4; i++)
          stripe(
            0.102 * s,
            0.025,
            0.11 + i * 0.048,
            0.009,
            0.076,
            0.021,
            i === 0 ? a : ice,
            -0.45,
          );
        for (let i = 0; i < 8; i++)
          stripe(
            0.08 * s,
            0.19,
            -0.23 + i * 0.032,
            0.015,
            0.03,
            0.012,
            i % 2 ? ice : steel,
          );
      } else {
        const width = w.id >= 12 ? 0.158 : 0.13;
        for (let i = 0; i < 5; i++)
          stripe(
            width * s,
            0.022,
            -0.072 + i * 0.034,
            0.012,
            0.118,
            0.014,
            i === 4 ? a : black,
            0.35,
          );
        block(0.103 * s, 0.112, -0.115, 0.062, 0.049, 0.38, ice);
        for (let i = 0; i < 3; i++)
          stripe(0.071 * s, 0.139, -0.039 + i * 0.048, 0.038, 0.014, 0.023, a);
      }
    }
    if (!compact) {
      // A segmented enamel crest and an illuminated status panel on the rear face.
      const back =
        w === barrett
          ? 0.49
          : w.slot
            ? 0.027
            : w.id >= 12
              ? 0.234
              : w.id < 0
                ? 0.1
                : 0.384;
      const y =
        w === barrett
          ? -0.024
          : w.slot
            ? 0.017
            : w.id >= 12 || w.id < 0
              ? 0.012
              : -0.026;
      const width = w.slot ? 0.084 : 0.125;
      block(0, y, back, width, 0.082, 0.019, black);
      for (let i = 0; i < 4; i++)
        stripe(
          (i - 1.5) * width * 0.175,
          y + 0.013,
          back + 0.013,
          width * 0.132,
          0.017,
          0.005,
          i === 3 ? light : a,
        );
      stripe(0, y - 0.015, back + 0.012, width * 0.64, 0.006, 0.004, steel);
      if (w.optics) {
        const opticY = w === barrett ? 0.19 : 0.165,
          opticZ = w === barrett ? 0.161 : 0.089;
        t(0, opticY, opticZ - 0.013, 0.094, 0.03, black, Math.PI / 2);
        t(0, opticY, opticZ + 0.002, 0.076, 0.003, a, Math.PI / 2);
        for (let j = 0; j < 6; j++)
          t(
            0,
            opticY,
            opticZ + 0.005 + j * 0.001,
            0.067 - j * 0.005,
            0.002,
            j === 0
              ? 0x183557
              : j === 1
                ? 0x164064
                : j === 2
                  ? 0x142e4a
                  : 0x0e203e,
            Math.PI / 2,
          );
        for (let i = 0; i < 20; i++) {
          const phi = (i * Math.PI) / 10;
          b(
            0.086 * Math.sin(phi),
            opticY + 0.086 * Math.cos(phi),
            opticZ,
            0.015,
            0.01,
            0.014,
            i % 5 === 0 ? a : light,
            0,
            0,
            -phi,
          );
        }
        t(
          -0.026,
          opticY + 0.023,
          opticZ + 0.013,
          0.011,
          0.004,
          ice,
          Math.PI / 2,
        );
      }
    }
  }
  if (!compact && w.cap) {
    for (const s of [-1, 1]) {
      const c = w === barrett ? 0xff6543 : a;
      const x = w.slot === 1 ? 0.084 : w === barrett ? 0.105 : 0.091;
      for (let j = 0; j < 3; j++)
        b(s * x, 0.043, -0.012 - 0.032 * j, 0.012, 0.019, 0.013, c, -0.32);
      b(x * s, 0.016, 0.026, 0.013, 0.092, 0.064, 0x293a52, 0.13, 0, 0, 0.006);
      b((x + 0.007) * s, 0.017, 0.025, 0.005, 0.058, 0.035, 0x08182a, 0.13);
      t((x + 0.011) * s, 0.017, 0.025, 0.012, 0.006, c, 0, Math.PI / 2);
    }
    if ([0, 1, 2, 8].includes(w.id)) {
      b(0, 0.078, 0.18, 0.124, 0.025, 0.156, 0x0d1823, 0, 0, 0, 0.007);
      for (const s of [-1, 1]) {
        b(
          0.062 * s,
          0.078,
          0.166,
          0.011,
          0.018,
          0.13,
          0x7897ab,
          0,
          0,
          0,
          0.004,
        );
        b(0.054 * s, 0.089, 0.162, 0.006, 0.005, 0.094, a);
        for (let j = 0; j < 3; j++)
          b(0.061 * s, 0.078, 0.246 + j * 0.022, 0.014, 0.012, 0.012, 0xfab447);
      }
      b(0, 0.082, 0.214, 0.097, 0.012, 0.085, 0x182739);
      for (let j = 0; j < 4; j++)
        b(
          0,
          0.091,
          0.19 + 0.014 * j,
          0.079 - j * 0.012,
          0.003,
          0.005,
          j === 0 ? a : 0x5d7485,
        );
      b(0, 0.05, 0.086, 0.144, 0.095, 0.038, 0x112143, 0, 0, 0, 0.01);
      for (let j = 0; j < 4; j++)
        b(
          0,
          0.045 + 0.011 * j,
          0.106,
          0.084,
          0.005,
          0.004,
          j === 3 ? a : 0x3b5267,
        );
    }
    const light = [0x33fafa, 0xffab30, 0x98ff67, 0xff7449, 0xc695ff][
      Math.abs(w.id) % 5
    ];
    for (const s of [-1, 1]) {
      b(
        s * 0.061,
        0.014,
        -0.048,
        0.028,
        0.09,
        0.235,
        0x112132,
        0.08,
        0,
        0,
        0.009,
      );
      b(s * 0.071, 0.048, -0.061, 0.015, 0.012, 0.19, light, 0.08);
      for (let j = 0; j < 6; j++) {
        b(
          s * 0.077,
          0.003,
          -0.13 + j * 0.033,
          0.008,
          0.046,
          0.022,
          0x4f5e78,
          -0.43,
        );
        b(
          s * 0.082,
          0.007,
          -0.13 + j * 0.033,
          0.005,
          0.026,
          0.009,
          light,
          -0.43,
        );
      }
    }
  }
  const item = build();
  if (w === edge && hand) item.geometry.translate(-hand * 0.31, 0, 0);
  if (!compact) {
    item.material.metalness = 0.31;
    item.material.roughness = 0.39;
    item.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 chassis;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n chassis=position;",
        );
      shader.fragmentShader = "varying vec3 chassis;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `
 #include <roughnessmap_fragment>
 vec2 p=vec2(chassis.x+chassis.y,chassis.z-chassis.y)*194.;
 float fade=1.-smoothstep(.26,.9,length(fwidth(p)));
 float weave=sin(p.x+p.y)*cos(p.y-p.x)*fade;
 float darkCoat=1.-smoothstep(.08,.245,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
 roughnessFactor=clamp(.35+darkCoat*(.16+weave*.085),.26,.68);
 diffuseColor.rgb*=1.+weave*.15*darkCoat;
 `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
     float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0),3.0);
     vec3 tint = diffuseColor.rgb;
     float glow = smoothstep(.38,.88,max(tint.r,max(tint.g,tint.b))-min(tint.r,min(tint.g,tint.b)));
     outgoingLight += vec3(.14,.23,.35)*rim + tint*glow*.43;
     #include <opaque_fragment>
    `,
      );
    };
  }
  return item;
}
function finish(mesh, skin) {
  if (!skin) return;
  const mat = mesh.material;
  mat.color.set([0xffffff, 0xff9970, 0x86deff, 0xeb99ff][skin]);
  mat.metalness = 0.38;
  mat.roughness = 0.34;
  const attr = mesh.geometry.attributes.color;
  for (let i = 0; i < attr.count; i++) {
    const c = new T.Color().fromBufferAttribute(attr, i);
    if (Math.max(c.r, c.g, c.b) > 0.6)
      c.set([0, 0xffcd51, 0x66ffff, 0xff65d9][skin]).multiplyScalar(2.2);
    attr.setXYZ(i, c.r, c.g, c.b);
  }
  attr.needsUpdate = true;
}
function lights(scene) {
  scene.add(new T.HemisphereLight(0xe1f3ff, 0xa9a6a1, 2));
  const sun = new T.DirectionalLight(0xffedd0, 2.45);
  sun.position.set(-12, 22, 10);
  scene.add(sun);
  return sun;
}
export function dispose(scene, renderer) {
  scene.background?.dispose?.();
  scene.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.normalMap?.dispose();
    o.material?.roughnessMap?.dispose();
    o.material?.aoMap?.dispose();
    o.skeleton?.dispose();
    o.material?.dispose();
  });
  renderer.dispose();
}
export function showcase(canvas, id, skin = 0) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(30, 1, 0.01, 10);
  lights(scene);
  const rim = new T.DirectionalLight(0x93ddff, 4);
  rim.position.set(2, 1, -4);
  scene.add(rim);
  const mesh = weapon(gear[id]);
  finish(mesh, skin);
  mesh.geometry.center();
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere.radius;
  mesh.geometry.computeBoundingBox();
  const shape = mesh.geometry.boundingBox.getSize(new T.Vector3());
  const group = new T.Group();
  group.add(mesh);
  scene.add(group);
  mesh.rotation.y = Math.PI / 2;
  group.rotation.set(0.24, 0.33, -0.12);
  let zoom = 1;
  const zoomChange = (d) => {
    zoom = T.MathUtils.clamp(zoom + d, 0.68, 1.8);
    render();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoomChange(Math.sign(e.deltaY) * -0.08);
  };
  canvas.onscale = zoomChange;
  function render() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z =
      Math.max(
        r * 2.35,
        shape.y * 2.48 + shape.z * 0.42,
        shape.x * 1.18,
        (r * 4.95) / camera.aspect,
      ) / zoom;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  let frame;
  const dummy = {};
  canvas.onswing = (heavy) => {
    cancelAnimationFrame(frame);
    const now = performance.now() / 1000;
    swing(dummy, gear[id], now, heavy, heavy);
    function update() {
      const t = performance.now() / 1000;
      if (dummy.motion.wind && t >= dummy.motion.start + dummy.motion.duration)
        swing(dummy, gear[id], t, true);
      const pose = meleePose(dummy, id, t, dummy.motion.side);
      mesh.rotation.set(
        (pose?.roll || 0) * 0.48,
        Math.PI / 2 + (pose?.yaw || 0),
        (pose?.pitch || 0) * 0.86,
      );
      mesh.position.set((pose?.x || 0) * r * 0.65, (pose?.y || 0) * r, 0);
      mesh.material.emissive
        .set(gear[id].color)
        .multiplyScalar(0.32 * ((pose?.hit || 0) + (pose?.prep || 0)));
      render();
      if (pose) frame = requestAnimationFrame(update);
    }
    update();
  };
  const resize = new ResizeObserver(render);
  resize.observe(canvas);
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      group.rotation.y += e.movementX * 0.013;
      group.rotation.x += e.movementY * 0.01;
      render();
    }
  };
  return () => {
    cancelAnimationFrame(frame);
    canvas.onswing = null;
    resize.disconnect();
    canvas.onscale =
      canvas.onwheel =
      canvas.onpointerdown =
      canvas.onpointermove =
        null;
    dispose(scene, renderer);
  };
}
// The dressing room uses the same skeleton, arm solver and motion data as a live match.
export function rehearsal(canvas, profile, w, skin, heavy, slow) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.05, 18);
  lights(scene);
  const rim = new T.DirectionalLight(0x7fdfff, 4.2);
  rim.position.set(1, 2, -3);
  scene.add(rim);
  const a = { id: 0, held: w.id, skin, x: 0, z: 0, ...profile };
  const warm = new T.DirectionalLight(0xffc799, 1.9);
  warm.position.set(4, 0.4, 3);
  scene.add(warm);
  const deck = new T.Group();
  for (const r of [0.61, 0.65, 0.85]) {
    const line = new T.Mesh(
      new T.RingGeometry(r, r + (r === 0.65 ? 0.016 : 0.004), 80),
      new T.MeshBasicMaterial({
        color: r === 0.65 ? 0x66dcff : 0x81afca,
        transparent: true,
        opacity: r === 0.65 ? 0.54 : 0.36,
      }),
    );
    line.rotation.x = -Math.PI / 2;
    deck.add(line);
  }
  const base = new T.Mesh(
    new T.CylinderGeometry(0.855, 0.88, 0.061, 80),
    new T.MeshStandardMaterial({
      color: 0x132538,
      roughness: 0.35,
      metalness: 0.31,
    }),
  );
  base.position.y = -0.032;
  deck.add(base);
  scene.add(deck);
  const group = actor(!!a.team, true, a);
  group.children[3].visible = false;
  group.add(new T.Group());
  group.rotation.y = Math.PI - 0.42;
  scene.add(group);
  const gait = advance({}, a, 0);
  const arcs = swingTrail(
    scene,
    matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 2,
  );
  const prop = (id, side) => {
    const item = weapon(gear[id], false, side);
    finish(item, skin);
    return item;
  };
  preload();
  const observer = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.position.set(0, 1.3, Math.max(4.5, 4.65 / camera.aspect));
    camera.lookAt(0, 1.04, 0);
    camera.updateProjectionMatrix();
  });
  observer.observe(canvas);
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId))
      group.rotation.y += e.movementX * 0.013;
  };
  const { windup, recovery } = motionStats(w, a);
  let frame,
    t = 0,
    last = performance.now(),
    next = 0.48,
    magnification = 0;
  function animate(now) {
    frame = requestAnimationFrame(animate);
    const delta = Math.min(0.08, (now - last) / 1000);
    if (canvas.dataset.paused !== "true") t += delta * (slow ? 0.5 : 1);
    const target = Number(canvas.dataset.closeup === "true");
    magnification += (target - magnification) * (1 - Math.exp(-delta * 15));
    camera.position.set(
      0,
      1.47 + 0.21 * magnification,
      Math.max(4.24, 4.35 / camera.aspect) * (1 - 0.505 * magnification),
    );
    camera.lookAt(0, 1.045 + 0.481 * magnification, 0);
    last = now;
    if (t >= next) {
      swing(a, w, t, heavy, heavy);
      next = t + (heavy ? windup + recovery : w.delay) + 0.32;
    }
    if (a.motion?.wind && t >= a.motion.start + windup) swing(a, w, t, true);
    pose(group, a, t, !!a.team, true, gait, prop);
    arcs?.begin();
    arcs?.add(group.userData.rig, gait, a, t);
    arcs?.finish();
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(animate);
  return () => {
    cancelAnimationFrame(frame);
    canvas.onpointerdown = canvas.onpointermove = null;
    observer.disconnect();
    dispose(scene, renderer);
  };
}
export function field(scene, game) {
  if (game.world) return district(scene, game, model);
  const shape = model(),
    { box: b, tube: t, build } = shape,
    map = game.opts.map;
  const [sky, wall, base, accent, other] = [
    [0xadd7ef, 0x718797, 0x86969d, 0x286081, 0xa34b30],
    [0xffcb92, 0xaa7958, 0xc49466, 0x853c29, 0x4f6772],
    [0x83c5c3, 0x617678, 0x576568, 0x20615e, 0x445060],
    [0xb6e1ff, 0x436e90, 0xc5d9e8],
    [0x853579, 0x413763, 0x282944],
  ][map];
  const skyTime = horizon(scene, map, game.opts.quality);
  const key = scene.children.find((o) => o.isDirectionalLight);
  key.position.set(-20, 25, -26);
  key.color.set([0xffedcf, 0xffc185, 0x90edff, 0xe2f8ff, 0xff99e4][map]);
  const fill = scene.children.find((o) => o.isHemisphereLight);
  fill.groundColor.set(map === 3 ? 0x9daec5 : 0x676281);
  fill.intensity = map === 4 ? 1.45 : 1.87;
  let animate;
  const updateSky = (t) => {
    skyTime.time.value = t;
    skyTime.alarm.value =
      game.opts.online && t >= PREP - 5 && t < PREP + 2 ? 1 : 0;
    animate?.(t);
  };
  scene.fog = new T.Fog(
    map === 4 ? 0x341c54 : sky,
    18,
    map === 3 ? 88 : map === 4 ? 78 : 65,
  );
  const size = game.radius * 2 + 1;
  b(0, -0.15, 0, size, 0.3, size, base);
  const sign = (text, x, y, z, angle, w, h) => {
    const el = document.createElement("canvas");
    el.width = 512;
    el.height = 160;
    const ctx = el.getContext("2d");
    ctx.fillStyle = "#172e3c";
    ctx.fillRect(0, 0, 512, 160);
    ctx.fillStyle = map === 4 ? "#27e9ff" : "#ffc234";
    ctx.fillRect(0, 0, 16, 160);
    ctx.fillStyle = "white";
    ctx.font = "italic 900 105px Arial";
    ctx.textAlign = "center";
    ctx.fillText(text, 260, 118, 461);
    const tex = new T.CanvasTexture(el);
    tex.colorSpace = T.SRGBColorSpace;
    const label = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: tex }),
    );
    label.position.set(x, y, z);
    label.rotation.y = angle;
    scene.add(label);
  };
  if (map >= 3) {
    animate = landmarks(scene, game, shape, model, sign);
    const surface = build();
    surface.castShadow = surface.receiveShadow = true;
    scene.add(surface);
    return updateSky;
  }
  // Painted lanes and worn paving.
  for (let s of [-1, 1]) {
    b(s * 1.24, 0.009, 0, 0.065, 0.006, 36, gold);
    for (let i = -17; i < 18; i += 2)
      b(s * 1.43, 0.01, i, 0.09, 0.006, 1.1, 0xe4e3d6);
  }
  for (let i = 0; i < 440; i++) {
    const x = Math.sin(i * 207) * 18,
      z = Math.sin(507 * i) * 18;
    b(x, 0.004, z, 0.12 + 0.08 * Math.sin(i), 0.003, 0.035, wall, 0, i * 0.23);
  }
  for (let i = -18; i <= 18; i += 3) {
    b(i, 0.002, 0, 0.023, 0.003, 36, wall);
    b(0, 0.002, i, 36, 0.003, 0.023, wall);
  }
  for (const s of [-1, 1]) {
    b(0, 2, 18.25 * s, 37, 4, 0.5, wall);
    b(18.25 * s, 2, 0, 0.5, 4, 37, wall);
    for (let i = -18; i <= 18; i += 3) {
      b(i, 2.08, 17.95 * s, 0.16, 4.2, 0.16, steel);
      b(17.95 * s, 2.08, i, 0.16, 4.2, 0.16, steel);
      b(i, 0.008, 13 * s, 1.4, 0.012, 0.12, gold);
      b(13 * s, 0.008, i, 0.12, 0.012, 1.4, gold);
    }
    for (const h of [0.3, 3.62, 4]) {
      b(0, h, 17.97 * s, 36, 0.14, 0.12, h === 3.62 ? gold : dark);
      b(17.97 * s, h, 0, 0.12, 0.14, 36, h === 3.62 ? gold : dark);
    }
    for (let i = -4; i <= 4; i++) {
      const h = 7 + 5 * Math.sin(i * 2.3 + s) + (i % 3);
      b(i * 6, h / 2, 30 * s, 5.7, h, 7, wall);
      b(s * 29, h / 2, -i * 6, 7, h, 5.7, steel);
      for (let j = 5; j < h; j += 1.6)
        b(i * 6, j, 26.48 * s, 4, 0.42, 0.1, steel);
    }
    for (const j of [-1, 1]) {
      if (map === 0) {
        const x = j * 14,
          z = s * 23;
        b(x, 7, z, 1.2, 14, 1.2, steel);
        b(x, 12, z, 17, 0.65, 1, steel);
        b(x - 6 * j, 11.5, z, 2.4, 1.2, 1.4, gold);
        for (let k = -1; k < 2; k += 2) {
          b(x + k * 3, 13.5, z, 0.12, 7, 0.12, dark, 0, 0, -k * 1.11);
          b(x + 5 * j + k * 0.5, 9, z, 0.05, 6, 0.05, steel);
        }
        b(x + 5 * j, 6, z, 3.5, 1.6, 1.9, accent);
      } else {
        t(j * 13, 6, s * 24, 2, 12, wall);
        for (let y of [7, 10, 12])
          t(j * 13, y, s * 24, 2.05, 0.6, map === 1 ? accent : 0x60ffff);
      }
    }
  }
  // Distinct skylines and overhead structures stay clear of the playable lanes.
  for (const s of [-1, 1]) {
    if (map === 0) {
      for (let k = -3; k <= 3; k++) {
        const x = k * 5.4;
        const h = 4.6 + Math.cos(k * 9 + s) * 1.9;
        b(x, (h - 1.22) / 2, 20 * s, 5.24, h - 1.22, 2.54, steel);
        b(x, h, 20 * s, 5.2, 2.4, 2.5, k % 2 ? accent : other);
        for (const f of [-1, 1])
          b(x + f * 2.42, h, 20 * s, 0.14, 2.5, 2.57, dark);
      }
      sign(
        "DOCK " + (s === 1 ? "02" : "01"),
        s * 17.83,
        2,
        0,
        (-s * Math.PI) / 2,
        5,
        1.7,
      );
    } else if (map === 1) {
      for (let j = -1; j <= 1; j++) {
        t(
          0,
          6 + j * 0.58,
          9 * s,
          0.26,
          41,
          j === 0 ? gold : accent,
          0,
          Math.PI / 2,
        );
        for (let i = -18; i <= 18; i += 4.5)
          t(i, 6 + j * 0.58, 9 * s, 0.31, 0.15, dark, 0, Math.PI / 2);
      }
      for (const side of [-1, 1]) {
        b(side * 18, 4, 9 * s, 0.44, 8, 0.77, steel);
        t(side * 6, 7, 22 * s, 1.2, 14, accent);
        for (let h = 9; h <= 14; h += 2)
          t(side * 6, h, 22 * s, 1.23, 0.72, 0xe0cca0);
      }
      sign(
        "HEAT " + (s === 1 ? "B" : "A"),
        0,
        6,
        9 * s - s * 0.36,
        s === 1 ? Math.PI : 0,
        3.8,
        1.32,
      );
    } else {
      b(0, 8.25, s * 4, 38, 0.65, 0.85, dark);
      b(0, 7.88, s * 4, 37, 0.13, 0.37, 0x6afffc);
      for (const x of [-17.96, 17.96]) {
        b(x, 6, s * 4, 0.46, 4.8, 0.72, dark);
        b(x, 6, s * 4, 0.48, 2.7, 0.4, 0x7bfff8);
      }
    }
  }
  if (map === 2) {
    for (let i = 0; i < 3; i++) {
      const ring = new T.Mesh(
        new T.TorusGeometry(2.9 + i * 0.62, 0.092, 8, 48),
        new T.MeshBasicMaterial({ color: i % 2 ? 0x5eff8f : 0x76ffff }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 5.4 + i * 0.6;
      scene.add(ring);
    }
    t(0, 7.4, 0, 3.4, 1.5, dark);
    t(0, 6.58, 0, 2.6, 0.24, 0x45edce);
    const core = new T.Mesh(
      new T.OctahedronGeometry(1.38),
      new T.MeshBasicMaterial({ color: 0x87fff4, wireframe: true }),
    );
    core.position.y = 5.18;
    scene.add(core);
  }
  sign("A   //  01", 0, 2, -17.81, 0, 5, 1.65);
  sign("B   //  02", 0, 2, 17.81, Math.PI, 5, 1.65);
  game.boxes.forEach(({ x, z, w, d }, i) => {
    const c = i % 4 < 2 ? accent : other,
      h = 3.05;
    if (map === 2) {
      b(x, h / 2, z, w, h, d, 0xd2e4ec);
      b(x, h * 0.5, z, w + 0.04, 1.4, d + 0.04, c);
      b(x, 0.3, z, w + 0.08, 0.6, d + 0.08, dark);
      b(x, h - 0.2, z, w + 0.09, 0.36, d + 0.09, steel);
      for (const s of [-1, 1]) {
        b(x + s * (w / 2 - 0.27), h / 2, z, 0.18, h, d + 0.1, 0x5de9ce);
        b(x, h * 0.72, z + (s * d) / 2, w, 0.07, 0.09, 0x44fff7);
        sign(
          "LAB " + (i + 1),
          x,
          h * 0.5,
          z + s * (d / 2 + 0.05),
          s === 1 ? 0 : Math.PI,
          Math.min(w * 0.64, 2.3),
          0.67,
        );
      }
      return;
    }
    if (map === 1) {
      const cap = Math.min(w, d) * 0.37;
      t(x, h + 0.38, z, cap, 0.88, steel);
      t(x, h + 0.7, z, cap + 0.03, 0.14, gold);
      t(x, h + 0.94, z, cap * 0.82, 0.27, dark);
    }
    b(x, h / 2, z, w, h, d, c);
    for (const s of [-1, 1]) {
      for (let j = 0.2; j < w; j += 0.32)
        b(x - w / 2 + j, h / 2, z + (s * d) / 2, 0.11, h - 0.1, 0.07, c);
      for (let j = 0.2; j < d; j += 0.32)
        b(x + (s * w) / 2, h / 2, z - d / 2 + j, 0.07, h - 0.1, 0.11, c);
      for (const f of [-1, 1])
        b(
          x + s * (w / 2 - 0.04),
          h / 2,
          z + f * (d / 2 - 0.04),
          0.18,
          h,
          0.18,
          steel,
        );
      for (const y of [0.09, h - 0.09]) {
        b(x, y, z + (s * d) / 2, w, 0.16, 0.13, dark);
        b(x + (s * w) / 2, y, z, 0.13, 0.16, d, dark);
      }
      sign(
        "RL " + String(i + 1).padStart(2, "0"),
        x,
        h * 0.68,
        z + s * (d / 2 + 0.05),
        s === 1 ? 0 : Math.PI,
        Math.min(w * 0.8, 2.2),
        0.65,
      );
    }
  });
  const mesh = build();
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return updateSky;
}
function actor(bio, friend, a) {
  const { box: b, build } = model(),
    c = a.hunter
      ? 0x56ffff
      : a.boss
        ? 0xff4833
        : a.runner
          ? 0xffbd38
          : a.carrier
            ? 0xbd84ff
            : bio
              ? 0x72f33e
              : friend
                ? 0x32bbff
                : 0xff4138;
  const armor = a.hunter
    ? 0xdcedff
    : a.boss
      ? 0x691a2b
      : a.carrier
        ? 0x4a2455
        : bio
          ? 0x30482e
          : friend
            ? 0x154e87
            : 0x9b3435;
  const group = new T.Group();
  if (bio && level(a) >= 2) {
    const tint = [0x977aff, 0x5beaff, 0xff8351, 0xffcf55, 0x78ffa5, 0x886aff][
      a.strain || 0
    ];
    for (const s of [-1, 1]) {
      b(0.38 * s, 1.47, 0, 0.34, 0.19, 0.47, tint, 0, 0, s * -0.3);
      if (a.strain === 1)
        b(0.24 * s, 1.46, 0.28, 0.22, 0.76, 0.23, steel, 0.17);
      else
        b(
          0.27 * s,
          1.95,
          0,
          0.065,
          a.strain === 2 ? 0.69 : 0.48,
          0.13,
          tint,
          0.55,
          0,
          -s * 0.33,
        );
      if (level(a) === 3)
        b(0.53 * s, 1.48, 0.23, 0.14, 1.04, 0.26, tint, 0.34, 0, -s * 0.72);
    }
  }
  if (a.hunter && a.elite)
    for (const s of [-1, 1]) {
      const tint = a.elite === "guard" ? 0x4afaff : 0xff8551;
      for (let i = 0; i < 3; i++)
        b(
          s * (0.49 + i * 0.14),
          1.58,
          0.15,
          0.11,
          1 - i * 0.17,
          0.2,
          tint,
          0.36,
          0,
          -s * (0.38 + i * 0.18),
        );
    }
  b(0, 1.17, 0, 0.6, 0.73, 0.4, armor, 0, 0, 0, 0.1);
  b(0, 1.19, -0.19, 0.48, 0.42, 0.12, dark);
  b(0, 1.3, -0.26, 0.41, 0.06, 0.025, c);
  b(0, 0.94, 0, 0.61, 0.12, 0.44, dark);
  b(0, 1.72, 0, 0.47, 0.48, 0.48, dark, 0, 0, 0, 0.1);
  b(0, 1.81, 0, 0.49, 0.32, 0.49, armor, 0, 0, 0, 0.1);
  b(0, 1.74, -0.24, 0.39, 0.09, 0.045, c);
  for (let s of [-1, 1]) {
    b(0.34 * s, 1.24, -0.17, 0.22, 0.52, 0.25, armor, 1, 0, 0, 0.06);
    b(0.35 * s, 1.16, -0.42, 0.2, 0.21, 0.44, dark);
    b(0.35 * s, 1.32, -0.07, 0.252, 0.09, 0.33, c);
    if (a.hunter) {
      b(s * 0.39, 1.6, 0.19, 0.13, 0.86, 0.17, c, 0.4, 0, -s * 0.5);
      b(s * 0.4, 1.32, -0.78, 0.065, 0.13, 0.65, c, -0.24, 0, 0);
      b(s * 0.15, 1.96, 0.1, 0.065, 0.34, 0.07, c, 0, 0, -s * 0.4);
    }
    if (a.boss || a.carrier) {
      for (let k = 0; k < 3; k++)
        b(
          s * (0.25 + k * 0.12),
          1.58,
          0.12,
          0.105,
          0.75 - k * 0.11,
          0.15,
          c,
          0.37,
          0,
          -s * (k + 1) * 0.25,
        );
    }
    if (bio) {
      b(0.35 * s, 1.19, -0.71, 0.08, 0.11, 0.28, c);
      b(0.26 * s, 1.63, 0, 0.09, 0.57, 0.1, c, 0, 0, -s * 0.5);
    }
  }
  if (!bio && !a.hunter) b(0.23, 1.32, -0.53, 0.17, 0.19, 0.89, dark);
  group.add(build());
  for (let s of [-1, 1]) {
    const leg = model();
    leg.box(0, -0.42, 0, 0.24, 0.86, 0.26, dark);
    leg.box(0, -0.52, -0.106, 0.245, 0.23, 0.14, armor);
    leg.box(0, -0.81, -0.049, 0.26, 0.15, 0.38, dark);
    const mesh = leg.build();
    mesh.position.set(0.164 * s, 0.89, 0);
    group.add(mesh);
  }
  const spark = new T.Mesh(
    new T.OctahedronGeometry(0.16),
    new T.MeshBasicMaterial({ color: 0xffca44 }),
  );
  spark.position.set(0.23, 1.32, -1.02);
  group.add(spark);
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.57, 18),
    new T.MeshBasicMaterial({
      color: 0x101622,
      transparent: true,
      opacity: 0.38,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.023;
  group.add(shadow);
  return group;
}
function tag(a) {
  const el = document.createElement("canvas");
  el.width = 384;
  el.height = 84;
  const ctx = el.getContext("2d");
  ctx.font = "bold 36px Microsoft YaHei, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#071323cd";
  ctx.fillRect(0, 0, 384, 84);
  ctx.fillStyle = a.hunter
    ? "#50ffff"
    : a.carrier
      ? "#cf91fc"
      : a.boss
        ? "#ff7655"
        : a.runner
          ? "#ffbc40"
          : a.team
            ? "#a5ff67"
            : "#82e2ff";
  ctx.fillText(
    (a.elite || (a.team && a.evo)
      ? title(a) + " · "
      : a.hunter
        ? "猎手 · "
        : a.carrier
          ? "感染源 · "
          : "") + a.name,
    192,
    52,
    360,
  );
  ctx.fillRect(0, 73, 384, 10);
  const tex = new T.CanvasTexture(el);
  tex.colorSpace = T.SRGBColorSpace;
  const label = new T.Sprite(
    new T.SpriteMaterial({ map: tex, depthWrite: false }),
  );
  label.position.y = 2.38;
  label.scale.set(1.55, 0.34, 1);
  label.userData.update = (unit) => {
    if (unit.hp === label.userData.hp) return;
    label.userData.hp = unit.hp;
    ctx.clearRect(0, 72, 384, 12);
    ctx.save();
    ctx.fillStyle = "#131d2e";
    ctx.fillRect(0, 72, 384, 12);
    ctx.restore();
    ctx.fillRect(0, 72, (384 * unit.hp) / unit.max, 12);
    tex.needsUpdate = true;
  };
  return label;
}
function crate(drop) {
  const color = new T.Color(supplies[drop.type].color);
  const c = model();
  c.box(0, 0.38, 0, 1.09, 0.7, 0.86, dark, 0, 0, 0, 0.065);
  c.box(0, 0.69, 0, 1.13, 0.14, 0.91, steel, 0, 0, 0, 0.035);
  for (const s of [-1, 1]) {
    c.box(s * 0.405, 0.39, 0, 0.087, 0.765, 0.923, color);
    if (drop.type === 0) {
      c.box(0, 0.4, s * 0.446, 0.33, 0.07, 0.04, color);
      c.box(0, 0.4, s * 0.446, 0.07, 0.33, 0.04, color);
    } else if (drop.type === 1) {
      for (const y of [0.28, 0.46])
        for (const side of [-1, 1])
          c.box(
            0.087 * side,
            y,
            s * 0.446,
            0.215,
            0.062,
            0.04,
            color,
            0,
            0,
            -side * 0.55,
          );
    } else {
      for (let i = -1; i <= 1; i++)
        c.box(i * 0.13, 0.4, s * 0.446, 0.07, 0.257, 0.04, color, 0, 0, -0.25);
    }
  }
  const mesh = c.build();
  const beacon = new T.Mesh(
    new T.OctahedronGeometry(0.18),
    new T.MeshBasicMaterial({ color }),
  );
  const ring = new T.Mesh(
    new T.RingGeometry(0.82, 0.89, 40),
    new T.MeshBasicMaterial({ color, side: T.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.37, 0.18, 3, 12),
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    }),
  );
  beam.position.y = 2.26;
  const sail = new T.Mesh(
    new T.SphereGeometry(0.96, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.68,
    }),
  );
  sail.scale.y = 0.4;
  sail.position.y = 1.77;
  mesh.add(beacon, ring, beam, sail);
  for (let i = 0; i < drop.type; i++) {
    const band = ring.clone();
    band.scale.setScalar(1.12 + i * 0.12);
    mesh.add(band);
  }
  mesh.position.set(drop.x, 0, drop.z);
  return mesh;
}
// Reuse effect meshes across frames, including simultaneous pulses in a room.
function effects(scene) {
  const pool = [];
  // Persistent shields use a single instance batch. Reserve full-height
  // expanding volumes for short skill events so groups stay readable.
  const shields = new T.InstancedMesh(
    new T.RingGeometry(0.58, 0.625, 28).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x49bcff,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    32,
  );
  shields.frustumCulled = false;
  scene.add(shields);
  function ring() {
    const group = new T.Group();
    const mat = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const rim = new T.Mesh(new T.RingGeometry(0.946, 1, 64), mat);
    rim.rotation.x = -Math.PI / 2;
    const disc = new T.Mesh(new T.CircleGeometry(1, 64), mat.clone());
    disc.rotation.x = -Math.PI / 2;
    const wall = new T.Mesh(
      new T.CylinderGeometry(0.98, 1, 1, 48, 1, true),
      mat.clone(),
    );
    wall.position.y = 0.5;
    const sparks = new T.InstancedMesh(
      new T.OctahedronGeometry(0.036),
      mat,
      32,
    );
    group.add(rim, disc, wall, sparks);
    scene.add(group);
    return group;
  }
  const dummy = new T.Object3D();
  return (units, t) => {
    let index = 0;
    shields.count = 0;
    for (const a of units) {
      if (a.dead) continue;
      const warning = a.windup > t,
        blast = a.blast > t,
        pulse = a.pulse > t,
        awaken = a.awakening > t,
        rush = a.rush > t;
      if (a.armor && !a.air && !a.jump && shields.count < 32) {
        dummy.matrix.makeTranslation(a.x, height(a) + 0.04, a.z);
        shields.setMatrixAt(shields.count++, dummy.matrix);
      }
      if (!(warning || blast || pulse || awaken || rush)) continue;
      const effect = (pool[index] ??= ring());
      index++;
      effect.visible = true;
      const point = pulse ? a.origin : a;
      effect.position.set(point.x, height(point) + 0.04, point.z);
      const [rim, disc, wall, sparks] = effect.children;
      wall.material.blending = T.AdditiveBlending;
      wall.material.wireframe = false;
      wall.rotation.y = t * 0.85;
      const color =
        warning || blast
          ? 0xff3928
          : rush
            ? 0xb2ff36
            : awaken || pulse
              ? 0x58faff
              : 0x4f9cff;
      const fraction = pulse
        ? 1 - (a.pulse - t) / 0.55
        : blast
          ? 1 - (a.blast - t) / 0.55
          : awaken
            ? 1 - (a.awakening - t) / 1.4
            : 0;
      const radius = warning
        ? 4
        : pulse
          ? 6 * Math.sqrt(fraction)
          : blast
            ? 4 * Math.sqrt(fraction)
            : awaken
              ? 1 + 2 * fraction
              : 0.71;
      rim.scale.setScalar(radius);
      disc.scale.setScalar(radius);
      const wallHeight = warning
        ? 0.12
        : pulse || blast
          ? 1.45 * (1 - fraction)
          : awaken
            ? 2.25
            : a.armor
              ? 1.96
              : 0.32;
      wall.scale.set(radius, wallHeight, radius);
      wall.position.y = wallHeight / 2;
      const opacity = warning
        ? 0.65 + Math.sin(t * 21) * 0.32
        : pulse || awaken || blast
          ? 1 - fraction
          : 0.64;
      for (const part of [disc, rim, wall]) part.material.color.set(color);
      rim.material.opacity = opacity;
      disc.material.opacity = opacity * (warning ? 0.36 : 0.1);
      wall.material.opacity = opacity * (awaken ? 0.12 : 0.2);
      sparks.visible = !!(warning || pulse || awaken || blast || rush);
      if (sparks.visible) {
        for (let i = 0; i < 32; i++) {
          const theta = i * 2.4 + t,
            phase = (i * 0.372 + t * 1.6) % 1;
          dummy.position.set(
            Math.cos(theta) * radius,
            phase * (warning ? 0.48 : 2.2),
            Math.sin(theta) * radius,
          );
          dummy.scale.set(1, 3.5 * (1 - phase), 1);
          dummy.updateMatrix();
          sparks.setMatrixAt(i, dummy.matrix);
        }
        sparks.instanceMatrix.needsUpdate = true;
        sparks.frustumCulled = false;
      }
    }
    shields.visible = shields.count > 0;
    if (shields.visible) shields.instanceMatrix.needsUpdate = true;
    while (index < pool.length) pool[index++].visible = false;
  };
}
export async function arena(canvas, game, phase) {
  const loadingActors = preload();
  await phase(0);
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !!game.opts.quality,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(72, 1, 0.04, 110);
  const ultra = game.opts.quality === 2;
  const sun = lights(scene);
  if (game.opts.quality) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(ultra ? 2048 : 1024);
    sun.shadow.bias = -0.00015;
    Object.assign(sun.shadow.camera, {
      top: 27,
      bottom: -27,
      left: -27,
      right: 27,
      far: 92,
    });
    sun.shadow.normalBias = 0.04;
  }
  await phase(1);
  const weather = field(scene, game);
  const district = orbital(scene, game, model);
  contactShadows(scene, game.world?.walls ?? game.boxes);
  if (game.opts.quality) practicals(scene, game.opts.map);
  await phase(2);
  const arms = new T.Scene(),
    eye = new T.PerspectiveCamera(65, 1, 0.01, 6);
  const guns = new Map();
  let oldGear = null,
    switched = 0;
  const trails = streaks(scene, game);
  const fx = effects(scene);
  const battleFx = game.opts.online ? encounter(scene, game, model) : null;
  const crates = game.drops.map(crate);
  const ceilings = game.drops.map((d) => {
    let h = 10;
    for (const f of game.world?.floors || [])
      if (
        f.y > 0 &&
        Math.abs(d.x - f.x) <= f.w * 0.5 + 1 &&
        Math.abs(d.z - f.z) <= f.d * 0.5 + 1
      )
        h = Math.min(h, Math.max(0, f.y - 2.55));
    return h;
  });
  if (crates.length) scene.add(...crates);
  lights(arms);
  if (game.opts.quality) {
    const rim = new T.DirectionalLight(0x89dfff, 2.3);
    rim.position.set(-2, 1.4, -3);
    arms.add(rim);
  }
  const blades = [-1, 1].map((side) =>
    bladeView(arms, side, game.opts.bladeFx ?? 1),
  );

  const flash = new T.Mesh(
    new T.OctahedronGeometry(0.092),
    new T.MeshBasicMaterial({ color: 0xffd355 }),
  );
  arms.add(flash);
  const cell = new T.Mesh(
    new T.OctahedronGeometry(0.061),
    new T.MeshBasicMaterial({ color: 0x33f7ff }),
  );
  cell.scale.y = 1.65;
  arms.add(cell);
  const meter = new T.Mesh(
    new T.BoxGeometry(0.087, 0.004, 0.06),
    new T.MeshBasicMaterial({ color: 0x4dfcff }),
  );
  arms.add(meter);
  const hands = gloves(model);
  if (game.opts.skin) for (const hand of hands) finish(hand, game.opts.skin);
  const anchor = new T.Vector3();
  arms.add(...hands);
  const bots = new Map(),
    templates = new Map(),
    budget = new FrameBudget();
  const frustum = new T.Frustum(),
    viewProjection = new T.Matrix4(),
    bounds = new T.Sphere(new T.Vector3(), 2.25);
  const gentle = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const arcs = swingTrail(scene, gentle ? 0 : (game.opts.bladeFx ?? 1));
  const routing = transit(scene, game, gentle);
  const directions = routeView(scene, game, gentle);
  const relay = relayView(scene, game, model, gentle);
  const fragments = gentle ? null : debris(scene, game);
  let detailFrame = 0;
  let lastClip;
  let visualFov = 72,
    lean = 0;
  const labels = [];
  const projected = new T.Vector3();
  const cover = opaqueWalls(game.boxes);
  const crowd =
    game.opts.online && (game.opts.size === 32 || game.all.length >= 24);
  const visible = [],
    effectsList = [];
  const shake = gentle ? 0 : (game.opts.shake ?? 0.7);
  const fidelity = ultra ? 48 : game.opts.quality ? 36 : 20;
  let resolution = 1,
    mark = performance.now(),
    frames = 0,
    shadowAt = 0;
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setPixelRatio(
      Math.min(
        ultra
          ? T.MathUtils.clamp(devicePixelRatio, 1.25, 2)
          : Math.min(devicePixelRatio, game.opts.quality ? 1.6 : 1),
        Math.sqrt(6000000 / (w * h)),
      ) * resolution,
    );
    renderer.setSize(w, h, false);
    camera.aspect = eye.aspect = w / h;
    eye.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  renderer.autoClear = false;
  const gaits = new Map(),
    props = new Map();
  const prop = (id, side = 0) => {
    const w =
      gear[id] ??
      (id === meteor.id ? meteor : id === torrent.id ? torrent : gear[0]);
    const key = id + ":" + side;
    if (!props.has(key)) props.set(key, weapon(w, true, side));
    return props.get(key).clone();
  };
  function prepareHands(w) {
    if (guns.has(w.id)) return;
    const dual = paired(w.id);
    const parts = [-1, 1].map((side) => {
      if (side < 0 && !dual) return null;
      const mesh = weapon(w, false, dual ? side : 0);
      if (w.id >= 0) finish(mesh, game.opts.skin);
      arms.add(mesh);
      return mesh;
    });
    guns.set(w.id, parts);
  }
  await phase(3);
  for (const item of game.kit) prepareHands(item);
  if (game.bio) {
    prepareHands(edge);
    prepareHands(claw);
  }
  // Let slow connections keep the fallback rig, without delaying input indefinitely.
  await Promise.race([
    loadingActors,
    new Promise((done) => setTimeout(done, 450)),
  ]);
  await renderer.compileAsync(scene, camera);
  await renderer.compileAsync(arms, eye);
  let lastFrame,
    warming = true;
  function draw() {
    const now = performance.now();
    if (!lastFrame) mark = now;
    frames++;
    if (now - mark >= 1250) {
      game.fps = Math.round((frames * 1000) / (now - mark));
      frames = 0;
      mark = now;
    }
    const ms = now - (lastFrame ?? now);
    if (!warming && budget.sample(ms)) {
      resolution = budget.scale;
      resize();
    }
    if (game.opts.quality && now > shadowAt) {
      renderer.shadowMap.needsUpdate = true;
      shadowAt = now + (resolution < 0.8 ? 460 : crowd ? 240 : 150);
    }
    const p = game.me,
      clip = game.echo?.clip,
      actors = clip?.actors ?? game.all,
      t = clip?.time ?? game.renderTime ?? game.clock;
    const dt = ms / 1000;
    if (lastClip !== clip) {
      gaits.clear();
      lastClip = clip;
      for (const b of bots.values()) b.userData.down = null;
    }
    lastFrame = now;
    for (const a of actors) {
      const gait = gaits.get(a.id) || {};
      const infected = game.bio && !!a.team;
      gaits.set(a.id, advance(gait, a, dt, infected));
      transition(gait, a, t, infected);
    }
    const watch = clip?.watch ?? (p.out ? observe(game) : null);
    const steps = gaits.get(p.id);
    const moving = watch || p.dead || game.scoped ? 0 : steps.weight * shake;
    const hit = game.bladeHit;
    const elapsed = hit ? t - hit.t : 1;
    const punch =
      !clip &&
      !watch &&
      !p.dead &&
      hit?.id === game.gun.id &&
      elapsed >= 0 &&
      elapsed < 0.18
        ? Math.sin(elapsed * 56) *
          (1 - elapsed / 0.18) ** 2 *
          (hit.heavy ? 0.028 : 0.012) *
          shake
        : 0;
    const mutate = clip || watch || p.dead ? 0 : steps.morph * shake;
    const travel =
      watch || clip || p.dead || game.scoped
        ? 0
        : shake *
          (steps.sprint * Math.max(0, steps.forward) * 4.6 +
            Math.max(0, Math.min(1, (steps.vertical - 6) / 8)) *
              steps.lift *
              5);
    lean += (-steps.side * moving * 0.009 - lean) * (1 - Math.exp(-12 * dt));
    const bounce =
      moving * 0.013 * Math.cos(steps.phase * Math.PI * 4) -
      (watch || p.dead || game.scoped
        ? 0
        : (steps.landing * 0.039 + steps.brake * 0.018) * shake) -
      mutate * 0.108;
    camera.position.set(
      watch?.x ?? p.x,
      watch
        ? height(watch) + 1.58 - 0.42 * gaits.get(watch.id).crouch
        : height(p) + (p.dead ? 0.65 : 1.58 - 0.42 * steps.crouch) + bounce,
      watch?.z ?? p.z,
    );
    camera.rotation.set(
      watch ? watch.pitch || 0 : game.pitch + punch - 0.052 * mutate,
      -(watch?.yaw ?? p.yaw),
      lean + punch * 0.58 + mutate * 0.046,
      "YXZ",
    );
    battleFx?.(t);
    const targetFov = clip
      ? 72
      : mutate > 0
        ? 72 + mutate * 8
        : p.awakening > t && shake > 0
          ? 72 +
            9 * shake * Math.sin(Math.PI * Math.min(1, (p.awakening - t) / 1.4))
          : p.rush > t && !gentle && shake > 0
            ? 72 + 9 * shake
            : game.zoom > 1
              ? T.MathUtils.radToDeg(
                  2 * Math.atan(Math.tan(Math.PI / 5) / game.zoom),
                )
              : 72 + travel;
    visualFov =
      game.scoped || gentle || visualFov < 71
        ? targetFov
        : T.MathUtils.lerp(visualFov, targetFov, 1 - Math.exp(-11 * dt));
    camera.fov = visualFov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    weather?.(t);
    district(t, gaits);
    routing(t);
    directions?.(t, clip);
    relay?.(t, clip);
    effectsList.length = 0;
    visible.length = 0;
    detailFrame++;
    arcs?.begin();
    for (const a of actors) {
      if (hidden(p, a, t)) continue;
      const gait = gaits.get(a.id);
      if (a.dead && t - gait.down > 0.72) continue;
      bounds.center.set(a.x, height(a) + 1.15, a.z);
      const distance = camera.position.distanceTo(bounds.center);
      const inView = frustum.intersectsSphere(bounds);
      if (distance > 9 && (!inView || covered(camera.position, a, cover)))
        continue;
      effectsList.push(a);
      if (a === watch || (!clip && a === p) || !inView) continue;
      gait.distance = distance;
      gait.rank = crowd ? detailRank(gait, a, t, detailFrame) : distance;
      visible.push(a);
    }
    visible.sort(
      (a, b) => gaits.get(a.id).rank - gaits.get(b.id).rank || a.id - b.id,
    );
    fx(effectsList, t);
    fragments?.(effectsList, gaits, t, clip, resolution);
    trails(t);
    crates.forEach((mesh, i) => {
      const d = game.drops[i],
        stage = d && delivery(d, t, game.opts.online, ceilings[i]);
      mesh.visible = !!stage;
      if (!stage) return;
      const [marker, ring, beam, sail] = mesh.children;
      mesh.position.y = stage.height;
      mesh.rotation.z = stage.flying && !gentle ? 0.055 * Math.sin(t * 5) : 0;
      marker.visible = beam.visible = !stage.flying;
      sail.visible = stage.flying;
      ring.position.y = 0.025 - stage.height;
      ring.scale.setScalar(1 + (gentle ? 0 : stage.land * 0.72));
      beam.material.opacity = 0.09 + stage.land * 0.27;
      marker.position.y = 1.4 + 0.12 * Math.sin(3 * t);
      marker.rotation.y = 2 * t;
    });
    for (const b of bots.values()) b.visible = false;
    let rigsLeft = crowd ? 4 : 8;
    labels.length = 0;
    const maxRigs =
      crowd && !game.scoped
        ? Math.round((ultra ? 16 : game.opts.quality ? 12 : 8) * resolution)
        : 32;
    for (let i = 0; i < visible.length; i++) {
      const a = visible[i];
      const distance = gaits.get(a.id).distance;
      const infected = game.bio && !!a.team;
      const key =
        a.id * 64 +
        (game.opts.online
          ? a.elite
            ? 30 + ["guard", "blaze", "mist", "phantom"].indexOf(a.elite) * 6
            : level(a) * 6
          : 0) +
        (a.hunter
          ? 5
          : a.carrier
            ? 4
            : a.boss
              ? 3
              : a.runner
                ? 2
                : Number(infected));
      let bot = bots.get(key);
      if (!bot) {
        const kind =
          (key % 64) + ":" + !!a.team + ":" + (infected ? a.strain : "");
        if (!templates.has(kind))
          templates.set(kind, actor(infected, !a.team, a));
        bot = templates.get(kind).clone();
        bot.children[0].material = bot.children[0].material.clone();
        bot.add(new T.Group());
        bots.set(key, bot);
      }
      if (!bot.parent) scene.add(bot);
      let label = bot.children[5];
      label.visible =
        (game.opts.online &&
          (!a.bot || a.carrier || a.hunter || (distance < 8 && t >= 20))) ||
        a.boss ||
        a.runner ||
        a.hitUntil + 1.5 > t;
      if (label.visible && !a.dead) {
        projected
          .set(a.x, height(a) + 2.38, a.z)
          .applyMatrix4(camera.matrixWorldInverse);
        const depth = -projected.z;
        const k = Math.min(1, distance / 5) / Math.max(0.2, depth);
        const gait = gaits.get(a.id);
        gait.lx = projected.x / depth;
        gait.ly = projected.y / depth;
        gait.lw = k * (a.carrier ? 0.94 : 0.8);
        gait.lh = k * 0.19;
        label.visible =
          depth > 0 &&
          !labels.some(
            (q) =>
              Math.abs(gait.lx - q.lx) < gait.lw + q.lw &&
              Math.abs(gait.ly - q.ly) < gait.lh + q.lh,
          );
        if (label.visible) labels.push(gait);
      } else label.visible = false;
      if (label.visible) {
        if (!label.isSprite) {
          bot.remove(label);
          label = tag(a);
          bot.add(label);
          // The tag is always slot five, before the optional skeleton.
          if (bot.children.length > 6)
            bot.children.splice(5, 0, bot.children.pop());
        }
        label.userData.update(a);
        const scale = Math.min(1, distance / 5);
        label.scale.set(1.55 * scale, 0.34 * scale, 1);
      }
      if (a.boss) bot.scale.set(1.48, 1.08, 1.48);
      else if (a.carrier) bot.scale.set(1.15, 1, 1.15);
      bot.children[0].material.emissive.set(
        a.hitUntil > t
          ? 0xdc5627
          : a.windup > t
            ? 0xff2511
            : a.rush > t
              ? 0x72a521
              : a.armor
                ? 0x15487e
                : a.arc > t
                  ? 0x951fff
                  : a.slow > t
                    ? 0x00769d
                    : a.shield > 0
                      ? 0x293f4e
                      : 0,
      );
      bot.visible = true;
      const gait = gaits.get(a.id);
      bot.position.set(a.x, height(a), a.z);
      bot.rotation.y = -gait.facing;
      bot.children[1].rotation.x =
        Math.cos(gait.phase * Math.PI * 2) * gait.weight * 0.55 * gait.forward;
      bot.children[2].rotation.x = -bot.children[1].rotation.x;
      bot.children[3].visible =
        !infected &&
        !a.hunter &&
        a.flash > t &&
        (a.held == null || a.held < 0 || gear[a.held]?.cap > 0);
      bot.children[0].position.y = bot.children[3].visible ? 0.045 : 0;
      const threshold =
        fidelity * (crowd ? 0.8 : 1) * Math.max(0.7, resolution);
      const near =
        game.scoped ||
        distance < 8 ||
        (i < maxRigs &&
          distance < threshold + (bot.userData.rig?.body.visible ? 1.6 : 0));
      const articulated =
        near && (bot.userData.rig || distance < 3 || rigsLeft-- > 0);
      const body = bot.userData.rig?.body;
      if (body) {
        if (articulated && !body.parent) bot.add(body);
        if (!articulated && body.parent) body.removeFromParent();
      }
      pose(bot, a, t, infected, !!articulated, gait, prop);
      if (articulated && bot.userData.rig) {
        gait.detailFrame = detailFrame;
        if (distance < (game.opts.quality ? 16 : 10))
          arcs?.add(bot.userData.rig, gait, a, t, resolution < 0.8 ? 6 : 16);
      }
      if (bot.userData.rig)
        bot.userData.rig.mesh.castShadow =
          distance < (crowd ? 11 : 18) && resolution > 0.7;
      if (a.dead && (!near || !bot.userData.rig)) bot.visible = false;
    }
    arcs?.finish();
    // Invisible Object3Ds still traverse their entire skeleton during updateMatrixWorld.
    for (const b of bots.values())
      if (b.parent && !b.visible) b.removeFromParent();
    renderer.clear();
    renderer.render(scene, camera);
    if (p.dead || game.scoped || clip) return;
    const w = game.gun;
    const dual = paired(w.id);
    prepareHands(w);
    guns.forEach((parts, id) =>
      parts.forEach((m) => {
        if (m) m.visible = id === w.id;
      }),
    );
    const parts = guns.get(w.id),
      gun = parts[1];
    if (oldGear !== w) {
      oldGear = w;
      switched = t;
    }
    const drawIn = Math.max(0, 1 - (t - switched) / 0.24);
    const kick =
      drawIn > 0 && !(p.flash > t)
        ? 0
        : Math.max(0, 1 - (w.delay - Math.min(game.cool, w.delay)) / 0.12);
    const load = game.reload ? Math.sin((Math.PI * game.reload) / w.load) : 0;
    const stride = gaits.get(p.id),
      phase = stride.phase * Math.PI * 2,
      pace = stride.weight;
    const sway = Math.sin(phase) * 0.015 * pace;
    const bob =
      Math.sin(t * 2.8) * 0.0024 +
      Math.cos(phase * 2) * pace * 0.009 -
      0.032 * stride.landing +
      (stride.air ? 0.014 : 0) +
      mutate * 0.096;
    const offset = Math.min(1, eye.aspect / 0.98);
    blades.forEach((drawBlade, i) =>
      drawBlade(
        !w.cap && parts[i],
        w,
        p,
        t,
        offset,
        bob,
        sway,
        drawIn,
        gentle || game.echo?.clip ? null : game.bladeHit,
      ),
    );
    flash.visible = false;
    const inspect =
      game.inspectAt == null || game.aim || game.reload
        ? 0
        : Math.sin(
            Math.PI * T.MathUtils.clamp((t - game.inspectAt) / 1.85, 0, 1),
          ) ** 2;
    cell.visible = meter.visible = false;
    if (w.cap) {
      gun.position.set(
        0.245 * offset + sway,
        (w === barrett || w.id === 12 || w.id === 13 || w === meteor
          ? -0.375
          : -0.295) -
          load * 0.13 +
          bob,
        w === barrett ? -0.72 + kick * 0.11 : -0.57 + kick * 0.045,
      );
      gun.rotation.set(
        (w.id === 12 || w.id === 13 ? 0.044 : 0.085) +
          kick * (w === barrett ? 0.104 : 0.049) +
          load * 0.6,
        0.14 + load * 0.11 * (w.id % 3),
        -0.07 - load * (0.58 + 0.08 * Math.abs(w.id % 4)),
      );
      gun.position.x -= inspect * 0.18;
      gun.position.y += inspect * 0.14;
      gun.position.z -= inspect * (w === barrett ? 0.28 : 0.17);
      gun.rotation.y += inspect * 0.85;
      gun.rotation.z += inspect * 0.65;
      gun.rotation.x += 0.011 * (w.id % 4) * kick;
      if (load > 0.12) {
        cell.visible = true;
        cell.position.copy(gun.position);
        cell.position.x -= 0.115 * load;
        cell.position.y += load * 0.22;
        cell.rotation.set(t * 6, t * 3, load * 3);
        cell.scale.x = cell.scale.z = load;
        cell.material.color.set(w.color);
      }
      flash.visible = p.flash > t && kick > 0.57 && !game.reload;
      flash.material.color.set(w === barrett ? 0xff6848 : 0xffd355);
      flash.scale.setScalar(w === barrett ? 2 : 1);
      flash.position.copy(
        gun.localToWorld(
          new T.Vector3(
            0,
            0.015,
            -[
              0.91, 1.07, 0.68, 0.5, 0.59, 0, 0, 0, 0.81, 0.6, 0, 1.48, 1.1,
              1.1,
            ][w.id] || -1,
          ),
        ),
      );
      gun.position.y -= 0.21 * drawIn;
      gun.rotation.z += 0.55 * drawIn + sway * 1.4 - stride.side * pace * 0.048;
      gun.rotation.x += 0.07 * stride.landing - (stride.air ? 0.045 : 0);
      if ([0, 1, 2, 8].includes(w.id)) {
        meter.visible = true;
        const f = game.reload
          ? 1 - game.reload / w.load
          : T.MathUtils.clamp(game.ammo[game.slot] / w.cap, 0, 1);
        meter.scale.x = Math.max(0.025, f);
        meter.position
          .set((f - 1) * 0.043, 0.093, 0.143)
          .applyQuaternion(gun.quaternion)
          .add(gun.position);
        meter.quaternion.copy(gun.quaternion);
        meter.material.color.set(
          f < 0.22 ? 0xff4a14 : game.reload ? 0xffbf3c : 0x36eaff,
        );
      }
    }
    if (w.cap && [8, 11, 12, 13, -3, -4].includes(w.id)) {
      gun.material.emissive
        .set(w.color)
        .multiplyScalar(0.028 + 0.018 * Math.sin(4 * t) + 0.23 * kick);
    }

    if (!w.cap && inspect)
      for (const part of parts)
        if (part) {
          part.position.y += 0.09 * inspect;
          part.rotation.z += inspect * 0.45;
          part.rotation.y += inspect * 0.27;
        }
    hands.forEach((hand, i) => {
      const side = i ? 1 : -1;
      hand.visible = i === 1 || dual || w.slot === 0;
      if (w.cap) {
        anchor.set(
          i ? 0.02 : -0.086,
          i ? -0.121 : -0.113,
          i ? 0.112 : w.id === 2 ? -0.123 : -0.235,
        );
        hand.position
          .copy(anchor.applyQuaternion(gun.quaternion))
          .add(gun.position);
        if (!i) {
          hand.position.y -= load * 0.18;
          hand.position.x -= load * 0.13;
          hand.position.z += load * 0.19;
        }
        hand.rotation.set(
          i ? 0.55 : 0.43 + load * 0.52,
          (i ? 0.19 : -0.64) + 0.78 * inspect,
          (i ? 0.45 - load * 0.55 : -0.64 + load * 0.5) + 0.54 * inspect,
        );
      } else {
        const blade = parts[i];
        if (!blade) return;
        anchor.set(0, -0.042, w === claw || w.id === 17 ? 0.055 : 0.137);
        hand.position
          .copy(anchor.applyQuaternion(blade.quaternion))
          .add(blade.position);
        hand.rotation.set(
          0.28 + blade.rotation.x * 0.38,
          blade.rotation.y * 0.7,
          side * 0.48 + blade.rotation.z * 0.54,
        );
      }
      hand.material.emissive.set(w === claw ? 0x184726 : dual ? 0x092b44 : 0);
      if (steps.morph) {
        hand.material.emissive
          .set(w === claw ? 0xad44fc : 0x34caff)
          .multiplyScalar(0.52 * steps.morph);
        hand.rotation.z += (i ? 1 : -1) * mutate * 0.45;
      }
    });
    renderer.clearDepth();
    renderer.render(arms, eye);
  }
  // Stage the first visible rigs and texture uploads behind the loading screen.
  draw();
  await phase(3);
  if (crowd) {
    draw();
    await phase(3);
  }
  frames = 0;
  warming = false;
  lastFrame = undefined;
  return {
    draw,
    gaits,
    close() {
      observer.disconnect();
      for (const m of props.values()) {
        m.geometry.dispose();
        m.material.dispose();
      }
      sun.shadow.dispose();
      for (const bot of bots.values()) {
        if (!bot.parent) scene.add(bot);
        const body = bot.userData.rig?.body;
        if (body && !body.parent) bot.add(body);
      }
      dispose(arms, renderer);
      dispose(scene, renderer);
    },
  };
}
