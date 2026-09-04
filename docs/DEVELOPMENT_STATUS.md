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

> 最后更新：2026-09-04 12:20（Asia/Shanghai）
> 状态：进行中
> 当前切片：4 已完成并提交（主人 09-04 12:20 审核通过）；下一步切片 5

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
| 2 | 测试结构精简 | 统一 RNG/Life/Event fixtures，收缩历史与重复测试样板 | 已完成 | 见下方切片 2 记录 | 297e7cd |
| 3 | Simulator Check | 增加结构化 Check Result、commit/balance 档位和失败退出码 | 已完成 | SimulationCheck 32/32 + SimulationValidation 17/17 + commit/balance 实跑 + 退出码实测（当时口径） | 41fcfae |
| 4 | 统计迁移与复现 | 将慢速统计迁入 Simulator，并提供注册式 scan/trace | 已完成 | 三投胎文件 + CharacterGenesis 30/30 + SimulationCheck 37/37 + SimulationValidation 25/25 + genesis balance 十万局 28 项全过 + scan→trace 实测 |  |
| 5 | CLI 与最终验收 | 统一模拟入口，执行规模、性能与覆盖复核 | 待开始 | 全量 `npm run verify` |  |

**切片 2 执行记录（2026-09-03）**

- 新增统一 fixture：`src/testing/stubRng.ts`（StubRng：预置序列 + next/int/chance 分计数 + consumed）、`lifeFixtures.ts`（fixedLife）、`lifeEventFixtures.ts`（testEvent / testOutcomeEvent / testOutcome / testPool / triggeredIds）；`modifierFixtures.ts` 扩展 createFlatMultiplierModifiers。四个文件均带自测（共 13 项）。
- 消除重复：桩 RNG 本地副本 7 → 0；fixedLife 逐字重复定义 4 → 0；triggeredIds 本地实现 4 → 0；事件池/事件构造 helper 4 文件 → 共享；平铺倍率 modifiers 内联 3 处 → 1；`createInitialState({world,80,seed,innate})` 样板 ~24 处 → `createTestGameState`（残留 12 处 = GameState.test.ts 契约本体 10 + resources 配置注入契约 2）。
- 删除历史迁移重复断言 6 项：domain-mapping 的节点链 / stages / 初始境界 / 初始 resources / 凡人突破（5 项，由 cultivation.test.ts、createNewGame.test.ts、GameState.test.ts、GameEngine.breakthrough.test.ts 覆盖，stages 的 name 字段锁已补入 cultivation.test.ts）+ GameEngine.resources 真气初始化引用隔离（GameState.test.ts 同名覆盖）。
- 修复弱化断言：GameEngine.endgame 的 TERMINAL_ONLY_POOLS 曾按 "terminal" 过滤（v0.8 中文化后为空数组，零 RNG 断言平凡通过），修正为「终局」并验证行为通过（池条件在 chance roll 前短路）。
- 保留并说明：BreakthroughSystem.test.ts 的 CountingRng 是包装真实 SeededRandom 的计数装饰器（透传语义，非预置序列），不属于重复；validateLifeEventPools 的 poolWith/branchedEvent 是错误消息固定 ID 锚；reincarnation 两个整数桩语义独立。
- 规模：测试非空行 8349 → 8062（−287）；git 已跟踪测试文件 −416 净行；测试文件 57 → 61（+4 自测文件）、测试 603 → 610（+13 自测 −6 重复删除）；无生产代码改动、无 skip/any/Math.random/Date.now。
- 定向测试（逐文件全绿）：weightedPick / attributeCheck / evaluateCondition / TickResolver(28) / LifeEventScheduler(19) / LifeEventResolver(14) / validateLifeEventPools(9) / data-life-events(20) / EffectResolver(10) / GameEngine.resources(13) / GameEngine.modifiers(6) / GameEngine.endgame(14) / GameEngine.test(9) / runLifeSimulation(7) / aggregateCharacterAttributes(18) / createNewGame+FullLifeScenario(25) / domain-mapping(16) / cultivation(4) / src/testing(24)。
- 验证：`npm run typecheck` Passed；`npm run verify` Passed（61 文件 610 tests + 架构检查 + 双区 diff）。
- 已提交 `297e7cd`（28 文件 +576/−700，主人 2026-09-03 17:25 审核通过；本行 hash 回填随切片 3 提交）。

**切片 3 执行记录（2026-09-03）**

- 新增 Contract：`SimulationCheckResult / SimulationCheckReport / SimulationCheckProfile`（src/simulator/validation/SimulationCheckTypes.ts）；`passed` 仅由 `passedFromChecks` 派生；`CHECK_PROFILE_DEFAULTS` 集中声明 commit=200 局 / balance=10000 局及默认 seed。
- 新增检查器 `SimulationChecks.ts`：`checkFullLifeResult` 纯函数（失败注入稳定产生 failed、不抛异常）+ `runSimulationCheck`。规则全部读生产表（CULTIVATION_CONFIG 可达节点 / RESOURCE_CONFIG 上下限 / TECHNIQUE_TABLE 五行映射 / FULL_LIFE_DEATH_CAUSES），零硬编码复制。
- commit 档检查（14 组）：total 守恒；五路 NumericSummary（count=总、有限、min≤avg≤max、avg≈sum/count，容差 1e-9）；deathCause / finalRealm / finalTechnique 计数守恒 + rate≈count/total ∈ [0,1] + 键合法性（可达节点 / 死因全集 / 功法表 ∪ "null"）；resources 键 = RESOURCE_IDS 且每项 min/max 不越配置上下限；eventTotals / outcomeTotals 全部非负安全整数。
- balance 档追加（4 组）：realmByElement 五行组守恒 + 组内 rate 分母=组人数；techniqueByMainRoot ↔ finalTechnique 逐功法交叉一致 + 非 null 功法 = 主灵根映射；finalExpByTechnique runs/totalExp/averageExp 三向一致（含 finalExp.sum 交叉）；outcomeTotals ≤ eventTotals 逐键上界。
- CLI：`simulate:check -- --profile commit|balance [--runs] [--seed]`；默认 profile=commit；stdout 完整 JSON 先于退出判定；`process.exitCode`（非 exit()）保证不截断；通过 0 / 检查失败 1 / 参数与程序错误 2（stderr）。未并入 verify（切片 5 整合）。
- 确定性契约：同 profile+runs+seed 两次报告逐字节一致（测试锁定，小 runs 验证；正式 balance 命令不重复万局）。
- 测试：+32 项（SimulationChecks.test.ts 22 + CLI 测试 14 项含 4 项旧有）；610 → 642 tests / 62 文件。
- 验证：typecheck Passed；`npm test -- SimulationCheck` Passed（22/22）；`simulate:check --profile commit --runs 20 --seed check-smoke` Passed（退出码 0，JSON 完整）；失败退出码实测 Passed（scratch-check-fail.ts 内存注入 total+1 ⇒ JSON 完整输出 + 退出码 1 + stderr 干净，仅 total failed 精确定位）；非法 profile 实测退出码 2 + stderr 报错；`npm run verify` Passed。
- 未提交（待主人审核）；scratch-check-fail.ts 按 scratch 约定忽略不提交。

**切片 3 返工记录（2026-09-04，验收漏检修复）**

- 验收暴露两类漏检：①安全整数防线只查 `Number.isFinite`（小数 sum 同步修正 average 可静默通过）；②交叉维度缺结构层检查（外层五行组缺失/多出、内层非法键 count=0/runs=0 均可漏过）。
- 修复一（安全整数）：`checkNumericSummary` 加固——count 非负安全整数；sum/min/max 必须安全整数（NaN/Infinity/小数全失败）；average 允许小数但须有限且 ≈ sum/count；min ≤ average ≤ max；字段正负范围（五路固定统计 sum/min 非负，resources 显式 allowNegativeValues=true 放行声望下限）。finalExpByTechnique：runs/totalExp 非负安全整数、averageExp 有限且与 totalExp/runs 一致。
- 修复二（交叉维度结构）：新增 `realmByElement.groups` / `techniqueByMainRoot.groups`（外层键恰好=五行全集，缺组与多组均失败）；`realmByElement.keys`（内层境界键 ⊆ 可达节点，count=0 也失败）；`techniqueByMainRoot.keys`（内层功法键仅本灵根映射或无功法，count=0 也失败，计数非负安全整数）；`finalExpByTechnique.keys`（键 ⊆ 功法表 ∪ 无功法，runs=0 也失败）；`finalExpByTechnique.consistency` 升级为与 finalTechnique 逐键局数双向一致（不只校验总和）。
- 原「映射错位」用例的检查 ID 由 consistency 迁移至 keys（同一违规仍被抓，分类更精确），未删除或弱化任何既有检查。
- 回归测试 +10 项（小数 sum / NaN / Infinity / 负 min / 小数 totalExp / 删空组 / 多外层键 / 非法功法 count=0 / 非法境界 count=0 / 未知功法 runs=0 / 逐键局数错位）：642 → 652 tests。
- 复验：`npm test -- SimulationCheck` 32/32、`SimulationValidation` 17/17、typecheck 0、commit 档冒烟（runs=20 seed=check-rework）退出码 0 且 19 项检查全过、正式 balance 万局实跑退出码 0 且 28 项检查全过（约 12 秒）、`npm run verify` 全绿。

**切片 4 执行记录（2026-09-04）**

- 统计迁移：删除三个投胎测试文件中的 4 个大循环断言（baziGenerator 10k ×1、affinity 100k ×1、reincarnation.sanity 100k ×2），职责迁入 character-genesis 检查器；单元测试保留全部精确枚举 / 公式 / 确定性 / 不可变断言（五虎遁 / 五鼠遁、六十甲子唯一性与阴阳配对、手写八字亲和度精确值、亲和度总和公式、权重表解析式守恒、CyclingIntegerRng 精确均值、deterministic replay、immutable）。
- 迁移覆盖表：
  - 批量四柱结构合法 → `baziStructure.valid`（commit/balance 均查；balance 100k）→ CharacterGenesisChecks.test.ts
  - 亲和度均值 ≈330 → `affinity.average`（balance）+ `affinityTotal.constant`（commit 逐局恒 1650）→ 同上
  - 主灵根 / 四柱地支五行 ≈20% → `mainRoot.distribution` / `branchElement.distribution`（balance）→ 同上
  - SeededRandom.int(5,15) 均值 10 → `attributes.average`（属性 = int(5,15) 基值 + 五行修正，均衡下修正期望 0 的等价验证）→ 同上
- 新增 Contract（Simulator 侧）：Check 联合类型扩展 `SimulationCheckTarget` + `FullLifeCheckReport / CharacterGenesisCheckReport`（target 判别）；`CHECK_THRESHOLDS` 集中声明分布容差；档位默认按 target 分层（genesis commit 2000 / balance 100000）。`CharacterGenesisSample` 最小扩展 `bazi`（生产 innate.bazi 直接投影，零额外 RNG）；`FullLifeSample` 最小扩展 `resourceEvents`（dispatch 事件流只读 ledger）。
- 新增检查：eventTotals / outcomeTotals 键合法性（生产 LIFE_EVENT_POOLS 派生全集，非法键 count=0 也失败）；按局资源守恒（after=before+appliedDelta、链衔接、终态一致、无事件=初值；初值与上下限读生产 RESOURCE_CONFIG；聚合器内嵌观测，checkedRuns/violationCount/violations 截断 16 条）。genesis 域规则修正两处真实域假设：亲和度为 0.5 步进小数（allowFractionalValues）、先天属性与体质分组键可为负（int(5,15)+五行修正域）。
- 新增注册式 scan/trace：`SCAN_CRITERIA` 白名单（full-life.no-technique / character-genesis.invalid-bazi-structure；判别式映射类型，字面量索引可收窄），`runSimulationScan`（达到 limit 提前停止、limit=0 不扫描、unknown criterion 报错、runs/limit 安全整数校验、match 携带 runIndex/derivedSeed/精简投影/trace 参数）+ `runSimulationTrace`（deriveSimulationSeed + 复用生产 Scenario，双场景）；`collectNoTechniqueAnomalies` 改为注册表兼容包装，不维护第二套扫描循环。CLI 入口扩展 scan/trace 模式与 check --target（默认 target=full-life 保持切片 3 兼容；scripts 重排留给切片 5）。
- 新增 `baziStructure.ts`（Simulator 侧只读结构校验，复用生产 deriveMonthPillar/deriveHourPillar/SIXTY_JIAZI，不复制公式）与 `CheckPrimitives.ts`（两套检查器共享原语）。
- 测试：652 → 700（+50 新增 −4 慢循环删除）；新文件 SimulationScan.test.ts 15 项、CharacterGenesisChecks.test.ts 15 项；SimulationChecks +5（事件键 / 资源守恒失败路径与零误报）；CLI +8（scan/trace 解析与执行、双 target check、默认 target 兼容）；聚合器两文件 +7（八字投影统计、注入非法八字、资源 ledger 违规与截断）。
- 性能（实测）：全量 Vitest wall 8.59s（基线 worktree@41fcfae，652 tests）→ 3.76s（700 tests；紧随 verify 连跑复测 6.86s）；三投胎文件单跑 1.75/1.99/1.74s → 1.23/0.98/1.01s（均含 ~0.9s vitest 启动）。
- 验证：typecheck 0；六组定向测试全绿（baziGenerator 27 / affinity 13 / reincarnation.sanity 3 / CharacterGenesis 30 / SimulationCheck 37 / SimulationValidation 25）；genesis balance 十万局实跑 28 项全过退出码 0；full-life commit 22 项 / balance 万局 31 项全过退出码 0（实跑 2.98s）；scan 冒烟（genesis 5000 局零命中 + full-life 万局 4 命中 runIndex 1214/1436/5346/7648）逐条 trace 复现相等（deathAge 72/77/73/81 与 v0.15 归档吻合）；`npm run verify` 全绿；`git diff --check` 干净。

**当前下一步**

- 切片 5「CLI 与最终验收」：统一模拟入口（check/scan/trace 并入正式 scripts 与 verify 管线的整合决策），执行规模、性能与覆盖复核。

---

## Latest Development

> 最新任务放在最上方。

### 2026-09-03 - v0.16 筑基境界曲线与资源平衡版本规划

Status: Completed

Changes:
- 完成 `docs/development/specs/v0.16-realm-expansion.md` 的可执行规划：修正 `requiredExp` 的节点语义，将候选曲线改为炼气大圆满跨境阈值 1600、筑基内部 2200/3500/5500，新顶点保持 `requiredExp: null`，不预置金丹空钩子。
- 用生产 full-life 场景完成不落盘参数探针：候选境界曲线万局筑基到达率 27.55%；声望 `+12/+3` 候选在 5000 局中将平均值 70.258 降至 53.7452、封顶率 43.42% 降至 15.92%。
- 调整实施依赖：资源内容先于最终境界曲线定稿，避免同道指点修为产出使已验收曲线失效；定义 4 个独立提交切片、量化门槛、回滚条件与最终验证矩阵。

Contracts:
- No public contract changes.（本次只修改规划文档）
- 规划确认 v0.16 预期复用现有 `CultivationConfig` / 突破 Command/Event / `resource.changed` Ownership；若实现需要新 Contract，必须停止切片重新评审。

Tests:
- 不适用（无生产代码改动）。

Validation:
- `npm run simulate:balance -- --runs 10000 --seed technique-v015`: Passed（规划基线；finalExp avg 1369.9469、炼气大圆满 64.05%、声望 avg 70.4115）。
- 生产引擎进程内候选配置探针：Passed（境界 10000 局；声望 5000 局；未修改仓库数据）。
- `typecheck` / `unit`: Not Run（纯文档规划，无代码路径变化）。

Files:
- `docs/development/specs/v0.16-realm-expansion.md`
- `docs/DEVELOPMENT_STATUS.md`

Remaining:
- 前置任务「测试精简与 Simulator 验证增强」切片 2–5 尚未完成；v0.16 不得提前启动实现。

Notes:
- 规格中的探针数据仅用于候选值筛选，正式交付必须重新运行固定 seed 验收并以最终配置为准。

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
- 切片 2 已完成并提交 297e7cd：新增 stubRng / lifeFixtures / lifeEventFixtures 三个统一 fixture + modifierFixtures 扩展（含 13 项自测）；消除桩 RNG×7、fixedLife×4、triggeredIds×4、事件池构造×4 文件、平铺倍率×3 的重复；样板 createInitialState ~24 处收敛到 createTestGameState；删除 6 项历史迁移重复断言；修复 endgame "terminal"→「终局」过滤残留弱化断言。
- 切片 3 已完成：新增 Simulator Check Contract（SimulationCheckResult/Report/Profile + CHECK_PROFILE_DEFAULTS）与纯函数检查器 checkFullLifeResult；commit（14 组结构/守恒/边界/键合法性）与 balance（追加 4 组跨维度一致性）两档；`simulate:check` CLI（通过 0 / 失败 1 / 参数错误 2，stdout JSON 完整先行，process.exitCode 不截断）。详见 In Progress 切片 3 执行记录。
- 切片 3 返工（2026-09-04）：验收发现安全整数与交叉维度结构两类漏检，已修复——NumericSummary 全面安全整数化（小数/NaN/Infinity 静默漂移堵死）、finalExpByTechnique runs/totalExp 安全整数 + 逐键局数双向交叉、realmByElement/techniqueByMainRoot 外层五行组精确匹配与内层键合法性（非法键 count=0/runs=0 也失败）；回归测试 +10，642 → 652 tests，详见 In Progress 返工记录。

Contracts:
- 新增 Simulator 侧 Contract：`SimulationCheckResult / SimulationCheckReport / SimulationCheckProfile / CHECK_PROFILE_DEFAULTS / passedFromChecks / checkFullLifeResult / runSimulationCheck / resolveSimulationExitCode`（src/simulator/validation/，不属游戏公共层）。
- 游戏公共 Contract 未变化（GameState / Command / DomainEvent / Save Schema / 生产表与 RNG 调用零改动）。

Tests:
- 603 → 652 → 700 tests（切片 2 净 +7；切片 3 +32 + 返工 +10；切片 4 +50 新增 −4 慢循环删除）；无 skip/todo/any/弱化断言；现有 golden/balance/anomalies 行为回归测试通过。

Validation:
- `typecheck`: Passed
- `unit`（npm test，642 tests / 62 文件）: Passed
- `simulation:check --profile commit --runs 20 --seed check-smoke`: Passed（退出码 0）
- 失败退出码实测（scratch 内存注入）: Passed（JSON 完整 + 退出码 1）；非法 profile 退出码 2 + stderr
- `simulate:check --profile balance` 万局实跑（09-04 返工复验）: Passed（退出码 0，28 项检查全过，约 12 秒）
- 09-04 返工复验: `npm test -- SimulationCheck` 32/32、`SimulationValidation` 17/17、commit 冒烟（seed=check-rework）退出码 0、`npm run verify` Passed
- `simulate:golden/balance/anomalies`: Not Run（本切片未触碰 RNG/数值，金标无需重采）
- `build`: Not Run（项目无 build script，CLI 用 tsx 直跑）
- `verify:architecture` / `verify:diff`: Passed（含于 npm run verify）

Remaining:
- 切片 5 CLI 与最终验收（含 check/scan/trace 并入正式 scripts 与 verify 管线的整合决策、npm scripts 重排与 CLI 总入口；切片 4 提交 hash 随本切片回填）。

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
- ~~慢速统计测试~~（已解决，切片 4）：三个投胎统计文件大循环已迁入 character-genesis 检查器，全量测试 8.59s → 3.76s。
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
2. v0.16「筑基境界曲线与资源平衡复核」：可执行规格已备（docs/development/specs/v0.16-realm-expansion.md）；前置任务收口后按 4 个切片启动，资源平衡先于最终曲线定稿。
3. 存档系统：SaveFile 版本化 + runtime validation + Save/Load 测试。
4. UI 层启动时先补 verify:architecture 的 ui/ 规则与 E2E 策略（见 TESTING.md 暂缺项）。
