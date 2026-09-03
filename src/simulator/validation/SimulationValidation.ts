import { createHash } from "node:crypto"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import { createNewGame } from "../../systems/genesis/createNewGame.ts"
import { runFullLifeSimulation } from "../cli.ts"
import { deriveSimulationSeed } from "../core/seed.ts"
import { fullLifeScenario } from "../scenarios/full-life/FullLifeScenario.ts"
import type { FullLifeSimulationResult } from "../scenarios/full-life/FullLifeTypes.ts"
import { runLifeSimulation } from "../scenarios/life/runLifeSimulation.ts"

const DEFAULT_GOLDEN_LIFE_SEED = 314159
const DEFAULT_GOLDEN_RUNS = 200
const DEFAULT_GOLDEN_SEED = "v011-baseline"
const DEFAULT_BALANCE_RUNS = 10_000
const DEFAULT_BALANCE_SEED = "technique-v015"
const DEFAULT_ANOMALY_LIMIT = 8

export interface GoldenValidationOptions {
  readonly lifeSeed?: number
  readonly runs?: number
  readonly seed?: string
}

export interface BalanceValidationOptions {
  readonly runs?: number
  readonly seed?: string
}

export interface AnomalyValidationOptions extends BalanceValidationOptions {
  readonly limit?: number
}

type CultivationGainedEvent = Extract<DomainEvent, { type: "cultivation.gained" }>

function assertPositiveSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} 必须为正安全整数，收到 ${value}`)
  }
}

function assertNonNegativeSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} 必须为非负安全整数，收到 ${value}`)
  }
}

function summarizeAggregate(result: FullLifeSimulationResult) {
  return {
    total: result.total,
    finalRealm: result.finalRealm,
    stageBreakthroughs: result.stageBreakthroughs,
    phaseBreakthroughs: result.phaseBreakthroughs,
    finalExp: result.finalExp,
    resources: result.resources,
    naturalLifespan: result.naturalLifespan,
    eventTotals: result.eventTotals,
    outcomeTotals: result.outcomeTotals,
    finalTechnique: result.finalTechnique,
    finalExpByTechnique: result.finalExpByTechnique,
    techniqueByMainRoot: result.techniqueByMainRoot,
  }
}

/**
 * 生成小规模确定性回归快照。结果只返回纯数据，CLI 负责序列化与输出，
 * 测试和后续工具可直接复用而无需解析 console 文本。
 */
export function collectGoldenValidation(options: GoldenValidationOptions = {}) {
  const lifeSeed = options.lifeSeed ?? DEFAULT_GOLDEN_LIFE_SEED
  const runs = options.runs ?? DEFAULT_GOLDEN_RUNS
  const seed = options.seed ?? DEFAULT_GOLDEN_SEED
  assertPositiveSafeInteger(runs, "runs")
  if (!Number.isSafeInteger(lifeSeed)) {
    throw new RangeError(`lifeSeed 必须为安全整数，收到 ${lifeSeed}`)
  }

  const { finalState, events } = runLifeSimulation({
    initialState: createNewGame({ seed: lifeSeed }),
    years: 200,
  })
  const cultivationGains = events.filter(
    (event): event is CultivationGainedEvent => event.type === "cultivation.gained",
  )
  const aggregate = runFullLifeSimulation({ runs, seed })

  return {
    kind: "golden" as const,
    singleRun: {
      seed: lifeSeed,
      eventHash: createHash("sha256").update(JSON.stringify(events)).digest("hex"),
      eventCount: events.length,
      naturalLifespan: finalState.player.life.naturalLifespan,
      death: finalState.player.life.death,
      cultivation: finalState.player.cultivation,
      techniques: finalState.player.acquired.techniques,
      resources: finalState.player.acquired.resources,
      world: finalState.world,
      flags: finalState.flags,
      sampledCultivationGains: {
        first: cultivationGains.slice(0, 3),
        last: cultivationGains.slice(-3),
      },
    },
    aggregate: {
      runs: aggregate.runs,
      seed: aggregate.seed,
      result: summarizeAggregate(aggregate.result),
    },
  }
}

/** 运行正式万局平衡观察；默认沿用 v0.15 已登记的固定 seed。 */
export function collectBalanceValidation(options: BalanceValidationOptions = {}) {
  const runs = options.runs ?? DEFAULT_BALANCE_RUNS
  const seed = options.seed ?? DEFAULT_BALANCE_SEED
  assertPositiveSafeInteger(runs, "runs")
  const report = runFullLifeSimulation({ runs, seed })
  return { kind: "balance" as const, ...report }
}

/**
 * 搜索一生未获得主修功法的样本。只复用生产 full-life Scenario，
 * 不复制人生循环；limit 达到后提前停止，避免为了少量证据继续空跑。
 */
export function collectNoTechniqueAnomalies(options: AnomalyValidationOptions = {}) {
  const runs = options.runs ?? DEFAULT_BALANCE_RUNS
  const seed = options.seed ?? DEFAULT_BALANCE_SEED
  const limit = options.limit ?? DEFAULT_ANOMALY_LIMIT
  assertPositiveSafeInteger(runs, "runs")
  assertNonNegativeSafeInteger(limit, "limit")

  const matches: Array<{
    runIndex: number
    mainRootElement: string
    deathAge: number
    naturalLifespan: number
    finalExp: number
    eventCounts: Record<string, number>
  }> = []
  let scannedRuns = 0

  for (let runIndex = 0; runIndex < runs && matches.length < limit; runIndex++) {
    const sample = fullLifeScenario.run(
      { runIndex, seed: deriveSimulationSeed(seed, runIndex) },
      {},
    )
    scannedRuns++
    if (sample.finalActiveTechniqueId === null) {
      matches.push({
        runIndex,
        mainRootElement: sample.mainRootElement,
        deathAge: sample.deathAge,
        naturalLifespan: sample.naturalLifespan,
        finalExp: sample.finalExp,
        eventCounts: { ...sample.eventCounts },
      })
    }
  }

  return {
    kind: "anomalies" as const,
    criterion: "finalActiveTechniqueId === null",
    seed,
    requestedRuns: runs,
    scannedRuns,
    limit,
    matches,
  }
}
