import type { Effect } from "../../engine/effects/Effect.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

/** 收集事件的全部 Effect（直接 effects 或全部 Outcome 分支） */
function effectsOf(event: LifeEventPoolDefinition["events"][number]): readonly Effect[] {
  return event.outcomes === undefined
    ? event.effects
    : event.outcomes.flatMap((outcome) => outcome.effects)
}

/**
 * 校验 LifeEvent 自动结果分支的运行时内容约束。
 * 返回顺序严格跟随 pool → event → outcome 的声明顺序，便于一次修完全部错误。
 *
 * v0.14：cultivation.add 的 amount 是修为结算的基础值，必须为正安全
 * 整数（settleCultivationGain 同口径，配置层提前拦截）。
 * v0.15：technique.learn 的 techniqueId 必须为非空字符串；是否存在于
 * 功法表不在此校验（测试可注入自定义池），未知 ID 由
 * deriveGlobalModifiers 查表快速失败。
 */
export function validateLifeEventPools(
  pools: readonly LifeEventPoolDefinition[],
): string[] {
  const errors: string[] = []

  for (const pool of pools) {
    for (const event of pool.events) {
      const prefix = `pool "${pool.id}" event "${event.id}"`

      for (const effect of effectsOf(event)) {
        if (
          effect.type === "cultivation.add" &&
          (!Number.isSafeInteger(effect.amount) || effect.amount <= 0)
        ) {
          errors.push(
            `${prefix}: cultivation.add 的 amount 必须为正安全整数，收到 ${effect.amount}`,
          )
        }
        if (
          effect.type === "technique.learn" &&
          (typeof effect.techniqueId !== "string" || effect.techniqueId === "")
        ) {
          errors.push(
            `${prefix}: technique.learn 的 techniqueId 必须为非空字符串，收到 ${String(effect.techniqueId)}`,
          )
        }
      }

      if (event.outcomes === undefined) {
        continue
      }
      if (event.outcomes.length === 0) {
        errors.push(`${prefix}: outcomes 必须非空`)
      }

      const seenIds = new Set<string>()
      for (const outcome of event.outcomes) {
        if (seenIds.has(outcome.id)) {
          errors.push(`${prefix}: Outcome ID "${outcome.id}" 重复`)
        } else {
          seenIds.add(outcome.id)
        }
      }

      for (let index = 0; index < event.outcomes.length - 1; index++) {
        const outcome = event.outcomes[index]
        if (outcome !== undefined && outcome.conditions.length === 0) {
          errors.push(
            `${prefix}: 非 fallback Outcome "${outcome.id}" 的 conditions 不得为空`,
          )
        }
      }

      const fallbacks = event.outcomes.filter((outcome) => outcome.conditions.length === 0)
      if (fallbacks.length !== 1) {
        errors.push(
          `${prefix}: 必须且只能有一个无条件 fallback，实际 ${fallbacks.length} 个`,
        )
        continue
      }

      const fallback = fallbacks[0]
      const lastOutcome = event.outcomes[event.outcomes.length - 1]
      if (fallback !== lastOutcome) {
        errors.push(`${prefix}: fallback "${fallback?.id ?? ""}" 必须位于 outcomes 最后一项`)
      }
    }
  }

  return errors
}
