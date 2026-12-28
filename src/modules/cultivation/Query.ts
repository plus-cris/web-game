import { defineQuery } from "../../core/index.ts"
import { CULTIVATION_CONFIG } from "../../data/module/cultivation/index.ts"
import type { Affinity } from "../character/index.ts"
import type { WorldState } from "../world/index.ts"
import type { CultivationState } from "./StateSchema.ts"
import type { CultivationConfig } from "./cultivation.types.ts"
import type { GlobalModifiers } from "./Modifiers.ts"

/** 仅声明所需投影；跨 Owner 的读取由装配方公开 Query 提供。 */
export interface BreakthroughState {
  readonly player: { readonly id: string; readonly cultivation: CultivationState }
}
export interface ModifierState {
  readonly player: {
    readonly innate: { readonly affinity: Affinity }
    readonly acquired: { readonly techniques: { readonly activeTechniqueId: string | null } }
  }
  readonly world: WorldState
  readonly activeSpeedBonusBps?: number
}
export interface CultivationExternalContext extends ModifierState {
  readonly characterId: string
  readonly blocker: { readonly code: "GAME_ALREADY_ENDED" | "BATTLE_PENDING"; readonly reason: string } | null
}
export interface BreakthroughPreview {
  readonly next: { readonly stage: string; readonly phase: string | null } | null
  readonly requiredExp: number | null
  readonly kind: "phase" | "stage" | null
  readonly tribulationEnemyId: string | null
  readonly expRatio: number | null
  readonly available: boolean
  readonly reason: string | null
}
export const breakthroughPreviewQuery = defineQuery<"cultivation.breakthrough_preview", void, BreakthroughPreview>("cultivation.breakthrough_preview")
export const cultivationStateQuery = defineQuery<"cultivation.state", void, CultivationState>("cultivation.state")
export const cultivationModifiersQuery = defineQuery<"cultivation.modifiers", void, GlobalModifiers>("cultivation.modifiers")
/** 只读返回默认修炼节点配置，供跨模块查询复用单一数据源。 */
export function queryCultivationConfig(): CultivationConfig {
  return CULTIVATION_CONFIG
}
