import * as T from "three";

// All fixed architecture uses the same two material batches as the district.
export function skyworks({ id, scene, m, l, anim, add, signage, quality }) {
  const b = m.box,
    lit = l.box,
    dark = 0x172338,
    metal = 0x475974,
    ivory = 0xd4dde1,
    ice = 0x54faff,
    amber = 0xffb025;
  const airport = id === 8;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sides = [-1, 1];
  if (airport) {
    for (const s of sides) {
      // Chamfered cargo frames make the two scales of cover recognisable.
      for (const [cx, cz, w, d, h] of [
        [6, 10, 4, 2, 2],
        [7, -8, 3, 4, 2.5],
      ]) {
        const x = s * cx;
        for (const f of sides) {
          const z = cz + f * (d * 0.5 + 0.04);
          b(x, h * 0.5, z, w - 0.3, h - 0.55, 0.08, dark);
          b(x, h * 0.5, z + f * 0.05, w - 0.46, h - 0.78, 0.04, metal);
          for (let i = -2; i <= 2; i++)
            b(
              x + i * w * 0.155,
              h * 0.5,
              z + f * 0.08,
              0.11,
              h - 0.86,
              0.04,
              dark,
            );
          for (const k of sides) {
            b(
              x + k * (w / 2 - 0.23),
              h * 0.5,
              z + f * 0.05,
              0.22,
              h - 0.22,
              0.2,
              ivory,
            );
            lit(
              x + k * (w / 2 - 0.23),
              h * 0.77,
              z + f * 0.17,
              0.12,
              0.32,
              0.055,
              amber,
            );
          }
          b(x, h - 0.33, z + f * 0.13, w - 0.9, 0.08, 0.04, ice);
        }
      }
      // Paired suspended terminals, vented nacelles and landing guidance.
      for (const z of [-6, 6]) {
        const x = 16 * s;
        m.tube(x, 3.33, z, 2.02, 1.01, dark);
        l.tube(x, 2.81, z, 1.72, 0.12, ice);
        m.tube(x, 2.66, z, 1.4, 0.26, metal);
        for (let j = -2; j <= 2; j++)
          lit(x + j * 0.45, 2.52, z, 0.16, 0.04, 1.44, ice);
      }
      for (let j = 0; j < 12; j++) {
        b(s * 21, 3.54, j * 1.35 - 7.4, 0.32, 0.68, 0.83, metal);
        lit(
          s * 20.86,
          3.55,
          j * 1.35 - 7.4,
          0.1,
          0.42,
          0.31,
          j % 3 ? ice : amber,
        );
      }
      for (let j = -8; j <= 8; j++) {
        lit(s * 3.5, 0.021, j * 3, 0.16, 0.018, 1.86, ivory);
        b(s * 3.76, 0.017, j * 3, 0.16, 0.014, 2.99, metal);
        if (Math.abs(j) > 4) b(s * 1.52, 0.025, j * 3, 1.86, 0.02, 0.43, ivory);
      }
      for (const j of [-1, 1]) {
        const x = s * 23,
          z = j * 35;
        b(x, 5, z, 3.6, 22, 4, dark);
        for (let i = 0; i < 4; i++) {
          b(x, 11 + i * 1.55, z, 5 + i * 0.85, 1.36, 5 + i * 0.74, metal);
          lit(x, 11.74 + i * 1.55, z, 5 + i * 0.85, 0.105, 5 + i * 0.74, ice);
        }
        b(x, 17.5, z, 9, 1.5, 8, ivory);
        b(x, 20, z, 0.18, 5, 0.18, dark);
        l.ball(x, 22.51, z, 0.2, 0.2, 0.2, amber);
      }
      for (let i = 0; i < 5; i++) {
        const x = (5 + i) * s;
        b(x, 3.21, 3.82, 0.28, 1.12, 0.24, metal, 0, 0, s * 0.59);
        lit(x, 3.04, 3.96, 0.18, 0.32, 0.06, ice, 0, 0, s * 0.59);
      }
    }
    b(0, 3.16, 4, 9, 1.35, 0.22, dark);
    signage(scene, "08   /   STRATUS", 0, 3.16, 4.12, 8.2, "#89faff");
    // High cloud banks with soft, animated edges. One instanced pass.
    vapor(scene, anim, quality ? 48 : 20, 0xc0efff, 0, reduced);
  } else {
    for (const s of sides) {
      // Fluted hyperboloid cooling towers with contrasting hazard bands.
      const profile = [];
      for (let j = 0; j <= 22; j++) {
        const y = j * 1.32;
        profile.push(new T.Vector2(4.42 + 0.016 * (y - 20) ** 2, y));
      }
      const x = s * 16,
        z = -39;
      const tower = add(
        new T.Mesh(
          new T.LatheGeometry(profile, 32),
          new T.MeshStandardMaterial({ color: 0x77625e, side: T.DoubleSide }),
        ),
        x,
        -4,
        z,
      );
      tower.receiveShadow = true;
      for (let j = 0; j <= 3; j++)
        m.tube(
          x,
          21 + j * 1.28,
          z,
          5.31 + 0.22 * j,
          1.3,
          j % 2 ? 0xad3925 : 0xbbb19b,
        );
      l.tube(x, 25.54, z, 6.01, 0.15, amber);
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        b(
          x + Math.sin(a) * 5.02,
          16,
          z + Math.cos(a) * 5.02,
          0.16,
          9,
          0.26,
          0x645453,
          0,
          a,
        );
        if (i % 3 === 0)
          lit(
            x + Math.sin(a) * 5.92,
            25.76,
            z + Math.cos(a) * 5.92,
            0.2,
            0.32,
            0.2,
            0xff4224,
          );
      }
      for (let j = 0; j < 4; j++) {
        const x = s * (13 + j * 1.31),
          z = s > 0 ? 13.05 : 2.05;
        b(x, 3.86, z, 0.25, 1.36, 0.38, 0x563a37, 0, 0, s * 0.42);
        b(x, 3.61, z + 0.13, 0.29, 0.16, 0.23, 0x261f27);
      }
      for (let i = 0; i < 11; i++) {
        const X = s * (4 + i * 2.38),
          h = 5 + Math.abs(Math.sin(i * 7 + s)) * 12;
        b(X, h * 0.5, 35, 2.15, h, 5, 0x483a43, 0, 0, s * Math.sin(i) * 0.085);
        for (let j = 1; j < h; j += 2.5)
          if (i % 3) lit(X, j, 32.43, 1.05, 0.17, 0.1, amber);
      }
      for (let j = -8; j <= 8; j++) {
        if (Math.abs(j) > 2)
          b(s * 2.4, 0.015, j * 3, 0.145, 0.017, 1.55, 0xf4b44d);
        if (j % 3 === 0)
          for (let k = 0; k < 6; k++)
            b(
              s * 24,
              0.02,
              j * 2.6 + k * 0.5,
              2.5,
              0.024,
              0.17,
              0xe79624,
              0,
              s * 0.32,
            );
      }
      for (let j = 0; j < 6; j++) {
        const x = s * (12 + j * 1.1),
          z = s === 1 ? 9 : -3;
        b(x, 4.35, z, 0.18, 1 + (j % 3), 0.17, 0x543c38, 0, 0, 0.15 * s);
      }
    }
    for (let j = 0; j < 4; j++) {
      const x = 15.1 + 0.55 * j;
      m.tube(x, 3.8, -5, 0.26, 7.6, dark);
      l.tube(x, 5.3, -5, 0.27, 0.47, 0xff5e12);
    }
    for (let i = 0; i < 28; i++) {
      const x = 16 + Math.cos(i * 12) * (0.6 + i * 0.095),
        z = -3 + i * 0.35;
      lit(
        x,
        0.036,
        z,
        0.28 + i * 0.031,
        0.016,
        0.22,
        i % 3 ? 0xff5911 : 0xffdc75,
        0,
        i * 0.41,
      );
    }
    const light = add(new T.PointLight(0xff450c, 22, 9), 16, 1, -2);
    anim.push(
      (t) =>
        (light.intensity = reduced
          ? 22
          : 26 + 5 * Math.sin(t * 4) + 3 * Math.sin(t * 9)),
    );
    signage(scene, "CINDER   /   09", 14, 3.2, 11.51, 7.7, "#ffba57");
    vapor(scene, anim, quality ? 44 : 18, 0xb39786, 1, reduced);
  }
}
function vapor(scene, anim, n, color, smoke, reduced) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      t: { value: 0 },
      tone: { value: new T.Color(color) },
      smoke: { value: smoke },
    },
    vertexShader: `uniform float t,smoke;varying vec2 v;varying float strength;
    void main(){
     float i=float(gl_InstanceID);
     float phase=fract(t*.047+i*.321);
     float s=mod(i,2.)*2.-1.;
     float a=i*2.4+t*.012;
     vec3 cloud=vec3(cos(a)*42.,sin(i*3.)*3.+4.,sin(a)*42.);
     vec3 plume=vec3(s*16.+phase*8.+sin(i)*3.,24.+phase*18.,-39.+cos(i)*2.);
     vec4 pos=modelViewMatrix*vec4(mix(cloud,plume,smoke),1.);
     pos.xy+=position.xy*mix(vec2(28.,9.),vec2(9.+phase*11.),smoke);
     v=uv-.5;strength=mix(.58,.37*sin(phase*3.14159),smoke);
     gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader: `varying vec2 v; varying float strength; uniform vec3 tone;
    void main(){float r=length(v);gl_FragColor=vec4(tone*(1.+v.y*.6),strength*(1.-smoothstep(.03,.49,r)));}`,
  });
  const group = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, n);
  group.frustumCulled = false;
  scene.add(group);
  if (!reduced) anim.push((t) => (mat.uniforms.t.value = t));
}
