import * as T from "three";
import { guideFor, clear } from "./game.js";
import { walk, fall } from "./world.js";
import { insideRelay } from "./relay.js";
import { focusSignal, signals } from "./signals.js";

// Cut grid corners only if the same controller can walk the entire line
// without clipping, triggering a launch pad or falling to a lower floor.
function levelLine(a, b, w) {
  const p = { x: a.x, y: a.y || 0, z: a.z };
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.36);
  const dx = (b.x - a.x) / steps,
    dz = (b.z - a.z) / steps;
  for (let i = 0; i < steps; i++) {
    walk(w, p, dx, dz, w.t || 0, 30);
    fall(w, p, w.t || 0, 0.02, false);
    if (p.air || Math.abs(p.y - b.y) > 0.05) return false;
  }
  return Math.hypot(p.x - b.x, p.z - b.z) < 0.01;
}

// Store only coordinates for the HUD. Never retain the graph's cyclic edges.
export function routePoints(guide, me, r, boxes) {
  const path = [me];
  if (guide.path) {
    const nodes = guide.path(me, r);
    if (!nodes.length) return [];
    for (let i = 0; i < nodes.length;) {
      const from = path.at(-1);
      let j = i;
      while (
        j + 1 < nodes.length &&
        j - i < 15 &&
        nodes[j].y === (from.y || 0) &&
        nodes[j + 1].y === nodes[j].y &&
        !nodes[j].lift &&
        !nodes[j + 1].lift
      )
        j++;
      while (j > i && !levelLine(from, nodes[j], boxes.world)) j--;
      path.push(nodes[j]);
      i = j + 1;
    }
  } else {
    let from = me;
    for (let i = 0; i < 16; i++) {
      const next = guide(from, r);
      if (!next || path.includes(next) || !clear(from, next, boxes, 0.38))
        return [];
      path.push(next);
      if (next === r) break;
      from = next;
    }
    if (path.at(-1) !== r) return [];
  }
  return path.map(({ x, y = 0, z }) => ({ x, y, z }));
}

export function routeView(scene, game, reduced) {
  const guide =
    game.guide || (game.mapGuide ??= guideFor(game.boxes, game.radius));
  // Two wings per chevron, local forward +Z. Lay them on each slope.
  const geo = new T.BufferGeometry(),
    v = [];
  for (const s of [-0.31, 0.31]) {
    v.push(
      0,
      0,
      0.22,
      s,
      0,
      -0.03,
      s,
      0,
      -0.17,
      0,
      0,
      0.22,
      s,
      0,
      -0.17,
      0,
      0,
      0.07,
    );
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  const trail = new T.InstancedMesh(
    geo,
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
    12,
  );
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);
  // A thin ground ring is occluded by actual terrain and never floats
  // between floors. Share it between personal and squad destinations.
  const marker = new T.Mesh(
    new T.RingGeometry(0.83, 0.9, 48),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  const item = new T.Object3D(),
    color = new T.Color();
  let last = -Infinity,
    site,
    manual;
  return (t, clip) => {
    const p = game.me,
      r = game.relay;
    const key = game.focusKey;
    const active = key || r || game.rally || game.pin;
    if (
      !active ||
      clip ||
      p.dead ||
      game.scoped ||
      game.done ||
      key === "off"
    ) {
      trail.visible = false;
      marker.visible = false;
      game.relayPath = null;
      game.routeKey = null;
      site = null;
      return;
    }
    if (
      site !== r?.start ||
      manual !== key ||
      t - last > 0.2 ||
      game.routePoint !== game.pin ||
      game.routeRally !== game.rally?.start
    ) {
      const origin = game.relayPath?.[0];
      const signal = focusSignal(signals(game), key),
        target = signal?.point;
      const radius = target?.radius ?? 1.25;
      marker.visible = signal?.key === "pin" || signal?.key === "rally";
      if (marker.visible) {
        marker.material.color.set(signal.color);
        marker.position.set(target.x, (target.y || 0) + 0.08, target.z);
      }
      if (
        !target ||
        target.claimed != null ||
        (signal.key !== key &&
          !["relay", "pin", "rally"].includes(signal.key)) ||
        (target === r
          ? insideRelay(p, r, game.boxes, clear)
          : Math.hypot(p.x - target.x, p.z - target.z) < radius &&
            Math.abs((p.y || 0) - (target.y || 0)) < 0.5 &&
            clear(p, target, game.boxes))
      ) {
        trail.visible = false;
        game.relayPath = null;
        game.routeKey = null;
      } else if (
        site !== r?.start ||
        game.routePoint !== game.pin ||
        game.routeRally !== game.rally?.start ||
        signal.key !== game.routeKey ||
        manual !== key ||
        !origin ||
        Math.hypot(origin.x - p.x, origin.z - p.z, origin.y - (p.y || 0)) > 0.6
      ) {
        const path = (game.relayPath = routePoints(
          guide,
          p,
          target,
          game.boxes,
        ));
        game.routeKey = signal.key;
        trail.material.color.set(
          signal.key === "relay" ? "#ffffff" : signal.color,
        );
        let count = 0,
          offset = 1.25;
        for (let i = 1; i < path.length && count < 12; i++) {
          const a = path[i - 1],
            b = path[i];
          const x = b.x - a.x,
            y = b.y - a.y,
            z = b.z - a.z,
            len = Math.hypot(x, z);
          // Lifts and launches have their own world-space indicators.
          if (Math.abs(y) > 1 || len < 0.001) continue;
          item.rotation.set(-Math.atan2(y, len), Math.atan2(x, z), 0, "YXZ");
          for (; offset < len && count < 12; offset += 1.45) {
            const f = offset / len;
            item.position.set(a.x + f * x, a.y + f * y + 0.095, a.z + f * z);
            if (
              Math.hypot(
                item.position.x - target.x,
                item.position.y - (target.y || 0),
                item.position.z - target.z,
              ) <= radius
            )
              continue;
            item.updateMatrix();
            trail.setMatrixAt(count++, item.matrix);
          }
          offset -= len;
        }
        trail.count = count;
        trail.visible = count > 0;
        trail.instanceMatrix.needsUpdate = true;
      }
      site = r?.start;
      game.routePoint = game.pin;
      game.routeRally = game.rally?.start;
      manual = game.focusKey;
      last = t;
    }
    if (marker.visible) {
      const wave = reduced ? 0 : Math.sin(t * 4.8);
      marker.material.opacity = 0.78 + wave * 0.16;
      marker.scale.setScalar(1 + wave * 0.075);
    }
    if (!trail.visible) return;
    for (let i = 0; i < trail.count; i++) {
      const pulse = reduced
        ? 0.45
        : Math.pow(0.5 + 0.5 * Math.cos(t * 5 - i * 1.23), 4);
      color
        .setRGB(
          game.routeKey === "relay" ? 0.06 + 0.75 * pulse : 0.8 + 0.2 * pulse,
          0.86 + 0.14 * pulse,
          0.75 + 0.25 * pulse,
        )
        .multiplyScalar(1 - i * 0.052);
      trail.setColorAt(i, color);
    }
    trail.instanceColor.needsUpdate = true;
  };
}
