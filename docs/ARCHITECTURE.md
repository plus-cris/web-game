# ARCHITECTURE.md

> 本文档定义修仙模拟器（TypeScript 纯前端文字修仙 Roguelike / 人生模拟器）的长期架构原则。
> 只有在涉及架构边界、Contract、State Ownership、Command/Event、Simulator 等问题时需要重点阅读。
> 规则源优先级：AGENTS.md > 本文档 > docs/DEVELOPMENT_STATUS.md > 历史记忆。

---

# 1. Architecture Goals

本项目优先保证：

1. Correctness
2. Determinism
3. Clear State Ownership
4. Stable Contract
5. Testability
6. Maintainability
7. Development Speed
8. Abstraction Elegance

架构服务于开发，不为抽象本身服务。

---

# 2. Actual Layers

当前实际目录结构（v0.15，均为 src/ 下）：

```text
src/
  engine/        # 类型契约 + 纯函数核心 + 编排
    GameEngine.ts        # 编排器（engine 层唯一 import systems/data 的文件）
    GameState.ts         # 全部持久状态类型 + createInitialState
    GameCommand.ts       # 命令契约
    DomainEvent.ts       # 事件契约
    applyEvent.ts        # 状态唯一写入点（事件落地器）
    conditions/          # 事件条件求值（纯函数）
    effects/             # Effect 翻译与结算（纯函数）
    cultivation/         # 修为结算纯函数
    modifiers/           # 全局倍率只读快照类型
    resources/           # 资源结算纯函数 + 配置校验
    techniques/          # 功法状态类型
    world/               # 世界状态类型
    character/           # 角色属性类型
    rng/                 # SeededRandom / RngState / weightedPick

  systems/       # 规则系统（只读 GameState，产出事件，不改状态）
    time/                # TimeSystem：推进一年 → time.advanced
    genesis/             # 投胎链：createNewGame / generateCharacterGenesis
    reincarnation/       # 八字生成、亲和度、先天属性
    life/                # 寿元结算 calculateInitialLifespan
    world/               # 世界抽取 generateWorld
    life-events/         # 事件池调度、选择、Outcome 结算（TickResolver / LifeEventResolver / Scheduler）
    cultivation/         # 突破判定、修炼效率、全局倍率派生
    character/           # 属性聚合
    techniques/          # 功法表校验

  data/          # 数据驱动内容表（satisfies 静态锁定 + 构造期校验）
    life-events.ts / cultivation.ts / techniques.ts / resources.ts /
    world.ts / life.ts / reincarnation.ts / character-stats.ts /
    cultivation-efficiency.ts

  simulator/     # 复用生产引擎的模拟器
    core/                # SimulationRunner / seed 派生
    scenarios/           # character-genesis / full-life / life
    stats/               # Counter / NumericSummary
    validation/          # golden / balance / anomalies 三模式
    cli.ts               # 模拟入口

  testing/       # 测试 fixture（deepFreeze / createTestGameState / createTestWorld 等）
  tooling/       # AST 架构规则检查（architectureRules + verify-architecture）
```

依赖方向（由 verify:architecture AST 门禁强制）：

```text
simulator / cli / demo / tooling
        ↓
   systems  ←（仅类型）—  data
        ↓
      engine（类型 + 纯函数）
```

- engine / systems / data 三个核心层禁止 import React / react-dom、访问 DOM、依赖 ui/ 或 simulator/。
- systems → data 是运行时默认注入（LIFE_EVENT_POOLS 等）；data → systems 生产文件仅 `import type`（值导入只出现在测试）。
- engine 中只有 GameEngine.ts（编排器）与 GameState.ts（默认资源表）import data / systems 作为默认注入；其余 engine 模块是叶子。
- 测试文件与源码同目录 colocate（`*.test.ts`）。

当前尚不存在：`ui/`（界面层，目前 demo.ts / simulate.ts CLI 充当演示入口）、存档系统、battle、inventory。不为它们预建目录。

---

# 3. Domain

本项目当前 Domain（= systems/ 中的规则系统）：

```text
Time / Genesis(投胎) / Reincarnation(八字与先天) / Life(寿元) /
World / LifeEvents(人生事件池) / Cultivation(修炼与突破) /
Character(属性聚合) / Techniques(功法) / Resources(后天资源)
```

每个 Domain 应明确：

- Responsibility
- State Ownership（经哪类事件落地）
- Public Contract（engine/ 中的类型 + systems/ 导出的纯函数）
- Dependencies
- Failure Model（RangeError 配置错误 vs command.rejected 规则拒绝）

---

# 4. State Ownership

所有持久游戏状态在 `GameState` 内，且有唯一写入点：**applyEvent**。

实际规则比"Owner 直接改自己的 State"更严格：

> 任何 System / Resolver / Engine 都不得直接修改 GameState。
> 它们只产出 DomainEvent，由 applyEvent 按事件字段落地。

当前实际 Ownership 表：

| State | 唯一写入事件 |
|---|---|
| time.year | time.advanced |
| player.cultivation | cultivation.gained / phase_advanced / stage_advanced |
| player.life（含 death） | character.died |
| player.acquired.resources | resource.changed（按 after 写入，不重算） |
| player.acquired.techniques | technique.learned（只存功法 ID） |
| player.innate | 投胎链一次生成，createInitialState 后终身只读 |
| world | 投胎链一次抽取（generateWorld），整局不变 |
| rng | dispatch 首尾各读写一次；拒绝路径零消耗 |
| eventHistory | life_event.triggered |
| flags | flag.set / flag.unset |

原则：

> 只有 applyEvent 可以修改 GameState；结算事实一旦进入事件即不可变。

外部模块不能获得 mutable internal reference。GameState 是纯数据：可序列化、structured-clone friendly、无函数 / DOM / 浏览器 API。

---

# 5. Public Contract

本项目的 Public Contract 是：

```text
engine/ 下的类型文件（GameState / GameCommand / DomainEvent / 各 *.types.ts）
systems/ 导出的纯函数签名
data/ 内容表的 satisfies 约束
```

未采用 barrel `index.ts` 出口模式；跨模块直接 import 类型文件与具名导出。

模块边界的实际执行者是 `npm run verify:architecture`（AST 检查真实语法节点，防注释误报）：

- engine / systems / data 禁 import React / react-dom
- 核心层生产文件禁依赖 ui/ 与 simulator/
- 核心层禁 Math.random / Date.now / performance.now
- 全项目禁 fetch / XMLHttpRequest / WebSocket（离线优先）

修改 Contract 时必须同步检查所有 Consumer（AGENTS.md 1.3）。

---

# 6. Contract First

跨模块协作流程：

```text
Requirement
    ↓
Contract（engine/ 类型）
    ↓
Parallel Implementation（systems/ + data/）
    ↓
Integration（GameEngine 注入 + applyEvent 落地）
```

典型例子：修炼倍率系统（v0.14）先定 `GlobalModifiers` 只读快照类型，再由 `deriveGlobalModifiers` 从 GameState 派生，经 `EffectResolutionContext` 透传——测试可用中性 ×1 快照注入，锁定与倍率无关的行为。

稳定 Contract 是并行开发的基础。

---

# 7. Command and Event

Command：请求执行行为。

Event：已发生事实。

实际命名风格（点号分隔，领域值中文）：

```ts
// Command
type GameCommand =
  | { type: "time.advance"; amount: number }
  | { type: "cultivation.breakthrough" }

// Event（节选）
type DomainEvent =
  | { type: "time.advanced"; from: number; to: number }
  | { type: "cultivation.gained"; baseAmount: number; multiplierBps: number; amount: number }
  | { type: "resource.changed"; before: number; requestedDelta: number; appliedDelta: number; after: number }
  | { type: "technique.learned"; techniqueId: TechniqueId; becameActive: boolean }
  | { type: "character.died"; cause: DeathCause; age: number; atYear: number }
  | { type: "command.rejected"; command: GameCommand; code?: GameErrorCode }
```

规则：

- Command 不表达已发生事实；Event 不承担请求职责。
- 事件携带完整结算事实（如 resource.changed 的 before/after），applyEvent 落地时不得二次计算。
- command.rejected 携带稳定错误码（GameErrorCode），供 UI / 测试机器可读分支。
- 命名风格（点号 + 下划线复合词）与 AGENTS.md §6 一致。

---

# 8. Engine

GameEngine 是协调者，不含游戏规则（规则在 systems/，内容在 data/）。

实际 API：

```ts
class GameEngine {
  constructor(
    initialState: GameState,
    pools?: readonly LifeEventPoolDefinition[],
    cultivation?: CultivationRuntimeOptions,
    resources?: ResourcesConfig,
  )
  get currentState(): GameState
  dispatch(command: GameCommand): DispatchResult  // { state, events }
}
```

关键行为：

- 1 tick = 1 年；`time.advance amount` 循环执行单年周期（TimeSystem → applyEvent → TickResolver 结算全部事件池）。
- 无独立 `tick()` 方法；时间推进就是 `time.advance` 命令。
- 突破只由 `cultivation.breakthrough` 命令驱动，达到 exp 阈值不自动突破。
- RNG 读写只在 dispatch 首尾各一次；被拒绝的命令零消耗、原引用返回旧 state。
- 终局封锁：character.died 落地后本命令剩余 tick 作废，此后一切推进类命令返回 GAME_ALREADY_ENDED。
- 构造期校验注入配置（事件池 / 资源 / 功法表 / 修炼配置），非法即抛 RangeError。

外部主要执行：

```text
Read State（currentState）
Dispatch Command
Consume Events（DispatchResult.events）
```

---

# 9. Avoid Dependency Webs

避免循环依赖。当前实际分层已保证无环：

```text
            GameEngine（engine/ 编排器）

      /        |         \
systems/     data/     engine 叶子模块（类型+纯函数）
```

systems 与 data 之间：data 内容表 import engine 类型做 satisfies 约束；systems import data 表作为默认注入（如 LIFE_EVENT_POOLS）。

如果未来出现循环依赖，优先通过：

- Contract（engine/ 类型下沉）
- Event / Command
- Dependency Injection（GameEngine 构造参数）

打断。不要用动态 import 掩盖架构问题。

---

# 10. Domain Must Not Depend on UI

禁止 engine / systems / data 直接使用：

```text
React / react-dom / DOM / window / document / showToast() / UI Store
```

由 verify:architecture AST 门禁强制执行（engine-no-react / engine-no-dom 规则）。

当前项目的"UI"是 demo.ts / simulate.ts CLI——它们在核心层之外，只消费 state + events。

---

# 11. Deterministic Core

核心游戏逻辑确定性执行：

```text
禁止：Math.random() / Date.now() / performance.now()
使用：RandomSource 接口 + SeededRandom（mulberry32）
状态：RngState（32 位整数）随 GameState 序列化
```

目标（已在测试中兑现）：

```text
Initial State + Seed + Command Sequence = Replayable Result
```

实际执行细节：

- RNG 状态读写只在 dispatch 首尾发生一次（AGENTS.md 旧 §3b 约定的延续）。
- 拒绝路径零 RNG 消耗。
- RNG 消耗顺序是金标测试保护对象：任何增加 / 删除 / 移动随机调用的改动都会改变事件流 hash——这属于规格内漂移，重采金标时必须先确认消耗顺序变化是预期行为。

---

# 12. Game Time

游戏时间不依赖真实系统时间。

```ts
interface GameTime { year: number }  // 1 tick = 1 年（v0.1 约定）
```

时间推进只经 `time.advance` 命令 → TimeSystem → time.advanced 事件。Date.now 被 AST 门禁禁止（核心层）。

---

# 13. Pure Domain Rules

规则优先写为 pure function。当前实际纯函数示例：

```text
calculatePracticeEfficiency / deriveGlobalModifiers / settleCultivationGain
settleResourceChange / calculateInitialLifespan / evaluateCondition
planBreakthrough / probabilityMajorBreakthrough / weightedPick
aggregateCharacterAttributes / generateCharacterGenesis / generateWorld
```

这样更容易 Unit Test、Simulation、Replay、Balance Analysis。

---

# 14. Logic / Content Separation

必须区分：

```text
systems/life-events/   # 事件如何运行（调度、选择、冷却、Outcome 结算）
data/life-events.ts    # 游戏里有哪些事件（池、条件、效果、权重）
```

前者是机制，后者是内容。所有内容表用 `satisfies` 静态锁定类型，并有对应 validate* 构造期校验。

---

# 15. Data Driven Content

大量重复内容使用数据描述。实际模式：

```ts
// data/techniques.ts
export const TECHNIQUE_TABLE = {
  赤炎吐纳法: { element: "火", speedBonusBps: 1000, speedCapBps: 15000 },
  // ...
} satisfies Record<TechniqueId, TechniqueDefinition>
```

Engine / Resolver 负责解释：

```text
Condition / Effect / Weight / Cooldown / Outcome / BPS 修正
```

Data 负责描述具体内容。数值平衡调整优先改 data/ 表，不改 engine。

---

# 16. Runtime Validation

TypeScript 只保证 compile-time。本项目的 runtime validation 用自研 validate* 函数（不引入 Zod，保持零运行时依赖）：

```text
validateLifeEventPools / validateCultivationConfig / validateResourcesConfig /
validateTechniqueTable / validateWorldTables / validateCharacterStatsConfig /
validateCultivationEfficiencyConfig / validateLifeConfig
```

校验时机：

- GameEngine 构造期校验注入配置，非法即抛 RangeError（不留运行期盲区）。
- createInitialState 校验 naturalLifespan 与资源配置。
- data 表结构由 satisfies + 类型测试（data/*.test.ts）锁定。

存档系统落地时，Save Data 是下一个必须 runtime validation 的边界（AGENTS.md 1.3 已预留要求）。

---

# 17. Game Effects

内容不获得 GameState 写权限。统一 Effect 模型：

```ts
type Effect = cultivation.add | resource.change | technique.learn | flag.set | ...
```

EffectResolver 在结算时刻翻译 Effect → DomainEvent（携带完整结算事实），applyEvent 落地。保留 State Ownership 单点写入。

实际链路：

```text
TickResolver → LifeEventResolver（逐 Effect 结算前派生最新 modifiers 快照）
            → EffectResolver → DomainEvent → applyEvent
```

---

# 18. Derived State

可计算的数据不重复持久化。实际例子：

```text
剩余寿元 = lifespanLimit - age（不存）
canBreakthrough = exp 与配置阈值比较（不存）
主灵根 = 八字聚合结果（不存）
修炼倍率 = 每次结算前从 GameState 派生快照（不存）
```

反面例子（历史教训）：eventHistory 是"最小派生状态"（次数 + 最近触发时间），不是审计日志——完整 timeline / replay 以后单独设计。

---

# 19. Error Model

规则失败与程序异常分离：

```ts
// 规则拒绝 → command.rejected 事件 + 稳定错误码
type BreakthroughErrorCode =
  | "CULTIVATION_EXP_INSUFFICIENT"
  | "CULTIVATION_APEX_REACHED"
  | "CULTIVATION_STATE_INVALID"
  | "CULTIVATION_CONFIG_INVALID"
type GameErrorCode = BreakthroughErrorCode | "GAME_ALREADY_ENDED"

// 程序错误 → 抛异常
RangeError  // 非法配置、非法参数（构造期或纯函数入口）
```

规则失败不 throw；配置非法不返回错误码而是直接抛（fail fast）。

---

# 20. Save Schema

存档系统尚未实现。已具备的前提：

- GameState 是纯数据、structured-clone friendly、可直接 JSON 序列化。
- RngState 在 GameState 内，存档即含随机状态，恢复后可复现。

落地存档时必须：

```ts
interface SaveFile { version: number; state: GameState }
```

并评估 Compatibility / Migration / Schema Version / Existing Saves，补齐 Save/Load 测试（见 TESTING.md）。

---

# 21. Stable IDs

本项目领域值直接使用中文稳定 ID（v0.8 起废除英文 ID 的既定决策）：

```text
事件：古迹奇遇 / 萍水相逢 / 寿终正寝
境界：凡人 / 炼气 / 筑基 …；phase：初期 / 中期 / 后期 / 大圆满
死因：寿尽（战斗、雷劫等由内容迭代扩展）
功法：赤炎吐纳法 等
资源：气血 / 灵石 / 声望
世界：灵气稀薄 × 百宗并立 等表驱动组合
```

原则：

> ID 是稳定主键，一经发布不随意修改；显示名可以变。
> 类型层不写死生产境界名（CultivationStageId = string），合法值由注入的数据表约束——fixture 可用自定义小型配置。

---

# 22. Magic Numbers

重要规则数值不散落代码。实际做法：

- 全部进 data/ 内容表（如 BPS 整数：10000 = ×1）。
- 边界集中（如 data/cultivation-efficiency.ts 定义 clamp 上下限）。
- 数据表基础值有逐字锁定测试（防意外改动内容数值）。

---

# 23. Simulator Architecture

Simulator = Production Game Engine + Automated Driver + Metrics Collector。

实际结构（src/simulator/）：

```text
core/        SimulationRunner / seed 派生（deriveSimulationSeed）
scenarios/   character-genesis（投胎分布）/ full-life（完整一生）
stats/       Counter / NumericSummary
validation/  golden / balance / anomalies 三模式（validate-simulation.ts CLI）
```

禁止复制游戏规则：

```text
Simulator → 复用 createNewGame + GameEngine + runLifeSimulation
```

full-life Scenario 内部跑的就是生产命令序列，不存在第二套人生循环公式。

---

# 24. Debug / Replay

关键流程可记录：

```text
seed / runIndex / command / event 流 / 终局状态
```

实际能力：

- 同 seed 同输入 ⇒ 事件流逐字节一致（金标 hash 就是证据）。
- anomalies 模式可按判据（如 finalActiveTechniqueId === null）扫描并输出异常样本（runIndex + seed 可复现单局）。
- 完整 command log replay 尚未实现，属未来项。

---

# 25. Logging

核心层不散落 console.log（demo / CLI 输出属于表现层）。

高价值调试信息：tick、seed、event selection、RNG 消耗、状态迁移。当前以事件流本身 + 模拟器统计承担调试职能；统一 Logger 待 UI / 长运行场景出现再引入。

---

# 26. Avoid Over-Abstraction

不因"架构漂亮"创建 ManagerFactory / ServiceFactory / AbstractBaseManager / GenericHandlerProvider。

当前项目的实际取向：

```text
Simple / Explicit / Testable / Replaceable
纯函数 + 注入配置 + 事件落地，无类层次（GameEngine 是唯一 class）
```

---

# 27. Avoid Premature Design

不为不存在的需求过度设计：

```text
Multiplayer / Server Authority / Mod Marketplace / Massive ECS / 跨端同步
```

未进入 roadmap。当前明确的近期边界：npm + main 分支、离线优先、零运行时依赖。

---

# 28. Vertical Ownership

按 Domain 分工（当前单人 + AI 协作，同样适用）：

```text
某 Domain 的实现者同时负责它的 Contract、测试、文档
```

实际对应：每个 systems/ 模块带自己的 *.test.ts；engine 类型变更必须连带检查全部 Consumer 测试。

---

# 29. Architecture Decision Records

未建 docs/architecture/ ADR 目录。当前决策记录渠道：

- 交付报告（docs/development/delivery-report 模板，区分实测事实 / 推断 / 未验证假设）
- commit body（如 v0.13 两处规格歧义裁决写在提交说明）
- docs/development/archive/ 任务归档

出现重大架构变化（State Ownership 变更、Engine 模型变更、Save Architecture）时再评估是否引入 ADR。

---

# 30. Architecture Completion Criteria

新增 Domain 至少具备：

```text
Responsibility / State Ownership / Public Contract /
Implementation / Primary Tests / Integration Path / Error Model
```

"有代码文件"不代表 Domain 完成。实际验收参照：新增内容表 ⇒ satisfies + validate* + 类型锁定测试 + 金标重采评估。
e* + 类型锁定测试 + 金标重采评估。
