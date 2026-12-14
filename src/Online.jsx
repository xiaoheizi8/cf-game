import React, { useEffect, useState, useRef } from "react";
import { Users, Copy, Check, X, Radio, ChevronRight } from "lucide-react";
import Battle from "./Battle";
import { maps, supplies } from "./game";
import "./online.css";
export function Online({ data, exit, save }) {
  const [room, setRoom] = useState(null),
    [match, play] = useState(null),
    [error, warn] = useState(""),
    [code, edit] = useState(""),
    [busy, wait] = useState(false),
    [copied, copy] = useState(false);
  const socket = useRef(),
    timer = useRef();
  const send = (packet) => {
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify(packet));
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      socket.current?.close();
      socket.current = null;
    },
    [],
  );
  function connect(op) {
    if (busy) return;
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/outbreak",
    );
    socket.current = ws;
    warn("");
    wait(true);
    timer.current = setTimeout(() => ws.close(), 6500);
    let link;
    ws.onopen = () =>
      send({
        op,
        code,
        map: data.map,
        loadout: data.loadout,
        name: data.name,
        touch: navigator.maxTouchPoints > 0,
      });
    ws.onmessage = (e) => {
      if (socket.current !== ws) return;
      const m = JSON.parse(e.data);
      clearTimeout(timer.current);
      wait(false);
      if (m.op === "error") {
        warn(m.message);
        if (!room && !link) {
          socket.current = null;
          ws.close();
        }
      }
      if (m.op === "room") {
        link ??= { id: m.id, map: m.map, code: m.code, send };
        setRoom(m);
        warn("");
      }
      if (m.op === "start") {
        link = { ...link, first: m.state, receive: null, pending: [] };
        play(link);
      }
      if (m.op === "state") {
        if (link.receive) link.receive(m);
        else link.pending.push(m);
      }
    };
    ws.onclose = () => {
      if (socket.current !== ws) return;
      clearTimeout(timer.current);
      wait(false);
      setRoom(null);
      play(null);
      warn("连接已断开，请确认房间服务已启动后重试。");
    };
  }
  if (match)
    return (
      <Battle
        options={{ ...data, online: true, mode: 2, map: match.map }}
        link={match}
        save={(r) => save({ ...r, online: true })}
        exit={exit}
        replay={() => {
          play(null);
          send({ op: "ready" });
        }}
      />
    );
  const host = room?.id === room?.host;
  const canStart =
    room && room.members.length >= 2 && room.members.every((c) => c.ready);
  return (
    <div className="overlay roomScene">
      <section className="dialog room" role="dialog" aria-label="多人生化">
        <button className="close" title="离开房间" onClick={exit}>
          <X />
        </button>
        <small>
          <Radio size={16} /> OUTBREAK　/　2–8 人
        </small>
        <h2>多人生化</h2>
        {!room ? (
          <>
            <p>
              6 秒后选出感染源。人类坚持 100
              秒获胜，被击倒后转为感染者。感染者可重生，感染所有人即可获胜。
            </p>
            <details className="guide">
              <summary>变身与技能　·　F / E</summary>
              <p>
                感染开始 15 秒后，最后 1 名人类可按 F 变身。6 人以上房间为最后 2
                人。剩余 25
                秒时所有幸存者都可变身。猎手击倒最后一名站立的感染者即可提前获胜。
              </p>
              <p>
                E 使用技能。人类获得临时护盾，猎手震退近敌，感染者消耗 25
                生命加速。手机点击技能按钮。
              </p>
            </details>
            <p className="tip">
              人类方胜利时，幸存者记胜。感染方胜利时，初始感染者和成功感染过其他人的玩家记胜。
            </p>
            <div className="lootKey">
              {supplies.map((s) => (
                <span key={s.name} style={{ color: s.color }}>
                  ◆ {s.name}
                </span>
              ))}{" "}
              <span>靠近自动领取</span>
            </div>
            <button
              className="gold finish"
              disabled={busy}
              onClick={() => connect("create")}
            >
              创建房间 · {maps[data.map]}
              <ChevronRight size={18} />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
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
              {room.members.length} / 8　·　{maps[room.map]}
            </div>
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
            {host ? (
              <button
                className="gold finish"
                disabled={!canStart}
                onClick={() => send({ op: "start" })}
              >
                {canStart
                  ? "开始对局"
                  : room.members.length < 2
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
