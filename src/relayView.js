import * as T from "three";
import { relayColor } from "./relay.js";

// Distances in the material are in local metres. The score boundary is
// exactly the outer rim, even when a pulse travels out from the centre.
const vertexShader = `
varying vec3 p;
void main(){
  p=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = `
uniform float clock,progress,boost,energy,conflict;
uniform vec3 tint;
varying vec3 p;
float rail(float n,float r,float width) {
  float aa=min(.06,fwidth(n)+.001);
  return 1.-smoothstep(width,width+aa,abs(n-r));
}
void main(){
  float r=length(p.xz),angle=atan(p.x,p.z)/6.283185+.5;
  float sweep=fract(angle+clock*.14);
  float spoke=step(.32,fract(angle*24.));
  float phase=fract(clock*.5);
  float rim=rail(r,2.44,.033);
  float wire=rail(r,2.19,.055)*spoke;
  float inner=rail(r,.57,.014)+rail(r,.72,.027)*step(.16,fract(angle*8.+clock*.12));
  float charge=rail(r,1.99,.069)*step(angle,progress);
  float a;
  float shine;
  if(p.y<.001) {
    float band=rail(r,phase*2.42,.022)*(1.-phase);
    float grid=step(.953,max(fract(p.x*2.),fract(p.z*2.)));
    a=.075+grid*.075+rim*.96+wire*.59+inner*.78+charge+band*.55;
    a+=pow(sweep,8.)*.13+boost*(.35+.28*sin(r*11.-clock*16.));
    shine=charge+rim*.68+band+inner*.33;
  } else {
    float h=p.y;
    float tick=step(.87,fract(angle*32.))*step(h,.26);
    float scan=rail(h,phase*.95,.011)*(1.-phase);
    float pulse=pow(sweep,16.)+pow(fract(sweep+.5),16.);
    a=(1.-h)*(.25+tick*.28+scan+.24*pulse+.12*conflict+boost*.43);
    shine=tick+scan+.44*pulse;
  }
  vec3 rgb=mix(tint,vec3(1.),min(.8,.5*shine+boost*.34));
  gl_FragColor=vec4(rgb,clamp(a*energy,0.,1.));
  #include <colorspace_fragment>
}`;

// A single transparent draw for the floor and the low, open perimeter.
function footprint() {
  const vertices = [];
  for (let i = 0; i < 80; i++) {
    const a = (i * Math.PI) / 40,
      b = ((i + 1) * Math.PI) / 40;
    const x = 2.5 * Math.cos(a),
      z = 2.5 * Math.sin(a),
      u = 2.5 * Math.cos(b),
      v = 2.5 * Math.sin(b);
    vertices.push(
      0,
      0,
      0,
      x,
      0,
      z,
      u,
      0,
      v,
      x,
      0,
      z,
      x,
      1,
      z,
      u,
      1,
      v,
      x,
      0,
      z,
      u,
      1,
      v,
      u,
      0,
      v,
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  return geo;
}
export function relayView(scene, game, model, reduced) {
  if (!game.bio && !game.hot) return;
  const uniforms = {
    clock: { value: 0 },
    progress: { value: 0 },
    boost: { value: 0 },
    energy: { value: 1 },
    conflict: { value: 0 },
    tint: { value: new T.Color() },
  };
  const field = new T.Mesh(
    footprint(),
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  const head = new T.Group();
  const crown = model();
  for (let i = 0; i < 4; i++) {
    const theta = (i * Math.PI) / 2;
    for (const j of [-1, 1]) {
      const x = 0.22 * Math.cos(theta),
        z = 0.22 * Math.sin(theta);
      crown.box(x, j * 0.17, z, 0.065, 0.28, 0.068, 0x112d43, 0, 0, 0);
      crown.box(x, j * 0.24, z, 0.081, 0.065, 0.081, 0xdaffff, 0, 0, 0);
    }
  }
  const cage = crown.build();
  const crystal = new T.Mesh(
    new T.OctahedronGeometry(0.19),
    new T.MeshBasicMaterial(),
  );
  crystal.scale.y = 1.6;
  head.add(cage, crystal);
  field.add(head);
  scene.add(field);
  return (t, clip) => {
    const r = clip ? clip.relay : game.relay;
    field.visible = !!r;
    if (!r) return;
    const clock = reduced ? 0 : t;
    const elapsed = Math.max(0, t - r.start);
    const completed = r.claimed != null;
    const fade = reduced
      ? 1
      : Math.min(1, elapsed * 4, Math.max(0, r.end - t) * 3);
    field.position.set(r.x, r.y + 0.053, r.z);
    const eye = clip?.watch || game.me;
    const supplyBelow = game.drops.some(
      (d) =>
        d.ready <= t &&
        Math.hypot(d.x - r.x, d.z - r.z, (d.y || 0) - r.y) < 1.1,
    );
    const distance = Math.hypot(eye.x - r.x, eye.z - r.z);
    head.visible = !supplyBelow && distance > 2.9;
    head.position.y = 2.1 + 0.1 * Math.sin(2.7 * clock);
    head.rotation.y = clock * (r.contested ? 2.3 : 1.3);
    head.scale.setScalar(
      fade * Math.min(1, Math.max(0, distance - 2.9)) * (completed ? 1.25 : 1),
    );
    crystal.rotation.y = -2.3 * clock;
    uniforms.tint.value.set(relayColor(r, game.me));
    crystal.material.color.copy(uniforms.tint.value);
    uniforms.energy.value = fade;
    uniforms.clock.value = clock;
    uniforms.progress.value = r.charge;
    uniforms.conflict.value = Number(r.contested);
    uniforms.boost.value = reduced
      ? 0
      : completed
        ? 0.8
        : Math.max(0, 1 - elapsed * 1.3);
  };
}
