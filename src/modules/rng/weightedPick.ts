import type { RandomSource } from "./RandomSource.ts"

/**
 * 通用加权随机选择（纯函数）。
 *
 * weight <= 0 的项不参与候选；候选为空时不消耗随机数并返回 null——
 * 上层（Scheduler / TickResolver）依赖这一点保证随机消耗模式只由数据决定。
 */
export function weightedPick<T>(
  items: readonly T[],
  getWeight: (item: T) => number,
  rng: RandomSource,
): T | null {
  const candidates: { item: T; weight: number }[] = []
  for (const item of items) {
    const weight = getWeight(item)
    if (weight > 0) {
      candidates.push({ item, weight })
    }
  }
  if (candidates.length === 0) {
    return null
  }

  const totalWeight = candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  const roll = rng.next() * totalWeight

  let acc = 0
  for (const candidate of candidates) {
    acc += candidate.weight
    if (roll < acc) {
      return candidate.item
    }
  }
  // 浮点舍入兜底：roll 因精度落在最后一个区间之后时返回末位候选。
  return candidates[candidates.length - 1]?.item ?? null
}
