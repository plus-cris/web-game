import { defineCommand } from "../../core/index.ts"

export interface LifeEventsTickResult {
  readonly terminated: boolean
}

/** 结算当前 Tick 的事件池；不推进时钟，死亡时零消耗返回。 */
export const lifeEventsResolveTick = defineCommand<"life_events.resolve_tick", void, LifeEventsTickResult>("life_events.resolve_tick")
