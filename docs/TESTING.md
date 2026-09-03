# TESTING.md

> 本文档定义修仙模拟器的测试策略。
> 测试目标不是追求 Coverage 数字，而是保证规则正确、模块可对接、随机系统可验证、长期模拟不产生非法状态。

---

# 1. Test Pyramid（当前实际）

```text
Colocated Unit / Module Test（*.test.ts 与源码同目录，vitest）
        ↓
Engine Integration Test（GameEngine.*.test.ts 全链路 dispatch）
        ↓
Golden Regression（SimulationValidation.test.ts：同 seed hash + 聚合）
        ↓
Simulation Validation（simulate:golden / balance / anomalies，万局级）
```

不同测试解决不同问题，不应互相替代。

当前不存在的层级：E2E（无 UI，Playwright 暂不引入）。UI 层启动后再定义 E2E 策略。

---

# 2. Unit Test

适合：纯函数、数学公式、属性计算、Condition 求值、Effect 结算、Validator。

实际例子：

```ts
// settleCultivationGain：max(1, round(base × bps / 10000)) 的边界
// calculateInitialLifespan：偏移 -5/0/+5、恰好一次 RNG 消耗
// weightedPick：0 权重非候选、边界抽取
// validateTechniqueTable：五行映射一致性、非法配置 RangeError
```

Unit Test 应：Fast / Deterministic / Independent。

本项目几乎全部规则都是纯函数（见 ARCHITECTURE.md §13），所以 Unit Test 是主力。

---

# 3. Module Test

验证单个 systems/ 模块的核心行为。实际例子：

```text
TickResolver：事件池按 order 顺序结算、终局终止、同 seed 重放一致
LifeEventResolver：条件过滤、冷却、Outcome 效果序固定（learn → add20）
BreakthroughSystem：phase 必成功、stage 概率、exp 不足拒绝且零 RNG 消耗
SeededRandom / RngState：mulberry32 确定性、状态同构
```

可以注入：RNG（new SeededRandom(固定种子)）、小型内容配置（自定义事件池 / 修炼配置 / 资源上下限）。

不过度 Mock——模块本身就是纯函数 + 注入，无需 mock 内部层。

---

# 4. Integration Test

验证真实模块之间的 Contract。实际主力是 GameEngine.*.test.ts：

```text
time.advance
↓
TimeSystem → time.advanced → applyEvent
↓
TickResolver 事件池调度 → LifeEventResolver → EffectResolver（倍率快照）
↓
cultivation.gained / resource.changed / technique.learned 落地
↓
cultivation.breakthrough 命令 → 突破事件流
```

Integration Test 不 Mock（引擎链路全真实，只注入固定 seed 与小型配置）。

重点验证：

```text
Contract Alignment（事件字段 ↔ applyEvent 落地）
State Ownership（只有 applyEvent 改状态）
终局封锁（死后命令 GAME_ALREADY_ENDED）
拒绝路径零 RNG 消耗（state.rng 原样）
immutable（deepFreeze 冻结输入不抛错）
```

---

# 5. Simulation Test

以下系统已用 Simulation 覆盖（src/simulator/）：

```text
投胎分布（character-genesis：八字 / 亲和度 / 寿元 / 世界参数）
完整一生（full-life：境界 / 突破 / 事件 / 资源 / 功法 / 死因）
万局平衡（balance：分布 / 均值 / 极值）
异常扫描（anomalies：按判据搜样本，runIndex + seed 可复现单局）
```

Simulation 不只测"会不会 crash"，更用于验证分布和系统性问题：

```text
大圆满率、finalExp 分布、寿元统计、事件触发频率、
功法习得分布、phase/stage 突破次数、资源均值曲线
```

---

# 6. Simulator Rules

Simulator 必须复用生产引擎。实际结构：

```text
createNewGame（生产投胎链）
+ runLifeSimulation / fullLifeScenario（生产命令序列驱动 GameEngine）
+ SimulationRunner / Counter / NumericSummary（Driver + Metrics）
```

禁止复制：投胎公式、事件选择、突破逻辑、修为增长、寿元结算。

anomalies 模式的判据（如 finalActiveTechniqueId === null）只读终局状态，不侵入规则。

---

# 7. Simulation Metrics

根据系统记录（full-life 聚合的实际字段）：

```text
finalRealm / stageBreakthroughs / phaseBreakthroughs / finalExp
naturalLifespan（均值 / 分布 / 极值）
eventTotals / outcomeTotals（事件与 Outcome 频率）
resources（资源终值）
finalTechnique / finalExpByTechnique / techniqueByMainRoot（v0.15 功法维度）
```

不要只看平均值——极端值和分布通常更容易暴露游戏问题
（案例：v0.15 "无功法 4 局" 曾被误归因为寿元不足，实测是云游老道 0.9^n 长尾，寿元全部正常）。

---

# 8. Simulation Invariants

长周期模拟必须主动检测非法状态。实际执行的守恒 / 因果不变式：

```text
exp 只增不减；突破后不清零
resource.changed 的 after 必须落在配置上下限内
life_event.outcome_resolved 恰好跟随 life_event.triggered
死亡后不再有非终局事件
同 seed 两次运行事件流逐字节一致（hash）
所有数值 Number.isSafeInteger
```

金标收缩原则（2ee5862 起）：不锁精确数值清单与整流 hash 断言的"全量样本"，
只保留关键因果 / 守恒不变式——精确值归单元测试，分布归 simulation。

---

# 9. RNG Tests

随机逻辑全部经可注入 RandomSource。测试用 `new SeededRandom(固定种子)`
（SeededRandom 本身即 deterministic，无需独立 Fake 类）。

测试内容应包括：

```text
Boundary Draw（weightedPick 权重边界、0 权重非候选）
Exact Threshold（概率判定命中 / 未命中分界）
Deterministic Replay（同 seed 同输入 → 逐字节一致，TickResolver 有专门用例）
RNG 消耗计数（如 calculateInitialLifespan 恰好一次 rng.int）
拒绝路径零消耗（breakthrough 拒绝时 rng 状态原样）
```

不依赖真实随机结果。

---

# 10. Regression Test

修 Bug 流程：

```text
Reproduce Bug
↓
Add Regression Test
↓
Confirm Test Fails
↓
Fix
↓
Confirm Test Passes
```

无法先写测试时，在任务记录中说明原因。不得通过删除旧测试解决 Regression。

实际案例：v0.15 万局"无功法 4 局"归因错误——结论修正靠的是 anomalies 模式复现样本（runIndex 可定位单局），而非猜测。归因类断言必须先跑数据再落笔。

---

# 11. Test Fixture

复杂对象使用 src/testing/ 统一 fixture：

```ts
// createTestGameState：合法默认 + 最小覆盖（v0.15 起标准入口）
// createTestWorld / modifierFixtures / characterFixtures / deepFreeze
const state = createTestGameState({ cultivation: { stage: "炼气", phase: "初期", exp: 900 } })
```

Fixture 提供 Valid Defaults / Easy Override / Minimal Required Setup。

避免每个 testcase 手写完整 GameState（流程优化后内联 acquired 已从 22 处降到 5 处）。

deepFreeze 用于验证实现不 mutate 输入。

---

# 12. Scenario Tests

当前未建 Scenario DSL。等效能力由两处承担：

```text
测试侧：fixture + 直接断言（见 §11）
模拟侧：simulator/scenarios（character-genesis / full-life，业务语义级）
```

若未来测试样板继续膨胀，再评估引入 fluent 断言层；不预先建设。

---

# 13. Contract Tests

跨模块公共结构的保护现状：

```text
Command / Event 类型     → TypeScript compile-time（DomainEvent 判别联合，exhaustive checking）
数据表结构              → satisfies + data/*.test.ts 逐字锁定（防内容数值意外漂移）
配置合法性              → validate* 构造期校验 + 各自 .test.ts
架构边界                → verify:architecture AST 检查（含 tooling/architectureRules.test.ts）
```

未引入 Zod（零运行时依赖）；存档系统落地时 Save Data 需要补 runtime schema validation。

---

# 14. Save / Load Tests

存档系统尚未实现，本节暂不适用。

落地时至少测试：

```text
Save Current State / Load Same State
Version Validation / Invalid Data Rejection
Migration / Missing Field Handling
RngState 随档恢复后可复现（AGENTS 确定性要求）
```

---

# 15. E2E

无 UI，暂无 E2E。当前"用户路径"由 CLI 承担：

```text
demo.ts（单局演示）/ simulate.ts（模拟入口）
```

UI 层（React，见 ARCHITECTURE.md §2 规划）启动后再引入 Playwright，只覆盖玩家关键路径。

---

# 16. Validation Pipeline

实际 scripts（npm，禁混用其他包管理器）：

```text
npm run typecheck            # tsc --noEmit
npm test                     # vitest run（603 tests / 57 文件）
npm run verify:architecture  # AST 架构检查
npm run verify:diff          # git diff --check（双区）
npm run verify               # 上述四项统一门禁
npm run simulate:golden      # 确定性回归快照（默认 seed=314159 + 200 局 v011-baseline）
npm run simulate:balance     # 万局平衡观察（默认 seed=technique-v015）
npm run simulate:anomalies   # 异常样本扫描（默认判据：无功法）
```

不存在的项：lint（未配置）、build（tsx 直跑，无产物）、e2e（见 §15）。

原则：

> 执行足以证明本次修改安全的最小合理测试集合。

涉及 RNG 消耗顺序 / 事件流的改动，除 verify 外必须重采或复核金标。

---

# 17. Suggested Test Scope

## Pure Formula Change

```text
related unit tests + typecheck
```

必要时 simulation（倍率类改动会影响分布）。

## Domain Feature

```text
unit + module + related integration + typecheck
```

## Command / Event Change

```text
module + integration + typecheck，检查所有 Consumer
```

事件字段变更必须核对 applyEvent 与 Simulator 聚合器两处 Consumer。

## RNG / Probability Change

```text
unit + deterministic tests + simulation + 金标重采评估
```

RNG 消耗顺序变化属规格内漂移，重采前必须先确认消耗顺序变化是预期行为。

## Engine Change（注入链 / 编排）

```text
unit + integration + simulation + npm run verify 全量
```

## Content Data Change（data/ 表）

```text
data 逐字锁定测试 + related integration + simulate:golden
```

平衡调整追加 simulate:balance 对照。

## Save Schema Change（未来）

```text
save/load tests + migration tests + integration + typecheck
```

---

# 18. Test Failure Handling

测试失败时先判断：

```text
Implementation Bug / Existing Regression / Old Test No Longer Valid /
Contract Change / Environment Issue（如沙箱内 tsx IPC 被拒）
```

不要第一反应修改测试。旧测试确实不再符合新规则时：

- 更新测试。
- 记录 Behavior Change。
- 检查是否 Breaking Change。

金标漂移的判定顺序：先查 RNG 消耗顺序是否预期改变，再查数值公式，最后才重采。

---

# 19. Forbidden Practices

禁止：

```text
test.skip / describe.skip / it.skip / .only    作为"解决问题"的方式
remove assertion / catch and ignore            制造假通过
lower threshold without reason
mock everything
```

如果因环境无法执行测试，明确记录 Not Run（如沙箱 IPC 限制时在沙箱外重跑，见 DEVELOPMENT_STATUS.md 的任务记录）。

---

# 20. Coverage

Coverage 是辅助指标，项目当前未配置覆盖率工具，不追踪百分比。

优先覆盖：

```text
Business Critical Paths（结算 / 突破 / 终局）
Boundaries（clamp 上下限、概率阈值、整数边界）
Failure Paths（拒绝路径零消耗、非法配置 fail fast）
State Transitions（applyEvent 全部 14 种事件）
Random Branches（权重边界）
Integration Contracts（引擎全链路）
```

不为 Coverage 百分比编写无意义测试。

---

# 21. Definition of Tested

某任务可以认为测试充分，当：

- 核心规则有测试。
- 关键失败路径有测试。
- 修改过的 Contract 有 Integration 保护。
- 随机逻辑可确定性复现。
- 长周期风险系统有 Simulation 验证。
- 实际运行结果已记录（DEVELOPMENT_STATUS.md Validation 段）。

统计性归因（"为什么出现 X 局异常"）必须先跑数据验证再落笔——
v0.15 交付报告的归因编造教训已写入流程规范。
