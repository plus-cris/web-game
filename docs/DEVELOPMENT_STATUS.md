# 开发状态

> 本文件是项目唯一任务状态源。每次实际代码修改后必须同步更新。
> 状态标记：`Completed` / `Partial` / `Blocked`。

---

## 项目概览

- 纯前端文字修仙 Roguelike / 人生模拟器（v0.15 已交付，v0.16 规划中）。
- 确定性核心：当前代码 `1 tick = 1 年`（`time.year += 1`），同 seed + 同命令序列 ⇒ 同局面（mulberry32 RNG 单流消耗）。此前本文件的 `4 tick = 1 月` 与实现不符，本次仅纠正文档，不更改时间数值口径。
- 规则源层级：`AGENTS.md` > 版本规格（docs/development/specs/）> 本文件 > 历史记忆。

---

## In Progress

### Cultivation 修炼模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/cultivation` 的突破、效率、倍率派生与校验，以及 `engine/cultivation` 的修为结算迁入 `modules/cultivation`；Cultivation 唯一拥有 stage / phase / exp。外部状态经注入 Public Query 读取，RNG 经 RNG Owner 命令消费。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；配置唯一来源为 `data/module/cultivation`。新增初始化、修为增益、突破命令与状态、倍率查询；状态及配置复制冻结，恢复校验、累计溢出检查、终局门控与结算重入保护。旧路径保留薄转导出，旧 reducer 委托同一 `applyCultivationEvent`，Simulator 继续复用生产规则。
- **Contract / Compatibility**：`cultivation.initialize` 按配置入口初始化；`cultivation.add` 接收 baseAmount，查询最新倍率后恰好结算一次；`cultivation.breakthrough` 无参数，每次至多推进一阶。终局突破拒绝、终局增益效果忽略。事件形状及键序、合法输入数值、默认随机消费序、Tick、Save 字段、DSL 均不变；新 Owner 快照不能经引用修改。旧完整 GameState 策略经泛型兼容，新 Owner 策略使用修炼只读投影。
- **Tests / Validation**：新增 11 项 Owner 回归，覆盖初始化、拒绝原引用、大小境界 RNG、失败 / 顶点、恢复与配置隔离、动态主修倍率、事件落地顺序、终局、溢出、重入和配置冻结。最终 `npm run verify` 在常规环境实跑通过：**866 tests / 80 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。沙箱原有 tsx `uv_os_get_passwd ENOMEM` 导致 4 项 CLI 测试失败，常规环境保留原断言重跑通过。
- **Regression**：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 不变；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均与基线一致。
- **Remaining Issues**：本模块范围完成。功法数据契约暂由 `engine/techniques/index.ts` 公开出口提供；Techniques / Flags Owner、完整 Runtime 玩法装配及旧全局 reducer 删除仍属整体迁移后续切片。未宣称新 Runtime 已覆盖整局玩法。接入说明见 `src/modules/cultivation/README.md`。

### Rebirth 命格生成模块重构（Completed，2026-09-06）

- **Domain / Owner**：将 `systems/reincarnation` 的八字、五行、亲和、天赋和属性生成规则迁入 `modules/rebirth`。Rebirth 无持久状态；命格由 Character 保存，随机流由 RNG 拥有。新模块只依赖 Core / Character / RNG 公开入口。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；配置唯一来源迁至 `data/module/rebirth`。Runtime 与 Genesis 使用 `RebirthModule` / `rebirth.reincarnate`，旧生产 Genesis 与 Simulator 的八字查询使用新公开入口；BusRandomSource 接受 ModuleBus 协议。旧 systems、modules/reincarnation 与数据入口保留薄兼容转导出，无重复规则。
- **Contract / Compatibility**：新命令 `rebirth.reincarnate`，无参数，返回 `RebirthResult`；旧命令 `reincarnation.reincarnate` 继续委托同一实现。显式声明无 State / Event / 总线 Query，提供公开纯派生查询及注入 RNG 的生成 API。保持四次 next → 五次 int 的消费顺序、返回字段键序，无 Tick、Save Schema、DSL 或数值变更。
- **Tests / Validation**：新增 4 项回归，锁定迁移前 seed=314159 的完整 JSON 与 RNG 终态 -695462708、随机调用序、新旧命令交替同流且零事件、Character Owner 隔离。定向 86 tests 全绿；`npm run verify` 在常规执行环境实跑通过：**855 tests / 79 文件全绿**，含 typecheck、architecture、双目标 simulation gate 和 diff check。沙箱 tsx 有既有 `uv_os_get_passwd ENOMEM` 限制。
- **Regression**：通过 `node --experimental-transform-types src/validate-simulation.ts golden` 与 `balance --runs 10000 --seed technique-v015` 实跑：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 不变；万局寿元 sum 800142 / avg 80.0142，境界 6405 / 3286 / 293 / 16，修为 sum 13699469，突破 sum 10000，资源守恒违规 0，均与基线一致。
- **Remaining Issues**：本模块范围完成；旧路径待整体切片 5 清理，完整 Runtime 玩法接线仍属整体迁移范围。新旧模块类别名不可同时注册。接口说明见 `src/modules/rebirth/README.md`。

### LifeEvents 人生事件模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/life-events` 的规则迁入 `modules/life-events`，LifeEvents 唯一拥有事件历史；外部条件投影与效果结算分别经注入的 Public Query / Command，RNG 经 RNG Owner 命令。模块不依赖旧 Engine、System 或其他模块内部文件。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；调度、Outcome、条件 DSL、属性检定、内容校验统一归模块，事件表迁入 `data/module/life-events`。历史复制冻结、restore 校验、死亡后零消耗与结算重入保护。旧路径仅保留兼容转导出及 GameState 适配；旧 reducer 的历史分支委托同一落地规则，Simulator 与新模块复用唯一调度实现。
- **Contract / Compatibility**：新增 `life_events.resolve_tick`、`life_events.state`；事实事件名称、字段键序、存档字段、内容数值、Tick 与 RNG 口径不变。默认订阅 `time.advanced`，需在 Character 后注册；手动编排可关闭订阅。历史类型现在只读，快照冻结；直接改历史引用不再受支持。跨 Owner 效果必须通过同步 Command 落地，不能依赖嵌套 Event 队列。
- **Tests / Validation**：新增 10 项模块回归，覆盖最新状态顺序结算、Outcome 读取本次历史、整局逐 Tick 事件 / 状态 / RNG 对照、终局截断、restore 隔离 / 冷却 / 限次、配置复制 / 校验、时钟订阅和重入。`npm run verify` 实跑通过：**851 tests / 78 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。沙箱下 4 项 CLI 子进程测试因 tsx `uv_os_get_passwd ENOMEM` 失败，常规环境原断言重跑全通过。
- **Regression**：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 完全一致；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142，境界 6405 / 3286 / 293 / 16，修为 sum 13699469，突破 sum 10000，资源守恒违规 0，均无漂移。
- **Remaining Issues**：本模块范围完成；Cultivation / Flags Owner 尚未就绪，完整 `createGameRuntime` 接线及旧 EffectResolver / 全局 reducer 删除继续留整体切片 4–5。本次不宣称新 Runtime 已覆盖完整玩法。注入契约、同步结算要求与兼容范围见 `src/modules/life-events/README.md`。

### Character 属性模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/character` 属性规则并入 `modules/character`，Character 唯一拥有 id / age / innate 与属性聚合规则；境界仅作为查询上下文，派生属性不持久化。
- **Implemented**：迁移聚合、配置校验、角色资料与属性类型到 Character；新增 `character.attributes` 和公开纯查询，接入 `GameModule` / `ModuleBus`；配置唯一来源迁至 `data/module/character`。旧函数、类型和数据路径保留薄适配，旧测试继续覆盖相同规则。初始化 / restore 输入复制冻结，防止外部别名修改 Owner 状态。
- **Contract / Compatibility**：新增属性 Query 和构造期 stats 配置注入；快照现在深冻结，禁止经引用写状态。合法输入的聚合顺序、下限、事件和 RNG 口径不变，无 Save 字段或 DSL 变更。修炼 Owner 尚未迁移，境界暂由调用方显式传入。旧全局 reducer 保留至整体切片 5。
- **Tests / Validation**：新增 5 项公开查询与状态隔离回归，`npm run verify` 实跑通过：**841 tests / 77 文件全绿**，含 typecheck、architecture、双目标 simulation gate、diff check。安装锁文件依赖后，在常规执行环境通过验证（沙箱 tsx 读取系统用户信息失败）。修正既有 CLI 测试在 Windows 下直接 spawn npx 无法启动的问题，改用当前 Node + `--import tsx`，保留全部退出码与输出断言。Genesis 通过 Character Public Query 返回已接收的命格，保持原有引用一致性测试。
- **Regression**：`npm run simulate:golden` eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 与基线一致；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均无漂移。
- **Remaining Issues**：本次角色模块范围已完成。旧兼容入口与全局 reducer 随整体切片 5 移除；新 Runtime 的完整玩法与修炼 Owner 接线仍属原计划后续切片，golden / balance 仍验证旧生产链。模块使用说明见 `src/modules/character/README.md`。

### Core 引擎边界重构（Completed，2026-09-05）

- **Domain / Owner**：范围为 `src/core` 游戏引擎及必要的 app 接线、架构门禁。Core 只负责 Runtime、Tick、Command / Event / Query 调度；Clock 唯一拥有 `year`，Bus 与 Runtime 明确无持久游戏状态。业务模块完整迁移继续按下节计划推进。
- **Implemented**：新增 `core/index.ts` 与组件公开出口、`ModuleBus` / `GameModule` 协议；Bus、Clock、Runtime 均按 Module / StateSchema / Command / Events / Query / index 拆分，旧 CoreBus / Runtime 导入路径保留兼容。Runtime 统一提供 dispatch、advanceTicks、query、getSnapshot、事件与快照订阅、状态查询和 dispose。app 快照组合、中断查询改走 Owner Public Query。
- **边界保护**：Runtime 输入隔离，输出深拷贝并冻结；UI 事件在整条命令结算后交付，监听器异常汇总且不打断业务结算；禁止 Runtime / Tick 重入。Query 可嵌套只读查询，但不能经 Bus 执行写命令、发布事件或修改注册。Clock 校验存档、安全整数和时间溢出，复制冻结自身状态，并在 completed 订阅者引发中断后停止剩余 Tick。
- **Contract / Breaking Change**：旧方法和返回形状保持兼容，但 Runtime 的 subscribe / subscribeRaw 改为只观察经 Runtime 执行的命令、在整条命令落地后通知；UI 回调读取的是最终快照，不能重入命令。新增数据契约限制为可克隆的原始值、普通对象和数组。Owner 异常仍不提供状态回滚。没有 RNG、Save 字段、DSL、内容数值变更，合法命令的公开事件形状和顺序保持不变。
- **Tests**：新增 27 项回归 / 架构测试；最终 `npm run verify` 实跑通过，**836 tests / 76 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。
- **Validation**：`npm run simulate:golden` 实跑 eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76，逐项一致。`npm run simulate:balance -- --runs 10000 --seed technique-v015` 实跑与记录基线一致：寿元 sum 800142 / avg 80.0142；寿尽 100%；境界 6405 / 3286 / 293 / 16；修为 sum 13699469；stageBreakthroughs sum 10000；资源守恒违规 0。
- **Remaining Issues**：本次 Core 范围已完成。整体模块迁移仍为 Partial；金标与万局统计仍使用旧生产链路，不能据此宣称新 Runtime 已覆盖完整玩法。UI 适配契约与边界说明见 `src/core/README.md`。

### 模块化事件架构重构（Partial，2026-09-04 启动）

目标：将项目重构为严格模块化事件架构。所有 Module 只经 Public API（Command / Event / Query）与 Core-Bus 通信；Core Engine 只负责 Tick 推进、中断、消息调度与 Runtime API，不含任何游戏规则。**纯架构重构：玩法、数值、事件顺序、RNG 消耗顺序、模拟结果全部不变。**

#### 重构基线（2026-09-04 实测，Regression 对照）

| 验证项 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | ✅ 0 错误 |
| 测试套件 | `npm test` | ✅ 722 tests / 65 文件全绿 |
| 完整门禁 | `npm run verify` | ✅ 含 architecture + simulation gate + diff check |
| 金标单局 | `npm run simulate:golden` | ✅ seed=314159，eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`，eventCount 452，寿元 76 |
| 万局平衡 | `npm run simulate:balance -- --runs 10000 --seed technique-v015` | ✅ naturalLifespan avg 80.0142（min 64 / max 96 / sum 800142）；deathCause 寿尽 100%；finalRealm 大圆满 6405 / 后期 3286 / 中期 293 / 初期 16；finalExp sum 13699469 avg 1369.9469；stageBreakthroughs sum 10000 |

⚠️ golden eventHash **未被任何测试硬编码锁定**（`SimulationValidation.test.ts` 只校验格式与两次运行一致），上述 hash 为重构对照的唯一记录，重构完成后必须逐字节复验。事件 hash 对 JSON.stringify 键插入序敏感——迁移中事件对象字面量的键序必须逐字保持。

#### State Ownership Matrix（目标态）

| State Slice | 现有写入点（旧架构） | 目标 Owner Module | 说明 |
| --- | --- | --- | --- |
| `time.year` | `applyEvent("time.advanced")` | `core/clock` | Tick 数值推进归 Core-Clock；推后续发公开 tick 事件 |
| `player.age` | `applyEvent("time.advanced")`（与 year 同一 reducer，跨 Owner 违规） | `character` | Character 订阅 tick 事件自行累加 age |
| `player.id` | `createInitialState` | `character` | 开局一次写入，终身只读 |
| `player.innate`（八字/属性/亲和/主灵根） | `createInitialState` 传入（reincarnate 生成） | `character` | 终身不变；生成由 reincarnation 提供、genesis 编排 |
| `player.cultivation`（stage/phase/exp） | `applyEvent("cultivation.gained" / "phase_advanced" / "stage_advanced")` | `cultivation` | 突破判定、修为结算、倍率派生全归 cultivation |
| `player.life`（status/naturalLifespan/lifespanLimit/death） | `applyEvent("character.died")` | `life` | 寿元结算（开局）由 genesis 编排调用 life 公开 API；终局封锁语义由 life 事件驱动 |
| `player.acquired.resources` | `applyEvent("resource.changed")` | `resources` | 上下限截断规则归 resources |
| `player.acquired.techniques` | `applyEvent("technique.learned")` | `techniques` | 功法表校验、主修自动晋升规则归 techniques |
| `world`（灵气浓度/背景） | `createInitialState` 传入（generateWorld 抽取） | `world` | 整局不变；抽取 API 由 world 提供、genesis 编排 |
| `rng.state` | `GameEngine.dispatch` 首重建 / 尾写回 + `createNewGame` | `rng` | 唯一随机源 Owner；其余模块经 RNG Public API 取数 |
| `eventHistory.occurrences` | `applyEvent("life_event.triggered")` | `life-events` | cooldown / maxOccurrences 判定数据源 |
| `flags` | `applyEvent("flag.set" / "flag.unset")` | `flags` | 通用 key-value 黑板，独立小模块 |

无持久状态模块（Stateless，必须显式声明）：`genesis`（投胎编排）、`reincarnation`（先天命格生成器）。Core（bus/runtime/clock 除 tick 计数外）不拥有任何游戏规则状态。

#### 跨模块依赖违规清单（现状审计，生产代码）

1. `engine/applyEvent.ts`：14 个事件分支的全局 switch，直接修改 6 个领域的 State Slice——最大违规，重构后必须消灭。
2. `engine/GameEngine.ts`：直接 import 并调用 `TimeSystem` / `TickResolver` / `BreakthroughSystem` / `globalModifiers` / 各 `validate*`——引擎编排游戏规则，违反 Core 中立。
3. `systems/life-events/LifeEventResolver.ts` + `TickResolver.ts`：import `cultivation/globalModifiers`（跨域读派生规则）。
4. `engine/effects/EffectResolver.ts`：Effect→Event 翻译点，调用 cultivation / resources / techniques 结算函数并产出跨域事件——需拆解为向各 Owner 发 Command。
5. `engine/GameState.ts`：根状态定义耦合 data/resources、rng、world、techniques 的内部类型。
6. `systems/genesis/*`：编排 reincarnation + life + world + rng 四域（genesis 作为编排模块允许经 Public API 调用，但当前是 deep import）。
7. `simulator/*`：大量 deep import engine / systems / data 内部文件（FullLifeScenario、runLifeSimulation、SimulationValidation、cli 等），须改为仅经 Runtime Public API。
8. `data/*`（8 个生产文件）：import engine 各域 types——数据层应 import 各 module 公开类型，且按 `<module>` 分目录。
9. `demo.ts`：直接 import GameEngine + createNewGame + runLifeSimulation。

RNG 消费序（迁移必须逐点保持）：`createNewGame`（reincarnate 若干次 → `calculateInitialLifespan` 恰好 1×int → `generateWorld` 恰好 2×next）→ 每 tick（pool conditions → chance roll → selectOne 条件 + weightedPick → outcome 条件 → attribute check）→ stage 突破（默认策略恰好 1×next）。拒绝命令零消耗、死亡即断、Sequential Resolution 两条时序铁律。

#### 模块名单（依审计确定）

`core/`（contracts + bus + clock + runtime）、`modules/`：character、cultivation、life、life-events、resources、techniques、genesis、reincarnation、world、rng、flags（共 11 个游戏 Module）、`data/<module>/`、`app/createGameRuntime.ts`（Composition Root）、`simulator/`、`testing/`。

conditions / effects DSL（`engine/conditions` + `engine/effects`）归 life-events 内部（当前唯一消费者）；attributeCheck 经 rng Public API 取数。

#### 分切片迁移计划

| 切片 | 内容 | 状态 |
| --- | --- | --- |
| 1 | 架构盘点 + 本 Matrix + 计划入档；不改行为 | Completed（本文件） |
| 2 | Core-Bus：通用 Command/Event/Query 契约与实现 + 类型/顺序/错误/确定性测试；不迁移游戏规则 | Completed（`src/core/contracts/` + `src/core/bus/CoreBus.ts`，17 tests；同步非重入 FIFO：publish 返回点保证订阅者已落地、订阅者嵌套发布入队尾、错误传播时清空队列不重放） |
| 3 | Module 外壳与 Composition Root：`app/createGameRuntime.ts` 装配 + 首个完整闭环模块 `core/clock`（Tick 生命周期 / time.advanced / 中断谓词注入 / 存档 restore）+ Runtime 泛型（公开事件过滤 + 快照组合 kernel 注入）；其余 Module 按"建立即完整"原则并入切片 4 逐个创建（避免空壳往返重写，原因已记录） | Completed（`src/core/runtime/Runtime.ts` + `src/core/clock/` + `src/app/createGameRuntime.ts`；测试 722 → 762，全绿；CLI 子进程测试在全量并发下偶发超时为既有环境噪音，单跑通过且 stash 基线可复现） |
| 4 | 逐 Module 迁移（顺序：Clock → RNG → Character → World/Genesis/Reincarnation → Resources/Techniques → Cultivation → Life/LifeEvents/Flags），先 Contract 后 Implementation 后 Tests；每迁一个删除旧写入路径；每步跑 golden 对照 | Partial（测试 762 → 809）：Clock（切片 3）+ RNG（next/int/chance/seed 命令 + state 查询 + BusRandomSource 桥接）+ Character（initialize 命令 + snapshot/age/innate 查询 + age 订阅 time.advanced 自主落地）+ World（generate 命令恰好 2×next + state 查询 + 整局不变不变量）+ Reincarnation（Stateless：reincarnate 命令）+ Life（settle_initial_lifespan 恰好 1×int / initialize / die + character.died 事件（键序锁定）+ state/endgame_blocker 查询）+ Genesis（Stateless：new_game 编排，前置检查保证重复开局零 RNG 消耗；消耗序与旧链逐点一致锚点）+ Resources（构造期配置校验 + initialize 初值 + apply_change：Owner 内截断结算（复用 settleResourceChange）→ 落地 after → 发布 resource.changed 完整结算事实（键序锁定）+ state/value 查询；截断为 0 也发事件与旧口径一致）。Composition Root 已升级：装配全部已迁移模块、构造期 genesis 开局、快照组合 time/character/life/world/rng、终局封锁接线（clock blocked 门控 ← life.endgame_blocker 查询，封锁优先于 amount 校验与旧口径一致；带 code 拒绝事件键序 type,command,code,reason 与旧一致）、通用 dispatch/query 暴露。剩：Techniques → Cultivation → LifeEvents → Flags。旧写入路径待全部模块迁完后在切片 5 统一删除（新旧并行、golden 仍走旧链路） |
| 5 | 移除旧架构：全局 applyEvent switch、GameEngine 游戏编排、旧 deep import、data 平铺重组为 `data/<module>/` | Not Started |
| 6 | Simulator 与 demo 走生产 Runtime Public API；Runtime 暴露只读 Snapshot / Command Dispatch / Query / 事件订阅 | Not Started |
| 7 | 重建 `docs/ARCHITECTURE.md`（按最终代码）、更新 `docs/TESTING.md`、本文件收口 Completed | Not Started |

#### 不变量（每个切片验收必须全部成立）

- golden eventHash 逐字节不变（`408895da…cbf98d`）；万局 balance 统计零漂移。
- 事件对象字面量键序逐字保持（JSON.stringify 语义）。
- RNG 消耗序列不变：同 Initial State + Seed + Command 序列 ⇒ 逐事件可复现。
- 拒绝 Command 零 RNG 消耗、零 State 变更（原引用返回）。
- `npm run typecheck` 0 错误；`npm test` 全绿（数量只增不减）；`npm run verify` 通过。
- 禁止 `any` / `as any` / `Math.random()` / `Date.now()`；不换包管理器；不 commit（除非主人明确要求）。

---

## Next Recommended Tasks

- v0.16 境界曲线扩展与平衡复核（规格已定：`docs/development/specs/v0.16-realm-expansion.md`），**前置依赖：本重构收口**。
- v0.17 方向二选一：丹药经济 / 心魔强突。

---

## Latest Development

- 2026-09-06：完成 Cultivation 规则与配置迁移及独立 State Owner，新增 11 项回归；完整门禁 866 tests 全绿，golden 与万局统计无漂移。完整 Runtime 接线仍留整体迁移切片，见上方专项记录。
- 2026-09-06：完成 Rebirth 命格生成模块重构（原 Reincarnation），规则与配置物理迁移，接入 Runtime / Genesis 并保留旧入口兼容；855 tests 全绿，golden 与万局统计无漂移（见上方专项记录）。历史迁移计划中的 Reincarnation 现对应 Rebirth。
- 2026-09-06：完成 LifeEvents 模块规则迁移与 Owner API，新增 10 项回归；完整门禁 851 tests 全绿，golden 与万局统计无漂移。完整 Runtime 接线仍依赖 Cultivation / Flags（见上方专项记录）。
- 2026-09-06：完成 Character 属性模块重构，统一属性规则、公开查询、类型与配置来源，补充 Owner 状态隔离；完整门禁 841 tests 全绿，golden 与万局 balance 无漂移（见上方专项记录）。
- 2026-09-05：完成 Core 引擎边界重构（见上方专项记录）。将引擎约束纳入架构门禁，补齐 UI 运行入口、只读数据隔离、结算后通知与生命周期保护；未推进剩余业务模块或替换旧 Simulator 链路。
- 2026-09-04（下午）：切片 4 批量推进——Character / World / Reincarnation / Life / Genesis 五模块 + Composition Root 升级（见切片 4 行）。关键决策：①character.died 事件归 life Owner（落地目标 player.life；类型字符串不变）；②跨 Owner 拆分实装：Clock 只推 year 并发布 time.advanced，Character 订阅自主累加 age（订阅顺序契约：character 先于依赖当年年龄的模块注册）；③死亡触发仍归 terminal 事件池（life-events 迁移项），life 只接受并落地死亡事实——与旧引擎「引擎不自行判断 age>=lifespan」分工一致；④终局封锁三段式：life.endgame_blocker 查询（规则文本归 Owner）→ Composition Root 接线 → clock blocked 门控（封锁优先于 amount 校验）；⑤genesis 前置检查（character.snapshot 查询）保证重复开局零 RNG 消耗；⑥迁移期实现策略：模块 Handler 直接包装旧纯函数（generateWorld/reincarnate/calculateInitialLifespan）+ BusRandomSource 桥接 RNG——行为零漂移，物理搬移留切片 5。
- 2026-09-04：启动模块化事件架构重构。完成切片 1 架构盘点：全量 import 依赖图、State Ownership Matrix、RNG 消耗序、基线五项验证全部实测记录（见上表）。旧 `docs/ARCHITECTURE.md` / `DEVELOPMENT_STATUS.md` / `TESTING.md` 已被人工删除废弃，本文件为重建的唯一状态源；新 ARCHITECTURE.md 将在切片 7 按最终代码重建。
- 2026-09-03：v0.15 交付（587→603 tests）；文档治理三模板落地并统一状态源（43a4397）；v0.16 规划完成。历史细节见 git log 与版本规格。
