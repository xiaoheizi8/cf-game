import { controlStyle } from "./Controls";
import { rushCost, regen } from "./balance";
import { Advanced } from "./MutationHud";
import { PREP, hunterLimit } from "./rules";
import React from "react";
import { Shield, Zap, Orbit, ChevronsUp, Activity } from "lucide-react";
import { skillFor, skillReady, unlock, roleName } from "./combat";
import { dist, clear } from "./game";
export function feedback(g, type, b) {
  const t = g.clock;
  if (type === "hit" || type === "kill") {
    g.lastTarget = { ...b, until: t + 1.45 };
    g.floaters = [
      ...(g.floaters || []).filter((f) => f.t + 0.68 > t).slice(-5),
      { ...b, t, id: (g.hitId = (g.hitId || 0) + 1) },
    ];
  }
  if (type === "hurt" || type === "rush") g.loss = { ...b, until: t + 0.65 };
  if (
    type === "awaken" ||
    type === "pulse" ||
    type === "barrier" ||
    type === "rush" ||
    type === "evolve"
  ) {
    g.fx = { type, t, until: t + (type === "awaken" ? 1.5 : 0.7) };
  }
}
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
export function CombatHud({ g }) {
  const p = g.me,
    t = g.clock,
    fx = g.fx,
    loss = g.loss,
    enemy = g.lastTarget;
  const boss = g.all.find((b) => b.boss && !b.dead);
  const danger =
    boss?.windup > t && dist(p, boss) <= 4 && clear(p, boss, g.boxes);
  return (
    <>
      {p.hp > 0 && p.hp / p.max <= 0.25 && <div className="criticalLife" />}
      {fx?.until > t && (
        <div key={fx.t} className={"impact " + fx.type}>
          <strong>
            {
              {
                awaken: "裂隙猎手觉醒",
                pulse: "星潮脉冲",
                barrier: "护盾 +40",
                rush: p.specialAt > t + 8 ? "形态技能" : "狂奔",
                evolve: "进化 · 生命上限 " + p.max,
              }[fx.type]
            }
          </strong>
        </div>
      )}
      {g.opts.bladeFx === 2 && p.slash > t && (
        <div key={p.slash} className="sweep" />
      )}
      {loss?.until > t && (
        <>
          {loss.angle != null && (
            <div
              className="incoming"
              style={{
                transform:
                  "translate(-50%,-50%) rotate(" +
                  (loss.angle - p.yaw) +
                  "rad)",
              }}
            />
          )}
          <div className="loss">
            {loss.blocked > 0 && <span>护盾 −{loss.blocked} </span>}
            {loss.amount > 0 && "生命 −" + loss.amount}
          </div>
        </>
      )}
      {g.floaters
        ?.filter((f) => f.t + 0.68 > t)
        .map((f) => (
          <div
            className={"dmg " + (f.critical ? "crit" : "")}
            style={{
              marginLeft: 20 + (f.id % 3) * 27 + "px",
              marginTop: -(t - f.t) * 82 + "px",
              opacity: Math.min(1, (f.t + 0.68 - t) * 4),
            }}
            key={f.id}
          >
            {f.critical ? "✦ " : ""}
            {f.amount > 0 && f.amount}
            {f.blocked > 0 && <span> ◇{f.blocked}</span>}
          </div>
        ))}
      {enemy?.until > t && enemy.hp > 0 && (
        <div className="enemyBar">
          {enemy.name}　{enemy.hp} / {enemy.max}
          <i style={{ width: (100 * enemy.hp) / enemy.max + "%" }} />
        </div>
      )}
      {p.chainUntil > t && p.combo >= 2 && (
        <div className="chain">× {p.combo} 连击</div>
      )}
      {boss && (
        <div className={"bossBar " + (danger ? "danger" : "")}>
          {danger
            ? "撤离红圈 · " + (boss.windup - t).toFixed(1) + "s"
            : "裂隙巨兽　" + boss.hp + " / " + boss.max}
          <i style={{ width: (100 * boss.hp) / boss.max + "%" }} />
        </div>
      )}
    </>
  );
}
export function Vital({ g }) {
  const a = g.me;
  return (
    <div
      className={
        "life vitals " + (a.hunter ? "ascended" : a.team ? "mutant" : "")
      }
    >
      <div className="hp">
        <Activity size={21} />
        <b>{a.hp}</b> / {a.max} {g.bio && <strong>{roleName(a)}</strong>}
      </div>
      <i>
        <u style={{ width: (100 * a.hp) / a.max + "%" }} />
      </i>
      {a.armor > 0 && (
        <div className="armor">
          ◇ 护盾 {a.armor}{" "}
          {a.armorUntil > g.clock &&
            " · " + Math.ceil(a.armorUntil - g.clock) + "s"}
        </div>
      )}
      <span>
        击杀 {a.k}　阵亡 {a.d}
      </span>
    </div>
  );
}
