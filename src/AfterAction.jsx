import React, { useState, useEffect } from "react";
import { relayRanks } from "./relay.js";
import { standings } from "./series";
import { observe } from "./echo";
import "./after.css";

export function Results({ g, review }) {
  const table = g.hot
    ? relayRanks(g.all)
    : (g.summary?.table ??
      standings(g.bio ? g.all.filter((a) => !a.team) : g.all));
  const rank = table.findIndex((row) => row.id === g.me.id);
  const best = g.summary?.roundMvp ?? table[0];
  const [left, set] = useState(() =>
    Math.ceil(Math.max(0, (g.deadline || 0) - performance.now()) / 1000),
  );
  useEffect(() => {
    if (!g.nextIn) return;
    const deadline = g.deadline;
    const id = setInterval(
      () => set(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))),
      200,
    );
    return () => clearInterval(id);
  }, [g]);
  return (
    <div className="resultStats">
      {g.summary && (
        <div className="setScore">
          {g.summary.results.map((team, i) => (
            <span key={i}>
              第 {i + 1} 回合 · {team ? "感染方" : "人类"}
            </span>
          ))}
        </div>
      )}
      {best && (
        <div className="winnerTag">
          <b>本回合 MVP　{best.name}</b>
          <span>
            {g.hot ? best.points + " 秒占点　" : ""}
            {best.k} 击杀　{best.damage} 伤害
          </span>
        </div>
      )}
      <div className="rankRows" tabIndex={0} aria-label="对局排行榜">
        <div>
          <b>{g.summary ? "累计排名" : "积分排名"}</b>
          <span>击杀 / 阵亡</span>
          <span>伤害</span>
          <span>{g.hot ? "占点 / 秒" : "积分"}</span>
        </div>
        {table.map((p, i) => (
          <div key={p.id} className={g.me.id === p.id ? "selfRow" : ""}>
            <b>
              {i + 1}　{p.name}
            </b>
            <span>
              {p.k} / {p.d}
            </span>
            <span>{p.damage}</span>
            <span>{p.points}</span>
          </div>
        ))}
      </div>
      {rank >= 0 && table.length > 1 && (
        <div className="myPlace">
          <b>
            我的排名　{rank + 1} / {table.length}
          </b>
          <span>
            {table[rank].points} {g.hot ? "秒占点" : "分"}
          </span>
        </div>
      )}
      <div className="roundBar">
        {g.echo.frames.length > 2 && (
          <button onClick={review}>
            {g.echo.frames.at(-1).t - g.echo.frames[0].t > 2.8
              ? "回看最后 3 秒"
              : "回看战斗片段"}
          </button>
        )}
        {g.nextIn > 0 ? (
          <strong>下一回合 · {left}s</strong>
        ) : (
          g.summary && <strong>总积分冠军　{table[0]?.name}</strong>
        )}
      </div>
    </div>
  );
}

export function Cinema({ g, link, action }) {
  const clip = g.echo.clip,
    t = g.clock;
  const watch = g.me.out && !clip ? observe(g) : null;
  const anomaly = g.anomaly;
  const rare = g.objective?.rare;

  const show = g.medal && t < g.medal.t + 1.5 && !g.me.dead;
  return (
    <>
      {clip && (
        <div className="echoStrip">
          <span>回放　/　{clip.name}</span>
          <button onClick={() => action("KeyX")}>跳过</button>
          <i style={{ width: clip.progress * 100 + "%" }} />
        </div>
      )}
      {watch && (
        <button className="watchNext" onClick={() => action("KeyX")}>
          观战　{watch.name}　{g.opts.touch ? "切换" : "X 切换"}
        </button>
      )}
      {show && !clip && (
        <div className="award" key={g.medal.t}>
          <span>✦</span>
          {g.medal.text}
        </div>
      )}
      {link?.reconnecting && (
        <div className="relaying">连接中断 · 正在恢复对局</div>
      )}
      {link && !clip && (
        <div className="chapter">
          {t >= 20 && t < 22.5
            ? "隔离失效 · 母体苏醒"
            : t >= 100 && !g.done
              ? "最终决战 · " + Math.ceil(g.time) + "s"
              : anomaly?.until > t
                ? anomaly.kind === "repair"
                  ? "全场修复 +15%"
                  : "离子风暴 · 移速 +12%"
                : rare
                  ? "稀有空投 · 金色信标"
                  : null}
        </div>
      )}
      {link && !clip && t >= 20 && t < 21.35 && <div className="rupture" />}
      {!clip && g.me.awakening > t && <div className="ascend" />}
    </>
  );
}
