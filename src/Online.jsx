import React, { useEffect, useState, useRef } from "react";
import { Users, Copy, Check, X, Radio, ChevronRight } from "lucide-react";
import { enterBattle } from "./fullscreen.js";
import Battle from "./Battle";
import { VariantPicker, Traits } from "./MutationHud";
import { variants } from "./mutation";
import { tempos, mothers } from "./rules";
import { maps, supplies } from "./game";
import "./online.css";
export function Online({ data, exit, save, quick, set }) {
  const [room, setRoom] = useState(null),
    [match, play] = useState(null),
    [error, warn] = useState(""),
    [code, edit] = useState(""),
    [busy, wait] = useState(false),
    [fill, chooseFill] = useState(true),
    [copied, copy] = useState(false);
  const socket = useRef(),
    timer = useRef(),
    retry = useRef();
  const send = (packet) => {
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify(packet));
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(retry.current);
      socket.current?.close(1000);
      socket.current = null;
    },
    [],
  );
  useEffect(() => {
    if (quick) connect("create", true);
  }, []);
  function connect(op, auto = false, previous = null, attempt = 0) {
    if (busy && !previous) return;
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/outbreak",
    );
    socket.current = ws;
    warn("");
    wait(true);
    timer.current = setTimeout(() => ws.close(), 6500);
    let link = previous;
    ws.onopen = () =>
      send(
        previous
          ? { op: "resume", code: link.code, id: link.id, token: link.token }
          : {
              op,
              rounds: 3,
              reconnect: true,
              code,
              map: data.map,
              size: data.size,
              variant: data.variant,
              strain: data.strain,
              skin: data.skin,
              trinket: data.trinket,
              fill,
              level: data.level,
              tempo: data.tempo,
              packs: data.packs,
              pack: data.pack,
              loadout: data.loadout,
              name: data.name,
              touch: matchMedia("(pointer: coarse)").matches,
            },
      );
    ws.onmessage = (e) => {
      if (socket.current !== ws) return;
      const m = JSON.parse(e.data);
      clearTimeout(timer.current);
      wait(false);
      if (m.op === "error") {
        if (previous && link?.reconnecting) {
          socket.current = null;
          ws.close(1000);
          play(null);
          setRoom(null);
          warn(m.message);
          return;
        }
        warn(m.message);
        if (!room && !link) {
          socket.current = null;
          ws.close();
        }
      }
      if (m.op === "room") {
        link ??= { id: m.id, map: m.map, code: m.code, token: m.token, send };
        setRoom(m);
        if (link.waitingNext) {
          link.waitingNext = false;
          link.finished = true;
          play(null);
          send({ op: "ready" });
        }
        if (auto) {
          auto = false;
          send({ op: "start" });
        }
        warn("");
      }
      if (m.op === "resumed") {
        attempt = 0;
        link.reconnecting = false;
        if (m.state.round?.number !== link.first.round?.number) {
          m.op = "start";
        } else if (link.receive) link.receive(m.state);
        else link.pending.push(m.state);
      }
      if (m.op === "start") {
        link = {
          ...link,
          finished: false,
          waitingNext: false,
          first: m.state,
          receive: null,
          pending: [],
        };
        play(link);
      }
      if (m.op === "state") {
        if (link.receive) link.receive(m);
        else link.pending.push(m);
      }
    };
    ws.onclose = (event) => {
      if (socket.current !== ws) return;
      clearTimeout(timer.current);
      wait(false);
      if (
        event.code !== 1000 &&
        link?.first &&
        link.token &&
        !link.finished &&
        attempt < 6
      ) {
        link.reconnecting = true;
        retry.current = setTimeout(
          () => connect("resume", false, link, attempt + 1),
          Math.min(1700, 300 * (attempt + 1)),
        );
        return;
      }
      setRoom(null);
      play(null);
      warn("连接已断开，请确认房间服务已启动后重试。");
    };
  }
  if (match)
    return (
      <Battle
        key={match.first.round?.number ?? 1}
        options={{ ...data, online: true, mode: 2, map: match.map }}
        link={match}
        save={(r) => save({ ...r, online: true, variant: match.first.variant })}
        exit={exit}
        replay={() => {
          play(null);
          send({ op: "ready" });
        }}
      />
    );
  const host = room?.id === room?.host;
  const canStart =
    room &&
    (room.fill || room.members.length === room.size) &&
    room.members.every((c) => c.ready);
  return (
    <div className="overlay roomScene">
      <section className="dialog room" role="dialog" aria-label="多人生化">
        <button className="close" title="离开房间" onClick={exit}>
          <X />
        </button>
        <small>
          <Radio size={16} /> OUTBREAK　/　{room?.size || data.size} 人
        </small>
        <h2>多人生化</h2>
        {!room ? (
          <>
            <p>
              准备期可试射，不伤队友。20 秒后随机选出 {mothers(data.size)}{" "}
              名母体。每回合坚持 100 秒，三回合累计积分。
            </p>
            <VariantPicker data={data} set={set} />
            <details className="guide">
              <summary>生化装备与感染形态</summary>
              <Traits data={data} set={set} />
            </details>
            <div className="roomOptions">
              <div className="tabs">
                {[16, 32].map((n) => (
                  <button
                    key={n}
                    className={data.size === n ? "active" : ""}
                    onClick={() => set({ size: n })}
                  >
                    {n} 人
                  </button>
                ))}
              </div>
              <div className="tabs">
                <button
                  className={fill ? "active" : ""}
                  onClick={() => chooseFill(true)}
                >
                  人机补齐
                </button>
                <button
                  className={!fill ? "active" : ""}
                  onClick={() => chooseFill(false)}
                >
                  纯真人
                </button>
              </div>
            </div>
            {fill ? (
              <div className="tempo">
                移动频率
                <div className="tabs">
                  {tempos.map((s, i) => (
                    <button
                      key={s}
                      className={data.tempo === i ? "active" : ""}
                      onClick={() => set({ tempo: i })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="tip">等待 {data.size} 名真人全部入场后开局。</p>
            )}
            <details className="guide">
              <summary>变身与技能　·　F / E</summary>
              <p>
                感染开始 15 秒后，16 人场最后 2 人、32 人场最后 4 人可按 F
                变身。剩余 25
                秒时所有幸存者都可变身。用近战终结全部感染者可提前获胜。
              </p>
              <p>
                E 使用技能。人类获得临时护盾，猎手震退近敌，感染者消耗 250
                生命加速。二阶感染者可按 G 消耗 500
                生命发动专属技能。手机点击技能按钮。
              </p>
            </details>
            <p className="tip">
              人类方胜利时，幸存者记胜。感染方胜利时，母体和成功感染过其他人的玩家记胜。
            </p>
            {data.variant !== 1 && (
              <div className="lootKey">
                {supplies
                  .filter((_, i) => data.variant !== 2 || i !== 1)
                  .map((s) => (
                    <span key={s.name} style={{ color: s.color }}>
                      ◆ {s.name}
                    </span>
                  ))}{" "}
                <span>靠近自动领取</span>
              </div>
            )}
            <button
              className="gold finish"
              disabled={busy}
              onClick={() => {
                enterBattle(data);
                connect("create");
              }}
            >
              创建房间 · {maps[data.map]}
              <ChevronRight size={18} />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                enterBattle(data);
                connect("join");
              }}
            >
              <input
                inputMode="numeric"
                placeholder="输入 6 位房间号"
                aria-label="房间号"
                value={code}
                onChange={(e) =>
                  edit(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
              />
              <button disabled={busy || code.length !== 6}>加入房间</button>
            </form>
            <p className="tip">
              好友需打开同一台服务器的游戏地址。地图由房主在大厅选择。
            </p>
          </>
        ) : (
          <>
            <div className="roomCode">
              <div>
                房间号 <strong>{room.code}</strong>
              </div>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(room.code);
                    copy(true);
                  } catch {
                    warn("请手动复制房间号");
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "已复制" : "复制"}
              </button>
            </div>
            <div className="roster">
              <Users size={16} />
              {variants[room.variant][0]} · {room.members.length} / {room.size}
              　·　{maps[room.map]}　·　
              {room.fill
                ? "人机补齐 " + (room.size - room.members.length)
                : "纯真人"}
            </div>
            <div className="members">
              {room.members.map((m) => (
                <div className="member" key={m.id}>
                  <b>
                    {m.name}
                    {m.id === room.id ? "（我）" : ""}
                  </b>
                  <span>
                    {m.id === room.host ? "房主　" : ""}
                    {m.ready ? "已准备" : "结算中"}
                  </span>
                </div>
              ))}
            </div>
            {host ? (
              <button
                className="gold finish"
                disabled={!canStart}
                onClick={() => send({ op: "start" })}
              >
                {canStart
                  ? "开始对局"
                  : room.members.length < room.size && !room.fill
                    ? "等待好友加入"
                    : "等待全员准备"}
              </button>
            ) : (
              <p className="tip">已加入，等待房主开始对局。</p>
            )}
          </>
        )}
        {busy && <p>正在连接…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
