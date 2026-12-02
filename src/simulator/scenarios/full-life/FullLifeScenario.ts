import { createGameRuntime } from "../../../app/createGameRuntime.ts"
import type { PublicGameEvent } from "../../../app/createGameRuntime.ts"
import { issueCommand } from "../../../core/index.ts"
import { cultivationBreakthrough } from "../../../modules/cultivation/index.ts"
import type { ResourceId } from "../../../modules/resources/index.ts"
import type { SimulationScenario } from "../../core/SimulationTypes.ts"
import type { FullLifeConfig, FullLifeSample, ResourceLedgerEntry } from "./FullLifeTypes.ts"

/**
 * 循环安全上限默认值：动态寿元下循环只认 life.status，
 * 不再以配置寿元作边界。200 年远超当前理论寿元上限（约 98），
 * 为未来境界延寿留余量；达到上限仍未死亡即显式失败。
 */
const DEFAULT_MAX_YEARS = 200

/**
 * 单局沿途计数：事件触发与两类突破。
 * 独立成结构是为了让 tally 循环保持纯读取 + 集中累加。
 */
interface LifeTally {
  eventCounts: Record<string, number>
  outcomeCounts: Record<string, number>
  stageBreakthroughs: number
  phaseBreakthroughs: number
}

function tallyEvents(events: readonly PublicGameEvent[], tally: LifeTally): void {
  for (const event of events) {
    if (event.type === "life_event.triggered") {
      tally.eventCounts[event.eventId] = (tally.eventCounts[event.eventId] ?? 0) + 1
    } else if (event.type === "life_event.outcome_resolved") {
      const key = `${event.eventId}:${event.outcomeId}`
      tally.outcomeCounts[key] = (tally.outcomeCounts[key] ?? 0) + 1
    } else if (event.type === "cultivation.stage_advanced") {
      tally.stageBreakthroughs++
    } else if (event.type === "cultivation.phase_advanced") {
      tally.phaseBreakthroughs++
    }
  }
}

/**
 * 切片 4：从 dispatch 事件流提取 resource.changed 只读 ledger。
 * 纯投影——不修改事件、不改变结算，逐资源保持发生顺序；
 * 按需建键（缺键 = 该资源本局无事件）。
 */
function extractResourceLedger(
  events: readonly PublicGameEvent[],
  ledger: Partial<Record<ResourceId, ResourceLedgerEntry[]>>,
): void {
  for (const event of events) {
    if (event.type === "resource.changed") {
      const entries = ledger[event.resource] ?? (ledger[event.resource] = [])
      entries.push({
        before: event.before,
        requestedDelta: event.requestedDelta,
        appliedDelta: event.appliedDelta,
        after: event.after,
      })
    }
  }
}

function realmKey(stage: string, phase: string | null): string {
  return phase === null ? stage : `${stage}:${phase}`
}

/** 从生产入口投胎，每年推进一次并尝试突破，直到角色寿终。 */
export const fullLifeScenario: SimulationScenario<FullLifeConfig, FullLifeSample> = {
  id: "full-life",
  run(context, config) {
    const maxYears = config.maxYears ?? DEFAULT_MAX_YEARS
    const runtime = createGameRuntime({ seed: context.seed, life: config.life })
    const initialState = runtime.getSnapshot()
    const { innate } = initialState.player.character
    const breakthrough = issueCommand(cultivationBreakthrough, undefined)
    const tally: LifeTally = {
      eventCounts: {},
      outcomeCounts: {},
      stageBreakthroughs: 0,
      phaseBreakthroughs: 0,
    }
    const resourceLedger: Partial<Record<ResourceId, ResourceLedgerEntry[]>> = {}

    let finalState = initialState
    for (let year = 0; year < maxYears; year++) {
      const advance = runtime.advanceTicks(1)
      tallyEvents(advance.events, tally)
      extractResourceLedger(advance.events, resourceLedger)
      finalState = advance.snapshot
      if (finalState.life.status === "dead") {
        break
      }

      const attempt = runtime.dispatch(breakthrough)
      tallyEvents(attempt.events, tally)
      extractResourceLedger(attempt.events, resourceLedger)
      finalState = attempt.snapshot
      if (finalState.life.status === "dead") {
        break
      }
    }

    const cultivation = finalState.cultivation
    const death = finalState.life.death
    if (death === null) {
      // 循环触顶仍未死亡：不伪造终局数据，让缺陷显式暴露
      throw new Error(
        `full-life 在 maxYears=${maxYears} 年内未观察到死亡（status=${finalState.life.status}），拒绝伪造死亡样本`,
      )
    }
    return {
      mainRootElement: innate.mainRootElement,
      // 投胎定数寿元（v0.12）：开局即定，终身不变
      naturalLifespan: initialState.life.naturalLifespan,
      deathAge: death.age,
      deathCause: death.cause,
      finalRealm: realmKey(cultivation.stage, cultivation.phase),
      finalStage: cultivation.stage,
      finalPhase: cultivation.phase,
      finalExp: cultivation.exp,
      stageBreakthroughs: tally.stageBreakthroughs,
      phaseBreakthroughs: tally.phaseBreakthroughs,
      eventCounts: tally.eventCounts,
      outcomeCounts: tally.outcomeCounts,
      // 原始先天智力：从入局命格读取，未经任何扰动
      intelligence: innate.attributes.intelligence,
      // 顿悟次数直接取事件计数（life_event.triggered × 偶有所悟）
      cultivationInsightCount: tally.eventCounts["偶有所悟"] ?? 0,
      // 终局后天资源（v0.9）：拷贝一份，样本不与引擎状态共享引用
      finalResources: { ...finalState.resources },
      // v0.15：终局主修功法（null = 一生未得传功法）
      finalActiveTechniqueId: finalState.techniques.activeTechniqueId,
      // 切片 4：本局 resource.changed 只读 ledger（数组拷贝防共享引用）
      resourceEvents: Object.fromEntries(
        Object.entries(resourceLedger).map(([resource, entries]) => [
          resource,
          entries === undefined ? [] : [...entries],
        ]),
      ),
    }
  },
}
