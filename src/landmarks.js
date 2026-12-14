import * as T from "three";

// Bake architecture and light strips separately so the strips stay bright in shadow.
export function landmarks(scene, game, shape, model, sign) {
  const snow = game.opts.map === 3;
  const { box: b, tube: t } = shape,
    L = model(),
    light = L.box;
  const r = game.radius,
    blue = 0x2ef6ff,
    pink = 0xff3a9f,
    night = 0x222343,
    ice = 0xe8f6ff,
    carbon = 0x22364c,
    orange = 0xff691f;
  const wall = snow ? 0x83a1b7 : night;
  const line = snow ? 0x759aba : 0x505379;
  for (let i = -r; i <= r; i += 3) {
    b(i, 0.003, 0, 0.025, 0.005, 2 * r, line);
    b(0, 0.003, i, 2 * r, 0.005, 0.025, line);
  }
  // A continuous guide stripe through the snowfield, perimeter circuit on the roof.
  for (const s of [-1, 1]) {
    const u = s * (snow ? 1.72 : r - 3);
    b(u, 0.012, 0, 0.12, 0.01, 2 * r, snow ? orange : blue);
    for (let j = -r + 1; j < r; j += 2) {
      b(u + s * 0.23, 0.013, j, 0.09, 0.009, 1.15, snow ? carbon : pink);
      if (!snow) b(j, 0.013, u, 1.15, 0.009, 0.12, pink);
    }
    for (const rotated of [true, false]) {
      const edge = (fn, x, y, z, w, h, d, c) =>
        rotated ? fn(z * s, y, x, d, h, w, c) : fn(x, y, z * s, w, h, d, c);
      const h = snow ? 2.2 : 1.3;
      edge(b, 0, h / 2, r + 0.24, 2 * r + 0.6, h, 0.48, wall);
      edge(b, 0, h, r, 2 * r, 0.15, 0.25, carbon);
      edge(
        light,
        0,
        h - 0.2,
        r - 0.03,
        2 * r,
        0.065,
        0.05,
        snow ? 0xffc457 : s > 0 ? pink : blue,
      );
      for (let i = -r; i <= r; i += 3) {
        edge(b, i, h * 0.55, r, 0.23, h * 1.15, 0.21, snow ? ice : night);
        if (snow && i % 6 === 0) {
          edge(b, i, 2.9, r, 0.09, 1.6, 0.09, carbon);
          edge(b, i, 3.56, r, 0.15, 0.46, 0.15, orange);
        }
      }
      if (!snow) {
        for (let i = -5; i <= 5; i++) {
          const x = i * 6 + 1,
            y = 9 + Math.pow(Math.sin(i * 9.9 + s + (rotated ? 5 : 0)), 2) * 28,
            z = r + 10 + 3 * Math.cos(i * 5);
          edge(b, x, y / 2, z, 5.2, y, 5, i % 2 ? 0x1d2247 : 0x343165);
          edge(b, x, y + 0.7, z, 3, 1.4, 3, night);
          const color = i % 3 ? blue : pink;
          edge(
            light,
            x + 2.25,
            y * 0.63,
            z - 2.54,
            0.11,
            y * 0.74,
            0.06,
            color,
          );
          if (i % 3 === 0) {
            edge(b, x, y + 3, z, 0.15, 6, 0.15, carbon);
            edge(light, x, y + 6, z, 0.25, 0.34, 0.25, pink);
          }
          for (let j = 2; j < y - 1; j += 1.38)
            for (let k = -1; k <= 1; k++)
              if (Math.sin(k + 8 * j + i * 13) > 0.05)
                edge(
                  light,
                  x + k * 1.42,
                  j,
                  z - 2.54,
                  1.05,
                  0.38,
                  0.04,
                  j > y - 3 ? color : 0x8279cb,
                );
        }
      }
    }
  }
  if (snow) {
    // Low-poly ridgeline with offset snow caps.
    for (let i = 0; i < 28; i++) {
      const angle = (i * Math.PI) / 14,
        dist = 47 + (i % 4) * 4,
        height = 16 + Math.sin(i * 8) * 7 + (i % 8);
      const x = Math.sin(angle) * dist,
        z = Math.cos(angle) * dist;
      shape.peak(x, height / 2 - 2, z, 18, height, 0x7192b8, i);
      shape.peak(x, height * 0.77 - 2, z, 18 * 0.49, height * 0.49, ice, i);
    }
    for (const s of [-1, 1]) {
      const x = s * 9,
        z = s * (r + 5);
      t(x, 4, z, 2.3, 8, carbon);
      t(x, 7.5, z, 2.5, 0.8, orange);
      const antenna = new T.Group();
      const bowl = new T.Mesh(
        new T.SphereGeometry(
          6,
          24,
          8,
          0,
          Math.PI * 2,
          Math.PI * 0.68,
          Math.PI * 0.32,
        ),
        new T.MeshStandardMaterial({ color: ice, side: T.DoubleSide }),
      );
      bowl.position.y = 6;
      antenna.add(bowl);
      const mast = new T.Mesh(
        new T.CylinderGeometry(0.14, 0.12, 4),
        new T.MeshStandardMaterial({ color: carbon }),
      );
      mast.position.y = 2;
      antenna.add(mast);
      const sensor = new T.Mesh(
        new T.SphereGeometry(0.44),
        new T.MeshBasicMaterial({ color: orange }),
      );
      sensor.position.y = 4;
      antenna.add(sensor);
      antenna.rotation.x = -s * 0.85;
      antenna.rotation.z = s * 0.34;
      antenna.position.set(x, 8, z);
      scene.add(antenna);
      for (const f of [-1, 1]) {
        const px = f * 19;
        t(px, 6, z, 0.13, 12, carbon);
        b(px, 11, z, 3, 1.8, 0.24, carbon);
        for (let k = -1; k <= 1; k++)
          light(px + k * 0.88, 11, z - s * 0.14, 0.77, 1.35, 0.05, 0xfff8d8);
      }
    }
  } else {
    const moon = new T.Mesh(
      new T.CircleGeometry(5.2, 48),
      new T.MeshBasicMaterial({ color: 0xffcee7, fog: false }),
    );
    moon.position.set(-12, 26, -48);
    scene.add(moon);
    for (const s of [-1, 1]) {
      b(0, 6, s * 27, 31, 2.8, 2, night);
      light(0, 5, s * 25.95, 31, 0.1, 0.1, pink);
      for (let i = -14; i <= 14; i += 2)
        light(i, 6.35, s * 25.95, 1.72, 0.8, 0.1, 0x6599fb);
      for (const j of [-1, 1]) b(j * 14, 3, s * 27, 1, 6, 1, night);
      sign("RIFT  //  09", 0, 6.6, s * 25.8, s === 1 ? Math.PI : 0, 8, 2.5);
    }
  }
  game.boxes.forEach(({ x, z, w, d }, i) => {
    const c = snow ? (i % 4 < 2 ? orange : 0x345b88) : i % 4 < 2 ? pink : blue;
    const h = 3.1 + (i % 6 < 2 ? 1.4 : 0);
    b(x, h / 2, z, w, h, d, snow ? ice : night);
    b(x, 0.35, z, w + 0.06, 0.7, d + 0.06, carbon);
    b(x, h - 0.14, z, w + 0.1, 0.28, d + 0.1, snow ? ice : 0x50457a);
    for (const s of [-1, 1]) {
      const dz = z + (s * d) / 2,
        dx = x + (s * w) / 2;
      b(x, h - 0.79, dz, w, 1, 0.055, snow ? c : 0x131b32);
      b(dx, h - 0.79, z, 0.055, 1, d, snow ? c : 0x131b32);
      light(x, h - 0.38, dz, w, 0.088, 0.09, c);
      light(dx, h - 0.38, z, 0.09, 0.088, d, c);
      for (const j of [-1, 1]) {
        const xx = x + s * (w / 2 - 0.17),
          zz = z + j * (d / 2 - 0.17);
        b(xx, h / 2, zz, 0.36, h, 0.36, carbon);
        light(xx, h / 2, zz, 0.38, h * 0.44, 0.38, c);
      }
      for (let k = 0; k < 4; k++) {
        b(x, 1 + k * 0.14, dz, w - 0.94, 0.055, 0.08, wall);
        b(dx, 1 + k * 0.14, z, 0.08, 0.055, d - 0.94, wall);
      }
    }
    const side = z >= 0 ? 1 : -1;
    sign(
      (snow ? "P" : "N") + " / " + String(i + 1).padStart(2, "0"),
      x,
      h - 0.85,
      z + side * (d / 2 + 0.06),
      side > 0 ? 0 : Math.PI,
      Math.min(2.45, w - 0.8),
      0.69,
    );
    if (!snow) {
      t(x, h + 0.16, z, Math.min(w, d) * 0.34, 0.36, carbon);
      t(x, h + 0.36, z, Math.min(w, d) * 0.31, 0.07, c);
    }
  });
  const strips = L.build();
  strips.material.dispose();
  strips.material = new T.MeshBasicMaterial({ vertexColors: true });
  scene.add(strips);
  if (
    !snow ||
    !game.opts.quality ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const points = new Float32Array(600 * 3);
  for (let i = 0; i < points.length; i += 3) {
    points[i] = (Math.random() - 0.5) * 2 * r;
    points[i + 1] = (i * 2.876) % 15;
    points[i + 2] = (Math.random() - 0.5) * 2 * r;
  }
  const flakes = new T.BufferGeometry();
  flakes.setAttribute("position", new T.BufferAttribute(points, 3));
  scene.add(
    new T.Points(
      flakes,
      new T.PointsMaterial({
        color: 0xffffff,
        size: 0.065,
        opacity: 0.82,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  return (time) => {
    for (let i = 0; i < points.length; i += 3) {
      points[i + 1] = (15 + ((i * 2.876 - time * 1.5) % 15)) % 15;
    }
    flakes.attributes.position.needsUpdate = true;
  };
}
