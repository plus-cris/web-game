# Simulation Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立驱动真实游戏逻辑、支持流式聚合与确定性复现的通用模拟基础设施，并以投胎作为首个 Scenario。

**Architecture:** `core` 只负责逐 run 派生独立 seed、调用泛型 Scenario、将 Sample 流式交给 Aggregator 并返回纯数据 Report。投胎 Scenario 只构造 `SeededRandom` 并调用生产 `reincarnate()`；业务分布统计全部留在 Character Genesis Aggregator。

**Tech Stack:** TypeScript strict、Vitest、npm、现有 `SeededRandom` / `GameEngine` / 投胎系统。

**Spec:** 当前会话中用户提供的《Simulation Module》完整规格（2026-09-01）。

## Global Constraints

- Simulator 只能依赖 Engine / Domain / Data，Engine 不得反向依赖 Simulator。
- 不复制投胎、事件、修为、战斗等生产规则。
- 每个 Monte Carlo run 使用独立派生 seed；相同 master seed/config/runs 必须得到相同 `report.result`。
- Runner 默认流式聚合，不保存全部 samples；run 失败时 fail fast。
- 单线程，不引入统计、CLI、并行或 UI 依赖。
- 所有新增行为遵循测试先行；最终执行全量 `npm test` 与 `npm run typecheck`。

---

### Task 1: 迁移旧人生模拟 helper

**Files:**
- Create: `src/simulator/scenarios/life/runLifeSimulation.ts`
- Create: `src/simulator/scenarios/life/runLifeSimulation.test.ts`
- Modify: `src/demo.ts`
- Delete: `src/simulator/SimulationRunner.ts`
- Delete: `src/simulator/SimulationRunner.test.ts`

**Interfaces:**
- Produces: `runLifeSimulation(options: LifeSimulationOptions): LifeSimulationResult`

- [ ] 移动现有测试并改用 `runLifeSimulation` 名称。
- [ ] 移动现有真实 `GameEngine` 驱动逻辑，不改变行为。
- [ ] 更新 demo import，运行迁移后的定向测试。

### Task 2: Simulator Core

**Files:**
- Create: `src/simulator/core/SimulationTypes.ts`
- Create: `src/simulator/core/seed.ts`
- Create: `src/simulator/core/seed.test.ts`
- Create: `src/simulator/core/SimulationRunner.ts`
- Create: `src/simulator/core/SimulationRunner.test.ts`

**Interfaces:**

```ts
interface SimulationRunContext { readonly runIndex: number; readonly seed: number }
interface SimulationScenario<TConfig, TSample> {
  readonly id: string
  run(context: SimulationRunContext, config: TConfig): TSample
}
interface SimulationAggregator<TSample, TResult> {
  create(): TResult
  add(state: TResult, sample: TSample, context: SimulationRunContext): void
  finalize?(state: TResult): TResult
}
interface SimulationReport<TResult> {
  scenarioId: string
  runs: number
  seed: string
  result: TResult
}
```

- [ ] 写 seed 稳定性、runIndex 唯一性和非法 index 失败测试并验证红灯。
- [ ] 实现 32 位确定性 hash/mix：`deriveSimulationSeed(masterSeed, runIndex): number`。
- [ ] 写 Runner 正确次数、完整报告确定性、不同 master seed、流式聚合、fail-fast、非法 runs、JSON 序列化测试并验证红灯。
- [ ] 实现 `runSimulation({ scenario, config, runs, seed, aggregator })`，循环内不建立 sample 数组。
- [ ] 运行 Core 定向测试至绿。

### Task 3: 轻量统计 primitives

**Files:**
- Create: `src/simulator/stats/Counter.ts`
- Create: `src/simulator/stats/Counter.test.ts`
- Create: `src/simulator/stats/NumericSummary.ts`
- Create: `src/simulator/stats/NumericSummary.test.ts`

**Interfaces:**
- Produces: `createCounter()`、`incrementCounter()`、`createNumericSummary()`、`addNumericValue()`。

- [ ] 写多 key 计数与 count/sum/min/max/average 增量测试并验证红灯。
- [ ] 用纯数据对象实现局部可变 accumulator，不引入统计库。
- [ ] 验证空 NumericSummary 也可 JSON 序列化。

### Task 4: Character Genesis Scenario 与 Aggregator

**Files:**
- Create: `src/simulator/scenarios/character-genesis/CharacterGenesisTypes.ts`
- Create: `src/simulator/scenarios/character-genesis/CharacterGenesisScenario.ts`
- Create: `src/simulator/scenarios/character-genesis/CharacterGenesisScenario.test.ts`
- Create: `src/simulator/scenarios/character-genesis/CharacterGenesisAggregator.ts`
- Create: `src/simulator/scenarios/character-genesis/CharacterGenesisAggregator.test.ts`

**Interfaces:**
- Consumes: `reincarnate(new SeededRandom(context.seed))`。
- Produces: `characterGenesisScenario`、`characterGenesisAggregator`、`CharacterGenesisSimulationResult`。

- [ ] 写 Scenario 与直接生产投胎结果一致、同 seed 相同 Sample、不同 seed 独立的失败测试。
- [ ] Scenario 仅投影生产结果为 `mainRootElement/grade/attributes/talents/sameElementCount`。
- [ ] 写 1000-run 集成测试：total、主元素、grade、gradeByElement、属性 count/min/average/max、talent、rates、JSON、确定性。
- [ ] 实现流式 Aggregator；只统计 Sample，不含任何八字/灵根/天赋阈值规则。

### Task 5: CLI / Debug Entrypoint

**Files:**
- Create: `src/simulator/cli.ts`
- Create: `src/simulator/cli.test.ts`
- Create: `src/simulate.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm run simulate -- character-genesis --runs 100000 --seed balance-v1 [--json]`。

- [ ] 写默认参数、显式参数、非法/未知参数和文本报告分区测试并验证红灯。
- [ ] 实现无依赖参数解析与文本格式化；入口单独测量 duration/runs-per-second。
- [ ] `--json` 只输出可序列化 `SimulationReport`，不写文件。

### Task 6: 验收与架构审查

**Files:**
- Review: `src/simulator/**`、`src/engine/**`、`package.json`

- [ ] 运行 `npm run simulate -- character-genesis --runs 100000 --seed balance-v1` 并记录统计输出，不调整游戏参数。
- [ ] 检查依赖方向、无业务规则复制、Runner 无投胎逻辑、默认无 samples 数组、无 `Math.random()`、无并行/worker。
- [ ] 运行 `npm test`、`npm run typecheck`、`git diff --check`。
