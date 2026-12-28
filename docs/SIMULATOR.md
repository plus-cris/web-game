# 模拟器使用指南

> 本文是 Simulator 的**用法**说明：入口、参数、退出码、seed 机制与推荐工作流。
> 架构规范见 `docs/ARCHITECTURE.md`；测试策略见 `docs/TESTING.md`；当前进度见 `docs/DEVELOPMENT_STATUS.md`。
> 性能数字为 2026-09-04 实测（Apple Silicon），机器与负载不同会有浮动，仅供量级参考。

---

## 0. 定位

Simulator 是**复用生产引擎**的观测与验证工具，不是第二套规则实现：

- 完整人生经 `RuntimeGame` 调用生产 `GameRuntime`；角色生成场景复用 Rebirth / World 公开生成 API；
- 检查器读生产表（`CULTIVATION_CONFIG` / `RESOURCE_CONFIG` / `TECHNIQUE_TABLE` / `LIFE_EVENT_POOLS`）派生合法全集，零硬编码复制；
- 确定性契约：同 master seed + runIndex ⇒ 逐字节相同的单局结果。

---

## 1. 快速开始

```bash
# 日常提交门禁（typecheck + 全量测试 + 架构检查 + 双目标 commit Check + 双区 diff）
npm run verify

# 快速冒烟：结构检查，秒级（full-life 200 局 / character-genesis 2000 局）
npm run simulate:check

# 平衡复核：万局 / 十万局（full-life ~3s / character-genesis ~1.4s）
npm run simulate:check -- --profile balance
npm run simulate:check -- --target character-genesis --profile balance

# 调查异常局：扫描定位 → 单局精确复现
npm run simulate:scan -- --criterion full-life.no-technique --runs 10000
npm run simulate:trace -- --scenario full-life --run-index 1214 --seed technique-v015
```

verify 门禁自切片 5 起包含 **双目标 commit Check**（`npm run verify:simulation`：full-life + character-genesis 各跑 commit 档，输出精简 JSON 摘要，任一失败退出码 1）；scan / trace 是调查工具，**不自动进入 verify**。balance 档（万局 / 十万局）属显式平衡验收，也不在日常门禁之列。

---

## 2. 入口一：统计报告器 `npm run simulate`

人类可读的分布 / 汇总报告，用于看数据长什么样。

```bash
npm run simulate                  # 默认场景 character-genesis
npm run simulate -- full-life
npm run simulate -- character-genesis --runs 5000 --seed my-seed
```

| 场景 | 默认 runs | 默认 seed |
|---|---|---|
| `character-genesis` | 10 000 | `character-genesis-v1` |
| `full-life` | 1 000 | `full-life-v1` |

参数：`--runs N`、`--seed S`；未知场景名报错。入口 `src/simulate.ts`，格式化在 `src/simulator/cli.ts`。

## 3. 入口二：调试演示 `npm run demo`

跑一段 10 岁 → 寿终的人生，按事件池分组输出（`src/demo.ts`）。演示用配置锁定 26 岁寿元，输出稳定可 diff。console 文案只存在于本文件，引擎层不负责任何 UI 文案。

---

## 4. 入口三：验证工具 `validate-simulation.ts`

**统一入口**：`npx tsx src/validate-simulation.ts <mode> [flags]`（npm 别名：`simulate:golden` / `simulate:balance` / `simulate:anomalies` / `simulate:check` / `simulate:scan` / `simulate:trace`）。

六个模式，输出均为**纯数据 JSON**（stdout，pretty-print）：

### 4.1 golden — 金标快照

```bash
npx tsx src/validate-simulation.ts golden [--runs N] [--seed S] [--life-seed N]
```

默认：runs=200、master seed=`v011-baseline`、lifeSeed=314159。产出可 diff 的聚合快照（`kind: "golden"`）。规则 / 数值改动导致预期漂移时，先跑它确认漂移范围，金标断言更新走测试流程。

### 4.2 balance — 平衡统计

```bash
npx tsx src/validate-simulation.ts balance [--runs N] [--seed S]
```

默认：runs=10 000、seed=`technique-v015`。产出完整 full-life 聚合报告（`kind: "balance"`），无判定、只有数据。

### 4.3 anomalies — 异常样本搜索

```bash
npx tsx src/validate-simulation.ts anomalies [--runs N] [--seed S] [--limit N]
```

默认：runs=10 000、seed=`technique-v015`、limit=8。搜索一生未获功法的样本（`kind: "anomalies"`，兼容旧返回形状；内部已是注册式 scan 的包装）。达到 limit 提前停止。

### 4.4 check — 结构化检查（可判定通过 / 失败）

```bash
npx tsx src/validate-simulation.ts check [--target T] [--profile P] [--runs N] [--seed S]
```

- `--target`：`full-life`（默认）| `character-genesis`
- `--profile`：`commit`（默认）| `balance`

档位默认值集中在 `CHECK_PROFILE_DEFAULTS`（唯一来源）：

| target | 档 | runs | seed | 检查项数 |
|---|---|---|---|---|
| full-life | commit | 200 | `check-commit-v1` | 22 |
| full-life | balance | 10 000 | `technique-v015` | 31 |
| character-genesis | commit | 2 000 | `genesis-check-commit-v1` | 34 |
| character-genesis | balance | 100 000 | `genesis-check-balance-v1` | 38 |

- commit 档：结构 / 守恒 / 键合法性 / 逐局不变式（小规模即可判定）；
- balance 档 = commit 超集 + 跨维度一致性与分布统计（**分布检查需要档位默认样本量**，如 20%±0.01 需十万局，小 runs 下失败是统计事实不是 bug）；
- 检查失败 = 结构化 `failed` 结果（`kind: "check"`, `passed: false`），不抛异常；非法参数（runs=0 等）走异常路径退出码 2；
- 同 target + profile + runs + seed ⇒ 逐字节一致的报告。

### 4.5 scan — 注册式异常扫描

```bash
npm run simulate:scan -- --criterion <id> [--runs N] [--seed S] [--limit N]
```

默认：runs=10 000、seed=`technique-v015`、limit=8。`--criterion` 必填，**只接受注册表白名单**（不支持表达式 / 脚本条件）：

| criterionId | 场景 | 含义 | 生产链典型表现 |
|---|---|---|---|
| `full-life.no-technique` | full-life | 一生未获任何主修功法 | ~4 局 / 万局（云游老道长尾，正常现象） |
| `character-genesis.invalid-bazi-structure` | character-genesis | 八字结构非法（∉六十甲子 / 五虎遁 / 五鼠遁不符） | 恒 0（防御性观测） |

报告（`kind: "scan"`）含 `requestedRuns / scannedRuns / limit / matches`；每条 match 携带 `runIndex`、`derivedSeed`、精简命中投影和**可直接交给 trace 的参数**。达到 limit 提前停止；`limit=0` 不扫描。

### 4.6 trace — 单局精确复现

```bash
npm run simulate:trace -- --scenario <id> --run-index N [--seed S]
```

- `--scenario`：`full-life` | `character-genesis`（必填，白名单外报错）
- `--run-index`：非负整数，必填
- `--seed`：master seed，默认 `technique-v015`

输出（`kind: "trace"`）：`masterSeed / runIndex / derivedSeed / sample`（生产 Scenario 生成的完整单局样本）。scan 的任一 match 的 trace 参数可逐字段复现该局。

### 4.7 verify:simulation — 双目标 commit Check 门禁

```bash
npm run verify:simulation
```

对 full-life 与 character-genesis 各跑一次 **commit 档** Check（runs / seed 全部来自 `CHECK_PROFILE_DEFAULTS`，不复制数值），输出精简 JSON 摘要（`kind: "verify-simulation"`，每目标只有 `target / profile / runs / seed / passed / failedCheckIds` 六个字段）。已并入 `npm run verify`（在架构检查之后、diff 检查之前执行）；两目标全部通过退出码 0，任一失败退出码 1，程序错误退出码 2。scan / trace 不自动进入 verify。

---

## 5. 退出码约定（validate-simulation.ts）

| 退出码 | 含义 |
|---|---|
| 0 | 正常输出（含 check 检查通过） |
| 1 | check 检查失败（stdout 先完整落盘 JSON，再标记退出码） |
| 2 | 参数 / 程序错误（错误信息进 stderr） |

实现用 `process.exitCode`（非 `process.exit()`），保证 stdout 不被截断。

---

## 6. Seed 机制

- 每局种子：`deriveSimulationSeed(masterSeed, runIndex)`（`src/simulator/core/seed.ts`）——FNV-1a 哈希 master seed + runIndex 的可逆 32 位置换，同 master 下 runIndex 一一映射不撞车；
- runIndex 合法域：`0 ≤ runIndex < 2^32`（`MAX_SIMULATION_RUNS`），越界 RangeError；
- **复现口径**：拿 scan 命中的 `runIndex + masterSeed`（或 `derivedSeed`）即可在 trace 中得到完全相同的局；改 `--runs` 不影响已有局的种子（种子只依赖 runIndex，不依赖总runs）。

---

## 7. 编程 API 一览

| 能力 | 函数 | 模块 |
|---|---|---|
| 跑统计模拟 | `runFullLifeSimulation` / `runCharacterGenesisSimulation` | `src/simulator/cli.ts` |
| 跑检查报告 | `runSimulationCheck`（按 target 分发） | `src/simulator/validation/SimulationChecks.ts` |
| 双目标 commit 门禁 | `runSimulationGate` / `runVerifySimulationCli` | `src/simulator/validation/SimulationGate.ts` |
| 纯函数检查 | `checkFullLifeResult` / `checkCharacterGenesisResult` | 同上 / `CharacterGenesisChecks.ts` |
| 扫描 / 复现 | `runSimulationScan` / `runSimulationTrace` / `SCAN_CRITERIA` | `SimulationScan.ts` |
| golden / balance / anomalies | `collectGoldenValidation` / `collectBalanceValidation` / `collectNoTechniqueAnomalies` | `SimulationValidation.ts` |
| 生产场景 | `fullLifeScenario` / `characterGenesisScenario` / `runLifeSimulation` | `src/simulator/scenarios/` |
| 聚合器 | `fullLifeAggregator` / `characterGenesisAggregator` | 同上 |
| 种子派生 | `deriveSimulationSeed` | `src/simulator/core/seed.ts` |
| 通用执行器 | `runSimulation`（scenario + aggregator + seed） | `src/simulator/core/SimulationRunner.ts` |

新增扫描判据：在 `SCAN_CRITERIA` 注册（criterionId / scenarioId / description / matches / projectMatch），CLI 白名单自动收窄——禁止运行时注入或表达式条件。

---

## 8. 推荐工作流

| 场景 | 做法 |
|---|---|
| 日常提交 | `npm run verify` |
| 改动后快速确认没破坏结构 | check commit 档（双 target 各跑一次，秒级） |
| 数值 / 规则调参验收 | check balance 档（固定档位默认 seed，结果可横向对比） |
| 疑似统计异常（分布偏移、罕见局） | scan 定位 runIndex → trace 单局复现 → 逐事件分析 |
| 预期内的金标漂移 | golden 快照对比 → 更新测试断言（走正常代码流程） |
| 看分布长什么样 | `npm run simulate -- full-life --runs 10000` |

固定验收 seed 参考：full-life 万局 `technique-v015`；character-genesis 十万局 `genesis-check-balance-v1`；金标 `v011-baseline` + lifeSeed `314159`。

## 时间单位（2026-09-24）

生产时钟为 4 Tick / 月、48 Tick / 年。`runLifeSimulation.years` 与完整人生 `maxYears` 仍以年为单位，通过 Core 公开的 `TICKS_PER_YEAR` 换算后交给同一个 Runtime；完整人生策略仍每年尝试一次突破。Runtime 在每年内执行 12 次月度事件，冷却按月，单次收益不变；完整人生的总事件数、随机消耗和修为已改变，旧年度平衡数字仅供历史对照。恢复输入时间为累计 ticks，事件历史为 lastTriggeredMonth。
