import React, { useState } from "react";
import { Shield, Orbit, Zap } from "lucide-react";
import { skills } from "./combat";
const chapters = [
  {
    key: "human",
    name: "人类",
    Icon: Shield,
    color: "#8fd4ff",
    hp: "100",
    speed: "5.2 / 7",
    form: "开局",
    text: "受击先扣护盾。变身会换掉当前装备，若想保留远程攻击，可以稍后再变身。",
    extra:
      "单人生存第二波开始出现疾行者，第三波巨兽有 420 生命。红圈出现后有 1.2 秒撤出范围。",
  },
  {
    key: "hunter",
    name: "裂隙猎手",
    Icon: Orbit,
    color: "#67ffea",
    hp: "245–595",
    speed: "7.1",
    form: "F 变身",
    text: "单人累计击杀 6 名后可变身，获得 295 生命。多人变身获得 220 生命，每名感染者再加 25，最多加 375。两种模式都附带 50 护盾，蓝箱可补满护盾。",
    extra: "多人对局中，猎手击倒最后一名站立的感染者，人类立即获胜。",
  },
  {
    key: "infected",
    name: "感染者",
    Icon: Zap,
    color: "#b7f878",
    hp: "165",
    speed: "7.65 / 10.5",
    form: "联机",
    text: "母体有 240 至 600 生命，随房间人数增加。其余感染者起始 165 生命。每次成功感染增加 40 生命及上限，最多 3 次。",
    extra:
      "脱战 4 秒后每秒恢复 12 生命。狂奔会重置恢复时间，生命不超过 25 时无法发动。",
  },
];
export default function Guide() {
  const [index, select] = useState(1);
  const c = chapters[index],
    skill = skills[c.key];
  return (
    <div className="manual" style={{ "--role": c.color }}>
      <div className="tabs">
        {chapters.map(({ Icon, name }, i) => (
          <button
            key={name}
            className={index === i ? "active" : ""}
            onClick={() => select(i)}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <div className="readout">
        {[
          ["初始生命", c.hp],
          ["移速（米/秒）", c.speed],
          ["技能冷却", skill.cool + " 秒"],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <strong>
        {c.form}　/　E · {skill.label}
      </strong>
      <p>
        {skill.detail}。{c.text}
      </p>
      <p>{c.extra}</p>
      {index === 1 && (
        <p>
          准备 20 秒后选出母体，再过 15 秒，16 人场最后 2 人、32 人场最后 4
          人可变身。剩余 25 秒时所有幸存者都可变身。
        </p>
      )}
    </div>
  );
}
