import type { GameState } from "../../engine/GameState.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import { applyEvent } from "../../engine/applyEvent.ts"
import { selectOne } from "./LifeEventScheduler.ts"
import { resolveLifeEvent } from "./LifeEventResolver.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

export interface TickResolutionResult {
  state: GameState
  events: DomainEvent[]
}

/**
 * 单个 tick 的事件结算编排（纯函数，不改入参）：
 *
 *   按 order 升序遍历 Pool
 *     → 用「遍历到该 Pool 时」的最新 State 检查 Pool conditions（惰性求值）
 *     → triggerChance roll
 *     → draws 次循环：selectOne → 立即 resolve + applyEvent
 *       → 下一次 draw 用最新 State 重新筛选
 *
 * 两条时序铁律：
 * 1. Sequential Resolution —— 不允许先抽完一个 Pool 的所有事件再统一执行；
 * 2. Pool 之间同样 sequential —— 前一个 Pool 的结果影响后一个 Pool 的 eligibility。
 *
 * 随机消耗模式只由数据表决定：conditions 通过的 Pool 固定消耗一次 chance
 * roll（triggerChance=1 也消耗，保证「省略 ≡ 显式默认」），随后每次成功
 * draw 消耗一次 next()；候选池为空的 draw 不消耗。
 */
export function resolveTick(
  state: GameState,
  pools: readonly LifeEventPoolDefinition[],
  rng: RandomSource,
): TickResolutionResult {
  const events: DomainEvent[] = []
  // 拷贝后排序：不改入参数组；Array.prototype.sort 稳定，order 相同保持原序
  const orderedPools = [...pools].sort((a, b) => a.order - b.order)

  for (const pool of orderedPools) {
    // Pool 条件用「此刻」的 State 判定，而不是 tick 开始时的快照
    if (!evaluateConditions(pool.conditions, state)) {
      continue
    }
    if (!rng.chance(pool.selection.triggerChance ?? 1)) {
      continue
    }

    // 排除表是 per-Pool per-tick 的：跨 Pool / 跨 tick 不复用
    const excludedEventIds = new Set<string>()
    for (let draw = 0; draw < pool.selection.draws; draw++) {
      const definition = selectOne(state, pool, excludedEventIds, rng)
      if (!definition) {
        break // 候选池已空：当前 Pool 提前完成，不报错
      }
      if (!(pool.selection.replacement ?? false)) {
        excludedEventIds.add(definition.id)
      }
      for (const event of resolveLifeEvent(state, definition)) {
        state = applyEvent(state, event)
        events.push(event)
      }
    }
  }

  return { state, events }
}
