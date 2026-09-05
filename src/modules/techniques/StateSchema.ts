import type { TechniqueId, TechniqueState } from "../../engine/techniques/technique.types.ts"

/**
 * Techniques Module 的持久 State Slice（唯一 Owner：modules/techniques）。
 *
 * 只存 ID，不缓存名称 / 品级 / 五行 / 派生倍率——定义查注入功法表，
 * 数据表调参后存档不失配。knownTechniqueIds 无重复（落地幂等）；
 * 首次学会自动设为主修，后续学习不覆盖主修（v0.15 无切换主修命令）。
 *
 * 迁移期说明：类型暂从 engine/techniques/ 引用（data/techniques.ts
 * 同源），切片 5 物理搬移时归位。
 */
export type { TechniqueId, TechniqueState }
