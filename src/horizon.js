import * as T from "three";

// Zenith, cloud base, horizon, key light, distant ridge.
const palette = [
  [0x114080, 0x5ca5d8, 0xfed9b5, 0xffebaf, 0x456886],
  [0x411f47, 0xcc6046, 0xffcf79, 0xffd685, 0x773a40],
  [0x102446, 0x337c96, 0xade2dc, 0x92ebff, 0x195268],
  [0x103777, 0x448ac8, 0xe4fbff, 0xffedd6, 0x6086ad],
  [0x080930, 0x562885, 0xf787bd, 0xffadd1, 0x2e194c],
  [0x181a57, 0xa04c83, 0xffbd77, 0xffcb76, 0x583459],
  [0x070f2b, 0x25325e, 0x8299b8, 0xa4dfff, 0x1e2440],
  [0x03132d, 0x08466c, 0x12a4b5, 0x7eeaff, 0x043350],
  [0x162c86, 0x56b3f7, 0xffe2bc, 0xfff5bc, 0x87bada],
  [0x251a38, 0xab5543, 0xffb55f, 0xffc767, 0x633d43],
];

export function horizon(scene, id, quality) {
  const [top, mid, haze, sun, ridge] = palette[id].map((c) => new T.Color(c));
  let state = 3271;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const grain = new T.DataTexture(
    Uint8Array.from({ length: 128 * 128 }, () => random() * 256),
    128,
    128,
    T.RedFormat,
  );
  grain.magFilter = grain.minFilter = T.LinearFilter;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.needsUpdate = true;
  const night = id === 6 || id === 4 || id === 7;
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    defines: {
      NIGHT: Number(night),
      DETAIL: Number(!!quality),
      AURORA: Number(id === 3 || id === 7),
    },
    uniforms: {
      time: { value: 0 },
      alarm: { value: 0 },
      top: { value: top },
      mid: { value: mid },
      sun: { value: sun },
      haze: { value: haze },
      cloud: { value: grain },
    },
    vertexShader: `varying vec3 dir;
 void main(){
 dir=position;
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
 gl_Position=clip.xyww;
 }`,
    fragmentShader: `varying vec3 dir;
 uniform vec3 top,mid,sun,haze;
 uniform float time,alarm;
 uniform sampler2D cloud;
 float n(vec2 p){return texture2D(cloud,p/128.).r;}
 void main(){
 vec3 d=normalize(dir);
 float y=max(d.y,0.);
 vec3 base=mix(haze,mid,smoothstep(.015,.39,y));
 base=mix(base,top,smoothstep(.24,.78,y));
 vec3 light=normalize(vec3(-.58,.41,-1.));
 float a=length(d-light);
 vec2 uv=d.xz/(.18+y)*vec2(3.1,6.9)+vec2(time*.022,0.);
 float low=n(uv);
 float vapour=low*.53+.29*n(uv*2.5+low)+.18*n(uv*5.7);
 #if DETAIL
 vapour+=.09*(n(uv*12.3)-.5)+.035*(n(uv*23.8)-.5);
 #endif
 float cover=smoothstep(.44,.74,vapour)*smoothstep(.0,.15,y);
 #if NIGHT
 float spark=n(floor(d.xz*280./(.48+y))+.5);
 base+=vec3(.48,.74,1.)*smoothstep(.987,1.,spark)*y*(1.-cover);
 #endif
 #if AURORA
 float curtain=abs(y-.44-.115*sin(5.*d.x+time*.085)-.14*d.z);
 base+=vec3(.04,.75,.53)*exp(-14.*curtain)*(.22+low*.46);
 #endif
 vec3 bloom=sun*(.42*exp(-a*3.4)+.73*exp(-a*12.));
 vec3 sky=base+bloom;
 // Tilted ice giant, its ring shadow and atmospheric scattering in sky space.
vec3 axis=normalize(vec3(.78,.56,-1.));
vec3 right=normalize(cross(axis,vec3(0,1,0)));
vec2 q=vec2(dot(d,right),dot(d,cross(right,axis)))*6.15;
q=mat2(.948,-.318,.318,.948)*q;
if(dot(d,axis)>.75){
 float r=length(q);
 float band=length(vec2(q.x,q.y*4.75));
 float hazeRing=exp(-abs(band-1.54)*6.);
 float dust=(smoothstep(1.24,1.36,band)-smoothstep(1.7,1.86,band))*(.65+.19*sin(band*88.)+.16*sin(band*187.));
 float rim=exp(-abs(r-1.)*12.);
 sky+=vec3(.09,.31,.64)*rim;
 if(r<1.){
   vec3 norm=vec3(q,sqrt(max(0.,1.-r*r)));
   float shade=max(0.,dot(norm,normalize(vec3(-1.,.42,.12))));
   float latitude=q.y+.18*norm.z;
   float gas=.5+.28*sin(25.*latitude+.8*low)+.14*sin(79.*latitude+vapour*4.)+.08*sin(173.*latitude);
   vec3 body=mix(vec3(.013,.028,.12),vec3(.11,.63,1.25),shade)*(.65+.7*gas);
   body+=vec3(.47,.75,1.)*(.24+shade)*pow(1.-norm.z,2.35);
   sky=mix(sky,body,.87);
 }
 if(q.y<0.||r>1.)sky+=vec3(.87,.69,.57)*(dust+.29*hazeRing);
}
sky*=mix(vec3(.44,.57,.86),vec3(1.),.5+.5*cos(time*.052));
float disc=1.-smoothstep(.062,.065,a);
 sky+=disc*mix(sun,vec3(1.),.7)*1.48;
 vec3 edge=mix(mid,haze,.34)+sun*exp(-a*2.7)*.88;
 sky=mix(sky,edge*(1.-.47*smoothstep(.58,.84,vapour))+bloom,cover*.76);
 sky+=sun*.18*exp(-abs(d.y-light.y)*110.)*exp(-a*2.6);
 sky=mix(sky,sky*vec3(1.2,.45,.53)+vec3(.064,.006,.015),alarm*.56);
 gl_FragColor=vec4(sky,1.);
 #include <colorspace_fragment>
 }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(1, 24, 12), mat);
  sky.frustumCulled = false;
  sky.renderOrder = 900;
  mat.addEventListener("dispose", () => grain.dispose());
  scene.add(sky);

  // Two actual ridgelines give the horizon parallax when crossing a roof.
  const vertices = [],
    colors = [];
  const count = 180;
  for (let layer = 0; layer < 2; layer++) {
    const r = layer ? 49 : 64;
    const points = [];
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count;
      const summit =
        0.48 +
        0.22 * Math.sin(a * 8 + layer * 3) +
        0.17 * Math.cos(a * 13) +
        0.13 * Math.sin(a * 22 + layer) +
        random() * 0.085;
      const high = id === 3 ? 32 : id === 6 ? 25 : id === 5 ? 16 : 19;
      points.push([
        r * Math.sin(a),
        2 + high * summit * (layer ? 0.64 : 1),
        r * Math.cos(a),
      ]);
    }
    for (let i = 0; i < count; i++) {
      const a = points[i],
        b = points[(i + 1) % count],
        c = [a[0], -9, a[2]],
        d = [b[0], -9, b[2]];
      const light = ridge
        .clone()
        .lerp(haze, (layer ? 0.13 : 0.37) + 0.07 * random());
      const valley = ridge.clone().lerp(haze, layer ? 0.47 : 0.62);
      for (const v of [a, c, b, b, c, d]) {
        vertices.push(...v);
        colors.push(...(v[1] < 0 ? valley : light).toArray());
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  scene.add(
    new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        vertexColors: true,
        fog: false,
        side: T.DoubleSide,
      }),
    ),
  );
  return mat.uniforms;
}
