import React, { useState } from "react";
const presets = { stick: [13, 73], fire: [89, 64], jump: [73, 83] };
export function controlStyle(data, key) {
  const [x, y] = data.layout?.[key] || presets[key];
  const radius =
    { stick: 52, fire: 38, jump: 25 }[key] * (data.buttonSize || 1) + "px";
  return {
    position: "fixed",
    left: "clamp(" + radius + ", " + x + "vw, 100vw - " + radius + ")",
    top: "clamp(" + radius + ", " + y + "vh, 100vh - " + radius + ")",
    right: "auto",
    bottom: "auto",
    translate: "-50% -50%",
    scale: data.buttonSize || 1,
  };
}
export function ControlEditor({ data, set }) {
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
      <p>拖动摇杆、攻击和跳跃键调整位置</p>
      <div className="touchPlan">
        {Object.entries(presets).map(([k, def], i) => {
          const [x, y] = data.layout?.[k] || def;
          return (
            <button
              key={k}
              style={{
                left: x + "%",
                top: y + "%",
                scale: data.buttonSize || 1,
                opacity: data.alpha || 1,
              }}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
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
                      clamp((e.clientX - rect.left) / rect.width, 8),
                      clamp((e.clientY - rect.top) / rect.height, 16),
                    ],
                  },
                });
              }}
            >
              {["移动", "攻击", "跳跃"][i]}
            </button>
          );
        })}
      </div>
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
            onChange={(e) => set({ [k]: +e.target.value })}
          />
          {Math.round((data[k] ?? 1) * 100)}%
        </label>
      ))}
      <div className="option">
        <button onClick={enable}>陀螺仪　{data.gyro ? "开" : "关"}</button>
        <button
          onClick={() =>
            set({ layout: {}, buttonSize: 1, alpha: 1, gyroSens: 1 })
          }
        >
          重置布局
        </button>
      </div>
      {error && <p>{error}</p>}
    </details>
  );
}
