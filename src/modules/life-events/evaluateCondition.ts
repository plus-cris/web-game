import type { LifeEventContext } from "./Query.ts"
import type { RandomSource } from "../rng/index.ts"
import { evaluateAttributeCheck } from "./attributeCheck.ts"
import type { Condition } from "./Condition.ts"

/**
 * 条件求值只读取 State，不修改 State。
 *
 * rng 由调用方注入（GameEngine 在 dispatch 入口恢复 RandomSource 后
 * 一路传递）：本模块不创建 SeededRandom、不读写 GameState.rng。
 * 确定性条件（age / life / cultivation / flag / event）零 RNG 消耗；
 * attribute.at_least 恰好消耗一次 next()。
 */
export function evaluateCondition(
  condition: Condition,
  state: LifeEventContext,
  rng: RandomSource,
): boolean {
  switch (condition.type) {
    case "age.at_least":
      return state.player.age >= condition.value
    case "life.alive":
      return state.player.life.status === "alive"
    case "life.lifespan_reached":
      // v0.12：判定基准是 lifespanLimit（可被境界延寿推后），
      // naturalLifespan 只是投胎定数；条件只读状态，不回读内容表
      return state.player.age >= state.player.life.lifespanLimit
    case "cultivation.at_least":
      // 语义是累计修为下限：比较 cultivation.exp（v0.4 起 cultivation 是结构化状态）
      return state.player.cultivation.exp >= condition.value
    case "flag.exists":
      return state.flags[condition.key] === true
    case "flag.not_exists":
      return state.flags[condition.key] !== true
    case "event.occurred":
      return (
        (state.eventHistory.occurrences[condition.eventId]?.count ?? 0) >=
        (condition.minCount ?? 1)
      )
    case "event.not_occurred":
      return (state.eventHistory.occurrences[condition.eventId]?.count ?? 0) === 0
    case "attribute.at_least":
      return evaluateAttributeCheck({
        rawValue: state.player.innate.attributes[condition.attribute],
        threshold: condition.value,
        disturbanceRate: condition.disturbanceRate,
        rng,
      }).passed
    case "resource.at_least":
      // 后天资源门槛（v0.9）：只读 acquired.resources，零 RNG 消耗
      return state.player.acquired.resources[condition.resource] >= condition.value
    case "resource.at_most":
      return state.player.acquired.resources[condition.resource] <= condition.value
    case "innate.main_root_is":
      // v0.15：主灵根等值判定，只读先天命格，零 RNG 消耗
      return state.player.innate.mainRootElement === condition.element
    case "technique.active":
      // v0.15：主修功法有无，只读功法持有状态，零 RNG 消耗
      return state.player.acquired.techniques.activeTechniqueId !== null
    case "technique.none":
      return state.player.acquired.techniques.activeTechniqueId === null
  }
}

/**
 * 空条件列表视为恒满足（无条件门槛）。
 * 按声明顺序从左到右求值并保持 AND 短路：
 * 前置确定性条件失败时，后续随机条件不执行、不消耗 RNG。
 */
export function evaluateConditions(
  conditions: readonly Condition[],
  state: LifeEventContext,
  rng: RandomSource,
): boolean {
  return conditions.every((condition) => evaluateCondition(condition, state, rng))
}
