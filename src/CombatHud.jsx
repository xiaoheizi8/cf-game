import { controlStyle } from "./Controls";
import { rushCost, regen } from "./balance";
import { Advanced } from "./MutationHud";
import { PREP, hunterLimit } from "./rules";
import React from "react";
import { Shield, Zap, Orbit, ChevronsUp, Activity } from "lucide-react";
import { skillFor, skillReady, unlock, roleName } from "./combat";
import { dist, clear } from "./game";
import { fraction, relativeAngle } from "./feedback.js";
export { feedback } from "./feedback.js";
export function Skills({ g }) {
  const p = g.me,
    t = g.clock,
    ready = unlock(g);
  if (!g.bio || p.dead) return null;
  const { label, icon, detail } = skillFor(p),
    Icon = { shield: Shield, pulse: Orbit, rush: Zap }[icon];
  const cooldown = Math.max(0, Math.ceil((p.skillAt || 0) - t));
  const mobile = g.opts.touch;
  let hint = g.opts.online
    ? t < PREP
      ? "可试射 · 消耗弹药"
      : t < PREP + 15
        ? "觉醒倒计时 " + Math.ceil(PREP + 15 - t) + "s"
        : "残局或剩余 25 秒觉醒"
    : "猎手进度 " + Math.min(p.k, 6) + " / 6";
  if (p.team)
    hint =
      p.hp <= rushCost(p)
        ? "生命不足"
        : p.healing > t
          ? "恢复 +" + regen(p)
          : "消耗 " + rushCost(p) + " 生命";
  if (
    g.opts.online &&
    !p.team &&
    !p.hunter &&
    t >= PREP &&
    t < PREP + 15 &&
    g.all.filter((a) => !a.team).length > hunterLimit(g.all.length)
  )
    hint = "末位幸存者可觉醒";
  if (p.hunter) hint = "震退 · 6 米";
  return (
    <div className={"skills " + (mobile ? "finger" : "")}>
      {ready && (
        <button
          className="awaken"
          style={mobile ? controlStyle(g.opts, "power") : undefined}
          onClick={() => g.transform()}
        >
          <ChevronsUp size={20} />
          变身猎手{!mobile && <kbd>F</kbd>}
        </button>
      )}
      <button
        className="ability"
        style={mobile ? controlStyle(g.opts, "ability") : undefined}
        disabled={!skillReady(g)}
        title={detail}
        onClick={() => g.ability()}
      >
        <Icon size={19} />
        {label} {cooldown ? cooldown + "s" : !mobile ? <kbd>E</kbd> : ""}
      </button>
      <Advanced g={g} />
      {!ready && <span>{hint}</span>}
    </div>
  );
}
function Incoming({ g }) {
  const p = g.me;
  return g.bearings?.map(
    (hit, i) =>
      hit.until > g.clock && (
        <svg
          key={i}
          viewBox="0 0 100 100"
          aria-hidden="true"
          className={"incoming" + (hit.hp ? "" : " shielded")}
          style={{
            transform:
              "translate(-50%,-50%) rotate(" +
              relativeAngle(hit.angle, p.yaw) +
              "rad)",
            opacity:
              fraction(hit.until - g.clock, 0.25) *
              (0.76 + 0.24 * fraction(hit.amount, p.max * 0.2)),
          }}
        >
          <path d="M26 13Q50 -2 74 13L55 10L50 15L45 10Z" />
        </svg>
      ),
  );
}

function HitSummary({ g }) {
  const b = g.burst,
    e = g.lastTarget,
    t = g.clock;
  const damage = b?.until > t;
  const live = e?.until > t && e.hp > 0;
  if (!damage && !live) return null;
  return (
    <div className="hitReadout">
      {damage && (
        <div className={"dmg" + (b.critical ? " crit" : "")}>
          {b.critical && <span className="criticalMark">✦</span>}
          {b.amount > 0 && <b key={g.hitId}>{b.amount}</b>}
          {b.blocked > 0 && (
            <span className="shieldHit">
              {b.broken ? "破盾 " : "◇"}
              {b.blocked}
            </span>
          )}
          {b.count > 1 && (
            <span className="hitCount">
              {b.targets.size > 1 ? b.targets.size + "目标" : b.count + "击"}
            </span>
          )}
        </div>
      )}
      {live && (
        <div className="enemyBar">
          <span>{e.name}</span>
          <strong>
            {e.hp}
            <small> / {e.max}</small>
          </strong>
          {e.armor > 0 && <em>◇{e.armor}</em>}
          <i style={{ transform: "scaleX(" + fraction(e.hp, e.max) + ")" }} />
        </div>
      )}
    </div>
  );
}

function CombatRail({ g }) {
  const p = g.me,
    t = g.clock,
    fx = g.fx;
  const remaining = (p.chainUntil || 0) - t;
  return (
    <div className="combatRail">
      {fx?.until > t && (
        <div key={fx.t} className={"impact " + fx.type}>
          {
            {
              awaken: "裂隙猎手觉醒",
              pulse: "星潮脉冲",
              barrier: "护盾 +40",
              rush: p.specialAt > fx.t + 8 ? "形态技能" : "狂奔",
              evolve: "进化 · 上限 " + p.max,
            }[fx.type]
          }
          {fx.cost > 0 && <small> −{fx.cost} HP</small>}
        </div>
      )}
      <HitSummary g={g} />
      {remaining > 0 && p.combo >= 2 && (
        <div className="chain">
          <b key={p.combo}>×{p.combo}</b> 连击
          <small>{(Math.ceil(remaining * 10) / 10).toFixed(1)}s</small>
          <i
            style={{ transform: "scaleX(" + fraction(remaining, 3.5) + ")" }}
          />
        </div>
      )}
    </div>
  );
}

export function CombatHud({ g }) {
  const p = g.me,
    t = g.clock;
  const boss = g.all.find((b) => b.boss && !b.dead);
  const danger =
    boss?.windup > t && dist(p, boss) <= 4 && clear(p, boss, g.boxes);
  return (
    <>
      {!p.dead && !g.bagOpen && (
        <>
          {p.hp > 0 && p.hp / p.max <= 0.25 && <div className="criticalLife" />}
          <Incoming g={g} />
          <CombatRail g={g} />
          {g.opts.bladeFx === 2 && p.slash > t && (
            <div key={p.slash} className="sweep" />
          )}
        </>
      )}
      {boss && (
        <div className={"bossBar " + (danger ? "danger" : "")}>
          {danger
            ? "撤离红圈 · " + (boss.windup - t).toFixed(1) + "s"
            : "裂隙巨兽　" + boss.hp + " / " + boss.max}
          <i
            style={{ transform: "scaleX(" + fraction(boss.hp, boss.max) + ")" }}
          />
        </div>
      )}
    </>
  );
}
export function Vital({ g }) {
  const a = g.me;
  const loss = !a.dead && g.loss?.until > g.clock ? g.loss : null;
  const low = a.hp > 0 && a.hp / a.max <= 0.25;
  return (
    <div
      className={
        "life vitals " +
        (a.hunter ? "ascended" : a.team ? "mutant" : "") +
        (low ? " lowLife" : "")
      }
    >
      <div className="hp">
        <Activity size={21} />
        <b>{a.hp}</b> / {a.max} {g.bio && <strong>{roleName(a)}</strong>}
      </div>
      <i>
        <u
          className="lossTrace"
          style={{
            transform:
              "scaleX(" + fraction(a.hp + (loss?.amount || 0), a.max) + ")",
          }}
        />
        <u style={{ transform: "scaleX(" + fraction(a.hp, a.max) + ")" }} />
      </i>
      <div className="vitalLine">
        {a.armor > 0 && (
          <div className="armor">
            ◇ {a.armor}
            {a.armorUntil > g.clock &&
              " · " + Math.ceil(a.armorUntil - g.clock) + "s"}
          </div>
        )}
        {loss ? (
          <div className="loss">
            {loss.blocked > 0 && (
              <span>
                {loss.broken ? "破盾" : "护盾"} −{loss.blocked}
              </span>
            )}
            {loss.amount > 0 && <strong>−{loss.amount} HP</strong>}
          </div>
        ) : (
          <span className="tally">
            击杀 {a.k}　阵亡 {a.d}
          </span>
        )}
      </div>
    </div>
  );
}
