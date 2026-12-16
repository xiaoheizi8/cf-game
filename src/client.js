import { gear } from "./game.js";
import { Playback } from "./playback.js";
// Only the camera is local. All position, combat and pickup decisions come from the room.
export function bindRoom(link, game) {
  const playback = new Playback();
  let pendingLoad = false,
    advanced = false,
    pick = null,
    tap = false,
    heavy = false,
    pack = game.pack,
    transform = false,
    skill = false,
    nextSend = 0,
    chosen = 0;
  function receive(s) {
    const me = s.units.find((a) => a.id === link.id);
    if (!me || game.done) return;
    if (game.world) {
      game.world.open = s.open;
      game.world.broken = s.broken;
    }
    const yaw = game.clock ? game.me.yaw : me.yaw;
    game.me = { ...me, yaw };
    game.all = [game.me, ...s.units.filter((a) => a !== me)];
    playback.receive(game.all, s.clock, link.id);
    game.renderTime = s.clock;
    if (game.pack !== s.pack) {
      game.pack = s.pack;
      game.kit = game.packs[s.pack].map((i) => gear[i]);
      game.aim = false;
    }
    Object.assign(game, {
      round: s.round,
      anomaly: s.anomaly,
      relay: s.relay,
      charge: s.charge,
      variant: s.variant,
      buffs: s.buffs,
      clouds: s.clouds,
      remains: s.remains,
      objective: s.objective,
      options: s.options,
      attack: s.attack,
      time: s.time,
      clock: s.clock,
      drops: s.drops,
      ammo: s.ammo,
      reserve: s.reserve ?? game.reserve,
      slot: s.slot,
      cool: s.cool,
      reload: s.reload,
      jump: me.jump || 0,
      feed: s.feed.map((f) => ({ ...f, me: f.id === link.id })),
    });
    if (!game.canScope) game.aim = false;
    for (const [type, info] of s.events) {
      if (type === "primary") chosen = 0;
      if (type === "return") {
        chosen = 0;
        game.changed = 0;
      }
      if (type === "infect") game.changed = s.clock + 2.5;
      game.emit(type, info);
    }
    if (s.winner != null) {
      game.summary = s.summary;
      game.nextIn = s.nextIn;
      link.waitingNext = !!s.nextIn;
      game.deadline = performance.now() + (s.nextIn || 0) * 1000;
      if (!s.nextIn) link.finished = true;
      game.victor = s.winner;
      game.finish(s.personal);
    }
  }
  game.changePack = (index) => {
    if (game.canPack && Number.isInteger(index) && game.packs[index]) {
      tap = heavy = false;
      pack = index;
      chosen = 0;
      nextSend = 0;
      game.aim = false;
    }
  };
  game.heavy = () => {
    if (!game.gun.cap) {
      heavy = true;
      nextSend = 0;
    }
  };
  game.switch = (s) => {
    if (!game.me.team && !game.me.hunter) {
      if (chosen !== s) tap = heavy = false;
      chosen = s;
      game.slot = s;
      game.aim = false;
      nextSend = 0;
    }
  };
  game.transform = () => {
    transform = true;
    nextSend = 0;
  };
  game.ability = () => {
    skill = true;
    nextSend = 0;
  };
  game.advanced = () => {
    advanced = true;
    nextSend = 0;
  };
  game.choose = (key) => {
    pick = key;
    if (key === "meteor") chosen = 0;
    nextSend = 0;
  };
  game.fire = () => {
    tap = true;
    nextSend = 0;
  };
  game.load = () => {
    pendingLoad = true;
    nextSend = 0;
  };
  function send(now, state, force = false) {
    if (now < nextSend && !force) return;
    nextSend = now + 32;
    link.send({
      op: "input",
      ...state,
      slot: chosen,
      yaw: game.me.yaw,
      pitch: game.pitch,
      aim: game.aim,
      load: pendingLoad,
      tap,
      advanced,
      pick,
      heavy,
      pack,
      transform,
      skill,
    });
    pick = null;
    advanced = pendingLoad = heavy = tap = transform = skill = false;
  }
  game.step = (dt, state) => {
    send(performance.now(), state);
    playback.step(dt);
    game.renderTime = game.clock + Math.min(0.04, playback.elapsed);
  };
  game.idle = () => {
    pick = null;
    advanced = heavy = tap = transform = skill = false;
    send(0, {}, true);
  };
  link.receive = receive;
  receive(link.first);
  for (const packet of link.pending) receive(packet);
  link.pending = [];
  return () => {
    link.receive = null;
  };
}
