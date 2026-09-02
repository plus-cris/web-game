import type { Element } from "../CharacterProfile.ts"

/**
 * 修为获取修正快照（v0.14）：一次 Effect → DomainEvent 结算使用的只读纯数据。
 *
 * - techniqueElement：倍率结算所依据的功法五行（v0.14 暂定主灵根）；
 * - multiplierBps：最终倍率（含亲和度、世界参数与上限截断），
 *   10000 BPS = ×1（与 v0.13 修炼效率口径一致）；
 * - speedCapBps：结算当时的有效上限，仅作事实记录，settle 不再使用。
 *
 * 派生发生在 systems/cultivation（deriveGlobalModifiers），引擎只接收
 * 已派生的纯数据——engine 不得 import systems（AGENTS.md §3 架构铁律）。
 */
export interface CultivationGainModifier {
  readonly techniqueElement: Element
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
