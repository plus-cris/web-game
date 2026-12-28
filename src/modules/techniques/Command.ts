import { defineCommand } from "../../core/index.ts"
import type { WeaponType } from "../battle/index.ts"
import type { TechniqueId } from "./Config.ts"

/**
 * Techniques Module 对外命令。
 *
 * - initialize：开局一次写入空持有状态（v0.15 开局无功法）；
 * - learn：学得功法——Owner 内判定「当时无主修 ⇒ 自动成为主修」
 *   （结算事实，与旧 EffectResolver 翻译时刻判定同口径）并落地
 *   幂等 known 列表，随后发布 technique.learned 事实事件；
 * - 学未知 ID 不在命令层校验（与旧链路一致：表校验在装配期，
 *   未知 ID 的 RangeError 由倍率结算处的查表抛出）。
 */
export const techniquesInitialize = defineCommand<"techniques.initialize", void, void>(
  "techniques.initialize",
)

export interface TechniquesLearnPayload {
  /** 事件归属的角色 ID（公开事实的一部分，与旧事件字段一致） */
  readonly characterId: string
  readonly techniqueId: TechniqueId
}

export interface TechniquesLearnResult {
  /** 结算时刻无主修 ⇒ 本功法自动成为主修（与旧事件 becameActive 同源） */
  readonly becameActive: boolean
  /** 重复学习为 true（幂等：known 列表不变、不发自动主修） */
  readonly alreadyKnown: boolean
}

export const techniquesLearn = defineCommand<
  "techniques.learn",
  TechniquesLearnPayload,
  TechniquesLearnResult
>("techniques.learn")

/** 选择已学功法作为主修；同一主修重复配置零事件、零随机。 */
export const techniquesActivate = defineCommand<"techniques.activate", { readonly techniqueId: TechniqueId }, { readonly changed: boolean }>("techniques.activate")

export const techniquesEquip = defineCommand<"techniques.equip", { readonly id: string | null }, void>("techniques.equip")
export const techniquesEquipArts = defineCommand<"techniques.equip_arts", { readonly ids: readonly string[] }, void>("techniques.equip_arts")
export const techniquesPruneIncompatibleArts = defineCommand<
  "techniques.prune_incompatible_arts",
  { readonly weaponType: WeaponType | null },
  { readonly removed: readonly string[] }
>("techniques.prune_incompatible_arts")
export const techniquesLearnArt = defineCommand<"techniques.learn_art", { readonly id: string }, { readonly alreadyKnown: boolean }>("techniques.learn_art")
export const techniquesUseActive = defineCommand<"techniques.use_active", void, void>("techniques.use_active")
export const techniquesAdvance = defineCommand<"techniques.advance", void, void>("techniques.advance")
