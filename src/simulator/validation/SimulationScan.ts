import type { Bazi } from "../../modules/character/index.ts"
import { deriveSimulationSeed, MAX_SIMULATION_RUNS } from "../core/seed.ts"
import { characterGenesisScenario } from "../scenarios/character-genesis/CharacterGenesisScenario.ts"
import type { CharacterGenesisSample } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import { describeBaziStructureProblems } from "../scenarios/character-genesis/baziStructure.ts"
import { fullLifeScenario } from "../scenarios/full-life/FullLifeScenario.ts"
import type { FullLifeSample } from "../scenarios/full-life/FullLifeTypes.ts"
import {
  assertNonNegativeSafeInteger,
  assertPositiveSafeInteger,
} from "./CheckPrimitives.ts"

/**
 * 注册式 Scan 与 Trace（切片 4）：白名单判据注册表 + 异常样本扫描 +
 * 单局精确复现。
 *
 * 安全边界：判据只能来自代码内注册表（criterionId 白名单），
 * 不接受 JavaScript 表达式、eval 或任何用户脚本条件。
 * 每个判据自带 scenarioId、predicate、精简 match 投影与描述；
 * scan 与 trace 只复用生产 Scenario，不复制投胎或人生循环。
 */

export type ScanScenarioId = "full-life" | "character-genesis"

/** full-life.no-technique 的命中投影（与原 collectNoTechniqueAnomalies 字段一致） */
export interface NoTechniqueMatchProjection {
  mainRootElement: string
  deathAge: number
  naturalLifespan: number
  finalExp: number
  eventCounts: Record<string, number>
}

/** character-genesis.invalid-bazi-structure 的命中投影 */
export interface InvalidBaziMatchProjection {
  bazi: Bazi
  problems: readonly string[]
}

export interface ScanCriterionNoTechnique {
  readonly criterionId: "full-life.no-technique"
  readonly scenarioId: "full-life"
  readonly description: string
  matches(sample: FullLifeSample): boolean
  projectMatch(sample: FullLifeSample): NoTechniqueMatchProjection
}

export interface ScanCriterionInvalidBazi {
  readonly criterionId: "character-genesis.invalid-bazi-structure"
  readonly scenarioId: "character-genesis"
  readonly description: string
  matches(sample: CharacterGenesisSample): boolean
  projectMatch(sample: CharacterGenesisSample): InvalidBaziMatchProjection
}

export type ScanCriterion = ScanCriterionNoTechnique | ScanCriterionInvalidBazi

export type ScanCriterionId = ScanCriterion["criterionId"]

/**
 * 判据注册表类型：判别式映射（criterionId → 对应判据），
 * 字面量索引可正确收窄到具体判据类型，不退化为整个联合。
 */
export interface ScanCriterionRegistry {
  readonly "full-life.no-technique": ScanCriterionNoTechnique
  readonly "character-genesis.invalid-bazi-structure": ScanCriterionInvalidBazi
}

/** 判据注册表：唯一白名单。新增判据在此登记，禁止运行时注入 */
export const SCAN_CRITERIA: ScanCriterionRegistry = {
  "full-life.no-technique": {
    criterionId: "full-life.no-technique",
    scenarioId: "full-life",
    description: "一生未获得任何主修功法（finalActiveTechniqueId === null）",
    matches(sample) {
      return sample.finalActiveTechniqueId === null
    },
    projectMatch(sample) {
      return {
        mainRootElement: sample.mainRootElement,
        deathAge: sample.deathAge,
        naturalLifespan: sample.naturalLifespan,
        finalExp: sample.finalExp,
        eventCounts: { ...sample.eventCounts },
      }
    },
  },
  "character-genesis.invalid-bazi-structure": {
    criterionId: "character-genesis.invalid-bazi-structure",
    scenarioId: "character-genesis",
    description:
      "八字结构非法：四柱不属于六十甲子，或月柱 / 时柱与五虎遁 / 五鼠遁推导不符",
    matches(sample) {
      return describeBaziStructureProblems(sample.bazi).length > 0
    },
    projectMatch(sample) {
      return {
        bazi: sample.bazi,
        problems: describeBaziStructureProblems(sample.bazi).map(
          (problem) => `${problem.pillar}: ${problem.problem}`,
        ),
      }
    },
  },
}

/** trace 复现参数（scan 命中样本可直接携带） */
export interface TraceParameters {
  readonly scenarioId: ScanScenarioId
  readonly masterSeed: string
  readonly runIndex: number
}

export type ScanMatch =
  | {
    readonly criterionId: "full-life.no-technique"
    readonly runIndex: number
    readonly derivedSeed: number
    readonly projection: NoTechniqueMatchProjection
    readonly trace: TraceParameters
  }
  | {
    readonly criterionId: "character-genesis.invalid-bazi-structure"
    readonly runIndex: number
    readonly derivedSeed: number
    readonly projection: InvalidBaziMatchProjection
    readonly trace: TraceParameters
  }

export interface ScanReport {
  readonly kind: "scan"
  readonly criterionId: ScanCriterionId
  readonly scenarioId: ScanScenarioId
  readonly seed: string
  readonly requestedRuns: number
  readonly scannedRuns: number
  readonly limit: number
  readonly matches: readonly ScanMatch[]
}

export interface ScanOptions {
  readonly criterionId: ScanCriterionId
  readonly runs: number
  readonly seed: string
  readonly limit: number
}

function assertScanOptions(options: ScanOptions): void {
  assertPositiveSafeInteger(options.runs, "runs")
  if (options.runs > MAX_SIMULATION_RUNS) {
    throw new RangeError(`runs 必须不超过 ${MAX_SIMULATION_RUNS}，收到 ${options.runs}`)
  }
  assertNonNegativeSafeInteger(options.limit, "limit")
}

/**
 * 通用扫描执行器（模块内共享）：按 runIndex 顺序扫描，达到 limit
 * 提前停止。生产入口只接受注册表判据；测试用它注入自定义
 * 判定函数覆盖命中 / 投影路径（不暴露给 CLI）。
 */
export function executeScan<TSample, TProjection>(
  options: ScanOptions,
  scenarioId: ScanScenarioId,
  runSample: (runIndex: number) => TSample,
  criterion: {
    matches(sample: TSample): boolean
    projectMatch(sample: TSample): TProjection
  },
  buildMatch: (runIndex: number, derivedSeed: number, projection: TProjection, trace: TraceParameters) => ScanMatch,
): ScanReport {
  assertScanOptions(options)
  const matches: ScanMatch[] = []
  let scannedRuns = 0

  for (
    let runIndex = 0;
    runIndex < options.runs && matches.length < options.limit;
    runIndex++
  ) {
    const derivedSeed = deriveSimulationSeed(options.seed, runIndex)
    const sample = runSample(runIndex)
    scannedRuns++
    if (criterion.matches(sample)) {
      matches.push(
        buildMatch(runIndex, derivedSeed, criterion.projectMatch(sample), {
          scenarioId,
          masterSeed: options.seed,
          runIndex,
        }),
      )
    }
  }

  return {
    kind: "scan",
    criterionId: options.criterionId,
    scenarioId,
    seed: options.seed,
    requestedRuns: options.runs,
    scannedRuns,
    limit: options.limit,
    matches,
  }
}

/** 白名单判据扫描：unknown criterion 走异常路径 */
export function runSimulationScan(options: ScanOptions): ScanReport {
  const criterion = SCAN_CRITERIA[options.criterionId]
  if (criterion === undefined) {
    throw new Error(`未知扫描判据：${options.criterionId}（合法值：${Object.keys(SCAN_CRITERIA).join(" / ")}）`)
  }
  switch (criterion.scenarioId) {
    case "full-life":
      return executeScan(
        options,
        "full-life",
        (runIndex) =>
          fullLifeScenario.run(
            { runIndex, seed: deriveSimulationSeed(options.seed, runIndex) },
            {},
          ),
        criterion,
        (runIndex, derivedSeed, projection, trace): ScanMatch => ({
          criterionId: "full-life.no-technique",
          runIndex,
          derivedSeed,
          projection,
          trace,
        }),
      )
    case "character-genesis":
      return executeScan(
        options,
        "character-genesis",
        (runIndex) =>
          characterGenesisScenario.run(
            { runIndex, seed: deriveSimulationSeed(options.seed, runIndex) },
            {},
          ),
        criterion,
        (runIndex, derivedSeed, projection, trace): ScanMatch => ({
          criterionId: "character-genesis.invalid-bazi-structure",
          runIndex,
          derivedSeed,
          projection,
          trace,
        }),
      )
  }
}

/** 单局复现入参（与 TraceParameters 同形；独立命名便于 API 阅读） */
export type TraceOptions = TraceParameters

export type SimulationTraceReport =
  | {
    readonly kind: "trace"
    readonly scenarioId: "character-genesis"
    readonly masterSeed: string
    readonly runIndex: number
    readonly derivedSeed: number
    readonly sample: CharacterGenesisSample
  }
  | {
    readonly kind: "trace"
    readonly scenarioId: "full-life"
    readonly masterSeed: string
    readonly runIndex: number
    readonly derivedSeed: number
    readonly sample: FullLifeSample
  }

/**
 * 单局精确复现：必须经 deriveSimulationSeed 派生 seed，并复用生产
 * Scenario——不复制投胎 / 人生循环。非法 runIndex 由
 * deriveSimulationSeed 断言；未知 scenario 在此白名单拒绝。
 */
export function runSimulationTrace(options: TraceOptions): SimulationTraceReport {
  const derivedSeed = deriveSimulationSeed(options.masterSeed, options.runIndex)
  const context = { runIndex: options.runIndex, seed: derivedSeed }
  switch (options.scenarioId) {
    case "character-genesis":
      return {
        kind: "trace",
        scenarioId: "character-genesis",
        masterSeed: options.masterSeed,
        runIndex: options.runIndex,
        derivedSeed,
        sample: characterGenesisScenario.run(context, {}),
      }
    case "full-life":
      return {
        kind: "trace",
        scenarioId: "full-life",
        masterSeed: options.masterSeed,
        runIndex: options.runIndex,
        derivedSeed,
        sample: fullLifeScenario.run(context, {}),
      }
    default:
      throw new Error(`未知复现场景：${String(options.scenarioId)}（合法值：full-life / character-genesis）`)
  }
}
