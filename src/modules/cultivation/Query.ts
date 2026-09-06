import { defineQuery } from "../../core/index.ts"
import type { Affinity } from "../character/index.ts"
import type { WorldState } from "../world/index.ts"
import type { CultivationState } from "./StateSchema.ts"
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
}
export interface CultivationExternalContext extends ModifierState {
  readonly characterId: string
  readonly blocker: { readonly code: "GAME_ALREADY_ENDED"; readonly reason: string } | null
}
export const cultivationStateQuery = defineQuery<"cultivation.state", void, CultivationState>("cultivation.state")
export const cultivationModifiersQuery = defineQuery<"cultivation.modifiers", void, GlobalModifiers>("cultivation.modifiers")
