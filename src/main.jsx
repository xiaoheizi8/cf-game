import { preload } from "./rig";
import { ControlEditor } from "./Controls";
import React, { useEffect, useState, useRef } from "react";
import { styleFor } from "./melee.js";
import { qualities, defaults, tempos, heavyStats } from "./rules";
import "./loadout.css";
import Guide from "./Guide";
import { createRoot } from "react-dom/client";
import {
  Settings,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ChartNoAxesColumn,
  Gamepad2,
  Box,
  ChevronRight,
  ChevronsRight,
  MapPin,
  Users,
  Target,
  Timer,
  Check,
  X,
  Keyboard,
  Activity,
  Swords,
  Crosshair,
  Biohazard,
  Shield,
  Medal,
  Rotate3d,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { Online } from "./Online";
import { titleFor, targetScore, sites, rotation } from "./relay.js";
import {
  earnedXP,
  gear,
  slots,
  maps,
  modes,
  levels,
  initial,
  effects,
} from "./game";
import { fields, layout, newDrops } from "./maps";
import Battle, { tone, Radar } from "./Battle";
import { showcase } from "./view";
import { enterBattle, isFull, onFullChange, setFull } from "./fullscreen.js";
import Rehearsal from "./Rehearsal";
import "./style.css";
import "./game.css";
import "./combat.css";
import "./atlas.css";
import { VariantPicker, Traits } from "./MutationHud";
import { variants } from "./mutation";
import "./mutation.css";
import "./packs.css";
const storage = "riftline.v1";
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(storage)) || {};
    const active = { ...initial, map: 5, ...saved };
    if (saved.packs) active.packs = defaults.map((p, i) => saved.packs[i] ?? p);
    if (!saved.packs) active.packs = [active.loadout, ...defaults.slice(1)];
    if (!Number.isInteger(active.pack) || !active.packs[active.pack])
      active.pack = 0;
    active.loadout = active.packs[active.pack];
    return active;
  } catch {
    return initial;
  }
}
function Preview({ id, skin }) {
  const ref = useRef(),
    [demo, show] = useState(false),
    [error, set] = useState(false);
  useEffect(() => {
    try {
      return showcase(ref.current, id, skin);
    } catch {
      set(true);
    }
  }, [id, skin]);
  return error ? (
    <p>3D 预览需要 WebGL 2</p>
  ) : (
    <>
      <canvas ref={ref} />
      {!gear[id].cap && (
        <div className="swingBtns">
          <button onClick={() => ref.current?.onswing?.(false)}>
            试挥轻刀
          </button>
          <button onClick={() => ref.current?.onswing?.(true)}>试挥重刀</button>
          <button onClick={() => show(true)}>全角色</button>
          {demo && <Rehearsal id={id} skin={skin} close={() => show(false)} />}
        </div>
      )}
      <div className="lensBtns">
        {[-1, 1].map((d) => (
          <button
            key={d}
            onClick={() => ref.current?.onscale?.(0.15 * d)}
            aria-label={d === 1 ? "放大" : "缩小"}
          >
            {d === 1 ? "+" : "−"}
          </button>
        ))}
      </div>
    </>
  );
}
const rarity = (i) => [1, 2, 0, 0, 1, 0, 2, 1, 3, 2, 3, 4, 3, 4, 3, 4, 2, 2][i];
const tierColor = (i) =>
  ["#bdcbd1", "#8bf4c4", "#6dbbff", "#d699ff", "#ffca64"][rarity(i)];
function Arsenal({ data, set }) {
  const [id, pick] = useState(data.loadout[0]),
    w = gear[id],
    old = gear[data.loadout[w.slot]],
    equipped = data.loadout[w.slot] === id;
  return (
    <main className="arsenal sub">
      <section>
        <small>ARSENAL</small>
        <h2>武器仓库</h2>
        <div className="bagTabs">
          {data.packs.map((pack, i) => (
            <button
              key={i}
              className={data.pack === i ? "current" : ""}
              aria-pressed={data.pack === i}
              onClick={() => {
                set({ pack: i, loadout: pack });
                pick(pack[w.slot]);
              }}
            >
              背包 {i + 1}
            </button>
          ))}
        </div>
        <div className="bagList">
          {data.loadout.map((v, i) => (
            <button
              key={v}
              onClick={() => pick(v)}
              aria-label={slots[i] + " " + gear[v].name}
            >
              {gear[v].name}
            </button>
          ))}
        </div>
        <div className="tabs">
          {slots.map((s, i) => (
            <button
              key={s}
              className={w.slot === i ? "active" : ""}
              onClick={() => pick(data.loadout[i])}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="items">
          {gear
            .filter((v) => v.slot === w.slot)
            .map((v) => (
              <button
                className={id === v.id ? "active" : ""}
                onClick={() => pick(v.id)}
                key={v.id}
                style={{ borderLeft: "3px solid " + tierColor(v.id) }}
              >
                <span>
                  {v.name} <em>{v.code}</em>
                </span>
                {data.loadout[v.slot] === v.id ? <Check /> : <ChevronRight />}
              </button>
            ))}
        </div>
      </section>
      <section className="inspect">
        <small>
          <span style={{ color: tierColor(id) }}>
            {["普通", "精良", "稀有", "史诗", "传说"][rarity(id)]}
          </span>
          　{w.type}　/　{w.code}
          {!!w.cap && (
            <span className="opticLabel">
              　{w.optics ? w.optics.join("× / ") + "×" : "无倍率"}
            </span>
          )}
        </small>
        <h2>{w.name}</h2>
        <Preview id={id} skin={data.skin || 0} />
        {effects[id] && <p className="effects">{effects[id]}</p>}
        {!w.cap && (
          <p className="effects">
            {styleFor(id)[0]} · 重刀 {heavyStats(w).damage}　蓄力{" "}
            {heavyStats(w).windup.toFixed(2)}s　恢复{" "}
            {heavyStats(w).recovery.toFixed(2)}s
          </p>
        )}
        <div className="rotate">
          <Rotate3d size={16} /> 拖动旋转
          {["原色", "熔金", "冰海", "幻紫"].map((s, i) => (
            <button
              key={i}
              className="dye"
              aria-pressed={i === (data.skin || 0)}
              onClick={() => set({ skin: i })}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="stats">
          {[
            ["伤害", w.damage, w.damage - old.damage],
            ["攻击间隔", w.delay + " s", w.delay - old.delay],
            w.cap
              ? ["容量", w.cap, w.cap - old.cap]
              : ["范围", w.range + " m", w.range - old.range],
          ].map(([k, v, d]) => (
            <div key={k}>
              {k}
              <b>
                {v}
                {!!d && (
                  <small
                    style={{
                      color: (k === "攻击间隔" ? d < 0 : d > 0)
                        ? "#6affbc"
                        : "#ff8269",
                    }}
                  >
                    {" "}
                    {d > 0 ? "+" : ""}
                    {Number(d.toFixed(3))}
                  </small>
                )}
              </b>
            </div>
          ))}
          <button
            className="gold"
            disabled={equipped}
            onClick={() => {
              const loadout = data.loadout.map((v, i) =>
                i === w.slot ? id : v,
              );
              set({
                loadout,
                packs: data.packs.map((p, i) =>
                  i === data.pack ? loadout : p,
                ),
              });
            }}
          >
            {equipped ? "已装备" : "装备"}
          </button>
        </div>
      </section>
    </main>
  );
}
function Records({ data }) {
  const r = data.records;
  return (
    <main className="records sub">
      <small>COMBAT RECORD</small>
      <h2>生涯战绩</h2>
      <div className="stats">
        {[
          ["累计经验", data.xp],
          ["近期对局", r.length],
          ["胜场", r.filter((a) => a.win).length],
          ["击杀", r.reduce((x, a) => x + a.k, 0)],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <h3>最近 20 场</h3>
      {!r.length ? (
        <p>完成一场对战后，战绩会显示在这里。</p>
      ) : (
        r.map((a, i) => (
          <div key={i} className="line">
            <b>{a.win === null ? "平局" : a.win ? "胜利" : "失败"}</b>
            <span>
              {a.online
                ? variants[a.variant]?.[0] || "多人生化"
                : a.hot
                  ? titleFor(a.mode === 1)
                  : modes[a.mode].title}
            </span>
            <span>{maps[a.map]}</span>
            <span>
              {a.hot
                ? a.hold + " 占点 / " + a.k + " 击杀"
                : a.k + " 击杀 / " + a.d + " 阵亡"}
            </span>
            <span>{a.seconds}s</span>
            {a.dealt != null && (
              <span className="dmgRecord">
                伤害 {a.dealt}　最高连击 {a.best}
              </span>
            )}
            <span>{a.date}</span>
          </div>
        ))
      )}
    </main>
  );
}
function Atlas({ map, set, hot }) {
  const field = fields[map],
    size = field.radius * 2;
  return (
    <div className="atlas">
      <div className="mapChoices">
        {[8, 9, 5, 6, 7, 0, 1, 2, 3, 4].map((i) => {
          const name = maps[i];
          return (
            <button
              key={name}
              onClick={() => set({ map: i })}
              aria-pressed={map === i}
            >
              <img src={"./map" + i + ".webp"} alt="" />
              <span>{name}</span>
              {map === i && <Check size={17} />}
            </button>
          );
        })}
      </div>
      <div
        className="mapPhoto"
        style={{
          backgroundImage:
            "url(./" + (map < 3 ? "arena" : "map") + map + ".webp)",
        }}
      >
        <div className="survey">
          <Radar
            game={{
              radius: field.radius,
              previewSites: hot ? sites[map] : null,
              boxes: layout(map),
              drops: newDrops(map),
              clock: 0,
            }}
          />
        </div>
        <div className="mapLegend">
          <em>
            {field.code}　/　{size} × {size} M
          </em>
          <strong>{field.name}</strong>
          <span>{field.route}</span>
        </div>
      </div>
    </div>
  );
}
function Popup({ type, close, data, set }) {
  const [name, edit] = useState(data.name);
  const choices = (title, key, values) => (
    <div className="option">
      <b>{title}</b>
      <div className="tabs">
        {values.map((s, i) => (
          <button
            className={data[key] === i ? "active" : ""}
            onClick={() => set({ [key]: i })}
            key={i}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section
        className={type === "对战配置" ? "dialog atlasDialog" : "dialog"}
        role="dialog"
        aria-label={type}
      >
        <button className="close" title="关闭" onClick={close}>
          <X />
        </button>
        <h2>{type}</h2>
        {type === "生化装备" ? (
          <Traits data={data} set={set} />
        ) : type === "生化手册" ? (
          <Guide />
        ) : type === "对战配置" ? (
          <>
            <Atlas
              map={data.map}
              set={set}
              hot={data.mode !== 2 && data.zone === 1}
            />
            {data.mode !== 2 && (
              <div className="zoneRules">
                {choices("胜利条件", "zone", ["击杀计分", "热区争夺"])}
                <span>
                  {data.zone === 1
                    ? `独占每秒 1 分，先到 ${targetScore(data.mode === 1)} 分胜。每 ${rotation} 秒换区。`
                    : "按击杀数决胜，倒计时结束时分高者胜。"}
                </span>
              </div>
            )}
            {choices("人机难度", "level", levels)}
            {choices("移动频率", "tempo", tempos)}
          </>
        ) : type === "操作指南" ? (
          <>
            <p>
              电脑使用鼠标转向，按住左键连续攻击，狙击装备点按右键依次开镜、放大、退镜。极光
              3× / 5×，赤曜 2× /
              4×，其余远程装备无倍率。若浏览器未锁定指针，按住鼠标拖动转向。
            </p>
            <p>
              生化模式按 E 释放技能，按 F 变身，手机点击对应按钮。单人击杀 6
              个感染者后可变身。猎手双弧能同时击中多个目标，星潮可震退周围的感染者。
              <br />
              B 打开背包，按 1–6 选择，近战时右键或 V 使用重刀。按 Z
              或点按手机瞄准键也能循环开镜。右下角显示当前弹量和备弹，耗尽时切换装备或找蓝箱。
              <br />
              WASD 移动　Shift 冲刺　空格 跳跃　R 换弹
              <br />1 / 2 / 3 切换武器　Tab 查看战绩　Esc 或 P 暂停
            </p>
            <p>
              按 M
              或点按小地图切换楼层、标记目的地，选择目标后返回对局查看路线。联机时按
              H 或在地图里呼叫同阵营队友到当前位置集合。
              <br />
              手机推荐横屏。左侧滑动移动，按住攻击键滑动转向，点按补给指引或按 T
              切换目标。小地图上黄色箭头代表自己，蓝点是人类，红点或绿点是敌人。菱形代表补给箱，人类靠近后自动领取，22
              秒后刷新。绿色恢复生命，金色提升伤害，蓝色补满弹药，12
              秒内不消耗。
            </p>
          </>
        ) : (
          <>
            <label className="option">
              <b>玩家代号</b>
              <input
                value={name}
                maxLength="10"
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            {choices("画面质量", "quality", qualities)}
            <p className="qualityNote">
              {
                [
                  "低负载 · 关闭动态阴影",
                  "抗锯齿 · 动态阴影 · 纹理细节",
                  "高分辨率渲染 · 2K 阴影 · 精细地表",
                ][data.quality]
              }
              ，分辨率随帧率调节
            </p>
            {choices("挥刀光效", "bladeFx", ["关闭", "标准", "炫彩"])}
            <label className="option">
              <b>视角灵敏度</b>
              <input
                type="range"
                min=".3"
                max="2.5"
                step=".1"
                value={data.sens}
                onChange={(e) => set({ sens: +e.target.value })}
              />
              {data.sens.toFixed(1)}
            </label>
            {[
              ["scopeSens", "开镜灵敏度", 0.2, 1.8],
              ["shake", "动作震动", 0, 1],
            ].map(([key, title, min, max]) => (
              <label key={key} className="option">
                <b>{title}</b>
                <input
                  type="range"
                  aria-label={title}
                  min={min}
                  max={max}
                  step=".05"
                  value={data[key]}
                  onChange={(e) => set({ [key]: +e.target.value })}
                />
                {Math.round(data[key] * 100)}%
              </label>
            ))}
            <div className="option">
              <b>游戏音效</b>
              <button onClick={() => set({ volume: !data.volume })}>
                {data.volume ? "开启" : "关闭"}
              </button>
            </div>
            <div className="option">
              <b>开局自动全屏</b>
              <button
                aria-label="开局自动全屏"
                aria-pressed={data.autoFull !== false}
                onClick={() => set({ autoFull: data.autoFull === false })}
              >
                {data.autoFull !== false ? "开启" : "关闭"}
              </button>
            </div>
            <ControlEditor data={data} set={set} />
          </>
        )}
        <button
          className="gold finish"
          onClick={() => {
            if (name.trim()) set({ name: name.trim() });
            close();
          }}
        >
          确定
        </button>
      </section>
    </div>
  );
}
function App() {
  useEffect(() => {
    const timer = setTimeout(preload, 200);
    return () => clearTimeout(timer);
  }, []);
  const [data, change] = useState(read),
    [tab, go] = useState(0),
    [popup, open] = useState(""),
    [match, start] = useState(0),
    [online, network] = useState(false),
    [full, toggle] = useState(isFull),
    [message, notify] = useState("");
  const set = (v) => change((prev) => ({ ...prev, ...v })),
    m =
      data.mode !== 2 && data.zone === 1
        ? {
            ...modes[data.mode],
            title: titleFor(data.mode === 1),
            en: "ROTATING ZONE",
            goal: targetScore(data.mode === 1) + " 分",
            desc: "进入光环独占热区，每秒 1 分。双方同在时停止计分，跟随雷达转移至下一处。",
          }
        : modes[data.mode];
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(data));
    } catch {
      notify("浏览器未允许本地存储，进度仅在本次有效");
    }
  }, [data]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") open("");
    };
    const off = onFullChange(() => toggle(isFull()));
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      off();
    };
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  const save = (r) =>
    set({
      records: [r, ...data.records].slice(0, 20),
      xp: data.xp + earnedXP(r),
    });
  async function fullscreen() {
    if (!(await setFull(!isFull()))) notify("此浏览器暂不支持全屏");
  }
  function launch(quick) {
    enterBattle(data);
    if (quick) network("quick");
    else start(1);
  }
  if (online)
    return (
      <Online
        quick={online === "quick"}
        data={data}
        set={set}
        save={save}
        exit={() => network(false)}
      />
    );
  if (match)
    return (
      <Battle
        key={match}
        options={data}
        save={save}
        replay={() => start(match + 1)}
        exit={() => start(0)}
      />
    );
  return (
    <div
      className={"shell page" + tab}
      onClickCapture={(e) => {
        if (e.target.closest("button")) tone("ui", data.volume);
      }}
    >
      <header>
        <button className="brand" onClick={() => go(0)}>
          <img src="./mark.svg" />
          <div>
            裂隙前线<small>RIFTLINE</small>
          </div>
        </button>
        <nav>
          {["对战大厅", "武器仓库", "生涯战绩"].map((label, i) => {
            const Icon = [Gamepad2, Box, ChartNoAxesColumn][i];
            return (
              <button
                key={i}
                className={tab === i ? "selected" : ""}
                onClick={() => go(i)}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </nav>
        <aside>
          <button title="操作指南" onClick={() => open("操作指南")}>
            <Keyboard />
          </button>
          <button
            title={data.volume ? "静音" : "开启音效"}
            onClick={() => set({ volume: !data.volume })}
          >
            {data.volume ? <Volume2 /> : <VolumeX />}
          </button>
          <button title={full ? "退出全屏" : "全屏"} onClick={fullscreen}>
            {full ? <Minimize /> : <Maximize />}
          </button>
          <button title="游戏设置" onClick={() => open("游戏设置")}>
            <Settings />
          </button>
        </aside>
      </header>
      {tab === 0 ? (
        <main className={"lobby" + (data.mode === 2 ? " bioLobby" : "")}>
          {data.mode === 2 && (
            <VariantPicker
              data={data}
              set={set}
              open={() => open("生化装备")}
            />
          )}
          <button className="network" onClick={() => network(true)}>
            <Users size={19} />
            多人生化
            <ChevronRight size={17} />
          </button>
          <button className="profile" onClick={() => open("游戏设置")}>
            <i />
            <div>
              <strong>
                {data.name}
                <Pencil size={12} />
              </strong>
              <span>
                <Medal size={15} /> LV.{Math.floor(data.xp / 300) + 1}
                <u>
                  <b
                    style={{ width: Math.max(3, (data.xp % 300) / 3) + "%" }}
                  />
                </u>
              </span>
            </div>
          </button>
          <section className="intro" key={data.mode}>
            <small>
              <i />
              {m.en}
            </small>
            <h1>{m.title}</h1>
            <div className="facts">
              <span>
                <Users />
                {data.mode === 2 ? data.size + " 人" : m.size}
              </span>
              <span>
                <Target />
                {m.goal}
              </span>
              <span>
                <Timer />
                {data.mode === 2 ? "100 秒生存" : "3 分钟"}
              </span>
            </div>
            <p>{m.desc}</p>
            {data.mode === 2 && (
              <div className="outbreakChoices">
                {[16, 32].map((n) => (
                  <button
                    key={n}
                    aria-pressed={data.size === n}
                    onClick={() => set({ size: n })}
                  >
                    {n} 人
                  </button>
                ))}
                <button onClick={() => launch(false)}>三波生存</button>
                <button className="guideBtn" onClick={() => open("生化手册")}>
                  <Biohazard size={17} />
                  生化手册
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
          </section>
          <section className="dock">
            <div className="modes">
              {modes.map((mode, i) => {
                const Icon = [Swords, Crosshair, Biohazard][i];
                return (
                  <button
                    key={i}
                    aria-pressed={i === data.mode}
                    style={{ backgroundImage: "url(./m" + i + ".webp)" }}
                    onClick={() => set({ mode: i })}
                  >
                    <span>
                      <Icon />
                      {mode.title}
                    </span>
                    {i === data.mode && (
                      <i>
                        <Check size={15} strokeWidth={3.3} />
                      </i>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="launch">
              <button
                className="map"
                title="对战配置"
                onClick={() => open("对战配置")}
              >
                <MapPin size={18} />
                {maps[data.map]}
                <em />
                {levels[data.level]}
                <SlidersHorizontal size={18} />
              </button>
              <button
                className="gold play"
                onClick={() => launch(data.mode === 2)}
              >
                {data.mode === 2 ? "快速开局" : "开始游戏"}
                <ChevronsRight size={36} strokeWidth={3} />
              </button>
            </div>
          </section>
          <footer>
            <span>
              <Activity size={15} />{" "}
              {data.mode === 2
                ? "快速开局由人机补齐 · 好友组队选多人生化"
                : "单机人机对战"}
            </span>
            <button onClick={() => go(1)}>
              <Shield size={15} /> 背包 {data.pack + 1}　
              {data.loadout.map((i) => gear[i].name).join("  /  ")}{" "}
              <ChevronRight size={15} />
            </button>
          </footer>
        </main>
      ) : tab === 1 ? (
        <Arsenal data={data} set={set} />
      ) : (
        <Records data={data} />
      )}
      {popup && (
        <Popup type={popup} data={data} set={set} close={() => open("")} />
      )}
      {message && <div className="toast">{message}</div>}
    </div>
  );
}
// Keep one live game document while the phone rotates. Its viewport and pointer coordinates stay in landscape.
const root = document.querySelector("#root");
if (window.self === window.top && matchMedia("(pointer: coarse)").matches) {
  const frame = document.createElement("iframe");
  frame.className = "landscapeFrame";
  frame.title = "裂隙前线横屏游戏";
  const url = new URL(location.href);
  url.searchParams.set("landscape", "1");
  frame.allow = "gyroscope; accelerometer";
  frame.allowFullscreen = true;
  frame.src = url.href;
  root.append(frame);
} else createRoot(root).render(<App />);
