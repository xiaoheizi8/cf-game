import * as T from "three";

// Tapered leaves, all trees in one draw. Anchor their roots to the crown.
export function palms(scene, trees, quality) {
  const pos = [],
    colors = [],
    bend = [];
  for (const [x, z, h] of trees) {
    const n = quality ? 12 : 9,
      segments = quality ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + x * 0.6 + z,
        u = Math.cos(a),
        v = Math.sin(a);
      const len = 2.85 + 0.49 * Math.sin(27 * a),
        lift = i % 3 === 0 ? 1.6 : 1.14;
      const color = new T.Color(
        [0x297e63, 0x49994e, 0x205950, 0x447d4b][i % 4],
      );
      function put(k, side, notch) {
        const f = k / segments,
          r = f * len,
          span = side * Math.sin(Math.PI * f) ** 0.66 * 0.44 * notch;
        pos.push(
          x + r * u + span * v,
          h + lift * Math.sin(f * 2.75) - 1.14 * f * f - Math.abs(span) * 0.6,
          z + r * v - span * u,
        );
        const shade =
          (side === 0 ? 1.15 : side === 1 ? 0.88 : 0.68) * (0.7 + f * 0.55);
        colors.push(color.r * shade, color.g * shade, color.b * shade);
        bend.push(f * f);
      }
      for (let j = 0; j < segments; j++) {
        for (const s of [-1, 1]) {
          put(j, 0, 1);
          put(j, s, 0.65);
          put(j + 1, s, 1);
          put(j, 0, 1);
          put(j + 1, s, 1);
          put(j + 1, 0, 1);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("bend", new T.Float32BufferAttribute(bend, 1));
  const wind = { value: 0 };
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader =
      "attribute float bend;uniform float wind;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
     vec3 transformed=position;
     float wave=sin(wind+position.x*.65+position.z*.23);
     transformed.xy+=vec2(.18,.13)*wave*bend;
   `,
      );
  };
  scene.add(new T.Mesh(geo, mat));
  return (t) => {
    wind.value = t * 1.6;
  };
}

// A single alpha batch grounds walls and crates even with shadow maps disabled.
export function contactShadows(scene, boxes) {
  const pos = [],
    alpha = [];
  for (const o of boxes) {
    if (
      o.kind === "glass" ||
      o.kind === "door" ||
      o.kind === "foundation" ||
      o.y > 0
    )
      continue;
    const x = o.w * 0.5,
      z = o.d * 0.5;
    for (let i = 0; i < 4; i++) {
      for (const [j, m] of [
        [i, 0],
        [i, 1],
        [i + 1, 1],
        [i, 0],
        [i + 1, 1],
        [i + 1, 0],
      ]) {
        const k = j % 4;
        pos.push(
          o.x + (k === 0 || k === 3 ? -1 : 1) * (x + 0.68 * m),
          (o.y || 0) + 0.017,
          o.z + (k < 2 ? -1 : 1) * (z + 0.68 * m),
        );
        alpha.push(0.015, 0.009, 0.045, m ? 0 : 0.39);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(alpha, 4));
  scene.add(
    new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
    ),
  );
}

// Depth-tested billboards give selected practical lights a halo, without a full-screen blur.
export function practicals(scene, id) {
  const points = [],
    colors = [],
    scales = [];
  const lamp = (x, y, z, size, c) => {
    points.push(x, y, z);
    scales.push(size);
    colors.push(...new T.Color(c).toArray());
  };
  for (const s of [-1, 1]) {
    if (id === 5) {
      for (let i = 0; i < 5; i++) {
        lamp(s * 11, 3.78 + 4 * i, -10.52, 3.4, 0xffad46);
        lamp(s * 10.2, 0.17, 3 + 1.6 * i, 1.55, 0xffbc5a);
      }
      lamp(0, 0.48, 6, 3.4, 0x44eaff);
    } else if (id === 6) {
      for (let i = -3; i <= 3; i++) lamp(i * 7, 3.2, 31.25 * s, 4.3, 0xff873b);
      lamp(-5, 14, -11.2, 6, 0xffbc54);
    } else if (id === 7) {
      for (const z of [-15, 0, 15]) lamp(s * 24, 5.7, z, 5, 0x48eaff);
      lamp(0, 6, 0, 8, 0x888aff);
    } else if (id === 2) lamp(0, 5.18, 0, 6, 0x27dccc);
    else if (id === 4)
      for (let i = -2; i <= 2; i++) lamp(i * 6, 5, s * 25.8, 3, 0xf840ac);
    else if (id < 2)
      for (let i = -2; i <= 2; i++) lamp(i * 6, 3.63, s * 17.88, 2, 0xffab45);
  }
  if (!points.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("tint", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("size", new T.Float32BufferAttribute(scales, 1));
  const height = { value: 720 };
  const material = new T.ShaderMaterial({
    uniforms: { pixels: height },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `attribute vec3 tint;attribute float size;uniform float pixels;varying vec3 c;
 void main(){
 vec4 mv=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp(size*pixels*projectionMatrix[1][1]*.5/max(-mv.z,.1),1.,340.);
 c=tint*smoothstep(.6,3.,-mv.z);
 }`,
    fragmentShader: `varying vec3 c;
 void main(){
 float r=length(gl_PointCoord-.5)*2.;
 gl_FragColor=vec4(c,.42*pow(max(0.,1.-r),3.));
 #include <colorspace_fragment>
 }`,
  });
  const halos = new T.Points(geometry, material);
  halos.onBeforeRender = (r) => {
    height.value = r.domElement.height;
  };
  scene.add(halos);
}
