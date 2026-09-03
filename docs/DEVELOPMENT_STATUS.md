# Development Status

> 本文件记录项目当前真实开发状态，是项目唯一实时状态源。
> 每个开发任务开始前必须阅读。
> 每次实际修改项目后必须更新。
>
> 本文件不是 Git Commit Log。
> 重点记录：当前有什么、最近改变了什么、还有什么没完成。
>
> 结构约定（2026-09-03 起，current-task.md 已废弃）：
> - In Progress 承载当前任务的切片级实时状态，结构见 docs/development/version-task-template.md；
> - 每片推进后更新切片清单与"当前下一步"；
> - 任务收尾后把摘要折叠进 Latest Development，并清空 In Progress。

---

## Current Architecture

```text
src/
├── engine/     # 类型契约 + 纯函数核心；GameEngine 编排；applyEvent 是状态唯一写入点
├── systems/    # 规则系统：time / genesis / reincarnation / life / world /
│               # life-events / cultivation / character / techniques
├── data/       # 数据驱动内容表（satisfies + 构造期校验）
├── simulator/  # 复用生产引擎：core / scenarios / stats / validation（golden|balance|anomalies）/ cli
├── testing/    # 测试 fixture（createTestGameState / createTestWorld / deepFreeze 等）
└── tooling/    # AST 架构规则检查（verify:architecture）
```

当前形态：CLI / 模拟器驱动的一生模拟核心已闭环；无 UI、无存档、无战斗 / 物品。

---

## Implemented Systems

- [x] Game Engine（dispatch / applyEvent / 终局封锁 / RNG 首尾写回 / 构造期配置校验）
- [x] World / Time（TimeSystem，1 tick = 1 年；v0.13 随机世界参数）
- [x] Character（v0.11 属性建模聚合，innate 终身只读）
- [x] Reincarnation（v0.6–v0.12 投胎链：八字 → 亲和度 → 先天属性 → 寿元结算）
- [x] Cultivation（v0.13 修炼效率 / v0.14 全局倍率结算 / v0.15 功法闭环）
- [x] Event Engine（life-events：池调度 / 条件求值 / 冷却 / Outcome 结算 / 资源因果链 v0.9）
- [x] Breakthrough（v0.4：phase 必成功、stage 概率判定、命令驱动）
- [ ] Battle
- [ ] Inventory
- [ ] Save / Load（GameState 已是可序列化纯数据，持久化层未实现）
- [x] Simulator（万局 full-life / 投胎分布 / golden / balance / anomalies）
- [x] CLI 演示入口（demo.ts / simulate.ts）

---

## In Progress

### 任务：测试精简与 Simulator 验证增强

> 最后更新：2026-09-03 14:15（Asia/Shanghai）
> 状态：进行中
> 当前切片：2—测试结构精简

**目标**

- 在不降低行为覆盖与确定性保障的前提下，精简重复测试基础设施、历史迁移断言和慢速统计循环。
- 将 Simulator 从"统计报告器"增强为可判定成功/失败、可复现异常样本的模拟验证工具。

**非目标**

- 不修改游戏数值、事件概率、RNG 消耗顺序、GameState 或存档结构。
- 不使用 Simulator 替代纯函数边界、错误路径、事件顺序、immutable 等精确单元测试。
- 本轮不实现 CI、lint、format，也不开放任意脚本表达式作为扫描条件。
- 配置 A/B compare 暂不纳入首轮；待 Check/Scan/Trace 稳定后再评估。

**开始状态**

- 分支：`main`；HEAD：`ed91e49`；工作区：干净（本任务开始时）
- 基线：57 个测试文件、603 项测试全绿；`npm run verify` 通过
- 规模：测试非空 8349 行、生产非空 6146 行；测试/生产约 1.36
- 性能：JSON reporter 全量测试约 6.9 秒；三个投胎统计文件占累计断言时间约 74%

**不变式与决策**

- 确定性：同 seed + 同输入序列 ⇒ 完全相同局面。
- 数据兼容：本轮不改变 GameState 与存档版本。
- RNG 契约：不增加、删除或移动生产随机调用。
- 单元测试继续负责精确规则；Simulator 负责大样本分布、跨系统守恒、异常扫描与失败复现。
- 以测试代码行数、重复 fixture、执行成本和故障定位能力衡量精简，不追求机械减少测试文件数或用例数。
- 沙箱注意：沙箱内 tsx IPC 会被系统拒绝，验证命令需在沙箱外执行。

**切片清单**

| 顺序 | 切片 | 单一目标 | 状态 | 定向测试 | 提交 |
| --- | --- | --- | --- | --- | --- |
| 1 | 任务归档与基线 | 归档上一轮状态并建立本轮唯一实时状态源 | 已完成 | `npm run verify`：603 tests | ed91e49 |
| 2 | 测试结构精简 | 统一 RNG/Life/Event fixtures，收缩历史与重复测试样板 | 进行中 | 受影响模块测试 |  |
| 3 | Simulator Check | 增加结构化 Check Result、commit/balance 档位和失败退出码 | 待开始 | Simulator core/validation |  |
| 4 | 统计迁移与复现 | 将慢速统计迁入 Simulator，并提供注册式 scan/trace | 待开始 | 投胎/世界/突破/Simulator |  |
| 5 | CLI 与最终验收 | 统一模拟入口，执行规模、性能与覆盖复核 | 待开始 | 全量 `npm run verify` |  |

**当前下一步**

- 盘点并统一重复 RNG/Life/Event 测试 fixture，随后收缩历史综合测试。

---

## Latest Development

> 最新任务放在最上方。

### 2026-09-03 - 文档治理：架构/测试/状态三文档落地与状态源统一

Status: Completed

Changes:
- `docs/ARCHITECTURE.md`、`docs/TESTING.md`、`docs/DEVELOPMENT_STATUS.md` 三份通用模板按项目实际重写：实际分层（engine/systems/data/simulator/testing/tooling）、applyEvent 唯一写入点、点号命令/事件命名、自研 validate*（非 Zod）、中文稳定 ID、verify + simulate:golden/balance/anomalies 实际管线、金标收缩原则；lint/build/E2E/存档如实标注"暂不适用"。
- 废弃 `docs/development/current-task.md`：切片状态并入本文件 In Progress；`workflow.md`、`ai-context.md`、`version-task-template.md` 引用同步改指本文件（主人裁决：单状态源）。
- `AGENTS.md` §6 命名示例同步为实际代码的点号风格（主人裁决：以代码为准）；头部状态文档路径修正为 `docs/DEVELOPMENT_STATUS.md`。

Contracts:
- No public contract changes.（纯文档变更）

Tests:
- 不适用（无代码改动）。

Validation:
- `typecheck` / `unit`: Not Run（纯文档变更，无代码路径受影响）

Files:
- `docs/ARCHITECTURE.md`、`docs/TESTING.md`、`docs/DEVELOPMENT_STATUS.md`、`AGENTS.md`
- `docs/development/workflow.md`、`docs/development/ai-context.md`、`docs/development/version-task-template.md`
- 删除 `docs/development/current-task.md`

Notes:
- 状态源决策与命名风格决策均为主人 2026-09-03 裁决。

### 2026-09-03 - 测试精简与 Simulator 验证增强

Status: Partial

Changes:
- 切片 1 已完成：归档上一轮流程优化任务，建立本轮 5 切片状态跟踪（ed91e49）。
- 切片 2 进行中：统一 RNG / Life / Event 测试 fixture，收缩历史与重复测试样板（状态源已从 current-task.md 迁入本文件 In Progress）。

Contracts:
- No public contract changes.

Tests:
- 尚未新增 / 修改（切片 2 进行中）。

Validation:
- `typecheck`: Passed
- `unit`（npm test，603 tests / 57 文件）: Passed
- `simulation`（npm run simulate:golden 等）: Not Run（本轮切片 3 起纳入）
- `build`: Not Run（项目无 build script，CLI 用 tsx 直跑）
- `verify:architecture` / `verify:diff`: Passed（含于 npm run verify）

Remaining:
- 切片 2–5：测试精简、Simulator Check、统计迁移与复现、CLI 与最终验收。

Notes:
- 沙箱内 tsx IPC 会被系统拒绝，验证命令需在沙箱外执行。

### 2026-09-03 - AI 开发流程优化（75650b2）

Status: Completed

Changes:
- 建立切片级实时状态跟踪（current-task.md，2026-09-03 下午起由 DEVELOPMENT_STATUS.md 接管）；createTestGameState 统一测试构造器（内联 acquired 22→5 处）；
  正式模拟验收命令（simulate:golden / balance / anomalies）；统一 verify 门禁
  （typecheck + test + AST 架构检查 + 双区 diff）；端到端金标收缩为核心不变式（2ee5862）；
  证据分层交付报告；规则源治理（AGENTS.md 为唯一永久规范源，固定 npm + main）。

Contracts:
- No public contract changes.（流程与测试基建）

Tests:
- 603 tests 全绿（基线 587 + 测试基建新增）。

Validation:
- `npm run verify`: Passed

### 2026-09-03 - 正式功法与修为速度闭环 v0.15（1e4bf26）

Status: Completed

Changes:
- 五本凡品功法（+1000 BPS / 15000 cap）；TechniqueState 入 acquired 只存 ID；
  云游老道传法五路 Outcome（零 RNG）；learned 事件幂等落地，首本自动主修；
  deriveGlobalModifiers 无功法 = 中性 ×1，有功法 = 查表 + 加成（受 cap 截断）；
  full-life 模拟新增功法维度统计。

Contracts:
- 新增：TechniqueState / TechniqueId / technique.learned 事件 / TechniqueLearnedEvent。
- 修改：acquired 增 techniques 字段；CultivationRuntimeOptions 增 modifiers 选项。

Tests:
- 587 tests（基线 564 + 23）；金标重采（hash 34d7→408895；seed=314159 主灵根火学赤炎吐纳法）。

Validation:
- `typecheck` / `unit` / 万局模拟（seed=technique-v015）: Passed

Notes:
- 万局：功法分布 1947~2063 均匀；大圆满率 64.05%；finalExp avg 1369.9（+6.7%）；
  无功法 4 局（0.04%）为云游老道长尾，属正常统计现象（曾误报为寿元不足，已实测推翻）。

### 2026-09-02 - v0.11–v0.14 基础系统四连发（6b8003e / 48b100c / bcd6532）

Status: Completed

Changes:
- v0.11+v0.12：属性建模聚合、投胎系统打磨（LifeState / calculateInitialLifespan）。
- v0.13：随机世界参数 + 修炼效率基础层（亲和 / 世界 → native speed 与 cap）。
- v0.14：全局修为获取倍率统一结算（BPS，settleCultivationGain 三重校验）。

Contracts / Tests / Validation:
- 详见各提交 body 与 docs/development/archive/。

---

## Known Issues

- None

---

## Technical Debt

- 无 lint / format / CI（当前任务明确列为非目标，后续单独评估）。
- 无存档系统：GameState 已可序列化，Save/Load 落地时需补 schema 版本与迁移测试。
- 慢速统计测试：三个投胎统计文件占累计断言时间约 74%（当前任务切片 4 迁入 Simulator 解决）。
- 平衡观察项（内容迭代时复核）：声望均值偏高、同道指点触发偏多（v0.9 观察，v0.15 后未复核）。
- scratch-*.ts 临时脚本（6 个）按约定忽略不提交，不清理。

---

## Current Contracts

```text
Command（GameCommand）
- time.advance { amount }
- cultivation.breakthrough

Event（DomainEvent，14 种）
- time.advanced / life_event.triggered / life_event.outcome_resolved
- cultivation.gained（baseAmount/multiplierBps/amount）
- resource.changed（before/requestedDelta/appliedDelta/after）
- technique.learned（techniqueId/becameActive）
- cultivation.breakthrough_attempted / phase_advanced / stage_advanced / breakthrough_failed
- character.died / command.rejected（code: GameErrorCode）/ flag.set / flag.unset

核心类型
- GameState{time, player, world, rng, eventHistory, flags}
- CharacterState{innate, cultivation, life, acquired{resources, techniques}}
- EffectResolutionContext{resources, modifiers}（v0.14 起必填，无默认）
- GlobalModifierRuntimeOptions（v0.15 功法表注入点）

稳定错误码
- GameErrorCode = BreakthroughErrorCode（4 种）| GAME_ALREADY_ENDED
```

---

## Current State Ownership

唯一写入点 = applyEvent（任何模块不得直接改 GameState）。

| State | 唯一写入事件 |
|---|---|
| time.year | time.advanced |
| player.cultivation | cultivation.gained / phase_advanced / stage_advanced |
| player.life（含 death） | character.died |
| player.acquired.resources | resource.changed（按 after 写入） |
| player.acquired.techniques | technique.learned |
| player.innate | 投胎链一次生成，此后只读 |
| world | 投胎链一次抽取（generateWorld），整局不变 |
| rng | dispatch 首尾各一次；拒绝路径零消耗 |
| eventHistory | life_event.triggered |
| flags | flag.set / flag.unset |

---

## Next Recommended Tasks

1. 完成当前任务切片 2–5（测试精简 + Simulator Check + 统计迁移 + CLI 验收）。
2. 内容迭代：复核 v0.15 后资源 / 功法分布平衡（声望偏高项）。
3. 存档系统：SaveFile 版本化 + runtime validation + Save/Load 测试。
4. UI 层启动时先补 verify:architecture 的 ui/ 规则与 E2E 策略（见 TESTING.md 暂缺项）。
