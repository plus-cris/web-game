import { createNewGame } from "../../../systems/genesis/createNewGame.ts"
import { GameEngine } from "../../../engine/GameEngine.ts"
import { LIFE_CONFIG } from "../../../data/life.ts"
import type { DomainEvent } from "../../../engine/DomainEvent.ts"
import type { SimulationScenario } from "../../core/SimulationTypes.ts"
import type { FullLifeConfig, FullLifeSample } from "./FullLifeTypes.ts"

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

function realmKey(stage: string, phase: string | null): string {
  return phase === null ? stage : `${stage}:${phase}`
}

/**
 * full-life：投胎 → 人生事件循环 → 死亡 的完整单局。
 *
 * 随机流设计：经 createNewGame 工厂投胎与人生共用同一条 RNG 流——
 * 投胎消耗掉的状态就是人生的 seed 起点（一个灵魂一条命运流）。
 * 先天资料落在 GameState.player.innate，本场景不再持有旁路数据。
 *
 * 行为策略（模拟器层的最小玩家 AI）：
 * - 每年 time.advance(1)，寿终年引擎自动终止剩余循环；
 * - 每年尝试一次 cultivation.breakthrough——exp 不足时零消耗被拒，
 *   达标即按引擎规则突破（stage 判定 / phase 必成）。
 *
 * 场景只调用公开命令，不触碰引擎内部状态（终局、寿命、RNG 全部由
 * v0.5 的 terminal 池 + 命令封锁承载）。
 */
export const fullLifeScenario: SimulationScenario<FullLifeConfig, FullLifeSample> = {
  id: "full-life",
  run(context, config) {
    const life = config.life ?? LIFE_CONFIG
    const engine = new GameEngine(createNewGame({ seed: context.seed, life }))
    const innate = engine.currentState.player.innate
    const tally: LifeTally = {
      eventCounts: {},
      outcomeCounts: {},
      stageBreakthroughs: 0,
      phaseBreakthroughs: 0,
    }

    let finalState = engine.currentState
    for (let year = 0; year < life.lifespan; year++) {
      const advance = engine.dispatch({ type: "time.advance", amount: 1 })
      tallyEvents(advance.events, tally)
      finalState = advance.state
      if (finalState.player.life.status === "dead") {
        break
      }

      const attempt = engine.dispatch({ type: "cultivation.breakthrough" })
      tallyEvents(attempt.events, tally)
      finalState = attempt.state
      if (finalState.player.life.status === "dead") {
        break
      }
    }

    const cultivation = finalState.player.cultivation
    const death = finalState.player.life.death
    return {
      // 主灵根从 GameState.player.innate 读取（v0.6：先天资料入局）
      mainRootElement: innate.mainRootElement,
      // 固定寿命下循环必以死亡收场；兜底仅服务类型完备
      deathAge: death?.age ?? life.lifespan,
      deathCause: death?.cause ?? "寿尽",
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
    }
  },
}
