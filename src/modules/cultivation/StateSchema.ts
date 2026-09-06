import type { CultivationEvent } from "./Events.ts"

export type CultivationStageId = string
export type CultivationPhase = string
/** 唯一 Owner：Cultivation；倍率是派生值，不能写入存档。 */
export interface CultivationState {
  readonly stage: CultivationStageId
  readonly phase: CultivationPhase | null
  readonly exp: number
}

/** 事实落地唯一来源；兼容 reducer 与 Module 共用，不再计算倍率。 */
export function applyCultivationEvent(state: CultivationState, event: CultivationEvent): CultivationState {
  switch (event.type) {
    case "cultivation.gained": return Object.freeze({ ...state, exp: state.exp + event.amount })
    case "cultivation.phase_advanced": return Object.freeze({ ...state, stage: event.stage, phase: event.toPhase })
    case "cultivation.stage_advanced": return Object.freeze({ ...state, stage: event.toStage, phase: event.toPhase })
    case "cultivation.breakthrough_attempted":
    case "cultivation.breakthrough_failed":
    case "command.rejected": return state
    default: { const unreachable: never = event; return unreachable }
  }
}
