/**
 * 17 阶境界序号与离散高斯正态分布权重计算（遭遇池共用唯一来源）。
 * 序号严格对齐 CULTIVATION_CONFIG 与 REALM_BATTLE_STATS。
 */
export const REALM_NODE_ORDER = [
  "凡人:根基",
  "炼气:初期", "炼气:中期", "炼气:后期", "炼气:大圆满",
  "筑基:初期", "筑基:中期", "筑基:后期", "筑基:大圆满",
  "金丹:初期", "金丹:中期", "金丹:后期", "金丹:大圆满",
  "元婴:初期", "元婴:中期", "元婴:后期", "元婴:大圆满",
] as const

export const MAX_REALM_INDEX = REALM_NODE_ORDER.length - 1

export interface RealmGaussianConfig {
  readonly sigma: number
  readonly maxBelow?: number
  readonly maxAbove?: number
}

/** 将大境界 + 小阶段解析为下界序号（未传 phase 时取该大境界首阶）。 */
export function resolveRealmIndex(stage?: string, phase?: string | null): number {
  if (!stage) return 0
  const key = phase ? `${stage}:${phase}` : `${stage}:根基`
  const exact = REALM_NODE_ORDER.indexOf(key as (typeof REALM_NODE_ORDER)[number])
  if (exact >= 0) return exact
  const prefix = `${stage}:`
  const first = REALM_NODE_ORDER.findIndex((item) => item.startsWith(prefix))
  return first >= 0 ? first : 0
}

/** 将大境界 + 小阶段解析为上界序号（未传 phase 时取该大境界末阶）。 */
export function resolveRealmUpperIndex(stage?: string, phase?: string | null): number {
  if (!stage) return 0
  if (phase) return resolveRealmIndex(stage, phase)
  const exact = REALM_NODE_ORDER.indexOf(`${stage}:根基` as (typeof REALM_NODE_ORDER)[number])
  if (exact >= 0) return exact
  const prefix = `${stage}:`
  let last = -1
  for (let i = 0; i < REALM_NODE_ORDER.length; i++) {
    if (REALM_NODE_ORDER[i]!.startsWith(prefix)) last = i
  }
  return last >= 0 ? last : 0
}

/**
 * 离散高斯正态分布权重：
 * W = baseWeight * exp(-0.5 * ((eventRealmIndex - playerRealmIndex) / sigma)^2)
 */
export function computeGaussianRealmWeight(
  baseWeight: number,
  eventRealmIndex: number,
  playerRealmIndex: number,
  config: RealmGaussianConfig,
): number {
  if (baseWeight <= 0 || !Number.isFinite(config.sigma) || config.sigma <= 0) return 0
  const delta = eventRealmIndex - playerRealmIndex
  if (config.maxBelow !== undefined && delta < -config.maxBelow) return 0
  if (config.maxAbove !== undefined && delta > config.maxAbove) return 0
  const z = delta / config.sigma
  return baseWeight * Math.exp(-0.5 * z * z)
}
