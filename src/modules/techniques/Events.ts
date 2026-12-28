import { defineEvent } from "../../core/index.ts"
import type { TechniqueId } from "./Config.ts"

/**
 * Techniques Module 发布的公开事件。
 *
 * technique.learned：学得功法的事实。becameActive 在结算时刻判定
 * （当时无主修 ⇒ 本功法自动成为主修），携带完整落地所需字段——
 * payload 键序与旧 TechniqueLearnedEvent 逐字一致（characterId →
 * techniqueId → becameActive），保证事件流哈希不变。
 */
export interface TechniqueLearnedPayload {
  readonly characterId: string
  readonly techniqueId: TechniqueId
  readonly becameActive: boolean
}

export const techniqueLearned = defineEvent<"technique.learned", TechniqueLearnedPayload>(
  "technique.learned",
)

export interface TechniqueActivatedPayload {
  readonly previousTechniqueId: TechniqueId | null
  readonly techniqueId: TechniqueId
}
export const techniqueActivated = defineEvent<"technique.activated", TechniqueActivatedPayload>("technique.activated")
