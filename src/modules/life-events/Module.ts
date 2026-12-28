import type { BattleState } from "../battle/index.ts"
import { characterDie } from "../character/index.ts"
import { emitEvent, issueCommand, seasonAdvanced, tickInterrupted, elapsedSeasons } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { rngChance, rngInt, rngNext } from "../rng/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import type { Effect } from "./Effect.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { lifeEventsResolveTick, lifeEventsResume, lifeEventsTriggerTerminal } from "./Command.ts"
import { lifeEventOutcomeResolved, lifeEventTriggered } from "./Events.ts"
import { lifeEventsStateQuery } from "./Query.ts"
import type { LifeEventExternalContext } from "./Query.ts"
import type { EventHistoryState } from "./StateSchema.ts"
import { isolateHistory, recordLifeEvent, setLifeEventContinuation } from "./StateSchema.ts"
import { continueLifeEventTick } from "./Resolution.ts"
import { validateLifeEventPools } from "./validateLifeEventPools.ts"

export interface LifeEventsModuleOptions {
  readonly enemyIds?: ReadonlySet<string>
  readonly pools?: readonly LifeEventPoolDefinition[]
  /** 每次读取均执行 Owner Query；历史由本模块自行组合。 */
  readonly context: Query<string, void, LifeEventExternalContext>
  /** 构造非死亡效果的目标 Owner 命令；死亡固定调用 Character。命令同步结算并返回是否终局，不能延迟到 Event 订阅者。 */
  readonly effectCommand: (effect: Effect) => Command<string, unknown, boolean>
  /** 默认订阅季度 time.season_advanced；Character 必须先注册，确保当年年龄已落地。 */
  readonly subscribeToTicks?: boolean
  readonly battleState?: Query<string, void, BattleState>
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

let cachedDefaultPools: readonly LifeEventPoolDefinition[] | null = null
const validatedDefaultEnemySignatures = new Set<string>()
const NONE_ENEMIES_SIGNATURE = "\u0001__NONE__"

function getDefaultLifeEventPools(enemyIds?: ReadonlySet<string>): readonly LifeEventPoolDefinition[] {
  if (cachedDefaultPools === null) {
    cachedDefaultPools = freezeDeep(structuredClone(LIFE_EVENT_POOLS))
  }
  const signature = enemyIds === undefined ? NONE_ENEMIES_SIGNATURE : [...enemyIds].sort().join("\0")
  if (!validatedDefaultEnemySignatures.has(signature)) {
    const errors = validateLifeEventPools(cachedDefaultPools, enemyIds)
    if (errors.length > 0) throw new RangeError(`人生事件配置非法：${errors.join("；")}`)
    if (validatedDefaultEnemySignatures.size < 8) {
      validatedDefaultEnemySignatures.add(signature)
    }
  }
  return cachedDefaultPools
}

/** 唯一持有事件历史；外部状态仅通过 Query 读取、通过 Command 请求修改。 */
export class LifeEventsModule implements GameModule {
  private state: EventHistoryState = isolateHistory({ occurrences: {} })
  private readonly pools: readonly LifeEventPoolDefinition[]
  private resolving = false
  private readonly options: LifeEventsModuleOptions

  constructor(options: LifeEventsModuleOptions) {
    this.options = { ...options, context: { ...options.context } }
    if (options.pools === undefined) {
      this.pools = getDefaultLifeEventPools(options.enemyIds)
    } else {
      this.pools = structuredClone(options.pools)
      const errors = validateLifeEventPools(this.pools, options.enemyIds)
      if (errors.length > 0) throw new RangeError(`人生事件配置非法：${errors.join("；")}`)
    }
  }

  restore(state: EventHistoryState): void {
    if (this.resolving) throw new Error("人生事件结算中不能恢复存档")
    this.state = isolateHistory(state)
  }

  getState(): EventHistoryState { return this.state }

  register(bus: ModuleBus): void {
    const read = () => ({ ...bus.executeQuery(this.options.context), eventHistory: this.state })
    bus.registerQuery(lifeEventsStateQuery, () => this.state)
    const battle = () => this.options.battleState ? bus.executeQuery(this.options.battleState).report : null
    bus.subscribe(tickInterrupted, ({ remainingTicks }) => {
      if (this.state.pending) {
        this.state = setLifeEventContinuation(this.state, { ...this.state.pending, remainingTicks })
      }
    })
    bus.registerCommand(lifeEventsResume, () => {
      const pending = this.state.pending
      if (!pending) return 0
      const result = bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))
      return result.terminated || this.state.pending ? 0 : pending.remainingTicks
    })
    bus.registerCommand(lifeEventsTriggerTerminal, ({ eventId }) => {
      const ctx = read()
      if (ctx.player.life.status === "dead") return false
      const findDirectEvent = (pools: readonly LifeEventPoolDefinition[]) => {
        for (const pool of pools) {
          const found = pool.events.find((event) => event.id === eventId)
          if (found) return found
        }
        return undefined
      }
      const def = findDirectEvent(this.pools) ?? findDirectEvent(LIFE_EVENT_POOLS)
      if (!def || def.outcomes !== undefined || !def.effects.some((effect) => effect.type === "character.die")) {
        throw new RangeError(`无效的直出终局事件：${eventId}`)
      }
      this.state = recordLifeEvent(this.state, def.id, elapsedSeasons(ctx.time.ticks))
      bus.publishEvent(emitEvent(lifeEventTriggered, { eventId: def.id }))
      for (const effect of def.effects) {
        if (effect.type === "character.die") {
          bus.dispatchCommand(issueCommand(characterDie, { cause: effect.cause, atYear: read().time.year }))
        } else {
          bus.dispatchCommand(this.options.effectCommand(effect))
        }
      }
      this.state = setLifeEventContinuation(this.state, null)
      return true
    })
    bus.registerCommand(lifeEventsResolveTick, () => {
      if (this.resolving) throw new Error("人生事件结算不允许重入")
      if (read().player.life.status === "dead") { this.state = setLifeEventContinuation(this.state, null); return { terminated: true } }
      if (battle()) return { terminated: false }
      this.resolving = true
      try {
        let followup: { effects: readonly Effect[]; discardRemaining: boolean } | null = null
        const progress = continueLifeEventTick({
          suspended: () => battle() !== null,
          takeFollowup: () => { const result = followup; followup = null; return result },
          read,
          emit: (event) => {
            if (event.type === "life_event.triggered") {
              this.state = recordLifeEvent(this.state, event.eventId, elapsedSeasons(read().time.ticks))
              bus.publishEvent(emitEvent(lifeEventTriggered, { eventId: event.eventId }))
            } else {
              bus.publishEvent(emitEvent(lifeEventOutcomeResolved, { eventId: event.eventId, outcomeId: event.outcomeId }))
            }
          },
          apply: (effect) => {
            if (effect.type === "character.die") {
              bus.dispatchCommand(issueCommand(characterDie, { cause: effect.cause, atYear: read().time.year }))
              return true
            }
            const terminated = bus.dispatchCommand(this.options.effectCommand(effect))
            if (effect.type === "battle.encounter" && !terminated) {
              const report = battle()
              if (!report) throw new Error("遭遇缺少已结算战报")
              followup = {
                effects: report.outcome === "victory" ? effect.victory : report.outcome === "draw" ? (effect.draw ?? []) : [],
                discardRemaining: report.outcome === "draw",
              }
            }
            return terminated
          },
        }, this.pools, {
          next: () => bus.dispatchCommand(issueCommand(rngNext, undefined)),
          int: (min, max) => bus.dispatchCommand(issueCommand(rngInt, { min, max })),
          chance: (probability) => bus.dispatchCommand(issueCommand(rngChance, { probability })),
        }, this.state.pending ?? null)
        this.state = setLifeEventContinuation(this.state, progress.pending)
        return { terminated: progress.terminated }
      } finally {
        this.resolving = false
      }
    })
    if (this.options.subscribeToTicks ?? true) {
      bus.subscribe(seasonAdvanced, () => { bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined)) })
    }
  }
}
