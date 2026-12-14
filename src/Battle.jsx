import React, { useEffect, useRef, useState } from "react";
import {
  Pause,
  Crosshair,
  RefreshCw,
  ArrowUp,
  Scan,
  Skull,
} from "lucide-react";
import { CombatHud, Vital, Skills, feedback } from "./CombatHud";
import { roleName } from "./combat";
import { PREP, heavyStats } from "./rules";
import { bindRoom } from "./client";
import { Match, clamp, modes, maps, supplies } from "./game";
import { arena } from "./view";
let ctx;
export function tone(name, enabled = true) {
  if (!enabled || !window.AudioContext) return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const [hz, dur, vol] = {
    awaken: [1450, 0.75, 0.12],
    pulse: [245, 0.45, 0.13],
    barrier: [830, 0.3, 0.08],
    rush: [90, 0.38, 0.095],
    alarm: [325, 0.35, 0.12],
    evolve: [564, 0.45, 0.1],
    wind: [382, 0.3, 0.05],
    smash: [81, 0.3, 0.14],
    shot: [146, 0.105, 0.105],
    slice: [420, 0.13, 0.052],
    load: [590, 0.2, 0.035],
    hit: [1050, 0.08, 0.065],
    kill: [1380, 0.22, 0.08],
    hurt: [73, 0.24, 0.105],
    enemy: [96, 0.08, 0.028],
    end: [870, 0.5, 0.08],
    supply: [1240, 0.32, 0.075],
    infect: [67, 0.7, 0.095],
    wave: [478, 0.42, 0.07],
  }[name] || [680, 0.07, 0.035];
  const t = ctx.currentTime,
    o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = hz < 200 ? "sawtooth" : "triangle";
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(hz * 0.25, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start();
  o.stop(t + dur);
}
const fmt = (n) => String(Math.ceil(n)).padStart(2, "0");
function Radar({ game: g }) {
  return (
    <svg className="radar" viewBox="-19 -19 38 38">
      <rect
        x="-18"
        y="-18"
        width="36"
        height="36"
        fill="#081322af"
        stroke="#ffffff66"
        strokeWidth=".3"
      />
      {g.boxes.map(({ x, z, w, d }, i) => (
        <rect
          key={i}
          x={x - w / 2}
          y={z - d / 2}
          width={w}
          height={d}
          fill="#ffffff50"
        />
      ))}
      {g.drops.map(
        (d) =>
          d.ready <= g.clock && (
            <path
              key={d.type}
              fill={supplies[d.type].color}
              stroke="#071728"
              strokeWidth=".3"
              transform={"translate(" + d.x + " " + d.z + ")"}
              d="M0 -1.6L1.6 0L0 1.6L-1.6 0Z"
            />
          ),
      )}
      {g.all
        .slice(1)
        .map(
          (a) =>
            !a.dead && (
              <circle
                key={a.id}
                cx={a.x}
                cy={a.z}
                r=".88"
                fill={
                  a.boss
                    ? "#ff5544"
                    : a.hunter
                      ? "#55ffff"
                      : a.team
                        ? g.bio
                          ? "#93ff48"
                          : "#ff534a"
                        : "#4bcaff"
                }
              />
            ),
        )}
      <path
        transform={
          "translate(" +
          g.me.x +
          " " +
          g.me.z +
          ") rotate(" +
          (g.me.yaw * 180) / Math.PI +
          ")"
        }
        d="M0 -2.2L1.6 1.6L0 .9L-1.6 1.6Z"
        fill="#ffcf41"
      />
    </svg>
  );
}
function Hud({ g, input }) {
  const p = g.me,
    w = g.gun,
    t = g.clock,
    net = g.opts.online;
  return (
    <div className="hud">
      <Radar game={g} />
      <div className="score">
        <b>
          {net
            ? g.all.filter((a) => !a.team).length
            : g.bio
              ? g.wave + "/3"
              : g.ffa
                ? p.k
                : g.score[0]}
        </b>
        <span>
          {net
            ? t < PREP
              ? "全员人类"
              : "人类 / 感染者"
            : modes[g.opts.mode].title}
          <strong>
            {net && t < PREP
              ? "准备阶段"
              : g.bio && !net
                ? "波次  /  剩余"
                : fmt(Math.floor(g.time / 60)) +
                  ":" +
                  fmt(Math.floor(g.time % 60))}
          </strong>
        </span>
        <b>
          {net
            ? g.all.filter((a) => a.team).length
            : g.bio
              ? g.all.slice(1).filter((a) => !a.dead).length
              : g.ffa
                ? Math.max(...g.all.slice(1).map((a) => a.k))
                : g.score[1]}
        </b>
      </div>
      <div className="buff">
        {net && (
          <span style={{ color: p.team ? "#aaff59" : "#8fd9ff" }}>
            {roleName(p)} · {g.room}
          </span>
        )}
        {p.power > t && (
          <span style={{ color: supplies[1].color }}>
            超载 {Math.ceil(p.power - t)}s
          </span>
        )}
        {p.rush > t && <span>狂奔 {Math.ceil(p.rush - t)}s</span>}
        {p.energy > t && (
          <span style={{ color: supplies[2].color }}>
            无限弹药 {Math.ceil(p.energy - t)}s
          </span>
        )}
        {p.slow > t && <span>减速</span>}
      </div>
      {p.picked > t && (
        <div className="pickup" style={{ color: supplies[p.pickup].color }}>
          ◆{" "}
          {p.hunter && p.pickup === 2
            ? "猎手护盾补满"
            : supplies[p.pickup].effect}
        </div>
      )}
      <div className="feed">
        {g.feed.map(
          (f, i) =>
            t - f.t < 4 && (
              <div key={i} style={{ color: f.me ? "#ffcc42" : "" }}>
                {f.a} <Skull size={14} /> {f.b}
              </div>
            ),
        )}
      </div>
      {g.damage > t && <div className="red" />}
      <CombatHud g={g} />
      <Vital g={g} />
      {g.charge > 0 && (
        <div className="powering">
          重刀蓄力
          <i
            style={{ width: (1 - g.charge / heavyStats(w).windup) * 100 + "%" }}
          />
        </div>
      )}
      {p.smash > t && <div key={p.smash} className="sweep smash" />}
      <div className="ammo">
        <strong>
          {w.name} · {w.code}
        </strong>
        <b>{w.cap ? g.ammo[g.slot] : "∞"}</b>{" "}
        {w.cap ? "/ " + w.cap : g.opts.touch ? "近战" : "右键重刀"}
      </div>
      {!p.dead && (
        <>
          <div className={"reticle " + (g.aim ? "aim" : "")}>
            {" "}
            <i />
            <i />
            <i />
            <i />
            {g.hit > t && <span>×</span>}
          </div>
          {g.aim && w.id === 1 && <div className="scope" />}
          <div className="note">
            {g.reload
              ? "装填中…"
              : g.killed > t
                ? "✦ 击杀  " + g.victim
                : p.shield > 0
                  ? p.awakening > t
                    ? "觉醒保护"
                    : "重生保护"
                  : w.cap && !g.ammo[g.slot]
                    ? "弹药耗尽 · 换弹"
                    : ""}
          </div>
        </>
      )}
      <div className="centerMsg">
        {net && t < PREP ? (
          <span className="count">
            母体出现倒计时 <b>{Math.ceil(PREP - t)}</b>
          </span>
        ) : net && g.changed > t ? (
          p.carrier ? (
            "你是母体 · 追击人类"
          ) : (
            "已感染 · 追击人类"
          )
        ) : net && t < PREP + 2.5 ? (
          "人类 · 坚持到倒计时结束"
        ) : p.dead ? (
          "已阵亡 · " + Math.ceil(p.dead) + " 秒后重生"
        ) : g.intermission ? (
          "区域安全 · 下一波 " + Math.ceil(g.intermission)
        ) : !net && g.bio && g.waveTime > t ? (
          "第 " + g.wave + " 波"
        ) : t < 3 ? (
          modes[g.opts.mode].goal
        ) : (
          ""
        )}
      </div>
      {!!input.board && (
        <div className={"board " + (net ? "bigBoard" : "")}>
          <h3>对局统计</h3>
          {[...g.all]
            .sort((a, b) => b.k - a.k)
            .map((a) => (
              <p key={a.id} style={{ color: a.team ? "#ff9782" : "#81d9ff" }}>
                {a.name}
                {a === p ? " (我)" : ""}
                <span>
                  {a.k} 击杀　{a.d} 阵亡
                </span>
              </p>
            ))}
        </div>
      )}
      {!g.opts.touch && t < (g.bio ? 5 : 9) && (
        <div className="hint">
          WASD 移动　空格 跳跃　左键 攻击　右键 瞄准或重刀　R 换弹　1–3
          切换　Tab 战绩　Esc {net ? "菜单" : "暂停"}
        </div>
      )}
    </div>
  );
}
export default function Battle({ options, exit, save, replay, link }) {
  const canvas = useRef(),
    api = useRef({}),
    [status, setStatus] = useState("play"),
    [, tick] = useState(0);
  useEffect(() => {
    const c = canvas.current,
      touch =
        navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
    let paused = false,
      frame,
      last = performance.now(),
      ui = 0,
      locked = false,
      view;
    let keys = {},
      input = {},
      stick = null,
      look = null;
    const game = new Match({ ...options, touch }, (type, b) => {
      tone(type, options.volume);
      if (type === "wave") return;
      feedback(game, type, b);
      if (type === "enemy") b.flash = game.clock + 0.085;
      if (type === "hit" || type === "kill") game.hit = game.clock + 0.15;
      if (type === "kill") {
        game.killed = game.clock + 1.25;
        game.victim = b.name;
      }
      if (type === "hurt") game.damage = game.clock + 0.22;
      if (type === "end") {
        paused = true;
        setStatus("end");
        save(b);
        unlock();
      }
    });
    if (link) game.room = link.code;
    const unbind = link ? bindRoom(link, game) : null;
    try {
      view = arena(c, game);
    } catch (err) {
      console.error(err);
      setStatus("error");
      return unbind;
    }
    const events = [];
    function on(el, type, fn) {
      el.addEventListener(type, fn);
      events.push(() => el.removeEventListener(type, fn));
    }
    function lock() {
      if (!touch && !document.pointerLockElement)
        try {
          c.requestPointerLock?.()?.catch(() => {});
        } catch {}
    }
    function unlock() {
      if (document.pointerLockElement === c) document.exitPointerLock();
    }
    function pause() {
      if (paused || game.done) return;
      paused = true;
      keys = {};
      for (const k in input) input[k] = 0;
      game.aim = false;
      game.idle?.();
      stick = look = null;
      setStatus("pause");
      unlock();
    }
    function resume() {
      last = performance.now();
      paused = false;
      setStatus("play");
      lock();
    }
    function rotate(x, y) {
      const s = options.sens * (touch ? 0.005 : 0.0024) * (game.aim ? 0.55 : 1);
      game.me.yaw += x * s;
      game.pitch = clamp(game.pitch - y * s, -1.15, 1.15);
    }
    function action(k) {
      if (k === "KeyB") game.changePack((game.pack + 1) % 3);
      if (k === "KeyV") game.heavy();
      if (k === "KeyF") game.transform();
      if (k === "KeyE") game.ability();
      if (k === "KeyR") game.load();
      if (k.startsWith("Digit") && [1, 2, 3].includes(+k[5]))
        game.switch(+k[5] - 1);
      if (k === "KeyQ") game.switch((game.slot + 1) % 3);
    }
    api.current = { game, input, touch, pause, resume, action };
    on(window, "blur", pause);
    on(document, "visibilitychange", () => {
      if (document.hidden) pause();
    });
    on(document, "pointerlockchange", () => {
      if (document.pointerLockElement === c) locked = true;
      else if (locked) {
        locked = false;
        pause();
      }
    });
    on(window, "keydown", (e) => {
      if (e.code === "Escape" || e.code === "KeyP") return pause();
      if (paused) return;
      if (["Tab", "Space"].includes(e.code)) e.preventDefault();
      keys[e.code] = 1;
      if (!e.repeat) action(e.code);
    });
    on(window, "keyup", (e) => {
      keys[e.code] = 0;
    });
    on(c, "contextmenu", (e) => e.preventDefault());
    on(c, "wheel", (e) => {
      if (!paused) game.switch((game.slot + (e.deltaY > 0 ? 1 : 2)) % 3);
    });
    on(c, "pointerdown", (e) => {
      if (paused) return;
      if (e.pointerType === "mouse") {
        lock();
        if (e.button === 0) {
          input.fire = true;
          game.fire();
        }
        if (e.button === 2) {
          if (game.gun.cap) game.aim = true;
          else game.heavy();
        }
        return;
      }
      c.setPointerCapture(e.pointerId);
      if (e.clientX < innerWidth * 0.4 && !stick)
        stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(document, "mousemove", (e) => {
      if (!paused && (locked || (e.target === c && e.buttons && !touch)))
        rotate(e.movementX, e.movementY);
    });
    on(c, "pointermove", (e) => {
      if (paused || e.pointerType === "mouse") return;
      if (e.pointerId === stick?.id) {
        input.x = clamp((e.clientX - stick.x) / 42, -1, 1);
        input.z = clamp((stick.y - e.clientY) / 42, -1, 1);
      }
      if (e.pointerId === look?.id) {
        rotate(e.clientX - look.x, e.clientY - look.y);
        look.x = e.clientX;
        look.y = e.clientY;
      }
    });
    function release(e) {
      if (e.pointerType === "mouse") {
        if (e.button === 0) input.fire = false;
        if (e.button === 2) game.aim = false;
      }
      if (e.pointerId === stick?.id) {
        stick = null;
        input.x = input.z = 0;
      }
      if (e.pointerId === look?.id) look = null;
    }
    on(window, "pointerup", release);
    on(window, "pointercancel", release);
    function loop(now) {
      frame = requestAnimationFrame(loop);
      if (paused) return;
      let dt = Math.min(0.12, Math.max(0, (now - last) / 1000));
      last = now;
      const k = (s) => keys[s] || 0;
      input.board = k("Tab");
      const state = {
        x: k("KeyD") - k("KeyA") || input.x || 0,
        z: k("KeyW") - k("KeyS") || input.z || 0,
        run: k("ShiftLeft"),
        jump: k("Space") || input.jump,
        fire: input.fire,
      };
      while (dt > 0) {
        const step = Math.min(0.025, dt),
          wave = game.wave;
        game.step(step, state);
        if (game.wave !== wave) game.waveTime = game.clock + 2;
        dt -= step;
      }
      view.draw(state.x || state.z);
      if (now - ui > 50) {
        ui = now;
        tick((x) => x + 1);
      }
    }
    game.waveTime = 2;
    lock();
    loop(last);
    return () => {
      unbind?.();
      cancelAnimationFrame(frame);
      events.forEach((f) => f());
      unlock();
      view.close();
    };
  }, []);
  const { game: g, input, pause, resume, action, touch } = api.current;
  const press = (k) => ({
    onPointerDown: (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      input[k] = true;
      if (k === "fire") g.fire();
    },
    onLostPointerCapture: () => (input[k] = false),
    onPointerUp: () => (input[k] = false),
  });
  const end = g?.done;
  return (
    <div className="battle">
      <canvas ref={canvas} />
      {status === "play" && g && (
        <>
          <Hud g={g} input={input} />
          <Skills g={g} />
          {g.canPack && (
            <button className="swapBag" onClick={() => action("KeyB")}>
              {!touch && <kbd>B</kbd>}背包 {g.pack + 1}　⇄　
              {Math.ceil(g.packUntil - g.clock)}s
            </button>
          )}
          <button
            className="pause"
            title={link ? "对局菜单" : "暂停"}
            onClick={pause}
          >
            <Pause />
          </button>
          {touch && (
            <div className="touch">
              <div className="stick">
                <i
                  style={{
                    transform:
                      "translate(" +
                      (input.x || 0) * 30 +
                      "px," +
                      -(input.z || 0) * 30 +
                      "px)",
                  }}
                />
              </div>
              <button className="shoot" {...press("fire")}>
                <Crosshair size={34} />
              </button>
              {!g.gun.cap && (
                <button
                  className="strongHit"
                  onPointerDown={() => action("KeyV")}
                >
                  重刀
                </button>
              )}
              <button {...press("jump")}>
                <ArrowUp />
              </button>
              {!g.me.hunter && !(link && g.me.team) && (
                <>
                  <button onClick={() => action("KeyR")}>
                    <RefreshCw />
                  </button>
                  <button onClick={() => action("KeyQ")}>切换</button>
                  {!!g.gun.cap && (
                    <button onClick={() => (g.aim = !g.aim)}>
                      <Scan />
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
      {status !== "play" && (
        <div className="overlay">
          <section className="dialog">
            <small>
              {link ? "多人生化" : modes[options.mode].title}　/　
              {maps[options.map]}
            </small>
            <h2>
              {status === "error"
                ? "无法启动 3D 场景"
                : end
                  ? end.win === null
                    ? "平局"
                    : end.win
                      ? "作战胜利"
                      : "作战失败"
                  : link
                    ? "对局仍在进行"
                    : "对局暂停"}
            </h2>
            {end ? (
              <p>
                {link && (
                  <>
                    {g.victor ? "感染方胜利" : "人类方胜利"}　个人
                    {end.win ? "胜利" : "失败"}　感染 {g.me.infections || 0} 人
                    <br />
                  </>
                )}
                造成伤害 {end.dealt}　承受伤害 {end.taken}　护盾吸收{" "}
                {end.absorbed}
                <br />
                最高连击 {end.best}　暴击 {end.crit}
                <br />
                击杀 {end.k}　阵亡 {end.d}　用时 {end.seconds} 秒　+
                {end.k * 10 + (end.win ? 100 : 30)} XP
              </p>
            ) : status === "error" ? (
              <p>请启用浏览器硬件加速并使用支持 WebGL 2 的浏览器。</p>
            ) : (
              <p>
                {g?.bio && (
                  <>
                    F 变身猎手，E 使用技能。手机点击对应技能键。屏障抵挡 40
                    伤害，星潮震退近敌，狂奔消耗 25 生命。
                    <br />
                  </>
                )}
                {link &&
                  "联机对局不会暂停。人类靠近菱形补给箱即可拾取，感染者使用裂变爪。"}
                B 切换背包，右键或 V 使用重刀。
                <br />
                {touch
                  ? "左侧滑动移动，右侧滑动转向。长按准星攻击。"
                  : "WASD 移动，Shift 冲刺，空格跳跃，鼠标左键攻击，右键瞄准，R 换弹，数字键 1–3 切换武器。未锁定鼠标时可按住鼠标拖动转向。"}
              </p>
            )}
            <div className="actions">
              <button onClick={exit}>返回大厅</button>
              {status !== "error" && (
                <button className="gold" onClick={end ? replay : resume}>
                  {end ? (link ? "返回房间并准备" : "再来一局") : "继续游戏"}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
