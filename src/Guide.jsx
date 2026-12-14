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
    extra:
      "近战击败感染者会将其永久终结。星潮和远程攻击只会暂时击倒，3 秒后感染者复活。",
  },
  {
    key: "infected",
    name: "感染者",
    Icon: Zap,
    color: "#b7f878",
    hp: "165+",
    speed: "7.65 / 10.5",
    form: "联机",
    text: "16 / 32 人场母体基础生命为 1200 / 1600。被感染后获得来源一半生命上限，最低 165。感染或吸收粉色残片时，生命和上限增加 40，攻击增加 10%。",
    extra:
      "静止且未受伤 5 秒后，每秒恢复 12 生命。母体从二阶开始，普通感染者进化一次到二阶，累计三次升至三阶。G 消耗 35 生命释放形态技能，三阶自带隐身与加速。",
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
      {index === 0 && (
        <p>
          每失去一名队友，幸存者攻击增加 10%，队伍加成最多
          240%。每次击倒感染者增加 5% 个人攻击，最多
          30%。被感染时继承个人增伤和仍生效的超载加成。防化服可抵挡一次致命感染，三阶重击会穿透。
        </p>
      )}
      {index === 1 && (
        <p>
          准备 20 秒后选出母体，再过 15 秒，16 人场最后 2 人、32 人场最后 4
          人可变身。剩余 25 秒时所有幸存者都可变身。
        </p>
      )}
      <details className="guide">
        <summary>经典、潜能和裂变怎么玩</summary>
        <p>
          经典感染中，紫色十字指示空投位置。普通人类靠近已落地的空投，可替换主武器
          18 秒。
        </p>
        <p>
          潜能进化中，每 100 经验按 4 / 5 / 6
          选一项，手机直接点选。星陨炮可与无限能源组合。非母体感染者在还有其他同伴时，可选一次逆转重返人类。
        </p>
        <p>
          裂变争夺中，双方开局获得随机增益。击破中央装置，靠近宝箱，按 4 / 5
          或点击选择强化形态。三阶感染者可以复制自身形态、等级和生命上限给被感染者。
        </p>
      </details>
    </div>
  );
}
