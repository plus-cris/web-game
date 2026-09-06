import type { RandomSource } from "../rng/index.ts"
import type { LifeEventContext } from "./Query.ts"
import type { LifeEventFact } from "./Events.ts"
import type { Effect } from "./Effect.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { evaluateConditions } from "./evaluateCondition.ts"
import { selectOne } from "./LifeEventScheduler.ts"

/** 同步端口：每个事实和效果必须落地后返回，下一次读取才能观察到最新状态。 */
export interface LifeEventResolutionPorts {
  read(): LifeEventContext
  emit(event: LifeEventFact): void
  /** 效果由目标 Owner 结算；死亡已落地时返回 true。 */
  apply(effect: Effect): boolean
}

/** 新模块与旧生产链共用的唯一事件结算规则。 */
export function executeLifeEvent(
  ports: LifeEventResolutionPorts, definition: LifeEventDefinition, rng: RandomSource,
): boolean {
  ports.emit({ type: "life_event.triggered", eventId: definition.id })
  let effects: readonly Effect[]
  if (definition.outcomes === undefined) {
    effects = definition.effects
  } else {
    const outcome = definition.outcomes.find((candidate) => evaluateConditions(candidate.conditions, ports.read(), rng))
    if (outcome === undefined) throw new RangeError(`LifeEvent "${definition.id}" 没有匹配的 Outcome`)
    ports.emit({ type: "life_event.outcome_resolved", eventId: definition.id, outcomeId: outcome.id })
    effects = outcome.effects
  }
  for (const effect of effects) {
    if (ports.apply(effect)) return true
  }
  return false
}

/** Pool、draw、Outcome、效果按顺序即时结算；任何死亡立即截断。 */
export function executeLifeEventTick(
  ports: LifeEventResolutionPorts, pools: readonly LifeEventPoolDefinition[], rng: RandomSource,
): boolean {
  const orderedPools = [...pools].sort((a, b) => a.order - b.order)
  for (const pool of orderedPools) {
    if (!evaluateConditions(pool.conditions, ports.read(), rng)) continue
    if (!rng.chance(pool.selection.triggerChance ?? 1)) continue
    const excluded = new Set<string>()
    for (let draw = 0; draw < pool.selection.draws; draw++) {
      const definition = selectOne(ports.read(), pool, excluded, rng)
      if (definition === null) break
      if (!(pool.selection.replacement ?? false)) excluded.add(definition.id)
      if (executeLifeEvent(ports, definition, rng)) return true
    }
  }
  return false
}
