import { lastStand } from "./stage.js";
import { Echo, observe, award } from "./echo";
import { Results, Cinema } from "./AfterAction";
import { styleFor } from "./melee.js";
import { disabled } from "./world.js";
import { controlStyle } from "./Controls";
import { soundscape } from "./sound";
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
import { MutationHud, Draft } from "./MutationHud";
import { hidden, fogged, has } from "./mutation";
import { PREP, heavyStats, qualities } from "./rules";
import { bindRoom } from "./client";
import { gear, barrett, Match, clamp, modes, maps, supplies } from "./game";
import { arena } from "./view";
let ctx;
function PackPicker({ g, action }) {
  const locked = !g.canPack;
  const hint =
    g.me.hunter || g.me.team
      ? "当前角色使用专属装备"
      : g.opts.online
        ? "准备阶段结束，背包已锁定"
        : g.bio
          ? "本波背包已锁定"
          : "背包已锁定，下次出生时可换包";
  return (
    <div className="packVeil" onContextMenu={(e) => e.preventDefault()}>
      <section role="dialog" aria-label="切换背包" className="packPanel">
        <header>
          <strong>切换背包</strong>
          <span>
            {locked ? hint : "剩余 " + Math.ceil(g.packUntil - g.clock) + " 秒"}
          </span>
          <button onClick={() => action("KeyB")} aria-label="关闭背包">
            ×
          </button>
        </header>
        <div className="packGrid">
          {g.packs.map((kit, i) => {
            const [main, side, blade] = kit.map((id) => gear[id]);
            return (
              <button
                key={i}
                aria-pressed={i === g.pack}
                disabled={locked}
                onClick={() => action("Digit" + (i + 1))}
              >
                <div>
                  <kbd>{i + 1}</kbd>
                  <span>{i === g.pack ? "当前装备" : main.type}</span>
                  <code>{main.code}</code>
                </div>
                <strong>{main.name}</strong>
                <small>副武器　{side.name}</small>
                <small>近　战　{blade.name}</small>
              </button>
            );
          })}
        </div>
        <footer>
          {g.opts.touch ? "点选背包" : "数字键 1–6 选包　·　B / Esc 返回"}
          　·　装备可在大厅仓库中修改
        </footer>
      </section>
    </div>
  );
}
export function tone(name, enabled = true, voice = 0) {
  if (!enabled || !window.AudioContext) return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const [base, dur, vol] = {
    metal: [2360, 0.19, 0.086],
    stone: [126, 0.092, 0.068],
    shieldImpact: [1190, 0.21, 0.058],
    finishBlade: [540, 0.43, 0.105],
    bladeHit: [740, 0.086, 0.066],
    heavyHit: [156, 0.18, 0.09],
    triple: [1780, 0.17, 0.075],
    glass: [2180, 0.26, 0.11],
    awaken: [1450, 0.75, 0.12],
    pulse: [245, 0.45, 0.13],
    barrier: [830, 0.3, 0.08],
    rush: [90, 0.38, 0.095],
    alarm: [325, 0.35, 0.12],
    evolve: [564, 0.45, 0.1],
    wind: [382, 0.3, 0.05],
    smash: [81, 0.3, 0.14],
    nova: [102, 0.54, 0.17],
    pierce: [1300, 0.25, 0.08],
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
  const hz = base * (1 + Math.abs(voice % 15) * 0.038);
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
export function Radar({ game: g }) {
  const r = g.radius;
  const span = r + 1;
  return (
    <svg
      className="radar"
      viewBox={[-span, -span, span * 2, span * 2].join(" ")}
    >
      <rect
        x={-r}
        y={-r}
        width={r * 2}
        height={r * 2}
        fill="#081322af"
        stroke="#ffffff66"
        strokeWidth=".3"
      />
      {g.boxes
        .filter(
          (o) =>
            !disabled(g.boxes.world, o) &&
            (o.y == null ||
              ((g.me?.y || 0) + 1.6 >= o.y && (g.me?.y || 0) < o.y + o.h)),
        )
        .map(({ x, z, w, d }, i) => (
          <rect
            key={i}
            x={x - w / 2}
            y={z - d / 2}
            width={w}
            height={d}
            fill="#ffffff50"
          />
        ))}
      {g.boxes.world?.floors
        .filter((f) => f.grade && Math.abs((g.me?.y || 0) - f.y) <= 2.1)
        .map((o, i) => (
          <rect
            key={"r" + i}
            x={o.x - o.w / 2}
            y={o.z - o.d / 2}
            width={o.w}
            height={o.d}
            fill="#87e9ff35"
            stroke="#68ecfe"
            strokeWidth=".14"
          />
        ))}
      {g.boxes.world?.pads.map((o, i) => (
        <circle
          key={"pad" + i}
          cx={o.x}
          cy={o.z}
          r="1.3"
          fill="none"
          stroke="#73f7ff"
          strokeWidth=".4"
        />
      ))}
      {g.drops.map(
        (d) =>
          d.ready <= g.clock &&
          (!g.opts?.online || g.clock >= PREP) && (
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
      {g.objective && (
        <g transform={"translate(" + g.objective.x + " " + g.objective.z + ")"}>
          <circle r="2" stroke="#fff" strokeWidth=".24" fill="#b242de" />
          <path
            d="M0 -1.25V1.25M-1.25 0H1.25"
            stroke="white"
            strokeWidth=".44"
          />
        </g>
      )}
      {!!g.me?.team &&
        g.remains?.map((a, i) => (
          <circle key={i} cx={a.x} cy={a.z} r=".65" fill="#ff63b1" />
        ))}
      {g.all
        ?.slice(1)
        .map(
          (a) =>
            !a.dead &&
            !hidden(g.me, a, g.clock) &&
            !(a.team && fogged(g.me, g.clouds, g.clock)) && (
              <circle
                key={a.id}
                cx={a.x}
                cy={a.z}
                r=".88"
                opacity={Math.abs((a.y || 0) - (g.me.y || 0)) > 2.5 ? 0.5 : 1}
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
      {g.me && (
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
      )}
    </svg>
  );
}
function Scope({ g }) {
  const charged = g.gun === barrett;
  const progress = g.reload
    ? 1 - g.reload / g.gun.load
    : 1 - Math.min(1, g.cool / g.gun.delay);
  return (
    <div className={"scope" + (charged ? " solar" : "")}>
      <svg viewBox="-200 -200 400 400">
        <circle r="191" strokeWidth=".75" />
        {Array.from({ length: 60 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + 6 * i + ")"}
            d={i % 5 ? "M0 -191v4" : "M0 -191v10"}
          />
        ))}
        {[0, 90, 180, 270].map((n) => (
          <g key={n} transform={"rotate(" + n + ")"}>
            <path d="M0 189V9" strokeWidth=".8" />
            <path d="M0 176V96" strokeWidth="3" />
            {[1, 2, 3, 4, 5].map((i) => (
              <path key={i} d={"M-3 " + i * 16 + "h6"} />
            ))}
          </g>
        ))}
        <circle
          className="scopePower"
          r="194"
          strokeWidth="3"
          pathLength="100"
          strokeDasharray={100 * progress + " 100"}
          transform="rotate(-90)"
        />
      </svg>
      <span>
        {g.zoom}×　
        {g.canZoom ? (g.opts.touch ? "赤曜" : "Z 变倍") : "极光 · 定倍"}　{" "}
        {g.reload ? "装填" : g.cool > 0 ? g.cool.toFixed(1) + " s" : "就绪"}
      </span>
    </div>
  );
}
function BladeStatus({ g, w }) {
  const p = g.me,
    t = g.clock,
    hit = g.bladeHit;
  const active = hit?.id === w.id && t >= hit.t && t - hit.t < 0.64 && !p.dead;
  const wind = g.charge > 0;
  const stats = heavyStats(w);
  const delay = p.motion?.heavy ? stats.recovery : w.delay;
  const progress = wind ? 1 - g.charge / stats.windup : 1 - g.cool / delay;
  const ready = !wind && !g.cool;
  let label = "就绪";
  if (p.dead) label = p.out ? "已退场" : "等待复活";
  else if (g.opts.online && t < PREP) label = "准备阶段";
  else if (wind) label = "蓄力";
  else if (!ready) {
    const m = p.motion;
    if (!m || m.id !== w.id) label = "准备";
    else label = t < m.start + m.contact ? "出招" : "收招";
  }
  return (
    <>
      <span className={"bladeState" + (wind ? " charging" : "")}>
        {label}
        {!ready &&
          !p.dead &&
          " " + (Math.ceil((g.charge || g.cool) * 10) / 10).toFixed(1) + "s"}
        <i style={{ transform: "scaleX(" + clamp(progress, 0, 1) + ")" }} />
      </span>
      {active && (
        <span
          key={hit.t}
          className={
            "bladeConfirm" +
            (hit.heavy || hit.chain === 3 ? " strongContact" : "")
          }
        >
          {hit.finisher
            ? "星潮终结"
            : hit.chain === 3
              ? "三连斩"
              : hit.chain === 2
                ? "二连斩"
                : hit.heavy
                  ? "重刀命中"
                  : "轻刀命中"}
          {hit.count > 1 && " · 横扫 ×" + hit.count}
        </span>
      )}
    </>
  );
}
function Hud({ g, input }) {
  const p = g.me,
    w = g.gun,
    t = g.clock,
    net = g.opts.online;
  return (
    <div className="hud">
      {lastStand(g) && (
        <div className="lastStand">
          <strong>最后幸存者</strong>
        </div>
      )}
      {net && t >= PREP - 5 && t < PREP && <div className="alarmEdge" />}
      {net && g.changed > t && <div key={g.changed} className="mutating" />}
      <div className="telemetry">
        {g.world ? "高度 " + (p.y || 0).toFixed(1) + " m　" : ""}
        {qualities[g.opts.quality]}　{g.fps ? g.fps + " FPS" : ""}
      </div>
      {g.scoped && <Scope g={g} />}
      <Radar game={g} />
      <MutationHud g={g} />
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
            ? g.all.filter((a) => a.team && !a.out).length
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
            {roleName(p)} ·{" "}
            {g.round?.total > 1
              ? "第 " + g.round.number + "/" + g.round.total + " 回合"
              : g.room}
          </span>
        )}
        {p.power > t && (
          <span style={{ color: supplies[1].color }}>
            超载 {Math.ceil(p.power - t)}s
          </span>
        )}
        {p.rush > t && <span>狂奔 {Math.ceil(p.rush - t)}s</span>}
        {(p.energy > t || (!p.team && !p.hunter && has(p, "flux"))) && (
          <span style={{ color: supplies[2].color }}>
            无限弹药 {p.energy > t ? Math.ceil(p.energy - t) + "s" : ""}
          </span>
        )}
        {p.slow > t && <span>减速</span>}
      </div>
      {p.picked > t && (
        <div className="pickup" style={{ color: supplies[p.pickup].color }}>
          ◆ {supplies[p.pickup].tier} ·{" "}
          {p.hunter && p.pickup === 2
            ? "猎手护盾补满"
            : p.hunter && p.full && p.pickup === 0
              ? "恢复 1000 生命"
              : supplies[p.pickup].effect}
        </div>
      )}
      <div className="feed">
        {g.feed.map(
          (f, i) =>
            t - f.t < 4 && (
              <div key={i} style={{ color: f.me ? "#ffcc42" : "" }}>
                {f.a}{" "}
                {f.finisher ? (
                  "终结"
                ) : f.critical ? (
                  "暴击"
                ) : (
                  <Skull size={14} />
                )}{" "}
                {f.b}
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
      {g.opts.bladeFx === 2 && p.smash > t && (
        <div key={p.smash} className="sweep smash" />
      )}
      <div className="ammo">
        <strong>
          {w.name} · {w.cap ? w.code : styleFor(w.id, p)[0]}
        </strong>
        {w.cap ? (
          <>
            <b>{g.ammo[g.slot]}</b> / {w.cap}
          </>
        ) : (
          <BladeStatus g={g} w={w} />
        )}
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
          {g.pierce > t && <div className="doublePulse">贯穿 × 2</div>}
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
          <span className={PREP - t <= 5 ? "count urgent" : "count"}>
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
        ) : p.out ? (
          "已被终结 · 观战中"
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
          WASD 移动　空格 跳跃　左键 攻击　右键 狙击开镜或重刀　R 换弹　1–3
          切换　B 背包　Tab 战绩　Esc {net ? "菜单" : "暂停"}
        </div>
      )}
    </div>
  );
}
export default function Battle({ options, exit, save, replay, link }) {
  const canvas = useRef(),
    api = useRef({}),
    [status, setStatus] = useState("loading"),
    [stage, setStage] = useState(0),
    [, tick] = useState(0);
  useEffect(() => {
    const c = canvas.current,
      touch = matchMedia("(pointer: coarse)").matches;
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
    const game = new Match(
      { ...options, touch, presentation: !!link },
      (type, b) => {
        if (["switch", "infect", "awaken", "return", "primary"].includes(type))
          game.bladeHit = null;
        if (type === "surface") {
          game.surfaceHit = { ...b, t: game.clock };
          tone(b.material, options.volume);
          return;
        }
        if (type === "bladeHit") {
          game.bladeHit = { ...b, t: game.clock };
          if (b.first)
            tone(
              b.finisher
                ? "finishBlade"
                : b.chain === 3
                  ? "triple"
                  : b.material === "shield"
                    ? "shieldImpact"
                    : b.material === "metal"
                      ? "metal"
                      : b.heavy
                        ? "heavyHit"
                        : type,
              options.volume,
              b.id,
            );
          return;
        }
        if (type === "wave") return tone(type, options.volume);
        if (type === "kill") award(game, b);
        if (type === "hurt" && b?.hp === 0) game.lastNemesis = b.attacker;
        if (["load", "switch", "nova", "shot", "wind", "slice"].includes(type))
          game.inspectAt = null;
        tone(
          type,
          options.volume,
          type === "kill"
            ? game.chain || 0
            : ["load", "shot", "switch", "slice"].includes(type)
              ? game.gun.id
              : 0,
        );
        if (type === "pierce") game.pierce = game.clock + 1.1;
        feedback(game, type, b);

        if (type === "hit" || type === "kill") game.hit = game.clock + 0.15;
        if (type === "kill") {
          game.killed = game.clock + 1.25;
          game.victim = b.name;
        }
        if (type === "hurt") game.damage = game.clock + 0.22;
        if (type === "end") {
          game.mute?.();
          paused = true;
          setStatus("end");
          save(b);
          unlock();
        }
      },
    );
    game.echo = new Echo();
    if (link) game.room = link.code;
    const unbind = link ? bindRoom(link, game) : null;
    let cancelled = false;
    function phase(index) {
      if (!cancelled) setStage(index);
      return new Promise((resolve) => requestAnimationFrame(resolve));
    }
    const sound =
      options.volume && window.AudioContext
        ? soundscape((ctx ??= new AudioContext()), game)
        : null;
    game.mute = () => sound?.mute(true);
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
      if (!view) return;
      game.bagOpen = false;
      if (paused || game.done) return;
      sound?.mute(true);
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
      sound?.mute(false);
      setStatus("play");
      lock();
    }
    function rotate(x, y) {
      const s =
        options.sens *
        (touch ? 0.005 : 0.0024) *
        (game.zoom > 1 ? (options.scopeSens ?? 1) / game.zoom : 1);
      game.me.yaw += x * s;
      game.pitch = clamp(game.pitch - y * s, -1.15, 1.15);
    }
    if (touch && options.gyro)
      on(window, "devicemotion", (e) => {
        const r = e.rotationRate;
        if (!view || paused || game.bagOpen || !r) return;
        const dt =
          clamp((e.interval || 16) / 1000, 0.004, 0.05) *
          (options.gyroSens || 1) *
          3.49;
        const sign = screen.orientation?.angle === 270 ? -1 : 1;
        const filter = (v) => (Math.abs(v) > 0.65 ? clamp(v, -260, 260) : 0);
        rotate(-filter(r.alpha) * dt, filter(r.gamma) * sign * dt);
      });
    function action(k) {
      if (!view) return;
      if (game.bagOpen) {
        if (/^(Digit|Numpad)[1-6]$/.test(k)) {
          if (!game.canPack) return;
          game.changePack(Number(k.at(-1)) - 1);
        } else if (k !== "KeyB" && k !== "Escape") return;
        game.bagOpen = false;
        lock();
        tick((x) => x + 1);
        return;
      }
      if (k === "KeyB") {
        game.bagOpen = true;
        keys = {};
        for (const key in input) input[key] = 0;
        game.aim = false;
        game.idle?.();
        stick = look = null;
        locked = false;
        unlock();
        tick((x) => x + 1);
        return;
      }
      if (k === "KeyX") {
        if (game.echo.clip) game.echo.skip();
        else if (game.me.out) observe(game, true);
        return;
      }
      if (k === "KeyI" && !game.me.dead && !game.aim && !game.reload)
        game.inspectAt = game.clock;
      if (k === "KeyG") game.advanced?.();
      if (/^Digit[456]$/.test(k))
        game.choose?.(game.options?.[Number(k[5]) - 4]);
      if (k === "KeyZ") game.toggleZoom();

      if (k === "KeyV") game.heavy();
      if (k === "KeyF") game.transform();
      if (k === "KeyE") game.ability();
      if (k === "KeyR") game.load();
      if (k.startsWith("Digit") && [1, 2, 3].includes(+k[5]))
        game.switch(+k[5] - 1);
      if (k === "KeyQ") game.switch((game.slot + 1) % 3);
    }
    function review() {
      game.echo.start(game, true);
      if (game.echo.clip) {
        game.review = true;
        last = performance.now();
        setStatus("review");
      }
    }
    api.current = { game, input, touch, pause, resume, action, review };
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
      if (!view) return;
      if (game.review) {
        if (["KeyX", "Escape"].includes(e.code)) game.echo.skip();
        return;
      }
      if (!paused && game.bagOpen) {
        e.preventDefault();
        if (!e.repeat) action(e.code);
        return;
      }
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
      if (!view || paused || game.bagOpen) return;
      if (game.scoped) {
        if (game.canZoom) game.deepZoom = e.deltaY < 0;
      } else game.switch((game.slot + (e.deltaY > 0 ? 1 : 2)) % 3);
    });
    // Pointer events only report the first press and last release in a mouse chord.
    on(c, "mousedown", (e) => {
      if (
        !view ||
        paused ||
        game.bagOpen ||
        e.sourceCapabilities?.firesTouchEvents
      )
        return;
      lock();
      if (e.button === 0) {
        input.fire = true;
        game.fire();
      }
      if (e.button === 2) {
        if (game.canScope) game.aim = true;
        else if (!game.gun.cap) {
          input.alt = true;
          game.heavy();
        }
      }
    });
    on(window, "mouseup", (e) => {
      if (e.sourceCapabilities?.firesTouchEvents) return;
      if (e.button === 0) input.fire = false;
      if (e.button === 2) input.alt = game.aim = false;
    });
    on(c, "pointerdown", (e) => {
      if (!view || paused || game.bagOpen || e.pointerType === "mouse") return;
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      const custom = options.layout?.stick;
      const overStick =
        custom &&
        Math.hypot(
          e.clientX - (innerWidth * custom[0]) / 100,
          e.clientY - (innerHeight * custom[1]) / 100,
        ) <
          64 * (options.sizes?.stick ?? options.buttonSize ?? 1);
      if ((overStick || e.clientX < innerWidth * 0.4) && !stick)
        stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(document, "mousemove", (e) => {
      if (
        !paused &&
        !game.bagOpen &&
        (locked || (e.target === c && e.buttons && !touch))
      )
        rotate(e.movementX, e.movementY);
    });
    on(c, "pointermove", (e) => {
      if (!view || paused || game.bagOpen || e.pointerType === "mouse") return;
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
      if (e.pointerType === "mouse") return;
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
      if (game.review) {
        game.echo.play(Math.min(0.12, (now - last) / 1000));
        last = now;
        if (!game.echo.clip) {
          game.review = false;
          setStatus("end");
        }
        view.draw();
        tick((x) => x + 1);
        return;
      }
      if (paused) return;
      let dt = Math.min(0.12, Math.max(0, (now - last) / 1000));
      last = now;
      const k = (s) => keys[s] || 0;
      input.board = k("Tab");
      const state = {
        x: k("KeyD") - k("KeyA") || input.x || 0,
        z: k("KeyW") - k("KeyS") || input.z || 0,
        run: k("ShiftLeft") || (touch && input.z > 0.94),
        crouch: k("KeyC") || input.crouch || 0,
        jump: k("Space") || input.jump,
        fire: input.fire,
        alt: !game.gun.cap && !!(k("KeyV") || input.alt),
      };
      const elapsed = dt;
      while (dt > 0) {
        const step = Math.min(0.025, dt),
          wave = game.wave;
        game.step(step, state);
        if (game.wave !== wave) game.waveTime = game.clock + 2;
        dt -= step;
      }
      if (game.me.dead || game.gun.cap) {
        input.alt = false;
        keys.KeyV = 0;
      }
      if (game.me.dead && touch) {
        input.fire = false;
        input.jump = false;
        input.crouch = false;
        input.x = input.z = 0;
        stick = look = null;
      }
      if (!game.done) game.echo.step(game, elapsed);
      view.draw();
      sound?.tick(view.gaits);
      if (now - ui > 50) {
        ui = now;
        tick((x) => x + 1);
      }
    }
    game.waveTime = 2;
    lock();
    arena(c, game, phase)
      .then((ready) => {
        if (cancelled) return ready.close();
        view = ready;
        if (game.done) return;
        view.draw();
        frame = requestAnimationFrame((now) => {
          if (!paused && !game.done) setStatus("play");
          last = now;
          loop(now);
        });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        unlock();
        setStatus("error");
      });
    return () => {
      cancelled = true;
      unbind?.();
      cancelAnimationFrame(frame);
      events.forEach((f) => f());
      unlock();
      sound?.close();
      view?.close();
    };
  }, []);
  const { game: g, input, pause, resume, action, touch } = api.current;
  const press = (k) => ({
    onPointerDown: (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      input[k] = true;
      if (k === "fire") g.fire();
      if (k === "alt") g.heavy();
    },
    onPointerCancel: () => (input[k] = false),
    onLostPointerCapture: () => (input[k] = false),
    onPointerUp: () => (input[k] = false),
  });
  const end = g?.done;
  return (
    <div className="battle">
      <canvas ref={canvas} />
      {(status === "play" || status === "review") && g && (
        <Cinema g={g} action={action} link={link} />
      )}
      {status === "play" && g && !g.echo.clip && (
        <>
          <Hud g={g} input={input} />
          <Skills g={g} />
          <Draft g={g} />
          {g.bagOpen && <PackPicker g={g} action={action} />}
          {g.canPack && (
            <button className="swapBag" onClick={() => action("KeyB")}>
              {!touch && <kbd>B</kbd>}
              <span>
                背包 {g.pack + 1}
                {!touch && " · 按 1–6 选择"}
              </span>
              <time>{Math.ceil(g.packUntil - g.clock)}s</time>
            </button>
          )}
          <button
            className="pause"
            title={link ? "对局菜单" : "暂停"}
            onClick={pause}
          >
            <Pause />
          </button>
          {touch && !g.me.out && (
            <div
              className="touch"
              style={{
                "--size": options.buttonSize || 1,
              }}
            >
              <div className="stick" style={controlStyle(options, "stick")}>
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
              <button
                aria-label="攻击"
                className="shoot"
                style={controlStyle(options, "fire")}
                {...press("fire")}
              >
                {g.gun.cap ? (
                  <Crosshair size={34} />
                ) : (
                  <span className="lightHit">轻刀</span>
                )}
              </button>
              {!g.gun.cap && (
                <button
                  className="strongHit"
                  style={controlStyle(options, "alt")}
                  {...press("alt")}
                >
                  重刀
                </button>
              )}
              {g.canZoom && (
                <button
                  className="zoomToggle"
                  style={controlStyle(options, "zoom")}
                  aria-label="变倍"
                  onClick={() => g.toggleZoom()}
                >
                  {g.zoom === 2 ? "4×" : "2×"}
                </button>
              )}
              <button
                aria-label="跳跃"
                style={controlStyle(options, "jump")}
                {...press("jump")}
              >
                <ArrowUp />
              </button>
              {!g.me.hunter && !(link && g.me.team) && (
                <>
                  <button
                    style={controlStyle(options, "reload")}
                    aria-label="换弹"
                    onClick={() => action("KeyR")}
                  >
                    <RefreshCw />
                  </button>
                  <button
                    style={controlStyle(options, "swap")}
                    onClick={() => action("KeyQ")}
                  >
                    切换
                  </button>

                  {g.canScope && (
                    <button
                      style={controlStyle(options, "alt")}
                      aria-label={g.aim ? "退出瞄准" : "瞄准"}
                      onClick={() => (g.aim = !g.aim)}
                    >
                      <Scan />
                    </button>
                  )}
                </>
              )}
              <button
                className="duck"
                style={controlStyle(options, "duck")}
                aria-label="下蹲"
                {...press("crouch")}
              >
                蹲
              </button>
              <button
                className="examine"
                style={controlStyle(options, "inspect")}
                onClick={() => action("KeyI")}
              >
                检视
              </button>
            </div>
          )}
        </>
      )}
      {status === "loading" && (
        <div className="enterMap" role="status">
          <div>
            <small>
              RIFTLINE　/　{link ? "多人生化" : modes[options.mode].title}
            </small>
            <strong>{maps[options.map]}</strong>
            <i style={{ "--progress": [12, 38, 68, 90][stage] + "%" }} />
            <span>
              {["初始化画面", "构建场景", "载入角色", "预热光影"][stage]}
            </span>
          </div>
        </div>
      )}
      {status !== "play" && status !== "review" && status !== "loading" && (
        <div className="overlay">
          <section className={end ? "dialog endSheet" : "dialog"}>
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
            {end && <Results g={g} review={api.current.review} />}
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
                    F 变身猎手，E 使用技能。联机二阶感染者按 G
                    发动专属技能，4、5、6
                    选择潜能或形态。手机点击对应按钮。屏障抵挡 40
                    伤害，星潮震退近敌，狂奔消耗 {g.me.full ? 250 : 25} 生命。
                    <br />
                  </>
                )}
                {link &&
                  "联机对局不会暂停。人类靠近菱形补给箱即可拾取，感染者使用裂变爪。"}
                C 按住下蹲，I 检视，X 跳过回放或切换观战。B 打开背包，按 1–6
                选择。近战时左键轻刀，右键或 V 重刀，长按连击。巴雷特开镜后用 Z
                或滚轮变倍，手机点倍率键。
                <br />
                {touch
                  ? "左侧滑动移动，右侧滑动转向。长按准星攻击，轻刀和重刀都可长按。"
                  : "WASD 移动，Shift 冲刺，空格跳跃，鼠标左键攻击，狙击右键开镜，R 换弹，数字键 1–3 切换武器。未锁定鼠标时可按住鼠标拖动转向。"}
              </p>
            )}
            <div className="actions">
              <button onClick={exit}>返回大厅</button>
              {status !== "error" && !g?.nextIn && (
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
