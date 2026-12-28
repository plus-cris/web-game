import type { CultivationEvent } from "./Events.ts"

export type CultivationStageId = string
export type CultivationPhase = string
/** 大境界雷劫战斗待结算信息（战报播放完毕关闭弹窗时结算）。 */
export interface PendingTribulation {
  readonly characterId: string
  readonly fromStage: CultivationStageId
  readonly fromPhase: CultivationPhase | null
  readonly toStage: CultivationStageId
  readonly toPhase: CultivationPhase | null
  readonly enemyId: string
  readonly exp: number
  readonly requiredExp: number
  readonly outcome: "victory" | "draw"
}
/** 唯一 Owner：Cultivation；倍率是派生值，不能写入存档。 */
export interface CultivationState {
  readonly stage: CultivationStageId
  readonly phase: CultivationPhase | null
  readonly exp: number
  readonly pendingTribulation?: PendingTribulation
}

/** Cultivation 内部的事实落地规则；仅操作自己的 Slice，不再计算倍率。 */
export function applyCultivationEvent(state: CultivationState, event: CultivationEvent): CultivationState {
  switch (event.type) {
    case "cultivation.gained": return Object.freeze({ ...state, exp: state.exp + event.amount })
    case "cultivation.phase_advanced": return Object.freeze({ stage: event.stage, phase: event.toPhase, exp: state.exp })
    case "cultivation.stage_advanced": return Object.freeze({ stage: event.toStage, phase: event.toPhase, exp: state.exp })
    case "cultivation.breakthrough_attempted":
    case "cultivation.breakthrough_failed":
    case "command.rejected": return state
    default: { const unreachable: never = event; return unreachable }
  }
}
