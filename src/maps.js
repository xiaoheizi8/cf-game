import { createWorld } from "./world.js";
// Each plan describes half a field. The other side rotates 180°.
export const fields = [
  {
    name: "雾港码头",
    radius: 18,
    code: "HARBOR",
    route: "分流货栈 · 中路直通",
  },
  {
    name: "赤沙工厂",
    radius: 18,
    code: "FOUNDRY",
    route: "冶炼车间 · 折线侧门",
  },
  {
    name: "零号实验场",
    radius: 18,
    code: "SECTOR 0",
    route: "反应堆区 · 内外环道",
  },
  {
    name: "极昼雪站",
    radius: 24,
    code: "POLARIS",
    route: "高山观测站 · 哨站缺口",
    drops: [
      [-16, 12],
      [0, 0],
      [16, -12],
    ],
  },
  {
    name: "霓虹天台",
    radius: 21,
    code: "SKYLINE",
    route: "城市天际线 · 环形近战 · 外沿捷径",
    drops: [
      [-15, 3],
      [0, 0],
      [15, -3],
    ],
  },
  {
    name: "暮光度假酒店",
    radius: 30,
    code: "SOLARA",
    route: "五层客房 · 酒吧外廊 · 屋顶停机坪",
    drops: [
      [-8, 12],
      [0, 0],
      [9, -12],
    ],
  },
  {
    name: "永夜山村",
    radius: 30,
    code: "VESPER",
    route: "钟楼教堂 · 石桥墓穴 · 东翼栈道",
    drops: [
      [-5, 12],
      [0, 0],
      [8, -12],
    ],
  },
  {
    name: "深海隔离实验室",
    radius: 30,
    code: "ABYSS",
    route: "培养大厅 · 双翼顶层环廊 · 升降机",
    drops: [
      [-6, 8],
      [0, 0],
      [6, -15],
    ],
  },
  {
    name: "云端空港",
    radius: 30,
    code: "STRATUS",
    route: "双翼浮台 · 北侧登机桥 · 云海航道",
    drops: [
      [-10, 12],
      [0, 0],
      [10, -9],
    ],
  },
  {
    name: "废弃核城",
    radius: 30,
    code: "CINDER",
    route: "断裂高架 · 西楼引桥 · 余烬街区",
    drops: [
      [-9, 11],
      [0, 0],
      [9, -9],
    ],
  },
];
export const maps = fields.map((f) => f.name);
export const newDrops = (map = 0) =>
  (
    fields[map].drops ?? [
      [-5, 12],
      [0, 0],
      [5, -12],
    ]
  ).map(([x, z], type) => ({ x, z, type, ready: 0 }));
const plans = [
  [
    // Stagger the second row behind the break between the containers.
    [-13.75, 9, 2.5, 3],
    [-8.25, 9, 2.5, 3],
    [-11, 4.5, 3, 2],
    [6, 10, 4, 3],
    [-3, 5, 3, 4],
    [12, 0, 3, 7],
    [-6, 0, 4, 2],
  ],
  [
    [-8, 11, 3, 5],
    [10, 10, 5, 3],
    [-1, 7, 5, 2],
    [-10.75, 3.5, 3.5, 3],
    [-7.5, -0.5, 2.5, 3],
    [-14, -4, 2.5, 5],
    [4, 1, 2, 6],
  ],
  [
    [-10, 10, 5, 5],
    [10, 10, 5, 5],
    [0, 8, 3, 3],
    [-9, 0, 3, 4],
    [-3, 2, 3, 2],
    [-14, 4.5, 2.5, 3],
    [8, 5, 4, 2],
  ],
  [
    [-14.5, 17, 3, 3],
    [-9, 16, 2.5, 3],
    [17, 16, 3.5, 3],
    [7, 16, 6, 4],
    [-5, 10, 4, 6],
    [15, 9, 6, 4],
    [-18, 6, 4, 7],
    [8, 4, 8, 3],
    [-12, 0, 3, 5],
    [-4, 1, 3, 3],
  ],
  [
    [-11, 13, 5, 5],
    [6, 13, 7, 3],
    [15, 10, 3, 2.5],
    [13, 5, 4, 2],
    [17, 15, 2, 3],
    [-3, 8, 7, 2],
    [-10, 5, 3, 5],
    [6, 6, 3, 5],
    [13, 0, 5, 3],
    [1, 2, 5, 2],
  ],
];
export const layout = (i) =>
  i >= 5
    ? createWorld(i).walls
    : plans[i].flatMap(([x, z, w, d]) => [
        { x, z, w, d },
        { x: -x, z: -z, w, d },
      ]);
