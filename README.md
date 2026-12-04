# 穿越火线 · 模式合集（cf-game）

纯前端 3D 射击小游戏，把 CF 那味儿的两套玩法合进了同一个大厅：**生化模式 · 生化金字塔** 和
**团队竞技 · 运输船**，桌面 + 手机横屏都能玩。

**没有任何外部素材**：地图、角色、枪械、贴图、音效全部是代码运行时程序化生成的，
仓库里除了 three.js 没有别的运行时依赖，也没用物理引擎。

## 快速开始

```bash
npm install
npm run dev        # http://localhost:5183 （vite.config.ts 里写死了 5183，host: true 方便手机同网段访问）
npm run build      # tsc --noEmit && vite build，产物 base:'./' 可直接丢任意静态托管
npm run preview
```

打开就是模式大厅，选模式 → 开始 → 载入 → 对局；结算里「再来一局」沿用当前模式。
直链参数：`?mode=bio|tdm`、`?touch=1`（强制触屏布局）、`?lock=1`（跳过鼠标锁定请求，方便自动化）。

## 在线部署（GitHub Pages）

`.github/workflows/deploy.yml` 每次推 `main` 会跑 `npm ci` → `tsc --noEmit && vite build` → 把 `dist/` 发布到 Pages：
**https://xiaoheizi8.github.io/cf-game/**

首次要仓库所有者开一次开关（这一步 GitHub 不允许任何自动化工具代劳）：
**Settings → Pages → Build and deployment → Source 选 `GitHub Actions` → Save**，
然后去 Actions 把最新那次红掉的 run 点 `Re-run all jobs` 就绿了。

构建产物是相对路径（`base: './'`），所以在项目页子路径 `/cf-game/` 下也能正常加载；
经典版 `cf.html` 一起发上去，大厅里那行链接照样能点。

> 如果打开线上地址看到的是「这是源码页，不是构建产物」这段提示（或干脆白屏），
> 说明 Source 被选成了 `Deploy from a branch`：那种模式下 Pages 服务的是仓库根目录的开发版
> `index.html`，它引用的 `/src/main.ts` 在子路径下必然取不到，模块不执行。
> 改回 `GitHub Actions` 就好——页面自己会说清楚，不用对着空白页猜。

## 模式

### 生化模式 · 生化金字塔
- 准备阶段 10 秒抢防守点，倒计时结束随机点亮幽灵（母体 / 猩红 / 普通）。
- 幽灵近战命中即感染；**幽灵猎手**在最后 ≤2 名人类时觉醒，双持砍刀可永久击杀（slay）；非母体幽灵 6 秒后重生。
- 撑过倒计时 = 人类胜；全员感染 = 幽灵胜。
- 补给箱（按住 E）随机出：巴雷特 / AA-12 / M134 / 尼泊尔军刀 / 弹药 / 护甲 / 猎手觉醒。
- 幽灵有夜视绿滤镜、1.2%/s 脱战回血、Shift 冲刺。

### 团队竞技 · 运输船
- 保卫者（蓝队 · 船艏）vs 潜伏者（红队 · 船艉），先打满击杀数（20/30/50 可选）或读秒看比分。
- 阵亡 3 秒后在己方半场重生；同队手雷爆炸不伤自己；补给箱只出枪 / 弹药 / 护甲，没有感染和猎手。
- 这套规则是从最初那版单文件 `cf.html` 的经典 TDM 移植进 3D 引擎的，不是原版 2.5D 画面的复刻。

### 经典版入口
大厅底部那行小字链接指向 `public/cf.html` —— 最初那个 1.9MB 单文件 2.5D 版本，原样保留。

## 操作

| | 桌面 | 手机（横屏） |
|---|---|---|
| 移动 | WASD | 左半屏摇杆 |
| 视角 | 鼠标 | 右半屏拖动 |
| 开火 / 换弹 | 左键 / R | 右下「开火」/「弹」 |
| 切枪 | 1-4、Q、滚轮 | 「枪」 |
| 跳 / 蹲 | 空格 / Ctrl | 「跳」「蹲」 |
| 开镜 | 右键按住 | 「镜」 |
| 人称 | V（第一 / 越肩第三人称） | 「视」 |
| 静步 / 幽灵冲刺 | Shift | 「冲」 |
| 全屏 | **F**（或大厅/暂停里的 ⛶ 按钮、F11） | 「全」 |
| 补给箱 / 手雷 | E（按住开启）/ G | 「箱」/「雷」 |
| 计分板 / 暂停 | Tab / Esc | 「≡」 |

手机端点开始会尽力请求横屏 + 全屏：Android Chrome 能真的锁方向，**iOS Safari 不开放该 API**，
所以留了竖屏提示条，这是能力边界不是 bug。

全屏状态是双向同步的：按浏览器的 Esc / 系统手势退出全屏，按钮文案和高亮会自己跟着变；
注意浏览器规则——对局里按 Esc 会**同时**退出全屏并暂停。

## 武器（17 把）

M4A1 · AK47 · SCAR-L · MP5 · P90 · AWM · 巴雷特-毁灭 · AA-12 · M134 加特林 · 沙漠之鹰 ·
军刀 · 尼泊尔军刀 · 猎手双持砍刀 · 高爆手雷 · 幽灵爪 · 猩红之爪 · 母体之爪

命中是 hitscan + 锥形散布：腰射 / 开镜 / 蹲 / 移动速度 / 枪管热度都会改变散布，
头部与腿部有独立倍率，超出 `falloff` 距离按 `minMul` 衰减。

## 目录

```
src/core/      engine.ts（渲染循环、canvasTex/noiseFill 程序化贴图、WebAudio 音效）、input.ts（键鼠 + 触屏）、fullscreen.ts（全屏 API 收口）
src/world/     collide.ts（自研 AABB：box / raycast / move / groundY）、pyramid.ts、ship.ts
src/game/      game.ts（回合状态机、AI、命中结算）、actor.ts、weapons.ts、nav.ts（1.5m 网格 BFS）、hud.ts
src/main.ts    大厅 / 载入 / 暂停 / 结算 UI 装配
src/ui.css     全部界面样式，含手机端横屏适配
index.html     大厅与 HUD 结构（无外链资源）
public/cf.html 经典单文件版
tools/         check.mjs（17 项静态检查）、play.mjs（108 项 Playwright 对局自动化）
```

## 几个实现要点

- **碰撞与寻路自己写**：AABB + 射线 + 0.5m 自动上台阶；导航是 1.5m 网格 BFS，只看平面不看高度，
  所以 AI 的防守点会先用导航做一遍可达性筛选（站得住且真能走到才留下），否则佣兵会一直顶在墙下。
- **虚拟时钟**：`Game.now` 由 `dt` 累加，自动化测试能把 35 秒对局快进完再做确定性断言。
- **角色是 box 拼的**：`mergeGeometries` 合并后按阵营换材质，越肩第三人称直接把自己的模型打开。
- **画质档位**会重建渲染（低配手机跑 27~55 fps 用的是 SwiftShader 软渲染）。

## 测试

```bash
node tools/check.mjs    # 17/17：UI 结构、响应式、开始按钮在视口内等
node tools/play.mjs     # 108/108：感染/命中/补给/猎手/TDM 比分·重生·结算/AI 寻路与开火/手机触控/全屏
```

`play.mjs` 用本机 Chrome（`channel: 'chrome'`）+ SwiftShader，跑一遍约 3 分钟。

## 已知边界

- 横屏锁定只在 Android Chrome 全屏下生效，iOS 只能提示手动转屏。
- 运输船是规则移植，画面是 3D 重制的，和原版 2.5D 观感不同。
- 死亡观战目前镜头会跟随一名敌人。
- 本项目是玩法复刻与前端练习，不含任何官方原始素材。
