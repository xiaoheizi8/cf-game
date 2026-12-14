import * as T from "three";
import { fogged } from "./mutation";

// One reusable set of objective meshes per room. Coordinates and expiry come from the server.
export function encounter(scene, game, model) {
  const m = model();
  for (let i = 0; i < 3; i++)
    m.tube(
      0,
      0.13 + i * 0.14,
      0,
      1.03 - i * 0.13,
      0.14,
      i === 1 ? 0xb955fc : 0x252547,
    );
  const device = m.build();
  const glow = new T.MeshBasicMaterial({ color: 0xd28aff });
  const gem = new T.Mesh(new T.OctahedronGeometry(0.78), glow);
  gem.position.y = 1.45;
  const halo = new T.Mesh(new T.TorusGeometry(1, 0.035, 6, 36), glow);
  halo.position.y = 1.45;
  device.add(gem, halo);
  const box = model();
  box.box(0, 0.5, 0, 1.47, 0.95, 1.21, 0x302652);
  box.box(0, 0.79, 0, 1.51, 0.095, 1.25, 0xffb1ff);
  for (const s of [-1, 1])
    box.box(s * 0.48, 0.51, 0, 0.14, 1.04, 1.31, 0xb452fa);
  const chest = box.build();
  const marker = new T.Mesh(new T.OctahedronGeometry(0.28), glow);
  marker.position.y = 1.55;
  chest.add(marker);
  const beacon = new T.Mesh(
    new T.CylinderGeometry(0.45, 0.7, 8, 12),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.22,
      color: 0xc37dff,
      depthWrite: false,
    }),
  );
  beacon.position.y = 4;
  chest.add(beacon);
  scene.add(device, chest);
  const pools = [[], [], []];
  function sync(entries, pool, make, update) {
    while (pool.length < entries.length) {
      const obj = make();
      pool.push(obj);
      scene.add(obj);
    }
    pool.forEach((obj, i) => {
      const e = entries[i];
      obj.visible = !!e;
      if (e) {
        obj.position.set(e.x, e.y || 0, e.z);
        update(obj, e);
      }
    });
  }
  const base = scene.fog;
  const mist = new T.Fog(0x96b0b9, 1, 8);
  return (t) => {
    const o = game.objective;
    device.visible = o?.type === "device";
    chest.visible = !!o && !device.visible;
    if (o) {
      const item = device.visible ? device : chest;
      item.position.set(
        o.x,
        (o.y || 0) + Math.max(0, (o.lands || 0) - t) * 3,
        o.z,
      );
      gem.rotation.y = t * 1.8;
      halo.rotation.set(0.62, t * 1.4, 0.25);
      marker.position.y = 1.62 + Math.sin(t * 4) * 0.19;
      marker.rotation.y = t * 3;
    }
    scene.fog = fogged(game.me, game.clouds, t) ? mist : base;
    sync(
      game.me.team ? game.remains : [],
      pools[0],
      () =>
        new T.Mesh(
          new T.OctahedronGeometry(0.26),
          new T.MeshBasicMaterial({ color: 0xff60c5 }),
        ),
      (obj) => {
        obj.position.y += 0.47 + Math.sin(t * 4) * 0.11;
        obj.rotation.y = t;
        obj.scale.y = 1.5;
      },
    );
    sync(
      game.clouds,
      pools[1],
      () =>
        new T.Mesh(
          new T.SphereGeometry(6, 18, 10),
          new T.MeshBasicMaterial({
            color: 0xa7bbce,
            opacity: 0.73,
            transparent: true,
            depthWrite: false,
            side: T.DoubleSide,
          }),
        ),
      (obj) => {
        obj.scale.y = 0.67;
      },
    );
    sync(
      game.all.filter((a) => a.burst > t),
      pools[2],
      () =>
        new T.Mesh(
          new T.SphereGeometry(1, 16, 10),
          new T.MeshBasicMaterial({
            color: 0xff9644,
            transparent: true,
            depthWrite: false,
          }),
        ),
      (obj, a) => {
        const life = (a.burst - t) / 0.42;
        obj.position.y += 1;
        obj.scale.setScalar(4.5 * (1 - life));
        obj.material.opacity = life * 0.56;
      },
    );
  };
}
