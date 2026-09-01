import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

/**
 * 校验 LifeEvent 自动结果分支的运行时内容约束。
 * 返回顺序严格跟随 pool → event → outcome 的声明顺序，便于一次修完全部错误。
 */
export function validateLifeEventPools(
  pools: readonly LifeEventPoolDefinition[],
): string[] {
  const errors: string[] = []

  for (const pool of pools) {
    for (const event of pool.events) {
      if (event.outcomes === undefined) {
        continue
      }

      const prefix = `pool "${pool.id}" event "${event.id}"`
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
