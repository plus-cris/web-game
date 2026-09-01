import type { DeathCause } from "../../../engine/GameState.ts"
import type { LifeConfig } from "../../../systems/life/life.types.ts"
import type { Element } from "../../../systems/reincarnation/model.ts"
import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type { CountRate } from "../character-genesis/CharacterGenesisTypes.ts"

/**
 * full-life 场景配置：投胎 → 人生事件循环 → 死亡 的完整单局。
 * life 提供时覆盖默认生命内容表（测试注入小寿命加速闭环）。
 */
export interface FullLifeConfig {
  life?: LifeConfig
}

/**
 * 死因全集（运行时枚举）。当前只有寿终一种；
 * 引入战斗 / 雷劫死因时在此登记，统计表自动获得新行。
 */
export const FULL_LIFE_DEATH_CAUSES = ["old_age"] as const satisfies readonly DeathCause[]

/** 单局样本：投胎底色 + 终局事实 + 途中成就 */
export interface FullLifeSample {
  mainRootElement: Element
  deathAge: number
  deathCause: DeathCause
  /** 最终境界键："stage"（无 phase）或 "stage:phase" */
  finalRealm: string
  finalStage: string
  finalPhase: string | null
  finalExp: number
  stageBreakthroughs: number
  phaseBreakthroughs: number
  /** 本局 life_event.triggered 次数（eventId → count） */
  eventCounts: Record<string, number>
}

export interface FullLifeSimulationResult {
  total: number
  deathAge: NumericSummary
  /** rate 以 total 为分母 */
  deathCause: Record<DeathCause, CountRate>
  /** 动态键（出现过的境界）；rate 以 total 为分母 */
  finalRealm: Record<string, CountRate>
  finalExp: NumericSummary
  stageBreakthroughs: NumericSummary
  phaseBreakthroughs: NumericSummary
  /** 全部局累计触发次数（eventId → count），不折算 rate */
  eventTotals: Record<string, number>
  /** 主灵根 × 最终境界交叉；rate 以该主灵根人数为分母 */
  realmByElement: Record<Element, Record<string, CountRate>>
}
