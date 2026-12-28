import { defineQuery } from "../../core/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import type { CharacterAttributes, Element } from "../character/index.ts"
import type { ResourceId } from "../resources/index.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import type { EventHistoryState } from "./StateSchema.ts"

/** 条件所需的只读投影；装配方通过各 Owner 的公开 Query 组合，不能缓存。 */
export interface LifeEventExternalContext {
  readonly time: { readonly year: number; readonly ticks: number }
  readonly player: {
    readonly age: number
    readonly innate: {
      readonly attributes: Readonly<CharacterAttributes>
      readonly mainRootElement: Element
      readonly elementAffinity?: Readonly<Record<Element, number>>
    }
    readonly cultivation: {
      readonly exp: number
      readonly stage?: string
      readonly phase?: string | null
      readonly breakthrough?: {
        readonly kind: "phase" | "stage" | null
        readonly ready: boolean
        readonly requiredExp: number | null
      }
    }
    readonly life: { readonly status: "alive" | "dead"; readonly lifespanLimit: number }
    readonly acquired: {
      readonly resources: Readonly<Record<ResourceId, number>>
      readonly techniques: {
        readonly activeTechniqueId: string | null
        readonly activeTechniqueGrade?: "天" | "地" | "玄" | "黄" | "凡" | null
        readonly activeTechniqueElement?: Element | null
      }
    }
  }
  readonly worldCultivation?: {
    readonly auraDensity: string
    readonly worldBackground: string
    readonly cultivationSpeedBonusBps: number
  }
  readonly sectId?: string | null
  readonly pagodaHighestFloor?: number
  readonly flags: Readonly<Record<string, boolean>>
}

export interface LifeEventContext extends LifeEventExternalContext {
  readonly eventHistory: EventHistoryState
}

/** 查询只返回历史，不做含随机的 eligibility 判定。 */
export const lifeEventsStateQuery = defineQuery<"life_events.state", void, EventHistoryState>("life_events.state")

/** 只读返回默认人生事件池定义，供展示层读取事件描述与分支条件。 */
export function queryLifeEventPools(): readonly LifeEventPoolDefinition[] {
  return LIFE_EVENT_POOLS
}
