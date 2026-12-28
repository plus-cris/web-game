import type { RandomSource } from "../rng/index.ts"
import type { LifeEventContext } from "./Query.ts"
import type { LifeEventFact } from "./Events.ts"
import type { Effect } from "./Effect.ts"
import type { LifeEventContinuation } from "./StateSchema.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { evaluateConditions } from "./evaluateCondition.ts"
import { isLifeEventEligible, selectOne } from "./LifeEventScheduler.ts"
import {
  isLifespanGuaranteed,
  remainingLifespanSeasons,
  selectPhaseBreakthroughOutcome,
} from "./breakthroughAppraisal.ts"

export interface LifeEventResolutionPorts {
  read(): LifeEventContext
  emit(event: LifeEventFact): void
  apply(effect: Effect): boolean
  suspended?(): boolean
  takeFollowup?(): { effects: readonly Effect[]; discardRemaining: boolean } | null
}
function chooseEffects(ports: LifeEventResolutionPorts, definition: LifeEventDefinition, rng: RandomSource): readonly Effect[] {
  ports.emit({ type: "life_event.triggered", eventId: definition.id })
  if (definition.outcomes === undefined) return definition.effects
  const ctx = ports.read()
  const outcome = definition.outcomeResolution === "phase_breakthrough_appraisal"
    ? selectPhaseBreakthroughOutcome(definition.outcomes, ctx, rng)
    : definition.outcomes.find((candidate) => evaluateConditions(candidate.conditions, ports.read(), rng))
  if (outcome === undefined) throw new RangeError(`LifeEvent "${definition.id}" 没有匹配的 Outcome`)
  ports.emit({ type: "life_event.outcome_resolved", eventId: definition.id, outcomeId: outcome.id })
  return outcome.effects
}
export function executeLifeEvent(ports: LifeEventResolutionPorts, definition: LifeEventDefinition, rng: RandomSource): boolean {
  const effects = [...chooseEffects(ports, definition, rng)]
  while (effects.length > 0) {
    const effect = effects.shift()!
    if (ports.apply(effect)) return true
    const followup = ports.takeFollowup?.()
    if (followup) {
      if (followup.discardRemaining) effects.length = 0
      effects.unshift(...followup.effects)
    }
    if (ports.suspended?.()) throw new Error("可暂停遭遇必须通过逐池 Tick 入口结算")
  }
  return false
}
export interface LifeEventTickProgress { terminated: boolean; pending: LifeEventContinuation | null }

/** 唯一逐池调度器。保存已进入的池、已完成抽取和剩余效果，不预抽后续池。 */
export function continueLifeEventTick(
  ports: LifeEventResolutionPorts, pools: readonly LifeEventPoolDefinition[], rng: RandomSource,
  resume: LifeEventContinuation | null = null, remainingTicks = 0,
): LifeEventTickProgress {
  const ordered = [...pools].sort((a, b) => a.order - b.order)
  let poolIndex = resume?.poolIndex ?? 0
  let draw = resume?.draw ?? 0
  let entered = resume?.entered ?? false
  let excluded = new Set(resume?.excluded ?? [])
  let effects = [...(resume?.effects ?? [])]
  while (poolIndex < ordered.length) {
    const pool = ordered[poolIndex]!
    if (!entered) {
      const ctx = ports.read()
      if (!evaluateConditions(pool.conditions, ctx, rng)) { poolIndex++; continue }
      if (pool.selection.skipRollIfNoEligible === true) {
        const hasEligible = pool.events.some(
          (definition) =>
            definition.weight > 0 &&
            !excluded.has(definition.id) &&
            isLifeEventEligible(ctx, definition, rng),
        )
        if (!hasEligible) { poolIndex++; continue }
      }
      const remainingSeasons = remainingLifespanSeasons(
        ctx.player.age,
        ctx.player.life.lifespanLimit,
        ctx.time.ticks,
      )
      const hasGuaranteed = pool.events.some(
        (definition) =>
          definition.weight > 0 &&
          !excluded.has(definition.id) &&
          isLifespanGuaranteed(remainingSeasons, definition.lifespanUrgency) &&
          isLifeEventEligible(ctx, definition, rng),
      )
      if (!hasGuaranteed && !rng.chance(pool.selection.triggerChance ?? 1)) { poolIndex++; continue }
      entered = true
    }
    while (effects.length > 0 || draw < pool.selection.draws) {
      if (effects.length === 0) {
        const definition = selectOne(ports.read(), pool, excluded, rng)
        if (definition === null) break
        draw++
        if (!(pool.selection.replacement ?? false)) excluded.add(definition.id)
        effects = [...chooseEffects(ports, definition, rng)]
      }
      while (effects.length > 0) {
        const effect = effects.shift()!
        const terminated = ports.apply(effect)
        const followup = ports.takeFollowup?.()
        if (followup) {
          if (followup.discardRemaining) effects.length = 0
          effects.unshift(...followup.effects)
        }
        if (terminated) return { terminated: true, pending: null }
        if (ports.suspended?.()) return { terminated: false, pending: {
          poolIndex, draw, entered, excluded: [...excluded], effects: structuredClone(effects), remainingTicks: resume?.remainingTicks ?? remainingTicks,
        } }
      }
    }
    poolIndex++; draw = 0; entered = false; excluded = new Set(); effects = []
  }
  return { terminated: false, pending: null }
}
export function executeLifeEventTick(ports: LifeEventResolutionPorts, pools: readonly LifeEventPoolDefinition[], rng: RandomSource): boolean {
  const result = continueLifeEventTick(ports, pools, rng)
  if (result.pending) throw new Error("调用方必须保存人生事件续接位置")
  return result.terminated
}
