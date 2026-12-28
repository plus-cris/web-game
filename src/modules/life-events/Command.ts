import { defineCommand } from "../../core/index.ts"

export interface LifeEventsTickResult {
  readonly terminated: boolean
}

/** 结算当前月度周期的事件池；不推进时钟，死亡时零消耗返回。 */
export const lifeEventsResolveTick = defineCommand<"life_events.resolve_tick", void, LifeEventsTickResult>("life_events.resolve_tick")

/** 恢复已暂停的月份；返回本月完成后需要继续推进的 Tick 数。 */
export const lifeEventsResume = defineCommand<"life_events.resume", void, number>("life_events.resume")

/** 立即触发指定的直出终局事件（例如大境界雷劫化形战败时即时触发「天雷劫陨」）。 */
export const lifeEventsTriggerTerminal = defineCommand<
  "life_events.trigger_terminal",
  { readonly eventId: string },
  boolean
>("life_events.trigger_terminal")
