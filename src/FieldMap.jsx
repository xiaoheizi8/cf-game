import React, { useState } from "react";
import {
  LocateFixed,
  MapPin,
  Radio,
  X,
  Compass,
  Navigation,
  MoveUp,
  MoveDown,
} from "lucide-react";
import { fields } from "./maps.js";
import {
  layers,
  layerName,
  pinAt,
  rallyWait,
  callReady,
  choosePoint,
  arrived,
  describeRoute,
} from "./mapTools.js";
import { signals, focusSignal } from "./signals.js";
import "./fieldMap.css";

export function FieldMap({ g, Radar, action }) {
  const levels = layers(g),
    closest = (y) =>
      levels.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
  const [floor, select] = useState(closest(g.me.y || 0));
  const [warning, warn] = useState("");
  const [, refresh] = useState(0);
  const update = () => refresh((x) => x + 1);
  const points = signals(g).sort((a, b) => a.score - b.score);
  const goal = focusSignal(points, g.focusKey);
  const route = goal && g.routeKey === goal.key && describeRoute(g.relayPath);
  const map = fields[g.opts.map];
  const net = g.opts.online;
  const onMark = (x, z) => {
    const ok = pinAt(g, x, floor, z);
    warn(ok ? "" : "此处无法落脚，请选亮色地面");
    update();
  };
  const focus = (k) => {
    choosePoint(g, k);
    const point = points.find((s) => s.key === k);
    if (point) select(closest(point.point.y || 0));
    warn("");
    update();
  };
  const close = () => action("KeyM");
  const wait = rallyWait(g);
  return (
    <div
      className="fieldMap"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="战术地图"
        className="mapSheet"
      >
        <div className="mapStage">
          <Radar game={g} signal={goal} layer={floor} onMark={onMark} />
          <i className="north">N</i>
          <span
            className="mapScale"
            style={{ width: (5 / (g.radius * 2 + 2)) * 100 + "%" }}
          >
            5 m
          </span>
        </div>
        <div className="mapMenu">
          <div className="mapTop">
            <div>
              <small>
                <i />
                {net ? "联机进行中" : "单机已暂停"}　/　{map.code}
              </small>
              <h2>{map.name}</h2>
            </div>
            <button className="mapClose" onClick={close} aria-label="关闭地图">
              <X size={22} />
            </button>
          </div>
          {levels.length > 1 && (
            <div className="mapLayers">
              {levels.map((y) => (
                <button
                  key={y}
                  aria-pressed={floor === y}
                  onClick={() => {
                    select(y);
                    warn("");
                  }}
                >
                  {y === 20 ? "屋顶" : layerName(y)}
                </button>
              ))}
            </div>
          )}
          <p className={warning ? "mapWarning" : ""}>
            {warning ||
              (g.pin && arrived(g, g.pin)
                ? "已抵达个人标记"
                : route && g.focusKey
                  ? "路线约 " +
                    route.length +
                    " m" +
                    (route.via ? " · " + route.via : "") +
                    " · 点地图可改标记"
                  : "点选地图放置个人标记，或选择下方目标")}
          </p>
          <div className="mapGoals">
            {points.map((s) => {
              const Icon =
                s.key === "pin"
                  ? MapPin
                  : s.key === "rally"
                    ? Radio
                    : s.elevation > 1.5
                      ? MoveUp
                      : s.elevation < -1.5
                        ? MoveDown
                        : Navigation;
              return (
                <button
                  key={s.key}
                  style={{ "--target": s.color }}
                  aria-pressed={goal === s}
                  onClick={() => focus(s.key)}
                >
                  <Icon size={16} />
                  <b>
                    {s.key === "rally" ? s.point.name + " · 集合" : s.label}
                  </b>
                  <small>
                    {s.wait
                      ? s.wait + "s 后"
                      : s.expiry
                        ? s.expiry + "s"
                        : layerName(closest(s.point.y || 0))}
                  </small>
                  <strong>{Math.round(s.distance)} m</strong>
                </button>
              );
            })}
            {!points.length && (
              <div className="mapBlank">
                <Compass size={20} />
                可选择任意能到达的地面
              </div>
            )}
          </div>
          <div className="fieldMapKey">
            <strong>
              当前位置 · {layerName(closest(g.me.y || 0))}　
              {(g.me.y || 0).toFixed(1)} m
            </strong>
            <div>
              <span>▲ 自己</span>
              <span>◆ 补给</span>
              {g.world && (
                <>
                  <span>○ 跳台</span>
                  <span>□ 升降机</span>
                </>
              )}
            </div>
          </div>
          <div className="mapTools">
            <button
              onClick={() => {
                select(closest(g.me.y || 0));
                focus(undefined);
              }}
            >
              <LocateFixed size={15} />
              {g.pin ? "清除标记" : "自动指引"}
            </button>
            {net && (
              <button disabled={!callReady(g)} onClick={() => action("KeyH")}>
                <Radio size={15} />
                {wait
                  ? wait + "s 后"
                  : g.me.air || g.me.jump
                    ? "着地后可用"
                    : "在我这集合"}
              </button>
            )}
          </div>
          <button className="mapGo" onClick={close}>
            {goal ? "跟随指引" : "返回对局"}
            {!g.opts.touch && <kbd>M</kbd>}
          </button>
        </div>
      </section>
    </div>
  );
}
