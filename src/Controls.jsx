import React, { useState } from "react";
const presets = {
  stick: [13, 73, 52, "移动"],
  fire: [89, 60, 38, "攻击"],
  jump: [78, 83, 25, "跳跃"],
  alt: [78, 59, 25, "重刀"],
  duck: [69, 83, 25, "下蹲"],
  reload: [87, 83, 25, "换弹"],
  swap: [95, 83, 25, "切换"],
  inspect: [60, 83, 25, "检视"],
  zoom: [89, 36, 25, "变倍"],
  ability: [65, 61, 44, "技能"],
  power: [65, 40, 60, "变身"],
};
const size = (d, k) => d.sizes?.[k] ?? d.buttonSize ?? 1;
const opacity = (d, k) => d.opacities?.[k] ?? d.alpha ?? 1;
export function controlStyle(data, key) {
  const [x, y] = data.layout?.[key] || presets[key];
  const r = presets[key][2],
    scale = size(data, key);
  const center = (v, u, radius) =>
    "clamp(" + radius + "px, " + v + u + ", 100" + u + " - " + radius + "px)";
  return {
    position: "fixed",
    left: center(x, "vw", r * scale),
    top: center(
      y,
      "vh",
      (key === "stick" ? 52 : key === "fire" ? 38 : 25) * scale,
    ),
    right: "auto",
    bottom: "auto",
    translate: "-50% -50%",
    scale,
    opacity: opacity(data, key),
  };
}
export function ControlEditor({ data, set }) {
  const [current, select] = useState("fire");
  const [error, msg] = useState("");
  async function enable() {
    msg("");
    if (data.gyro) {
      set({ gyro: false });
      return;
    }
    if (!window.isSecureContext || !window.DeviceMotionEvent) {
      msg("需通过 HTTPS 在支持运动传感器的设备上启用");
      return;
    }
    try {
      if (
        DeviceMotionEvent.requestPermission &&
        (await DeviceMotionEvent.requestPermission()) !== "granted"
      )
        throw Error();
      set({ gyro: true });
    } catch {
      msg("未获得传感器访问权限，可继续滑动转向");
    }
  }
  return (
    <details className="touchEditor">
      <summary>触控布局与陀螺仪</summary>
      <p>
        拖动调整位置，点选后单独调整大小和透明度。重刀与瞄准共用位置，变身与进阶技能共用位置。
      </p>
      <div className="touchPlan">
        {Object.entries(presets).map(([k, def]) => {
          const [x, y] = data.layout?.[k] || def;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === current}
              onClick={() => select(k)}
              style={{
                left: x + "%",
                top: y + "%",
                scale: size(data, k),
                opacity: opacity(data, k),
              }}
              onPointerDown={(e) => {
                select(k);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const rect =
                  e.currentTarget.parentElement.getBoundingClientRect();
                const clamp = (p, r) =>
                  Math.min(100 - r, Math.max(r, Math.round(p * 100)));
                set({
                  layout: {
                    ...data.layout,
                    [k]: [
                      clamp(
                        (e.clientX - rect.left) / rect.width,
                        k === "stick" ? 10 : 5,
                      ),
                      clamp(
                        (e.clientY - rect.top) / rect.height,
                        k === "stick" ? 16 : 10,
                      ),
                    ],
                  },
                });
              }}
            >
              {def[3]}
            </button>
          );
        })}
      </div>
      {["sizes", "opacities"].map((key, i) => {
        const v = i ? opacity(data, current) : size(data, current);
        const label = presets[current][3] + (i ? "透明度" : "大小");
        return (
          <label className="option" key={key}>
            <b>{label}</b>
            <input
              aria-label={label}
              type="range"
              min={i ? 0.35 : 0.75}
              max={i ? 1 : 1.3}
              step=".05"
              value={v}
              onChange={(e) =>
                set({ [key]: { ...data[key], [current]: +e.target.value } })
              }
            />
            {Math.round(v * 100)}%
          </label>
        );
      })}
      {[
        ["buttonSize", "按键大小", 0.75, 1.3],
        ["alpha", "不透明度", 0.35, 1],
        ["gyroSens", "陀螺仪灵敏度", 0.2, 2],
      ].map(([k, label, min, max]) => (
        <label className="option" key={k}>
          <b>{label}</b>
          <input
            aria-label={label}
            type="range"
            min={min}
            max={max}
            step=".05"
            value={data[k] ?? 1}
            onChange={(e) =>
              set({
                [k]: +e.target.value,
                ...(k === "buttonSize"
                  ? { sizes: {} }
                  : k === "alpha"
                    ? { opacities: {} }
                    : {}),
              })
            }
          />
          {Math.round((data[k] ?? 1) * 100)}%
        </label>
      ))}
      <div className="option">
        <button onClick={enable}>陀螺仪　{data.gyro ? "开" : "关"}</button>
        <button
          onClick={() =>
            set({
              layout: {},
              sizes: {},
              opacities: {},
              buttonSize: 1,
              alpha: 1,
              gyroSens: 1,
            })
          }
        >
          重置布局
        </button>
      </div>
      {error && <p>{error}</p>}
    </details>
  );
}
