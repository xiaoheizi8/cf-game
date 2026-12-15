import * as T from "three";

// Static hulls and light strips share two batches per district. Animation never moves collision geometry.
export function orbital(scene, game, model) {
  const id = game.opts.map,
    hi = game.opts.quality > 0,
    motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hull = model(),
    led = model(),
    b = hull.box,
    l = led.box,
    run = [];
  const cyan = 0x48fbff,
    ice = 0xd1ffff,
    pink = 0xff579c,
    graphite = 0x11233d,
    metal = 0x405572;
  const flare = [];
  const tone = [
    cyan,
    0xff762f,
    0x49ffc5,
    0x93eeff,
    0xff50cb,
    0x45fff9,
    0xdd98ff,
    cyan,
    0x49ebff,
    0xff8939,
  ][id];
  const add = (mesh, x, y, z) => {
    scene.add(mesh);
    mesh.position.set(x, y, z);
    return mesh;
  };
  const sides = [-1, 1],
    pi = Math.PI;
  function ring(
    m,
    x,
    y,
    z,
    r,
    color,
    count = 40,
    width = 0.085,
    arc = 2 * pi,
    offset = 0,
  ) {
    for (let j = 0; j < count; j++) {
      const a = ((j + 0.5) * arc) / count + offset;
      m.box(
        x + r * Math.cos(a),
        y + r * Math.sin(a),
        z,
        width,
        ((r * arc) / count) * 0.93,
        width,
        color,
        0,
        0,
        a,
      );
    }
  }
  function light(mesh) {
    mesh.material.dispose();
    mesh.material = new T.MeshBasicMaterial({ vertexColors: true, fog: false });
    return mesh;
  }
  function flyer(x, y, z, travel, sign, c) {
    const m = model();
    m.box(0, 0, 0, 3.7, 0.61, 1.2, graphite);
    m.box(0.28, 0.39, 0, 1.9, 0.44, 0.98, metal, 0, 0, -0.13);
    for (const s of sides) {
      m.box(0.45, 0.4, s * 0.5, 1.37, 0.27, 0.025, cyan, 0, 0, -0.13);
      m.box(-0.6, 0.05, 1.15 * s, 1.25, 0.105, 1.84, metal, 0, s * 0.55);
      m.box(-0.97, 0.14, 1.86 * s, 1.9, 0.34, 0.45, graphite);
      m.box(-3.3, 0.15, 1.86 * s, 3, 0.11, 0.11, c);
    }
    const ship = add(m.build(), x, y, z);
    ship.rotation.y = sign < 0 ? pi : 0;
    run.push((t) => {
      ship.position.x = sign * (((t * travel + x + 98) % 96) - 48);
      ship.position.y = y + 0.64 * Math.sin(t * 0.58 + z);
    });
  }
  // The navigation pylons form a continuous light path around the edge of the play area.
  const r = game.radius;
  for (const s of sides) {
    for (let i = -r + 2; i < r; i += 4) {
      l(i, 0.026, s * (r - 1.3), 2.4, 0.018, 0.068, tone);
      l(s * (r - 1.3), 0.026, i, 0.068, 0.018, 2.4, tone);
    }
    for (const f of sides) {
      const x = s * (r + 2),
        z = f * (r + 2);
      b(x, 7, z, 1.52, 14, 1.52, graphite);
      b(x, 15, z, 0.46, 4, 0.46, metal);
      l(x - 0.8 * s, 8, z, 0.07, 10, 0.24, tone);
      l(x, 17, z, 0.55, 0.29, 0.55, pink);
      flare.push([x, 17, z, pink]);
      for (const h of [4, 12, 14]) b(x, h, z, 1.95, 0.42, 1.95, metal);
    }
  }
  if (id <= 4) {
    const x = id === 4 ? -6 : 2,
      y = id === 3 ? 19 : 13,
      z = -r - 6,
      R = id === 3 ? 9 : 7;
    ring(hull, x, y, z, R, graphite, 52, 0.85);
    ring(led, x, y, z + 0.46, R, tone, 64, 0.18);
    ring(led, x, y, z + 0.45, R - 0.38, ice, 44, 0.065);
    const dial = model();
    for (let j = 0; j < 4; j++)
      ring(
        dial,
        0,
        0,
        0,
        R + 0.89,
        j % 2 ? tone : ice,
        11,
        0.14,
        pi * 0.32,
        pi * 0.5 * j,
      );
    const arc = add(light(dial.build()), x, y, z);
    run.push((t) => (arc.rotation.z = t * 0.11));
    for (const s of sides) {
      b(x + s * R, y * 0.38, z, 0.76, y * 0.85, 1.2, graphite);
      l(x + s * R, y * 0.38, z + 0.62, 0.09, y * 0.84, 0.04, tone);
      flare.push([x + s * R, y, z + 0.8, tone]);
    }
    for (const o of game.boxes) {
      for (const s of sides)
        l(
          o.x,
          0.38,
          o.z + s * (o.d / 2 + 0.046),
          o.w * 0.77,
          0.058,
          0.04,
          tone,
        );
    }
  }
  if (id === 0) {
    for (const s of sides) {
      // Hollow cargo shelters on existing open lanes.
      const x = 15 * s,
        z = 10 * s;
      b(x, 3.48, z, 4.2, 0.25, 6, metal);
      for (let i = -3; i <= 3; i++) {
        b(x, 3.26, z + i * 0.91, 4.16, 0.18, 0.12, graphite);
        l(x, 3.155, z + i * 0.91, 2.9, 0.034, 0.06, cyan);
      }
      const boat = model();
      boat.box(0, 0, 0, 23, 3, 4, graphite);
      boat.box(5, 2.4, 0, 4, 3, 3, metal);
      for (let j = -3; j < 3; j++)
        boat.box(3.6 + j * 0.65, 3, -s * 1.6, 0.51, 0.49, 0.12, ice);
      for (let j = 0; j < 5; j++)
        boat.box(-9 + 2.3 * j, 2, 0, 2.2, 2, 3, j % 2 ? 0xb95532 : 0x21577a);
      const hull = add(boat.build(), 0, 3.45, s * 22);
      run.push((t) => {
        hull.position.y = 3.52 + 0.23 * Math.sin(t);
        hull.position.x = 4 * Math.sin(t * 0.07);
      });
    }
    const sea = add(
      new T.Mesh(
        new T.PlaneGeometry(36, 3.6),
        new T.MeshStandardMaterial({
          color: 0x177e92,
          metalness: 0.54,
          roughness: 0.16,
        }),
      ),
      0,
      0.012,
      0,
    );
    sea.rotation.x = -pi / 2;
    for (let j = -12; j <= 12; j++)
      b(j * 1.5, 0.027, 0, 1.36, 0.038, 3.8, metal);
    run.push((t) => (sea.position.y = 0.012 + 0.009 * Math.sin(t * 2)));
  } else if (id === 1 || id === 2) {
    for (const s of sides) {
      for (let i = 0; i < 7; i++) {
        const y = 4.5 + i * 0.94;
        hull.tube(13 * s, y, 23, 2.27, 0.49, graphite);
        led.tube(13 * s, y + 0.34, 23, 2.13, 0.14, tone);
      }
    }
    flyer(0, 13, 21, 5, 1, tone);
  } else if (id === 3) {
    tracks(scene, run, game);
    flyer(0, 16, -29, 5, -1, tone);
  } else if (id === 4) {
    for (let j = 0; j < (hi ? 7 : 3); j++)
      flyer(
        j * 17,
        5 + j * 2.1,
        (j % 3 ? 1 : -1) * (25 + j),
        7 + j,
        j % 2 ? 1 : -1,
        j % 2 ? cyan : pink,
      );
  } else if (id === 5) {
    for (const s of sides) {
      for (let k = 1; k <= 5; k++) {
        const y = 4 * k;
        b(s * 10, y - 0.09, -10.87, 8, 0.57, 0.52, graphite);
        l(s * 10, y - 0.02, -10.59, 7.97, 0.108, 0.068, k % 2 ? cyan : ice);
        for (let j = 0; j < 6; j++)
          l(
            s * (13.5 - 0.35 * j),
            y - 0.248,
            -10.58,
            0.18,
            0.135,
            0.063,
            0xffb944,
            0,
            0,
            0.38 * s,
          );
      }
      b(s * 13.74, 10, -10.67, 0.63, 20, 0.6, graphite);
      l(s * 13.72, 10, -10.33, 0.16, 20, 0.08, cyan);
      for (const y of [4, 12, 20]) flare.push([s * 13.73, y, -10.1, cyan]);
      for (let j = 0; j < 4; j++) {
        const x = s * (9.4 + j * 1.18),
          z = -19 + 0.44 * (j % 2);
        b(x, 20.32, z, 1.05, 0.64, 1.32, graphite);
        l(x, 20.55, z + 0.67, 0.96, 0.044, 0.044, cyan);
        hull.ball(x, 21, z, 0.62, 0.78, 0.62, j % 2 ? 0x508f71 : 0x296468);
      }
      for (let i = 0; i < 9; i++)
        l(s * 4.98, 0.048, 1 + i * 1.13, 0.09, 0.027, 0.76, ice);
      l(21 + s * 1.4, 2.05, 4, 0.073, 0.06, 8.9, ice, -Math.atan(0.5));
      for (let i = 1; i < 8; i++)
        l(
          21 + s * 0.34,
          i * 0.5 + 0.056,
          i,
          0.81,
          0.035,
          0.09,
          ice,
          -Math.atan(0.5),
          -0.39 * s,
        );
      for (let j = 0; j < 5; j++)
        b(s * (7 + j * 1.32), 3.72, -14, 0.78, 0.31, 2.3, graphite);
      l(s * 9.55, 3.53, -14, 6.2, 0.07, 0.14, 0xffd478);
    }
    ring(led, 0, 17.58, -10.45, 1.66, cyan, 40, 0.092);
    ring(led, 0, 17.58, -10.45, 1.22, ice, 3, 0.138);
    flyer(30, 18, 24, 4, -1, pink);
  } else if (id === 6) {
    flare.push([-5, 21.48, -13.86, 0xffab54], [-5, 14, -11.06, 0xffb549]);
    ring(led, -5, 14, -11.27, 1.57, tone, 60, 0.068);
    for (let i = 0; i < 12; i++) {
      const a = (i * pi) / 6;
      l(
        -5 + 1.13 * Math.cos(a),
        14 + 1.13 * Math.sin(a),
        -11.24,
        0.225,
        0.06,
        0.05,
        ice,
        0,
        0,
        a,
      );
    }
    for (const [width, speed] of [
      [0.94, 0.115],
      [0.62, 0.00958],
    ]) {
      const h = model();
      h.box(0, width / 2, 0, 0.09, width, 0.062, graphite);
      const hand = add(h.build(), -5, 14, -11.19);
      run.push((t) => (hand.rotation.z = -speed * (t + 15)));
    }
    for (const s of sides) {
      for (let i = -10; i <= 10; i += 4) {
        const z = 10 + 2.82 * s;
        b(i, -2, z, 0.46, 4, 0.32, graphite);
        l(i, -2, z - 0.21 * s, 0.09, 2.4, 0.09, tone);
        b(i, -0.76, z - 0.65 * s, 0.49, 0.38, 1.7, metal, -s * 0.69);
      }
      for (let j = 0; j < 4; j++) {
        b(
          s * (15.4 + j * 1.36),
          4.42,
          3.75,
          0.92,
          0.7 + 0.51 * Math.sin(j * 3 + s),
          0.43,
          metal,
          0,
          0,
          j * 0.11,
        );
        l(-5 + s * (3.2 + j * 1.52), 6, -11.84, 0.088, 2.5, 0.05, tone);
      }
    }
    ring(hull, -5, 14, -23, 10, graphite, 61, 0.38);
    ring(led, -5, 14, -22.7, 10, tone, 80, 0.081);
  } else if (id === 8) {
    for (const s of sides) {
      flyer(s * 19, 14, -18, 7, s, tone);
      flyer(s * 12, 22, 14, 4, -s, pink);
      ring(hull, 0, 15, s * 36, 12, graphite, 48, 0.86);
      ring(led, 0, 15, s * 35.45, 12, ice, 48, 0.21);
      ring(led, 0, 15, s * 35.45, 10.8, cyan, 38, 0.33, pi * 0.83, 0.28);
      for (let i = -4; i <= 4; i++) flare.push([s * 3.5, 0.16, i * 5, tone]);
    }
  } else if (id === 9) {
    for (const s of sides)
      for (let j = -2; j <= 2; j++) {
        const x = s * 34,
          z = j * 14,
          h = 11 + 7 * Math.cos(j * 5 + s);
        b(x, h / 2, z, 7, h, 9, graphite);
        for (let u = 1; u < h; u += 2) {
          b(x - s * 3.5, u, z, 0.28, 0.32, 9, metal);
          for (let i = -2; i < 3; i++)
            if ((j + i + u) % 3 === 0)
              l(x - s * 3.66, u + 0.53, z + i * 1.6, 0.15, 0.42, 1.2, tone);
        }
        flare.push([x, h, z, tone]);
      }
  } else {
    for (const s of sides) {
      const z = 31.5 * s;
      for (let i = -2; i <= 2; i++) flare.push([i * 12, 10, 28 * s, cyan]);
      const glass = add(
        new T.Mesh(
          new T.BoxGeometry(60, 12, 1.2),
          new T.MeshPhongMaterial({
            color: 0x089cba,
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
            shininess: 70,
          }),
        ),
        0,
        6,
        z,
      );
      for (let i = 0; i < 7; i++) l(0, i * 1.95, z, 60, 0.048, 0.05, cyan);
      for (let i = 0; i < (hi ? 3 : 1); i++) {
        const pod = model();
        for (let j = 0; j < 5; j++) {
          const x = 2.7 * j,
            y = 1.2 * Math.sin(i + j),
            Z = j % 2;
          pod.ball(x, y, Z, 1.15, 0.31, 0.44, 0x5094b8);
          pod.box(x, y + 0.27, Z, 0.77, 0.19, 0.98, 0x143651, 0, 0.38);
          for (const f of sides) {
            pod.box(
              x - 1.07,
              y + f * 0.24,
              Z,
              0.6,
              0.16,
              0.12,
              cyan,
              0,
              0,
              -f * 0.68,
            );
            pod.ball(x + 0.74, y + 0.055, Z + f * 0.29, 0.1, 0.095, 0.057, ice);
          }
        }
        const shoal = add(pod.build(), 0, 5, z + s * (2 + i));
        run.push((t) => {
          const a = t * 0.081 + i * 2.04 + s;
          shoal.position.x = 20 * Math.sin(a);
          shoal.position.y = 4 + i * 2 + 0.6 * Math.cos(t + a);
          shoal.rotation.y = Math.cos(a) > 0 ? 0 : pi;
          shoal.rotation.z = 0.08 * Math.sin(t * 2 + i);
          glass.material.opacity = 0.31 + 0.05 * Math.sin(t);
        });
      }
    }
  }
  add(hull.build(), 0, 0, 0);
  if (hi) atmosphere(scene, run, game, flare, tone);
  const lights = add(light(led.build()), 0, 0, 0);
  run.push((t) =>
    lights.material.color.setScalar(1.16 + 0.17 * Math.sin(t * 1.5)),
  );
  if (hi && [1, 3, 4, 7].includes(id)) weather(scene, id, run, r);
  return (t, gaits) => {
    for (const fn of run) fn(motion ? t : 0, gaits);
  };
}

// Halo sprites are drawn in one pass with depth testing so they disappear behind cover.
function atmosphere(scene, run, game, lamps, tone) {
  const geometry = new T.BufferGeometry().setFromPoints(
    lamps.map(([x, y, z]) => new T.Vector3(x, y, z)),
  );
  geometry.setAttribute(
    "tint",
    new T.Float32BufferAttribute(
      lamps.flatMap((p) => new T.Color(p[3]).toArray()),
      3,
    ),
  );
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { time: { value: 0 }, alarm: { value: 0 } },
    vertexShader: `attribute vec3 tint; varying vec3 glow;
    uniform float time,alarm;
    void main(){
      glow=mix(tint,vec3(1.,.06,.025),alarm)*(.79+.21*sin(time*2.+position.x));
      vec4 v=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*v;
      gl_PointSize=clamp(4800./max(-v.z,1.),12.,190.);
    }`,
    fragmentShader: `varying vec3 glow;
    void main(){
     vec2 v=gl_PointCoord-.5;
     float r=length(v);
     float f=exp(-r*11.)*.61+exp(-abs(v.y)*175.-abs(v.x)*7.)*.94;
     gl_FragColor=vec4(glow,f*(1.-smoothstep(.33,.49,r)));
    }`,
  });
  scene.add(new T.Points(geometry, material));
  const pulse = new T.Mesh(
    new T.RingGeometry(0.955, 1, 72),
    new T.MeshBasicMaterial({
      color: tone,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  );
  pulse.rotation.x = -Math.PI * 0.5;
  scene.add(pulse);
  let burst = 0;
  run.push((t) => {
    const alarm = game.opts.online && t > 15 && t < 22;
    material.uniforms.time.value = t;
    material.uniforms.alarm.value = alarm ? 0.65 + 0.35 * Math.sin(t * 8) : 0;
    const p = game.me;
    if (alarm && t >= 20 && !burst) burst = 20;
    const end = Math.max(
      p.awakening || 0,
      burst ? burst + 1.4 : 0,
      p.burst || 0,
    );
    pulse.visible = end > t && end - t < 1.4;
    if (pulse.visible) {
      const f = 1 - (end - t) / 1.4;
      pulse.material.color.set(alarm ? 0xff5630 : tone);
      pulse.position.set(p.x, (p.y || 0) + 0.13, p.z);
      pulse.scale.setScalar(0.25 + 12 * f);
      pulse.material.opacity = 0.82 * (1 - f);
    }
  });
}
function weather(scene, id, run, r) {
  const n = id === 3 ? 1250 : 540,
    fall = id === 4 ? 19 : id === 3 ? 3.3 : -2;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random();
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  const mat = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      tone: {
        value: new T.Color(
          id === 1 ? 0xff9812 : id === 7 ? 0x51fffa : 0xffffff,
        ),
      },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `uniform float time;
 void main(){
 vec3 p=position;
 p.y=mod(p.y*16.-time*(${fall.toFixed(1)}),16.);
 p.x=mod(p.x*60.+sin(time*.45)*p.y*0.45+60.,60.)-30.;
 p.z=(p.z-.5)*${(2 * r).toFixed(1)};
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp(${id === 4 ? "52." : "23."}/max(1.,-mv.z),1.,9.);
 }`,
    fragmentShader: `uniform vec3 tone;void main(){vec2 v=gl_PointCoord-.5;float f=length(v*vec2(${id === 4 ? "5." : "1."},1.));gl_FragColor=vec4(tone,(1.-smoothstep(.08,.5,f))*.65);}`,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  run.push((t) => (mat.uniforms.time.value = t));
}

function tracks(scene, run, game) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(0.16, 0.006, 0.31),
    new T.MeshBasicMaterial({ color: 0x809eba }),
    128,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const tmp = new T.Object3D();
  let i = 0;
  run.push((t, gaits) => {
    for (const a of game.all) {
      const g = gaits.get(a.id);
      if (!g?.contact || a.dead || a.jump) continue;
      const side = g.phase < 0.5 ? 0.115 : -0.115;
      tmp.position.set(
        a.x + side * Math.cos(a.yaw),
        0.021,
        a.z + side * Math.sin(a.yaw),
      );
      tmp.rotation.y = -a.yaw;
      tmp.updateMatrix();
      mesh.setMatrixAt(i++ % 128, tmp.matrix);
      mesh.count = Math.min(128, i);
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
}
