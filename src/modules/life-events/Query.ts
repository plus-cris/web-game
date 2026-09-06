import { defineQuery } from "../../core/index.ts"
import type { CharacterAttributes, Element } from "../character/index.ts"
import type { ResourceId } from "../resources/index.ts"
import type { EventHistoryState } from "./StateSchema.ts"

/** 条件所需的只读投影；装配方通过各 Owner 的公开 Query 组合，不能缓存。 */
export interface LifeEventExternalContext {
  readonly time: { readonly year: number }
  readonly player: {
    readonly age: number
    readonly innate: { readonly attributes: Readonly<CharacterAttributes>; readonly mainRootElement: Element }
    readonly cultivation: { readonly exp: number }
    readonly life: { readonly status: "alive" | "dead"; readonly lifespanLimit: number }
    readonly acquired: {
      readonly resources: Readonly<Record<ResourceId, number>>
      readonly techniques: { readonly activeTechniqueId: string | null }
    }
  }
  readonly flags: Readonly<Record<string, boolean>>
}

export interface LifeEventContext extends LifeEventExternalContext {
  readonly eventHistory: EventHistoryState
}

/** 查询只返回历史，不做含随机的 eligibility 判定。 */
export const lifeEventsStateQuery = defineQuery<"life_events.state", void, EventHistoryState>("life_events.state")
