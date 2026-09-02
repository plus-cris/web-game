import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { LifeConfig } from "./life.types.ts"
import { validateLifeConfig } from "./validateLifeConfig.ts"

/** 初始寿元结算结果：纯数据快照，便于测试断言与统计展示 */
export interface InitialLifespanResult {
  /** 寿元基数（LifeConfig.baseLifespan 原样透传） */
  base: number
  /** 本次抽取的随机偏移（rng.int(min, max) 的返回值） */
  randomOffset: number
  /** 体质贡献：constitution × constitutionFactor */
  constitutionContribution: number
  /** base + randomOffset + constitutionContribution */
  total: number
}

/**
 * 初始寿元结算规则（v0.12）：
 *
 *   total = baseLifespan + rng.int(randomOffsetMin, randomOffsetMax)
 *         + constitution × constitutionFactor
 *
 * 纯规则函数：不修改入参、不自行创建 RNG；恰好消耗一次 rng.int。
 * 配置非法（见 validateLifeConfig）或结算寿元非正有限整数时抛
 * RangeError——寿元是人生长度的下界语义，不允许静默截断。
 */
export function calculateInitialLifespan(
  constitution: number,
  rng: RandomSource,
  config: LifeConfig,
): InitialLifespanResult {
  const errors = validateLifeConfig(config)
  if (errors.length > 0) {
    throw new RangeError(`生命内容配置非法：${errors.join("；")}`)
  }

  const randomOffset = rng.int(config.randomOffsetMin, config.randomOffsetMax)
  const constitutionContribution = constitution * config.constitutionFactor
  const total = config.baseLifespan + randomOffset + constitutionContribution

  if (!Number.isInteger(total) || total <= 0) {
    throw new RangeError(
      `初始寿元必须为正有限整数，收到 ${total}（base=${config.baseLifespan}，randomOffset=${randomOffset}，constitution=${constitution}）`,
    )
  }

  return {
    base: config.baseLifespan,
    randomOffset,
    constitutionContribution,
    total,
  }
}
