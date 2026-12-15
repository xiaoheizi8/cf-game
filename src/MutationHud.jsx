import { controlStyle } from "./Controls";
import { castCost } from "./balance";
import React from "react";
import {
  Dna,
  Shield,
  Orbit,
  Tornado,
  EyeOff,
  ChevronsUp,
  ChevronRight,
} from "lucide-react";
import {
  variants,
  trinkets,
  strains,
  boosts,
  level,
  title,
  talents,
  fogged,
  canCast,
} from "./mutation";
import { PREP } from "./rules";
import { dist } from "./game";

export function VariantPicker({ data, set, open }) {
  return (
    <div className="variantPicker">
      <div className="variantTabs">
        {variants.map(([name], i) => {
          const Icon = [Shield, Dna, Orbit][i];
          return (
            <button
              key={i}
              aria-pressed={i === data.variant}
              onClick={() => set({ variant: i })}
            >
              <Icon size={16} />
              {name}
            </button>
          );
        })}
      </div>
      <p>{variants[data.variant][1]}</p>
      {open && (
        <button className="traitOpen" onClick={open}>
          生化装备　
          <strong>
            {trinkets[data.trinket][0]} / {strains[data.strain][0]}
          </strong>
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
export function Traits({ data, set }) {
  return (
    <div className="traits">
      {[
        [trinkets, "trinket", "随身装备"],
        [strains, "strain", "感染形态 · 二阶解锁 G"],
      ].map(([list, key, name]) => (
        <div key={key}>
          <b>{name}</b>
          <div className="tabs">
            {list.map(([title], i) => (
              <button
                className={data[key] === i ? "active" : ""}
                key={title}
                onClick={() => set({ [key]: i })}
              >
                {title}
              </button>
            ))}
          </div>
          <p>{list[data[key]].slice(1).join(" · ")}</p>
        </div>
      ))}
    </div>
  );
}
export function Advanced({ g }) {
  const p = g.me,
    t = g.clock;
  if (!g.opts.online || level(p) < 2) return null;
  const Icon = [EyeOff, Tornado, ChevronsUp, Shield, ChevronRight, Orbit][
    p.strain
  ];
  return (
    <button
      className="advanced"
      style={g.opts.touch ? controlStyle(g.opts, "power") : undefined}
      disabled={!canCast(p, t)}
      onClick={() => g.advanced()}
    >
      <Icon size={17} />
      {strains[p.strain][1]}{" "}
      {p.specialAt > t
        ? Math.ceil(p.specialAt - t) + "s"
        : p.hp <= castCost(p)
          ? "生命不足"
          : "−" + castCost(p)}
      {!g.opts.touch && <kbd>G</kbd>}
    </button>
  );
}
export function MutationHud({ g }) {
  const p = g.me,
    t = g.clock,
    o = g.objective,
    prep = t < PREP;
  if (!g.opts.online) return null;
  return (
    <>
      {fogged(p, g.clouds, t) && <div className="mistScreen" />}
      <div className={"mutationInfo " + (p.team ? "isMutant" : "")}>
        <b>
          {variants[g.variant][0]} ·{" "}
          {p.team
            ? "Lv." + level(p)
            : p.suit
              ? "防化服"
              : p.trinket === 0
                ? "已破损"
                : trinkets[p.trinket][0]}
        </b>
        <strong>
          攻击 {g.attack}% {p.rally > 0 && " · 队伍 +" + p.rally + "%"}
        </strong>
        {p.hunter && (
          <span>
            {title(p)} · 击倒 {p.hunts || 0}
          </span>
        )}
        {!!p.team && (
          <span>
            {title(p)} · 进化 {p.evo}
          </span>
        )}
        {p.buff >= 0 && <span>{boosts[p.buff]}</span>}
        {p.veil > t && <span>隐身 {Math.ceil(p.veil - t)}s</span>}
        {p.frenzy > t && <span>暴走 {Math.ceil(p.frenzy - t)}s</span>}
        {p.arsenalUntil > t && (
          <span>空投装备 {Math.ceil(p.arsenalUntil - t)}s</span>
        )}
        {g.variant === 1 && (
          <>
            <span>
              {p.exp >= 100
                ? "可选潜能 × " + Math.floor(p.exp / 100)
                : "潜能 " + Math.floor(p.exp) + " / 100"}
            </span>
            <i>
              <u style={{ width: Math.min(p.exp, 100) + "%" }} />
            </i>
            <span>
              {p.perks
                .filter(
                  (k) =>
                    k !== "spy" && (!p.team || !["meteor", "flux"].includes(k)),
                )
                .map((k) => talents[k][0])
                .join(" · ")}
            </span>
          </>
        )}
      </div>
      {g.variant === 2 && prep && (
        <div className="roundBoost">
          人类 {boosts[g.buffs[0]]}　/　感染者 {boosts[g.buffs[1]]}
        </div>
      )}
      {o && (
        <div className="objectiveInfo">
          {o.type === "air"
            ? o.lands > t
              ? "空投下降"
              : "空投已落地"
            : o.type === "device"
              ? "裂变装置 " + o.hp + " / " + o.max
              : "裂变宝箱"}
          {" · "}
          {Math.round(dist(p, o))} m
        </div>
      )}
      {p.newsUntil > t && (
        <div className="progressNews" key={p.newsUntil}>
          {p.news}
        </div>
      )}
    </>
  );
}
export function Draft({ g }) {
  if (!g.options?.length) return null;
  return (
    <div className="draft">
      <strong>{g.me.prize ? "选择强化形态" : "选择潜能"}</strong>
      {g.options.map((k, i) => (
        <button key={k} onClick={() => g.choose(k)}>
          <b>
            {!g.opts.touch && <kbd>{i + 4}</kbd>}
            {talents[k][0]}
          </b>
          <span>{talents[k][1]}</span>
        </button>
      ))}
    </div>
  );
}
