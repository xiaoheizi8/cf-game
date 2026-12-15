import { skyworks } from "./skyworks.js";
import * as T from "three";
import { liftAt } from "./world.js";
import { horizon } from "./horizon.js";
import { palms } from "./scenery.js";
import { PREP } from "./rules.js";

const midnight = 0x102536,
  brass = 0xf3ae52,
  turquoise = 0x51edf5,
  white = 0xf4ede1,
  gold = 0xffd58b;
// World-aligned surface detail, including a baked contact channel and tile joints.
function weathering(mesh, quality) {
  const g = mesh.geometry,
    p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(n.getX(i)) > 0.6 ? p.getZ(i) : p.getX(i),
      v = Math.abs(n.getY(i)) > 0.6 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / 4, v / 4);
  }
  const size = quality === 2 ? 256 : 128;
  function texture(fn) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const offset = (y * size + x) * 4;
        data.set(fn(x, y), offset);
        data[offset + 3] = 255;
      }
    const tex = new T.DataTexture(data, size, size);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.anisotropy = quality === 2 ? 8 : quality ? 4 : 1;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipMapLinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
  const relief = (x, y) =>
    x % (size / 4) === 0 || y % (size / 4) === 0 ? 0.46 : 1;
  const grain = texture((x, y) => {
    const v =
      relief(x, y) *
      (224 + Math.random() * 25 + 6 * Math.sin(x * 0.4 + Math.sin(y * 0.5)));
    return [v, v, v];
  });
  const mat = mesh.material;
  mat.map = grain;
  if (quality) {
    mat.normalMap = texture((x, y) => [
      127 + 42 * (relief(x - 1, y) - relief(x + 1, y)) + Math.random() * 9,
      127 + 42 * (relief(x, y - 1) - relief(x, y + 1)) + Math.random() * 9,
      251,
    ]);
    mat.roughnessMap = grain;
    mat.aoMap = grain;
    mat.aoMapIntensity = 0.48;
  }
}
function signage(scene, text, x, y, z, wide, colour, rotation = 0) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 160;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0c1e2e";
  ctx.fillRect(0, 0, 1024, 160);
  ctx.fillStyle = colour;
  ctx.shadowColor = colour;
  ctx.shadowBlur = 17;
  ctx.font = "bold 92px Arial";
  ctx.textAlign = "center";
  ctx.fillText(text, 512, 114, 974);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const plate = new T.Mesh(
    new T.PlaneGeometry(wide, wide / 6.4),
    new T.MeshBasicMaterial({ map: tex }),
  );
  plate.position.set(x, y, z);
  plate.rotation.y = rotation;
  scene.add(plate);
  return plate;
}
function water(scene, x, z, w, d, c) {
  const mat = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, tint: { value: new T.Color(c) } },
    vertexShader: `varying vec3 world;
    void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `uniform float t;uniform vec3 tint;varying vec3 world;
    void main(){
      vec2 q=world.xz;
      vec3 eye=normalize(cameraPosition-world);
      float a=sin(q.x*3.+t+sin(q.y*5.-t))+sin(q.y*7.+t*2.+sin(q.x*3.+t));
      float b=sin(q.y*24.+a*3.+t*.6);
      vec3 normal=normalize(vec3(a*.086,1.,b*.068));
      vec3 ray=reflect(-eye,normal);
      float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
      vec3 sky=mix(vec3(.9,.53,.41),vec3(.14,.25,.48),smoothstep(.0,.85,ray.y));
      float glint=pow(max(0.,dot(ray,normalize(vec3(-.58,.41,-1.)))),48.);
      vec3 c=mix(tint*(.52+.09*a),sky,.13+.67*fresnel);
      c+=vec3(1.,.86,.68)*glint+vec3(.47,.92,1.)*(pow(abs(a)*.5,10.)*.41+pow(max(b,0.),14.)*.11);
      gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.035, z);
  scene.add(mesh);
  return mat.uniforms.t;
}
export function district(scene, game, model) {
  const w = game.world,
    id = w.id,
    hotel = id === 5,
    village = id === 6,
    lab = id === 7,
    Q = game.opts.quality;
  const m = model(),
    l = model(),
    b = m.box,
    t = m.tube,
    s = m.ball,
    lit = l.box;
  const haze =
      id === 8
        ? 0x9acdea
        : id === 9
          ? 0xb67357
          : hotel
            ? 0xe39482
            : village
              ? 0x6577a0
              : 0x29647e,
    accent =
      id === 9 ? 0xff6a25 : hotel ? 0xff8664 : village ? 0xffae48 : turquoise,
    stone =
      id === 9
        ? 0x896c61
        : id === 8
          ? 0xdce4f0
          : hotel
            ? 0xdac5b6
            : village
              ? 0x868997
              : 0x809baa,
    floor =
      id === 9
        ? 0x534549
        : id === 8
          ? 0x636f83
          : hotel
            ? 0xb99e94
            : village
              ? 0x535c6c
              : 0x456076,
    trim = hotel ? 0x563549 : village ? 0x332f40 : 0x172d48;
  scene.fog = new T.FogExp2(haze, village ? 0.021 : 0.013);
  const skyTime = horizon(scene, id, Q),
    anim = [],
    liquid = [];
  const sun = scene.children.find((o) => o.isDirectionalLight);
  if (sun) {
    sun.color.set(hotel ? 0xffc495 : 0xa5d7ff);
    sun.position.set(-21, 25, -28);
    sun.shadow.camera.updateProjectionMatrix();
  }
  const ambient = scene.children.find((o) => o.isHemisphereLight);
  if (ambient)
    ambient.groundColor.set(hotel ? 0x886276 : village ? 0x48497b : 0x104064);
  if (ambient)
    ambient.color.set(hotel ? 0xffe0d6 : village ? 0xb9c5ff : 0x9bdaff);
  function add(obj, x, y, z) {
    obj.position.set(x, y, z);
    scene.add(obj);
    return obj;
  }
  function block(o, c) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(o.w, o.h, o.d),
      new T.MeshStandardMaterial({ color: c, metalness: 0.5, roughness: 0.24 }),
    );
    return add(mesh, o.x, o.y + o.h / 2, o.z);
  }
  for (const o of w.floors) {
    const { x, z, y, d, w: wide, kind, grade, axis } = o;
    if (kind === "skyglass") {
      const pane = block({ ...o, h: 0.18, y: y - 0.18 }, 0x67cfea);
      Object.assign(pane.material, {
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      for (let j = -2; j <= 2; j++)
        lit(x + j, y - 0.05, z, 0.045, 0.1, d, 0x9ffcff);
    } else if (kind === "stairs") {
      for (let i = 0; i < 20; i++) {
        const u = x - wide / 2 + 0.25 + i * 0.5;
        b(u, y - 2 + i * 0.2 + 0.02, z, 0.51, 0.24, d, stone);
        lit(u - 0.23, y - 2 + i * 0.2 + 0.12, z, 0.04, 0.04, d, accent);
      }
    } else {
      const factor = Math.sqrt(1 + grade * grade);
      b(
        x,
        y - 0.115,
        z,
        axis === "x" ? wide * factor : wide,
        0.23,
        axis === "z" ? d * factor : d,
        kind === "ground" ? floor : kind === "slide" ? turquoise : stone,
        axis === "z" ? -Math.atan(grade) : 0,
        0,
        axis === "x" ? Math.atan(grade) : 0,
      );
    }
    if (y > 0 && !grade) {
      for (const j of [-1, 1]) {
        b(x, y - 0.21, z + (j * d) / 2, wide, 0.36, 0.13, trim);
        lit(x, y - 0.08, z + (j * d) / 2, wide, 0.052, 0.15, accent);
        if (wide > 7)
          for (let u = -wide / 2 + 0.6; u < wide / 2; u += 2.2)
            lit(x + u, y - 0.28, z + j * d * 0.44, 0.62, 0.08, 0.42, gold);
      }
    }
  }
  for (const o of w.walls) {
    const { x, z, y, h, d, w: wide, kind } = o;
    if (kind === "glass") {
      const g = block(o, 0x68def8);
      Object.assign(g.material, { transparent: true, opacity: 0.38 });
      anim.push(() => (g.visible = !(w.broken & (1 << o.index))));
      continue;
    }
    if (kind === "door") {
      const g = block(o, 0x385873);
      const laser = new T.Mesh(
        new T.BoxGeometry(wide, 0.036, 0.3),
        new T.MeshBasicMaterial({ color: 0xff4755 }),
      );
      g.add(laser);
      anim.push((time) => {
        laser.visible = !(w.open & (1 << o.index));
        laser.position.y = reduced ? 0 : Math.sin(time * 2.7 + o.index) * 1.12;
      });
      anim.push(
        () =>
          (g.position.y = T.MathUtils.lerp(
            g.position.y,
            y + h / 2 + (w.open & (1 << o.index) ? 2.94 : 0),
            0.24,
          )),
      );
      lit(x, y + h + 0.2, z, wide, 0.17, 0.5, turquoise);
      continue;
    }
    if (kind === "car") {
      b(x, y + 0.6, z, wide, 1.02, d, trim);
      b(x, y + 1.2, z, wide * 0.62, 0.62, d * 0.9, midnight);
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          t(
            x + i * 1.3,
            y + 0.36,
            z + j * 0.93,
            0.38,
            0.21,
            midnight,
            Math.PI / 2,
          );
      continue;
    }
    b(
      x,
      y + h * 0.5,
      z,
      wide,
      h,
      d,
      kind === "foundation" ? trim : kind === "tank" ? 0x13577a : stone,
    );
    b(x, y + 0.22, z, wide + 0.05, 0.44, d + 0.05, trim);
    b(x, y + h - 0.17, z, wide + 0.055, 0.32, d + 0.06, trim);
    if (kind === "tank") {
      for (const a of [0.66, h - 0.64])
        lit(x, y + a, z, wide + 0.13, 0.14, d + 0.14, turquoise);
    }
    if (wide > 2 && h >= 3 && kind !== "tank" && kind !== "foundation") {
      for (let k = -wide / 2 + 1.15; k <= wide / 2 - 1; k += 2.35) {
        const u = x + k,
          Y = y + 1.94;
        for (const j of [-1, 1]) {
          b(u, Y, z + j * (d / 2 + 0.035), 1.84, 2.2, 0.08, trim);
          lit(
            u,
            Y,
            z + j * (d / 2 + 0.082),
            1.58,
            1.93,
            0.03,
            Math.floor(5 * u + y) % 3
              ? hotel
                ? 0x55436a
                : village
                  ? 0x784634
                  : 0x24628c
              : hotel
                ? gold
                : village
                  ? 0xffad56
                  : 0x59faff,
          );
          b(u, Y, z + j * (d / 2 + 0.109), 0.065, 2, 0.045, trim);
          b(u, Y + 0.48, z + j * (d / 2 + 0.11), 1.7, 0.075, 0.046, trim);
        }
      }
    }
  }
  for (const o of w.lifts) {
    const lift = block({ ...o, y: 0, h: 0.23 }, 0xffbc35);
    anim.push((time) => (lift.position.y = liftAt(time) - 0.115));
    for (const j of [-1, 1])
      t(o.x + (j * o.w) / 2, 2, o.z - o.d / 2, 0.07, 4.6, accent);
    signage(scene, "LIFT", o.x, 4.56, o.z - o.d / 2, 2.4, "#ffbc35");
  }
  for (const o of w.pads) {
    for (const radius of [1, 1.35]) {
      const rim = add(
        new T.Mesh(
          new T.RingGeometry(radius - 0.06, radius, 40),
          new T.MeshBasicMaterial({ color: turquoise }),
        ),
        o.x,
        0.065,
        o.z,
      );
      rim.rotation.x = -Math.PI / 2;
    }
    const jet = new T.InstancedMesh(
      new T.OctahedronGeometry(0.055),
      new T.MeshBasicMaterial({ color: 0xa7fdff }),
      80,
    );
    const dummy = new T.Object3D();
    add(jet, o.x, 0, o.z);
    jet.frustumCulled = false;
    anim.push((time) => {
      for (let i = 0; i < 80; i++) {
        const f = (time * 0.72 + i * 0.617) % 1,
          r = f * 1.32;
        dummy.position.set(
          Math.sin(i * 7) * r,
          0.1 + f * (1 - f) * (hotel ? 10 : 6),
          Math.cos(i * 7) * r,
        );
        dummy.scale.set(1, 2.7, 1);
        dummy.updateMatrix();
        jet.setMatrixAt(i, dummy.matrix);
      }
      jet.instanceMatrix.needsUpdate = true;
    });
  }
  // Recessed utility lighting under the crossing.
  for (let i = -10; i <= 10; i += 4)
    lit(i, -0.27, w.trench, 1, 0.08, 1.2, accent);
  for (const j of [-1, 1]) {
    b(0, 1.02, 30.3 * j, 61, 2, 0.6, trim);
    b(30.3 * j, 1.02, 0, 0.6, 2, 61, trim);
    lit(0, 2, 30 * j, 60, 0.064, 0.1, accent);
    lit(30 * j, 2, 0, 0.1, 0.064, 60, accent);
    for (let i = -27; i <= 27; i += 6) {
      b(i, 1.22, 30 * j, 0.45, 2.44, 0.8, stone);
      lit(i, 2.56, 30 * j, 0.36, 0.28, 0.4, gold);
    }
  }
  const crowns = [],
    windy = model(),
    leaf = windy.box;
  function tree(x, z, h) {
    t(x, h / 2, z, 0.19, h, 0x664439);
    if (hotel) {
      crowns.push([x, z, h]);
    } else {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        leaf(
          x + Math.sin(a) * 0.78,
          h - i * 0.4,
          z + Math.cos(a) * 0.78,
          0.15,
          0.16,
          2.8,
          0x352d3d,
          -0.68,
          a,
        );
        leaf(
          x + Math.sin(a) * 1.56,
          h + 0.62 - i * 0.4,
          z + Math.cos(a) * 1.56,
          0.09,
          0.09,
          1.42,
          0x352d3d,
          -0.98,
          a + 0.4,
        );
      }
    }
  }
  if (hotel || village) {
    for (const j of [-1, 1]) {
      for (let z = -24; z < 26; z += 7) tree(j * 26, z, 5 + Math.sin(z) * 1.3);
      for (let x = -24; x < 26; x += 6) tree(x, j * 29, 6 + Math.sin(x));
      if (hotel)
        for (let z = 0; z <= 15; z += 5) tree(j * 12, z, 5 + Math.cos(z));
    }
    if (hotel) anim.push(palms(scene, crowns, Q));
    else {
      const branches = windy.build();
      scene.add(branches);
      anim.push((time) => (branches.position.x = 0.1 * Math.sin(time * 1.4)));
    }
  }
  if (hotel) {
    const holo = signage(
      scene,
      "SOLARA   /   SKY SPA",
      10.5,
      5.95,
      -9.44,
      5,
      "#63fff3",
    );
    Object.assign(holo.material, {
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    anim.push((time) => {
      holo.position.y = 5.95 + (reduced ? 0 : 0.11 * Math.sin(time * 1.5));
    });
    liquid.push(
      water(scene, 5.9, 4.7, 7.7, 7.6, 0x15cddd),
      water(scene, -5.9, 4.7, 7.7, 7.6, 0x16b4c9),
      water(scene, 0, 6, 3.7, 3.7, 0x24bcee),
    );
    for (const j of [-1, 1]) {
      b(-5.9, 0.04, 4.7 + j * 3.85, 7.9, 0.07, 0.18, white);
      b(-5.9 + j * 3.9, 0.04, 4.7, 0.18, 0.07, 7.8, white);
      b(5.9, 0.04, 4.7 + j * 3.85, 7.9, 0.07, 0.18, white);
      b(5.9 + j * 3.9, 0.04, 4.7, 0.18, 0.07, 7.8, white);
      for (let i = 0; i < 5; i++) {
        const x = j * (5 + i * 2.08);
        b(x, 0.47, -14, 1.65, 0.86, 0.78, trim);
        b(x, 0.98, -14, 1.74, 0.16, 0.83, stone);
        for (let k = 1; k < 5; k++) {
          b(x, k * 4 + 0.27, -17, 1.77, 0.56, 2.6, 0xe2bcb1);
          b(x, k * 4 + 0.68, -17.89, 1.4, 0.26, 0.65, white);
        }
      }
      for (let f = 0; f < 6; f++) {
        const z = 1 + f * 1.8;
        b(j * 11, 0.26, z, 1.6, 0.27, 0.91, 0xffe2bd);
        b(j * 11.7, 0.64, z, 0.22, 1, 0.91, 0xf19372, 0, 0, -j * 0.31);
      }
      for (let k = 1; k <= 5; k++)
        for (let x = 8.4; x < 14; x += 0.62)
          b(j * x, k * 4 + 0.49, -11, 0.04, 0.95, 0.04, brass);
      for (let k = 1; k <= 5; k++)
        b(j * 11.1, k * 4 + 0.98, -11, 5.8, 0.07, 0.07, brass);
    }
    // Vertical ribs and illuminated cornices frame the stairwell.
    for (const s of [-1, 1]) {
      for (const x of [8.25, 13.9]) {
        b(s * x, 10, -11.17, 0.34, 20, 0.48, trim);
        lit(s * x, 10, -10.91, 0.07, 20, 0.045, gold);
        b(s * x, 20.21, -11.17, 0.6, 0.5, 0.63, brass);
      }
      for (let k = 1; k <= 5; k++) {
        b(11.1 * s, k * 4 - 0.17, -10.88, 5.65, 0.29, 0.57, trim);
        lit(11.1 * s, k * 4 - 0.14, -10.58, 5.65, 0.065, 0.04, gold);
      }
      for (let i = 0; i < 6; i++) {
        const z = 3 + i * 1.6;
        lit(10.23 * s, 0.062, z, 0.09, 0.05, 0.82, gold);
      }
    }
    // Parasol canopies around the water.
    for (const x of [12, -12])
      for (const z of [2.5, 7.5]) {
        t(x, 1.4, z, 0.055, 2.8, white);
        m.peak(
          x,
          2.82,
          z,
          1.94,
          0.72,
          x > 0 ? 0xe57955 : 0x359c9f,
          Math.PI * 0.33,
        );
        t(x, 2.42, z, 1.68, 0.095, white);
      }
    signage(scene, "S O L A R A", -9, 18.32, -10.75, 8, "#ffd6a2");
    signage(scene, "LOBBY    /    01", 0, 3.32, -10.65, 6, "#fff4b4");
    signage(scene, "L U N A   BAR", -20, 3, -0.1, 6, "#77fff5");
    const helipad = add(
      new T.Mesh(
        new T.RingGeometry(3.6, 3.82, 48),
        new T.MeshBasicMaterial({ color: white }),
      ),
      0,
      20.04,
      -16,
    );
    helipad.rotation.x = -Math.PI / 2;
    for (const j of [-1, 1]) lit(j, 20.05, -16, 0.42, 0.036, 4, white);
    lit(0, 20.05, -16, 2, 0.035, 0.4, white);
    const craft = model(),
      rotor = model();
    craft.ball(0, 0, 0, 1.13, 0.95, 2.3, midnight);
    craft.ball(0, 0.16, -1.2, 1, 0.62, 1.3, 0x488397);
    craft.box(0, 0.1, 3, 0.42, 0.46, 4.1, trim);
    craft.box(0, 0.62, 4.7, 0.18, 1.47, 0.78, brass);
    craft.tube(0, 1, 0, 0.12, 0.6, trim);
    rotor.box(0, 0, 0, 10, 0.065, 0.24, midnight);
    rotor.box(0, 0, 0, 0.24, 0.065, 10, midnight);
    const heli = craft.build(),
      fan = rotor.build();
    heli.add(fan);
    fan.position.y = 1.3;
    scene.add(heli);
    const beacon = add(
      new T.Mesh(
        new T.SphereGeometry(0.135, 8, 5),
        new T.MeshBasicMaterial({ color: 0xff3412 }),
      ),
      0,
      1,
      4.7,
    );
    heli.attach(beacon);
    anim.push((time) => {
      const a = time * 0.13,
        hover = game.bio ? T.MathUtils.smoothstep(22 - game.time, 0, 14) : 0;
      heli.position.set(
        33 * Math.cos(a) * (1 - hover),
        16 + 4 * Math.sin(a * 2) * (1 - hover) + 6 * hover,
        31 * Math.sin(a) * (1 - hover) - 16 * hover,
      );
      heli.rotation.y = -a + Math.PI;
      fan.rotation.y = time * 27;
      beacon.visible = time % 1 < 0.28;
    });
  } else if (village) {
    liquid.push(water(scene, 0, 6, 59, 3, 0x355171));
    for (let i = -2; i <= 2; i++)
      b(0, 0.07, 6 + i * 0.72, 6, 0.12, 0.66, 0x766352);
    for (const j of [-1, 1]) {
      for (let k = -1; k <= 1; k++)
        b(3 * j, 0.52, 6 + k * 1.5, 0.25, 1, 0.25, stone);
      b(3 * j, 1, 6, 0.17, 0.16, 4, trim);
      for (const f of [-1, 1])
        b(18 * j + f * 2.16, 5.05, 0, 5, 0.25, 9.5, 0x553247, 0, 0, -f * 0.48);
      for (let i = -3; i <= 3; i++) {
        b(i * 7, 2.4, 35 * j, 6.6, 5, 7, 0x695569);
        for (const f of [-1, 1])
          b(
            i * 7 + 1.72 * f,
            5.92,
            35 * j,
            4.4,
            0.27,
            8,
            trim,
            0,
            0,
            -f * 0.54,
          );
        for (let k = -1; k <= 1; k++)
          lit(i * 7 + k * 1.7, 3.2, 31.45 * j, 0.67, 1.12, 0.06, gold);
      }
      b(-5 + j * 4.5, 10, -15, 10.6, 0.3, 11, trim, 0, 0, -j * 0.45);
      for (let k = 0; k < 8; k++)
        b(-5 + j * 3, 0.44, -18 + k * 0.75, 3, 0.65, 0.39, 0x644137);
    }
    b(-5, 12, -14, 4.9, 8, 4.9, stone);
    m.peak(-5, 18, -14, 4.2, 6, trim, Math.PI / 4);
    t(-5, 14, -11.5, 1.48, 0.21, midnight, Math.PI / 2);
    t(-5, 14, -11.36, 1.3, 0.12, gold, Math.PI / 2);
    // Both hands are animated by orbital().
    b(-5, 21.2, -14, 0.14, 2.66, 0.16, brass);
    b(-5, 21.47, -14, 1.48, 0.16, 0.16, brass);
    for (let i = 0; i < 14; i++) {
      const x = -10 + i * 0.8;
      b(x, -3.26, 12, 0.54, 1.48, 0.5, trim);
      lit(x, -2.46, 12, 0.13, 0.21, 0.11, gold);
    }
    // Low moving mist follows the stream. Keep the centre of the screen readable.
    const bankMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader:
        "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 v;uniform float time;void main(){float x=v.x*54.+time;float a=sin(x*.52+v.y*3.)*.1+sin(x*.27-time*.24)*.14;float fog=1.-smoothstep(.01,.53,abs(v.y-.45+a));gl_FragColor=vec4(.63,.76,.87,.24*fog);}",
    });
    if (Q)
      for (const z of [5.2, 6.6, -21, 22])
        add(new T.Mesh(new T.PlaneGeometry(60, 2.5), bankMat), 0, 0.84, z);
    anim.push((time) => (bankMat.uniforms.time.value = time * 0.65));
    const mill = model();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      mill.box(
        Math.cos(a) * 2.5,
        Math.sin(a) * 2.5,
        0,
        5,
        0.17,
        0.14,
        trim,
        0,
        0,
        a,
      );
      mill.box(
        Math.cos(a) * 3.35,
        Math.sin(a) * 3.35,
        0,
        3.3,
        0.94,
        0.12,
        0xdcbca3,
        0,
        0,
        a,
      );
    }
    const fan = add(mill.build(), 12, 5.6, -12.75);
    anim.push((time) => (fan.rotation.z = time * 0.58));
    m.peak(12, 7, -16, 4.1, 3.2, trim, 0.5);
    for (let j = 0; j < 10; j++) {
      const bird = model();
      for (const f of [-1, 1])
        bird.box(0.28 * f, 0, 0, 0.68, 0.07, 0.26, midnight, 0, 0, 0.42 * f);
      const raven = add(bird.build(), 0, 0, 0);
      anim.push((time) => {
        const a = time * 0.31 + j * 0.19;
        raven.position.set(
          Math.sin(a) * 16,
          11 + Math.sin(a * 3 + j),
          Math.cos(a) * 9 - 11,
        );
        raven.scale.y = Math.sin(8 * time + j);
        raven.rotation.y = -a;
      });
    }
    t(-10, 0.44, 1, 1.15, 0.86, stone);
    t(-10, 0.91, 1, 0.91, 0.12, midnight);
    // A bank of valley fog rolls over the lower path.
    anim.push(
      (time) =>
        (scene.fog.density =
          0.021 + (reduced ? 0 : 0.003 * Math.sin(time * 0.31))),
    );
  } else if (lab) {
    for (const j of [-1, 1]) {
      for (let i = -28; i < 30; i += 4) {
        b(i, 6, j * 30, 1, 13, 1, midnight);
        lit(i, 6, j * 29.48, 0.15, 9, 0.1, turquoise);
        b(j * 30, 6, i, 1, 13, 1, midnight);
        lit(j * 29.48, 6, i, 0.12, 9, 0.17, turquoise);
        b(i, 12, 0, 1, 1, 60, trim);
        lit(i, 11.45, 0, 0.18, 0.07, 60, turquoise);
      }
      for (let i = 0; i < 4; i++) {
        const z = i * 6 - 12;
        t(j * 24, 3, z, 1.82, 6, midnight);
        for (const y of [0.5, 5.7]) l.tube(j * 24, y, z, 1.89, 0.2, turquoise);
        s(j * 24, 3, z, 1.83, 2.58, 1.83, 0x147e85);
        for (let f = -1; f <= 1; f++)
          s(j * 22.2, 2.6 + f * 0.63, z + 0.39 * f, 0.35, 0.58, 0.36, 0x8ae692);
      }
      for (let i = 0; i < 5; i++)
        t(
          j * (12 + i * 0.54),
          9,
          0,
          0.24,
          60,
          i % 2 ? 0x467794 : 0xd4643b,
          Math.PI / 2,
        );
    }
    for (let i = 0; i < 4; i++) {
      const ring = add(
        new T.Mesh(
          new T.TorusGeometry(2.6 + i * 0.5, 0.12, 8, 48),
          new T.MeshBasicMaterial({ color: i % 2 ? turquoise : 0xb391ff }),
        ),
        0,
        7 + i * 0.7,
        0,
      );
      anim.push((time) =>
        ring.rotation.set(1.5 + 0.24 * Math.sin(time + i), time + i, 0.15),
      );
    }
    const scan = add(
      new T.Mesh(
        new T.CylinderGeometry(0.19, 2.24, 7, 24, 1, true),
        new T.MeshBasicMaterial({
          transparent: true,
          blending: T.AdditiveBlending,
          color: turquoise,
          opacity: 0.09,
          depthWrite: false,
        }),
      ),
      0,
      4,
      0,
    );
    const band = add(
      new T.Mesh(
        new T.TorusGeometry(2.1, 0.046, 6, 42),
        new T.MeshBasicMaterial({ color: turquoise }),
      ),
      0,
      1,
      0,
    );
    band.rotation.x = Math.PI / 2;
    anim.push((time) => {
      const h = (time * 0.55) % 1;
      band.position.y = 0.4 + 6.8 * h;
      band.scale.setScalar(1 - 0.91 * h);
      scan.material.opacity = 0.054 + 0.032 * Math.cos(time * 4);
    });
    const core = add(
      new T.Mesh(
        new T.IcosahedronGeometry(1.82, 1),
        new T.MeshBasicMaterial({ color: 0xe1ffff, wireframe: true }),
      ),
      0,
      8,
      0,
    );
    anim.push((time) => (core.rotation.y = time));
    signage(scene, "ABYSS  /  07", 0, 7, 18.16, 10, "#7effff");
  }
  if (id >= 8) skyworks({ id, scene, m, l, anim, add, signage, quality: Q });
  const solid = m.build();
  solid.receiveShadow = solid.castShadow = true;
  weathering(solid, Q);
  scene.add(solid);
  const lights = l.build();
  lights.material.dispose();
  lights.material = new T.MeshBasicMaterial({ vertexColors: true });
  scene.add(lights);
  const emergency = add(new T.PointLight(accent, 36, 15), 0, 4, 3);
  const count = Q ? 850 : 210,
    points = new T.BufferGeometry(),
    p = new Float32Array(count * 3);
  for (let i = 0; i < p.length; i++) p[i] = (Math.random() - 0.5) * 58;
  points.setAttribute("position", new T.BufferAttribute(p, 3));
  const particles = new T.Points(
    points,
    new T.PointsMaterial({
      size: village ? 0.058 : 0.094,
      color: lab ? turquoise : white,
      opacity: 0.66,
      transparent: true,
      depthWrite: false,
    }),
  );
  const drift = { value: 0 };
  particles.material.onBeforeCompile = (shader) => {
    shader.uniforms.drift = drift;
    shader.vertexShader =
      "uniform float drift;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
     vec3 transformed=position;
     transformed.y=mod(position.y+drift,19.)-2.;
     transformed.x+=.3*sin(position.z+drift*.55);
    `,
      );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <logdepthbuf_vertex>",
      "gl_PointSize=clamp(gl_PointSize,1.,6.);\n#include <logdepthbuf_vertex>",
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      diffuseColor.a*=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
      #include <opaque_fragment>
    `,
    );
  };
  particles.frustumCulled = false;
  scene.add(particles);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (time) => {
    const bio = game.bio && (!game.opts.online || time >= PREP),
      phase = 0.5 + 0.5 * Math.sin(time * 0.075);
    const pre = game.opts.online && time >= PREP - 5 && time < PREP;
    const alert = pre || (bio && time % 21 < 4),
      storm = village && time % 17 < 0.23 && !reduced;
    skyTime.time.value = time;
    skyTime.alarm.value = alert ? 1 : bio ? 0.45 : 0;
    emergency.color.set(bio || pre ? 0xff3529 : accent);
    emergency.intensity = alert
      ? 72 + (reduced ? 0 : 42 * Math.sin(time * 4))
      : 32;
    if (sun)
      sun.intensity = storm
        ? 4.8
        : (hotel || id === 8 ? 2.15 : 1.16) + phase * 0.65;
    if (ambient) ambient.intensity = alert ? 1.26 : hotel ? 2.03 : 1.83;
    lights.material.color.set(alert ? 0xe85253 : 0xffffff);
    for (const fn of anim) fn(time);
    for (const u of liquid) u.value = time;
    particles.material.color.set(
      bio ? 0xb1ff73 : id === 9 ? 0xffaf58 : lab ? turquoise : white,
    );
    drift.value = reduced ? 0 : (village ? -6 : 0.76) * time;
  };
}
