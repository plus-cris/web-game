import type { Element } from "../character/index.ts"
import type { TechniqueGrade, TechniqueId } from "../../engine/techniques/index.ts"

/**
 * 修为获取修正快照（v0.14；v0.15 起功法字段化）：一次 Effect →
 * DomainEvent 结算使用的只读纯数据。
 *
 * - techniqueId / techniqueElement / techniqueGrade：结算所依据的主修功法
 *   事实，无功法时全为 null（不用哨兵值）；
 * - techniqueSpeedBonusBps：功法速度加成（BPS），无功法时为 0；
 * - multiplierBps：最终倍率（含亲和度、世界参数、功法与临时加成及上限
 *   截断），10000 BPS = ×1（与 v0.13 修炼效率口径一致）；
 * - speedCapBps：结算当时的有效上限，仅作事实记录，settle 不再使用。
 *
 * 派生由 Cultivation 的公开查询 deriveGlobalModifiers 提供，调用方只接收纯数据。
 */
export interface CultivationGainModifier {
  readonly techniqueId: TechniqueId | null
  readonly techniqueElement: Element | null
  readonly techniqueGrade: TechniqueGrade | null
  readonly techniqueSpeedBonusBps: number
  readonly multiplierBps: number
  readonly speedCapBps: number
}

/**
 * 全局修正快照（v0.14）：只读、纯数据、非持久化。
 *
 * 只在 Effect 结算边界（resolveEffect）消费，禁止写入 GameState /
 * 存档——修正来源（功法、丹药等）变化后按最新状态重新派生即可，
 * 存档只保存源状态（AGENTS.md §3d：序列化只存状态）。
 */
export interface GlobalModifiers {
  readonly cultivationGain: CultivationGainModifier
}
