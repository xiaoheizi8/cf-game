import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { gear, claw } from "./game";
import { edge } from "./combat";
import { strains, talents } from "./mutation";
import { styleFor, motionStats, contactDelay } from "./melee";

import { rehearsal } from "./view";

const roles = [
  ["人类", {}],
  ["强化佣兵", { trinket: 3 }],
  ["裂隙猎手", { hunter: true }],
  ["辉光猎手", { hunter: true, hunts: 2 }],
  ["终焉猎手", { hunter: true, hunts: 4 }],
  ...["guard", "blaze"].map((elite) => [
    talents[elite][0],
    { hunter: true, elite },
  ]),
  ["初生体", { team: 1 }],
  ["初始母体", { team: 1, carrier: true }],
  ["进化体", { team: 1, evo: 1, strain: 2 }],
  ["裂界主宰", { team: 1, evo: 5, strain: 5 }],
  ...strains.map(([name], strain) => [name, { team: 1, strain, evo: 3 }]),
  ...["mist", "phantom"].map((elite) => [
    talents[elite][0],
    { team: 1, elite, strain: elite === "mist" ? 1 : 0 },
  ]),
  ["疾行者", { team: 1, runner: true, strain: 2 }],
  ["裂隙巨兽", { team: 1, boss: true, strain: 3 }],
];

export default function Rehearsal({ id, skin, close }) {
  const canvas = useRef(),
    [role, pick] = useState(0),
    [heavy, strike] = useState(true),
    [slow, speed] = useState(false),
    [paused, freeze] = useState(false),
    [closeup, zoom] = useState(false);
  const [name, actor] = roles[role];
  const w = actor.team ? claw : actor.hunter ? edge : gear[id];
  const { windup, recovery } = motionStats(w, actor);
  useEffect(
    () => rehearsal(canvas.current, actor, w, skin, heavy, slow),
    [actor, w, skin, heavy, slow],
  );
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  return createPortal(
    <div
      className="packVeil"
      role="dialog"
      aria-label="全角色动作预览"
      aria-modal="true"
    >
      <section className="studio">
        <div className="studioStage">
          <canvas ref={canvas} data-paused={paused} data-closeup={closeup} />
          <div>
            <b>
              {name} · {styleFor(w.id, actor)[0]}
            </b>
            <small>
              {w.name}　
              {heavy
                ? "蓄力 " +
                  windup.toFixed(2) +
                  "s　恢复 " +
                  recovery.toFixed(2) +
                  "s"
                : "触及 " +
                  contactDelay(w).toFixed(2) +
                  "s　间隔 " +
                  w.delay +
                  "s"}
            </small>
          </div>
          <span>拖动旋转</span>
          <section className="studyTools">
            <button
              className="studyPause"
              aria-pressed={paused}
              onClick={() => freeze(!paused)}
            >
              {paused ? "继续" : "定格"}
            </button>
            <button aria-pressed={closeup} onClick={() => zoom(!closeup)}>
              {closeup ? "全身" : "近看"}
            </button>
          </section>
        </div>
        <div className="studioTools">
          <div>
            <strong>角色试挥</strong>
            <button onClick={close} aria-label="退出试挥">
              ×
            </button>
          </div>
          <div className="roleGrid">
            {roles.map(([label], i) => (
              <button
                key={label}
                aria-pressed={role === i}
                onClick={() => pick(i)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="testSpeed">
            <button aria-pressed={!heavy} onClick={() => strike(false)}>
              轻击
            </button>
            <button aria-pressed={heavy} onClick={() => strike(true)}>
              重击
            </button>
            <button aria-pressed={slow} onClick={() => speed(!slow)}>
              0.5× 慢放
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
