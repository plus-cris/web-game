import { defineEvent } from "../../core/index.ts"
import type { BreakthroughCommand } from "./Command.ts"
export interface CultivationGainedEvent {
  type: "cultivation.gained"
  characterId: string
  baseAmount: number
  multiplierBps: number
  amount: number
}
export interface CultivationBreakthroughAttemptedEvent {
  type: "cultivation.breakthrough_attempted"
  characterId: string
  fromStage: string
  fromPhase: string | null
  toStage: string
  toPhase: string | null
  /** 本次突破类别：同境界 phase 推进 | 跨境界 stage 晋升 */
  kind: "phase" | "stage"
  exp: number
  requiredExp: number
}
export interface CultivationPhaseAdvancedEvent {
  type: "cultivation.phase_advanced"
  characterId: string
  stage: string
  fromPhase: string
  toPhase: string
  exp: number
}
export interface CultivationStageAdvancedEvent {
  type: "cultivation.stage_advanced"
  characterId: string
  fromStage: string
  toStage: string
  /** 进入新境界后的第一个 phase（若新境界无 phase 则为 null） */
  toPhase: string | null
  exp: number
}
export interface CultivationBreakthroughFailedEvent {
  type: "cultivation.breakthrough_failed"
  characterId: string
  fromStage: string
  fromPhase: string | null
  toStage: string
  toPhase: string | null
  exp: number
}
export interface CultivationRejectedEvent {
 readonly type: "command.rejected"
 readonly command: BreakthroughCommand
 readonly code: "CULTIVATION_EXP_INSUFFICIENT" | "CULTIVATION_APEX_REACHED" | "CULTIVATION_STATE_INVALID" | "CULTIVATION_CONFIG_INVALID" | "GAME_ALREADY_ENDED"
 readonly reason: string
}
export type CultivationEvent = CultivationGainedEvent | CultivationBreakthroughAttemptedEvent | CultivationPhaseAdvancedEvent | CultivationStageAdvancedEvent | CultivationBreakthroughFailedEvent | CultivationRejectedEvent
export const cultivationGained = defineEvent<CultivationGainedEvent["type"], Omit<CultivationGainedEvent, "type">>("cultivation.gained")
export const cultivationBreakthroughAttempted = defineEvent<CultivationBreakthroughAttemptedEvent["type"], Omit<CultivationBreakthroughAttemptedEvent, "type">>("cultivation.breakthrough_attempted")
export const cultivationPhaseAdvanced = defineEvent<CultivationPhaseAdvancedEvent["type"], Omit<CultivationPhaseAdvancedEvent, "type">>("cultivation.phase_advanced")
export const cultivationStageAdvanced = defineEvent<CultivationStageAdvancedEvent["type"], Omit<CultivationStageAdvancedEvent, "type">>("cultivation.stage_advanced")
export const cultivationBreakthroughFailed = defineEvent<CultivationBreakthroughFailedEvent["type"], Omit<CultivationBreakthroughFailedEvent, "type">>("cultivation.breakthrough_failed")
export const cultivationRejected = defineEvent<CultivationRejectedEvent["type"], Omit<CultivationRejectedEvent, "type">>("command.rejected")
