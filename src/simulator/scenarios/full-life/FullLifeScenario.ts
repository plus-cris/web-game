import { TICKS_PER_YEAR } from "../../../core/index.ts"
import { createNewGame } from "../../../app/createNewGame.ts"
import { RuntimeGame } from "../../../app/RuntimeGame.ts"
import type { DomainEvent } from "../../../app/GameEvent.ts"
import type { ResourceId } from "../../../modules/resources/index.ts"
import type { SimulationScenario } from "../../core/SimulationTypes.ts"
import { FULL_LIFE_RESOURCE_IDS } from "./FullLifeTypes.ts"
import type { FullLifeConfig, FullLifeSample, ResourceLedgerEntry } from "./FullLifeTypes.ts"

/**
 * 循环安全上限默认值：动态寿元下循环只认 player.life.status，
 * 不再以配置寿元作边界。200 年远超当前理论寿元上限（约 98），
 * 为未来境界延寿留余量；达到上限仍未死亡即显式失败。
 */
const DEFAULT_MAX_YEARS = 1000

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

function tallyEvents(events: readonly DomainEvent[], tally: LifeTally): void {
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
  events: readonly DomainEvent[],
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
        maximum: event.maximum,
      })
    }
  }
}

function realmKey(stage: string, phase: string | null): string {
  return phase === null ? stage : `${stage}:${phase}`
}

/**
 * full-life：投胎 → 人生事件循环 → 死亡 的完整单局。
 *
 * 随机流设计：经 createNewGame 工厂投胎（含 v0.12 初始寿元抽取）
 * 与人生共用同一条 RNG 流——投胎与寿元消耗掉的状态就是人生的
 * seed 起点（一个灵魂一条命运流）。先天资料落在
 * GameState.player.innate，本场景不再持有旁路数据。
 *
 * 循环边界（v0.12）：按 GameState.player.life.status 持续运行至死亡，
 * 不依赖任何配置寿元；maxYears 只是防呆上限，触顶即抛错，
 * 禁止用配置寿元伪造 deathAge / deathCause。
 *
 * 行为策略（模拟器层的最小玩家 AI）：
 * - 每年 time.advance(TICKS_PER_YEAR)，寿终年引擎自动终止剩余循环；
 * - 每年尝试一次 cultivation.breakthrough——exp 不足时零消耗被拒，
 *   达标即按引擎规则突破（stage 判定 / phase 必成）。
 *
 * 场景只调用公开命令，不触碰引擎内部状态（终局、寿命、RNG 全部由
 * v0.5 的 terminal 池 + 命令封锁承载）。
 */
export const fullLifeScenario: SimulationScenario<FullLifeConfig, FullLifeSample> = {
  id: "full-life",
  run(context, config) {
    const maxYears = config.maxYears ?? DEFAULT_MAX_YEARS
    const engine = new RuntimeGame(createNewGame({ seed: context.seed, life: config.life }))
    const initialLife = engine.currentState.player.life
    const innate = engine.currentState.player.innate
    const tally: LifeTally = {
      eventCounts: {},
      outcomeCounts: {},
      stageBreakthroughs: 0,
      phaseBreakthroughs: 0,
    }
    const resourceLedger: Partial<Record<ResourceId, ResourceLedgerEntry[]>> = {}

    let finalState = engine.currentState
    for (let year = 0; year < maxYears; year++) {
      const advance = engine.dispatch({ type: "time.advance", amount: TICKS_PER_YEAR })
      tallyEvents(advance.events, tally)
      extractResourceLedger(advance.events, resourceLedger)
      finalState = advance.state
      if (finalState.player.life.status === "dead") {
        break
      }

      // 两种策略都在年末尝试。对照组只在实际突破失败且仍存活时立即重试。
      for (let attempts = 1; ; attempts++) {
        const attempt = engine.dispatch({ type: "cultivation.breakthrough" })
        tallyEvents(attempt.events, tally)
        extractResourceLedger(attempt.events, resourceLedger)
        finalState = attempt.state
        if (finalState.player.life.status === "dead") break
        if (config.breakthroughPolicy !== "retry" ||
            !attempt.events.some(event => event.type === "cultivation.breakthrough_failed")) break
        if (attempts >= 1000) throw new Error("同一时刻连续突破失败 1000 次，无法完成重试策略")
      }
      if (finalState.player.life.status === "dead") {
        break
      }
    }

    const cultivation = finalState.player.cultivation
    const death = finalState.player.life.death
    if (death === null) {
      // 循环触顶仍未死亡：不伪造终局数据，让缺陷显式暴露
      throw new Error(
        `full-life 在 maxYears=${maxYears} 年内未观察到死亡（status=${finalState.player.life.status}），拒绝伪造死亡样本`,
      )
    }
    return {
      // 主灵根从 GameState.player.innate 读取（v0.6：先天资料入局）
      mainRootElement: innate.mainRootElement,
      // 投胎定数寿元（v0.12）：开局即定，终身不变
      naturalLifespan: initialLife.naturalLifespan,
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
      finalResources: { ...finalState.player.acquired.resources },
      resourceCaps: Object.fromEntries(FULL_LIFE_RESOURCE_IDS.map(id => [id, finalState.resourceCaps?.[id].max ?? null])) as Record<ResourceId, number | null>,
      // v0.15：终局主修功法（null = 一生未得传功法）
      finalActiveTechniqueId: finalState.player.acquired.techniques.activeTechniqueId,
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
