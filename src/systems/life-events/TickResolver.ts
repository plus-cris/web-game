import type { GameState } from "../../engine/GameState.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { NEUTRAL_CULTIVATION_GAIN } from "../cultivation/globalModifiers.ts"
import { selectOne } from "./LifeEventScheduler.ts"
import { resolveLifeEvent } from "./LifeEventResolver.ts"
import type { LifeEventRuntimeOptions } from "./LifeEventResolver.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

/** 缺省与 LifeEventResolver 同口径：中性 ×1 修正 + 生产资源表（测试便利） */
const DEFAULT_TICK_OPTIONS: LifeEventRuntimeOptions = {
  resources: RESOURCE_CONFIG,
  modifiers: { cultivationGain: NEUTRAL_CULTIVATION_GAIN },
}

export interface TickResolutionResult {
  state: GameState
  events: DomainEvent[]
  /**
   * 本 tick 是否以角色死亡收场：true 表示当前 tick 已在 character.died
   * 落地处立即终止，调用方（GameEngine）必须停止后续 tick。
   */
  terminated: boolean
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
 * 终局中断：apply 到 character.died 后立即返回——不执行该事件剩余
 * Effect、不继续当前 Pool 剩余 draws、不结算后续 Pool；已产生的
 * life_event.triggered 与 character.died 保留在事件流中。
 *
 * 随机消耗模式只由数据表决定：conditions 通过的 Pool 固定消耗一次 chance
 * roll（triggerChance=1 也消耗，保证「省略 ≡ 显式默认」），随后每次成功
 * draw 消耗一次 next()；候选池为空的 draw 不消耗。死亡中断后不再有
 * 任何 RNG 调用。
 *
 * resources（v0.9）：资源结算配置由 GameEngine 注入并透传给
 * LifeEventResolver → resolveEffect，本模块不持有也不校验。
 * v0.14 起与修为修正派生选项一并收束为 LifeEventRuntimeOptions。
 */
export function resolveTick(
  state: GameState,
  pools: readonly LifeEventPoolDefinition[],
  rng: RandomSource,
  options: LifeEventRuntimeOptions = DEFAULT_TICK_OPTIONS,
): TickResolutionResult {
  const events: DomainEvent[] = []
  let terminated = false
  // 拷贝后排序：不改入参数组；Array.prototype.sort 稳定，order 相同保持原序
  const orderedPools = [...pools].sort((a, b) => a.order - b.order)

  pools: for (const pool of orderedPools) {
    // Pool 条件用「此刻」的 State 判定，而不是 tick 开始时的快照；
    // rng 注入：pool conditions 含随机条件时同样走注入流
    if (!evaluateConditions(pool.conditions, state, rng)) {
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
      const resolution = resolveLifeEvent(state, definition, rng, options)
      state = resolution.state
      events.push(...resolution.events)
      if (resolution.terminated) {
        terminated = true
        break pools
      }
    }
  }

  return { state, events, terminated }
}
