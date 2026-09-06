import { emitEvent, issueCommand, timeAdvanced } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { rngChance, rngInt, rngNext } from "../rng/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import type { Effect } from "./Effect.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { lifeEventsResolveTick } from "./Command.ts"
import { lifeEventOutcomeResolved, lifeEventTriggered } from "./Events.ts"
import { lifeEventsStateQuery } from "./Query.ts"
import type { LifeEventExternalContext } from "./Query.ts"
import type { EventHistoryState } from "./StateSchema.ts"
import { isolateHistory, recordLifeEvent } from "./StateSchema.ts"
import { executeLifeEventTick } from "./Resolution.ts"
import { validateLifeEventPools } from "./validateLifeEventPools.ts"

export interface LifeEventsModuleOptions {
  readonly pools?: readonly LifeEventPoolDefinition[]
  /** 每次读取均执行 Owner Query；历史由本模块自行组合。 */
  readonly context: Query<string, void, LifeEventExternalContext>
  /** 只构造目标 Owner 命令；命令同步结算并返回是否终局，不能延迟到 Event 订阅者。 */
  readonly effectCommand: (effect: Effect) => Command<string, unknown, boolean>
  /** 默认订阅 time.advanced；Character 必须先注册，确保当年年龄已落地。 */
  readonly subscribeToTicks?: boolean
}

/** 唯一持有事件历史；外部状态仅通过 Query 读取、通过 Command 请求修改。 */
export class LifeEventsModule implements GameModule {
  private state: EventHistoryState = isolateHistory({ occurrences: {} })
  private readonly pools: readonly LifeEventPoolDefinition[]
  private resolving = false
  private readonly options: LifeEventsModuleOptions

  constructor(options: LifeEventsModuleOptions) {
    this.options = { ...options, context: { ...options.context } }
    this.pools = structuredClone(options.pools ?? LIFE_EVENT_POOLS)
    const errors = validateLifeEventPools(this.pools)
    if (errors.length > 0) throw new RangeError(`人生事件配置非法：${errors.join("；")}`)
  }

  restore(state: EventHistoryState): void {
    if (this.resolving) throw new Error("人生事件结算中不能恢复存档")
    this.state = isolateHistory(state)
  }

  getState(): EventHistoryState { return this.state }

  register(bus: ModuleBus): void {
    const read = () => ({ ...bus.executeQuery(this.options.context), eventHistory: this.state })
    bus.registerQuery(lifeEventsStateQuery, () => this.state)
    bus.registerCommand(lifeEventsResolveTick, () => {
      if (this.resolving) throw new Error("人生事件结算不允许重入")
      if (read().player.life.status === "dead") return { terminated: true }
      this.resolving = true
      try {
        const terminated = executeLifeEventTick({
          read,
          emit: (event) => {
            if (event.type === "life_event.triggered") {
              this.state = recordLifeEvent(this.state, event.eventId, read().time.year)
              bus.publishEvent(emitEvent(lifeEventTriggered, { eventId: event.eventId }))
            } else {
              bus.publishEvent(emitEvent(lifeEventOutcomeResolved, { eventId: event.eventId, outcomeId: event.outcomeId }))
            }
          },
          apply: (effect) => bus.dispatchCommand(this.options.effectCommand(effect)),
        }, this.pools, {
          next: () => bus.dispatchCommand(issueCommand(rngNext, undefined)),
          int: (min, max) => bus.dispatchCommand(issueCommand(rngInt, { min, max })),
          chance: (probability) => bus.dispatchCommand(issueCommand(rngChance, { probability })),
        })
        return { terminated }
      } finally {
        this.resolving = false
      }
    })
    if (this.options.subscribeToTicks ?? true) {
      bus.subscribe(timeAdvanced, () => { bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined)) })
    }
  }
}
