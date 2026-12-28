import type { LifeConfig } from "./life.types.ts"

/**
 * LifeConfig 结构校验（v0.12）：
 * - 四项全部为有限整数；
 * - randomOffsetMin <= randomOffsetMax；
 * - baseLifespan 为正（保证寿元量纲有意义的正基数）。
 *
 * 「最终寿元必须为正」无法在配置层单独保证（取决于角色体质与
 * 随机偏移的具体取值），由 calculateInitialLifespan 在结算时抛错兜底。
 * 返回错误消息列表（空数组 = 合法），风格对齐 validateResourcesConfig。
 */
export function validateLifeConfig(config: LifeConfig): string[] {
  const errors: string[] = []

  const integerFields = [
    ["baseLifespan", config.baseLifespan],
    ["randomOffsetMin", config.randomOffsetMin],
    ["randomOffsetMax", config.randomOffsetMax],
    ["constitutionFactor", config.constitutionFactor],
  ] as const
  for (const [name, value] of integerFields) {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      errors.push(`${name} 必须为有限整数，收到 ${value}`)
    }
  }
  if (
    Number.isInteger(config.randomOffsetMin)
    && Number.isInteger(config.randomOffsetMax)
    && config.randomOffsetMin > config.randomOffsetMax
  ) {
    errors.push(
      `randomOffsetMin（${config.randomOffsetMin}）不能大于 randomOffsetMax（${config.randomOffsetMax}）`,
    )
  }
  if (Number.isInteger(config.baseLifespan) && config.baseLifespan <= 0) {
    errors.push(`baseLifespan 必须为正，收到 ${config.baseLifespan}`)
  }
  if (config.initialAgeMin !== undefined || config.initialAgeMax !== undefined) {
    if (config.initialAgeMin === undefined || config.initialAgeMax === undefined) {
      errors.push("initialAgeMin 与 initialAgeMax 必须同时提供或同时省略")
    } else {
      for (const [name, value] of [
        ["initialAgeMin", config.initialAgeMin],
        ["initialAgeMax", config.initialAgeMax],
      ] as const) {
        if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
          errors.push(`${name} 必须为非负有限整数，收到 ${value}`)
        }
      }
      if (
        Number.isInteger(config.initialAgeMin)
        && Number.isInteger(config.initialAgeMax)
        && config.initialAgeMin > config.initialAgeMax
      ) {
        errors.push(
          `initialAgeMin（${config.initialAgeMin}）不能大于 initialAgeMax（${config.initialAgeMax}）`,
        )
      }
    }
  }
  return errors
}
