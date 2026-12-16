import * as T from "three";
import { liftAt } from "./world.js";

// All route markings share a draw call. X across the route, Y uphill.
// The moving panels sample the same lift height as the physics step.
const vertexShader = `
attribute vec3 route;
varying vec3 tile;
uniform float lift;
void main(){
  tile=route;
  vec3 v=position;
  if(route.z==2.) v.y+=lift;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
}`;
const fragmentShader = `
varying vec3 tile;
uniform float clock,lift,travel;
uniform vec3 trim;
float stripe(float d,float radius) {
  return 1.-smoothstep(radius,radius+min(.07,fwidth(d)+.004),abs(d));
}
void main(){
  float side=abs(tile.x);
  float along=tile.y;
  float kind=tile.z;
  float tick=fract(along*.83);
  float rail=stripe(side-.93,.026);
  float dash=step(.23,tick)*stripe(side-.81,.018);
  float pulse=.52+.48*cos(3.14159*(along*.48-clock*1.28));
  float chevron=abs(fract((along+side*.55)/2.)-.5);
  float arrow=(1.-smoothstep(.042,.069,chevron))*step(side,.48);
  float mask;
  vec3 col=trim;
  if(kind<1.5){
    mask=rail+dash*.65+arrow*(kind<.5?.77:0.);
  }else if(kind<2.5){
    float edge=max(side,abs(along));
    float moving=sign(travel);
    col=(lift<.15||lift>3.85)?vec3(.1,1.,.65):vec3(1.,.45,.04);
    mask=stripe(edge-.88,.023)+stripe(edge-.76,.012);
    mask+=stripe(abs(along)+side*.54-.48,.044)*step(side,.52)*step(0.,along*moving);
  }else if(kind<3.5) {
    float r=length(tile.xy);
    float a=atan(tile.x,tile.y);
    mask=stripe(r-.91,.04)*step(.2,fract(a*1.91));
    mask+=stripe(r-fract(clock*.78),.021)*step(r,.94);
    mask+=stripe(abs(along)+side*.51-.42,.046)*step(side,.43);
  }else{
    // Broken white paint and reflective end tabs at the new bypass openings.
    float edging=max(side,abs(along));
    mask=stripe(edging-.91,.038)*step(.35,fract((side+abs(along))*3.));
    mask+=.56*stripe(abs(along)+side*.46-.53,.04)*step(side,.42);
    pulse*=.4;
  }
  if(mask<.02)discard;
  gl_FragColor=vec4(mix(col,vec3(1.),.26*pulse),min(1.,mask)*(.55+.42*pulse));
  #include <colorspace_fragment>
}`;
const palette = [
  0xffc442, 0xff733d, 0x4bffdc, 0x0972e6, 0xff79cf, 0x32ffed, 0xffcc72,
  0x52f7ff, 0x4ddaff, 0xff973e,
];
const gaps = [
  [
    [-11, 9],
    [11, -9],
  ],
  [
    [-9, 1],
    [9, -1],
  ],
  [
    [-11.5, 3.6],
    [11.5, -3.6],
  ],
  [
    [-12, 17],
    [12, -17],
  ],
  [
    [15, 8],
    [-15, -8],
  ],
];
// One GPU batch for every launch pad. Each strip follows an arc of water
// or a rising helix. Camera-distance fading keeps the boost clear up close.
function fountains(scene, game) {
  const w = game.world;
  if (!w?.pads.length) return;
  const pos = [],
    ribbon = [],
    indices = [];
  const count = game.opts.quality ? 18 : 10,
    steps = 16;
  for (const pad of w.pads)
    for (let j = 0; j < count; j++) {
      const base = pos.length / 3;
      for (let i = 0; i <= steps; i++) {
        for (const side of [-1, 1]) {
          pos.push(pad.x, 0, pad.z);
          ribbon.push(side, i / steps, j / count);
        }
        const k = base + i * 2;
        if (i < steps) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("ribbon", new T.Float32BufferAttribute(ribbon, 3));
  const uniforms = {
    clock: { value: 0 },
    water: { value: w.id === 5 },
    tint: { value: new T.Color(w.id === 5 ? 0x63ecff : palette[w.id]) },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 ribbon;
      varying vec3 tile;
      varying float visibility;
      uniform float clock;
      uniform bool water;
      void main(){
        tile=ribbon;
        float u=ribbon.y,seed=fract(ribbon.z*7.);
        float angle=ribbon.z*6.283185+(water?.04*sin(clock*2.+seed*5.):u*1.45+clock*.52);
        float radius=water?.08+1.24*u:1.25-.68*u;
        float y=water?u*(1.-u)*(6.6+3.2*seed):u*(1.7+.95*seed);
        float width=(water?.036:.049)*(1.-.55*u);
        vec2 radial=vec2(cos(angle),sin(angle));
        vec3 p=position+vec3(radial.x*radius,y+.07,radial.y*radius);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        visibility=smoothstep(1.15,3.7,length(eye.xyz));
        eye.x+=ribbon.x*width;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 tile;
      varying float visibility;
      uniform vec3 tint;
      uniform float clock;
      uniform bool water;
      void main(){
        float u=tile.y;
        float flow=fract(u*(water?3.2:1.7)-clock*1.83+tile.z*6.);
        float mask=smoothstep(.1,.82,flow)*(1.-smoothstep(.88,1.,flow));
        float edge=1.-smoothstep(.48,1.,abs(tile.x));
        float fade=1.-smoothstep(water?.92:.54,1.,u);
        float alpha=visibility*edge*fade*(.15+.82*mask);
        gl_FragColor=vec4(mix(tint,vec3(1.),.57*mask),alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return (t) => (uniforms.clock.value = t);
}
export function transit(scene, game, reduced) {
  const streams = fountains(scene, game);
  const pos = [],
    tile = [],
    w = game.world;
  function panel(x, y, z, width, length, kind, zAxis = true, grade = 0) {
    const sign = grade < 0 ? -1 : 1;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const lateral = (u * width) / 2,
        along = (v * length) / 2;
      pos.push(
        x + (zAxis ? lateral : along),
        y + along * grade + 0.046,
        z + (zAxis ? along : lateral),
      );
      tile.push(u, kind < 2 ? along * sign : v, kind);
    }
  }
  if (w) {
    for (const f of w.floors) {
      if (
        f.kind !== "linkDeck" &&
        !["ramp", "linkRamp", "slide"].includes(f.kind)
      )
        continue;
      const axis = f.grade ? f.axis === "z" : f.d > f.w;
      panel(
        f.x,
        f.y,
        f.z,
        axis ? f.w : f.d,
        axis ? f.d : f.w,
        f.grade ? 0 : 1,
        axis,
        f.grade,
      );
    }
    for (const f of w.lifts) panel(f.x, 0, f.z, f.w, f.d, 2);
    for (const f of w.pads) panel(f.x, 0.025, f.z, 2.75, 2.75, 3);
  } else {
    for (const [x, z] of gaps[game.opts.map])
      panel(x, 0, z, 1.9, 2.5, 4, game.opts.map !== 4);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("route", new T.Float32BufferAttribute(tile, 3));
  const uniforms = {
    clock: { value: 0 },
    trim: { value: new T.Color(palette[game.opts.map]) },
    lift: { value: 0 },
    travel: { value: 0 },
  };
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  return (t) => {
    uniforms.clock.value = reduced ? 0 : t;
    streams?.(uniforms.clock.value);
    uniforms.lift.value = liftAt(t);
    uniforms.travel.value = liftAt(t + 0.05) - liftAt(t - 0.05);
  };
}
