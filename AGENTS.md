# AGENTS.md — 修仙模拟器

> 本文件是 AI 编码代理在本仓库工作的强制约定。动手写代码前先读完；与本文冲突的做法一律视为错误。

## 1. 项目定位

- 纯前端、单机、文字 Roguelike，修仙题材。
- 零后端、零网络请求：禁止 fetch / XMLHttpRequest / WebSocket；数据本地存储（localStorage + JSON 导入导出）。
- 桌面浏览器优先，键鼠操作，单局死亡重开（Roguelike 局内进程，死亡即清档重开）。

## 2. 技术栈（已定，勿擅自更换）

| 用途 | 选型 |
| --- | --- |
| 构建 | Vite |
| 语言 | TypeScript（strict） |
| UI | React |
| 测试 | Vitest |
| 包管理 | npm |

- 不得引入上述范围之外的重型依赖（状态库、UI 组件库等见 §8 待定决策，登记前不得自行选型）。

## 3. 架构铁律

违反任一条即打回重写，不接受"临时方案"。

### a) 引擎与表现彻底隔离

- `src/engine`、`src/systems`、`src/data` 严禁 `import react`（含 `react-dom` 及任何 React 生态包），严禁触碰 `DOM` / `window` / `document`。
- React 只存在于 `src/ui`。
- 引擎通过纯数据与 UI 通信：引擎产出 `state`（当前局面）+ `events`（发生了什么），UI 只消费和渲染；UI 不得反向改写引擎内部状态，只能派发输入。

### b) 确定性优先

- 引擎层禁止 `Math.random()` / `Date.now()` / `performance.now()` 及任何非种子随机源。
- 一切随机走注入的 seeded RNG；RNG 状态属于游戏状态的一部分，必须随存档一起序列化与恢复。
- 不变式：**同一 seed + 同一输入序列 ⇒ 完全相同局面**。任何破坏该性质的改动都必须附测试证明。

### c) 数据驱动

- 境界、物品、功法、事件等静态内容一律放 `src/data` 数据表，数据表需显式类型（`satisfies` 具体表类型）。
- 逻辑代码不写死数值：不得在 systems 里内联境界阈值、掉率、伤害系数等魔法数字，必须引用数据表。

### d) 存档健壮性

- 存档必须带版本号；任何存档结构变更都必须写对应的迁移函数（旧版本 → 当前版本链式迁移），禁止直接改结构了事。
- 序列化只存状态（纯数据），不存函数、类实例、闭包；恢复时按数据重建对象。

## 4. 目录结构

```
src/
  engine/    # 游戏循环 / 状态机 / 种子 RNG / 事件定义
  systems/   # 地图生成 / 战斗 / 修炼突破 / 事件调度
  data/      # 静态数据表
  ui/        # React 组件与桥接（唯一允许 React 的地方）
  saves/     # 序列化 / 版本迁移
  main.tsx   # 入口
```

- 测试与源码同置：`foo.ts` ↔ `foo.test.ts`，不建独立 `tests/` 目录。

## 5. 开发规范

- **禁止 `any`**：拿不准就用 `unknown` + 类型收窄；`as X` 只允许在收窄逻辑处且需注释说明依据。
- 命名约定：类型 `PascalCase`；变量/函数 `camelCase`；常量表 `SCREAMING_SNAKE`；组件文件名 = 组件名（`BattlePanel.tsx` 导出 `BattlePanel`）。
- 引擎函数尽量纯，签名风格：`(state, input, rng) => { state, events }`——不改入参、返回新状态与事件列表。
- 注释只解释「为什么」，不复述代码；禁止提交 `console.log` 残留，调试输出统一走可关闭的 logger。
- UI 组件薄：逻辑一律下沉到引擎/系统层，组件只做渲染与输入转发。

## 6. 测试规范

引擎/系统层核心路径必须有测试，最低覆盖：

- RNG：同 seed 一致性（同 seed 同调用序列 ⇒ 同输出；不同 seed ⇒ 不同序列）。
- 地图生成：连通性（任意可达性断言）。
- 战斗结算：边界（零血、溢出伤害、同速先后手等）。
- 突破概率：统计容差断言（大样本频率落在概率 ± 容差区间）。

**提交门槛：`vitest run` 全绿。**

## 7. Git 约定

- `main` 为主干；功能分支 `feat/xxx`、修复分支 `fix/xxx`，验证通过后合回 main。
- Conventional Commits：`feat` / `fix` / `docs` / `chore` / `test` / `refactor`，描述用中文，如 `feat: 增加炼气期突破判定`。
- 一次提交只做一件事；不相关的改动拆开提交。
- 提交前本地验证：`vitest run` + `tsc --noEmit` 全绿。

## 8. 待定决策登记

以下事项尚未拍板，未经用户确认不得擅自动工或引入相关依赖：

- [ ] UI 视觉风格：终端复古 vs 水墨卷轴
- [ ] 地图模式：网格探索 vs 抽象节点图
- [ ] 跨局成长（meta progression）是否需要
- [ ] 状态管理方案（zustand / context / 自研事件桥）
